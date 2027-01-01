/** Why the borders of the maps are simplified: what a map weighs with and without it. */
import { z } from "zod";

import {
  type Measurement,
  measurement,
  save,
  versionOf,
} from "#shared/results";

const drawnSchema = z.array(
  z.object({
    task: z.string(),
    kilobytes: z.array(z.number()),
    milliseconds: z.array(z.number()),
  }),
);

const draw = async (detail: "whole" | "simplified") =>
  drawnSchema.parse(
    await Bun.$`${process.execPath} ${import.meta.dir}/draw.ts ${detail}`.json(),
  );

const measurements: Measurement[] = [];
for (const [detail, variant] of [
  ["simplified", "Simplified, as in Mora"],
  ["whole", "Every detail"],
] as const)
  // At the same time, they would compete for the processor.
  // oxlint-disable-next-line no-await-in-loop
  for (const { task, kilobytes, milliseconds } of await draw(detail))
    measurements.push(
      measurement({ task, variant, unit: "KB" }, kilobytes),
      measurement({ task, variant, unit: "ms" }, milliseconds),
    );

await save(import.meta.dir, {
  title: "Weight of the maps",
  method:
    "Each map is drawn as an SVG of 640 x 400 pixels, with the borders simplified by 0.15 pixels and without simplifying them. The time is the whole drawing, in Bun.",
  versions: {
    bun: Bun.version,
    "flint-chart": await versionOf("flint-chart"),
    vega: await versionOf("vega"),
  },
  data: { width: 640, height: 400 },
  measurements,
});
