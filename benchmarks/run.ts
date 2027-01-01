/** Runs every benchmark, or only the ones named: `bun benchmarks/run.ts maps`. */
import { type Results, resultsSchema } from "#shared/results";

const BENCHMARKS = ["import", "queries", "maps", "export"] as const;
const README = `${import.meta.dir}/README.md`;

const UNITS = { ms: "Time", MB: "Memory", KB: "Weight" } as const;

const show = (value: number, unit: keyof typeof UNITS) => {
  const [number, name] =
    unit === "ms" && value >= 1000 ? [value / 1000, "s"] : [value, unit];
  const digits = number < 10 ? 1 : 0;
  return `${number.toLocaleString("en", { maximumFractionDigits: digits })} ${name}`;
};

/** One row for each task and unit, and one column for each variant. */
const toTable = ({ measurements }: Results) => {
  const variants = [...new Set(measurements.map(({ variant }) => variant))];
  const rows = new Map<string, Map<string, string>>();
  for (const { task, variant, unit, median } of measurements) {
    const name = `${task} | ${UNITS[unit]}`;
    const cells = rows.get(name) ?? new Map<string, string>();
    rows.set(name, cells.set(variant, show(median, unit)));
  }
  return [
    `| Task | What | ${variants.join(" | ")} |`,
    `| --- | --- | ${variants.map(() => "---:").join(" | ")} |`,
    ...[...rows].map(
      ([name, cells]) =>
        `| ${name} | ${variants.map((variant) => cells.get(variant) ?? "").join(" | ")} |`,
    ),
  ].join("\n");
};

const list = (values: Record<string, string | number>) =>
  Object.entries(values)
    .map(([key, value]) => `${key} ${value.toLocaleString("en")}`)
    .join(", ");

const toSection = (name: string, results: Results) => {
  const { computer, data, versions } = results;
  return `### ${results.title}

${results.method}

${toTable(results)}

Median of ${results.runs} runs on ${results.measuredAt.slice(0, 10)}. ${computer.processor}, ${computer.memoryInGigabytes} GB, ${computer.system}. Data: ${list(data)}. Versions: ${list(versions)}. [Every run](${name}/results.json).`;
};

const wanted = Bun.argv.slice(2);
const chosen = BENCHMARKS.filter(
  (name) => wanted.length === 0 || wanted.includes(name),
);
if (chosen.length === 0)
  throw new Error(`Choose from: ${BENCHMARKS.join(", ")}`);
for (const name of chosen) {
  console.log(`Measuring: ${name}`);
  // At the same time, they would compete for the processor.
  // oxlint-disable-next-line no-await-in-loop
  await Bun.$`${process.execPath} ${import.meta.dir}/${name}/bench.ts`;
}

const sections = await Promise.all(
  BENCHMARKS.map(async (name) =>
    toSection(
      name,
      resultsSchema.parse(
        await Bun.file(`${import.meta.dir}/${name}/results.json`).json(),
      ),
    ),
  ),
);
const readme = await Bun.file(README).text();
await Bun.write(
  README,
  readme.replace(
    /(<!-- results -->)[\s\S]*(<!-- \/results -->)/,
    (_, start: string, end: string) =>
      `${start}\n\n${sections.join("\n\n")}\n\n${end}`,
  ),
);
await Bun.$`bun fmt ${import.meta.dir}`.quiet();
