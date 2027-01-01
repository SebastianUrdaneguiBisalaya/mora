import { cpus, totalmem } from "node:os";

import { z } from "zod";

/** Every `results.json`. The website can read them with this schema. */
export const resultsSchema = z.object({
  title: z.string(),
  /** What was compared and how. */
  method: z.string(),
  measuredAt: z.iso.datetime(),
  computer: z.object({
    processor: z.string(),
    cores: z.number().int(),
    memoryInGigabytes: z.number(),
    system: z.string(),
  }),
  /** Of the tools and libraries that were measured. */
  versions: z.record(z.string(), z.string()),
  /** Size of the data, like `rows` or `csvInMegabytes`. */
  data: z.record(z.string(), z.number()),
  runs: z.number().int().min(5),
  measurements: z
    .array(
      z.object({
        /** What was done, like "Import a CSV". */
        task: z.string(),
        /** With what, like "Rust". */
        variant: z.string(),
        unit: z.enum(["ms", "MB", "KB"]),
        median: z.number(),
        /** One for each run, in order. */
        values: z.array(z.number()).min(5),
      }),
    )
    .min(1),
});
export type Results = z.infer<typeof resultsSchema>;
export type Measurement = Results["measurements"][number];

/** Times each thing is measured. */
export const RUNS = 5;

const round = (value: number) => Math.round(value * 10) / 10;

/** Joins the values of every run. */
export const measurement = (
  about: Pick<Measurement, "task" | "variant" | "unit">,
  values: readonly number[],
): Measurement => {
  const sorted = values.toSorted((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return { ...about, median: round(median), values: values.map(round) };
};

const output = async (command: string[]) =>
  (await new Response(Bun.spawn(command).stdout).text()).trim();

const systemName = async () =>
  process.platform === "darwin"
    ? `macOS ${await output(["sw_vers", "-productVersion"])}`
    : `${process.platform} ${await output(["uname", "-r"])}`;

/** Saves the results next to the benchmark that produced them. */
export const save = async (
  folder: string,
  results: Omit<Results, "measuredAt" | "computer" | "runs">,
): Promise<void> => {
  const [processor] = cpus();
  const content = resultsSchema.parse({
    title: results.title,
    method: results.method,
    measuredAt: new Date().toISOString(),
    computer: {
      processor: processor?.model ?? "unknown",
      cores: cpus().length,
      memoryInGigabytes: Math.round(totalmem() / 1024 ** 3),
      system: await systemName(),
    },
    versions: results.versions,
    data: results.data,
    runs: RUNS,
    measurements: results.measurements,
  });
  await Bun.write(
    `${folder}/results.json`,
    `${JSON.stringify(content, null, 2)}\n`,
  );
};

/** Version of Rust that compiled the native code. */
export const rustVersion = async (): Promise<string> =>
  (await output(["rustc", "--version"])).split(" ")[1] ?? "unknown";

/** Version of an npm package, as installed. */
export const versionOf = async (name: string): Promise<string> => {
  const path = `${import.meta.dir}/../../node_modules/${name}/package.json`;
  return z.object({ version: z.string() }).parse(await Bun.file(path).json())
    .version;
};
