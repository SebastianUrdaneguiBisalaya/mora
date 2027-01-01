import { z } from "zod";

import { measurement, RUNS, rustVersion, save } from "#shared/results";

await Bun.$`mkdir -p target/benchmarks`;
await Bun.$`cargo build --release -p mora-chart-export --example render`;
const runs = [];
for (let i = 0; i < RUNS; i++) {
  // oxlint-disable-next-line no-await-in-loop
  const output = await Bun.$`target/release/examples/render`.text();
  runs.push(
    output
      .trim()
      .split("\n")
      .map((line) =>
        z
          .tuple([
            z.enum(["png", "selectable", "outlines"]),
            z.coerce.number(),
            z.coerce.number(),
          ])
          .parse(line.split(" ")),
      ),
  );
}
const samples = runs.flat();
await save(import.meta.dir, {
  title: "Export a piece with three typefaces",
  method:
    "Each process renders the same twelve labels and bars at four weights. Times include SVG parsing and encoding. PNG runs first and includes font loading. PDF variants differ in whether text remains selectable.",
  versions: { rust: await rustVersion(), resvg: "0.45.1", svg2pdf: "0.13.0" },
  data: {
    width: 1600,
    height: 900,
    fontsInBytes: Array.from(
      new Bun.Glob("crates/chart-export/fonts/*.ttf").scanSync(),
    )
      .map((path) => Bun.file(path).size)
      .reduce((a, b) => a + b, 0),
  },
  measurements: ["png", "selectable", "outlines"].flatMap((name, i) => {
    const rows = samples.filter(([key]) => key === name);
    const task =
      ["PNG at 3x", "PDF with selectable text", "PDF with outlines"][i] ?? name;
    const variant = "Mora";
    return [
      measurement(
        { task, variant, unit: "ms" },
        rows.map((row) => row[1]),
      ),
      measurement(
        { task, variant, unit: "KB" },
        rows.map((row) => row[2] / 1000),
      ),
    ];
  }),
});
