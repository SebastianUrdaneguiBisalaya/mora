import { RUNS } from "#shared/results";
/** Draws the maps several times, as Mora does or with every detail of their borders. */
import type { Cell, Chart, ColumnType } from "@mora/core";

if (Bun.argv[2] === "whole")
  Bun.plugin({
    name: "keep every detail",
    setup: (build) => {
      build.onLoad({ filter: /visualization\/src\/simplify\.ts$/ }, () => ({
        contents: "export const simplifyMap = (svg) => svg;",
        loader: "ts",
      }));
    },
  });
// After the plugin, or it would load the real one.
const { renderChart } = await import("@mora/visualization");

const use = (column: string) => ({ column, aggregation: null });
const mapOf = (
  type: "choropleth" | "point-map",
  columns: Record<string, ColumnType>,
  rows: Cell[][],
  encodings: Chart["encodings"],
  options: Chart["options"] = {},
) => ({
  chart: {
    type,
    datasetId: "00000000-0000-4000-8000-000000000000",
    encodings,
    options,
  },
  data: {
    columns: Object.entries(columns).map(([name, kind]) => ({
      name,
      type: kind,
    })),
    rows,
  },
});
const regions = (places: string[], options: Chart["options"] = {}) =>
  mapOf(
    "choropleth",
    { Place: "place", Rate: "percentage" },
    places.map((place, index) => [place, (index + 1) / 10]),
    { place: use("Place"), color: use("Rate") },
    options,
  );

const MAPS = {
  "Four countries": regions(["Peru", "Chile", "Brazil", "Spain"]),
  "Peru by department": regions(["Lima", "Cusco", "Piura", "Puno"]),
  "US by state": regions(["California", "Texas", "Ohio", "Florida"]),
  "US by county": regions(["6001", "6003", "36061"], {
    region: "us",
    detail: "county",
  }),
  "Three cities of South America": mapOf(
    "point-map",
    { City: "text", Lat: "number", Lon: "number", Sales: "number" },
    [
      ["Lima", -12.05, -77.04, 5120],
      ["Bogotá", 4.71, -74.07, 2510],
      ["Santiago", -33.45, -70.67, 3240],
    ],
    { latitude: use("Lat"), longitude: use("Lon"), size: use("Sales") },
  ),
};

const results: { task: string; kilobytes: number[]; milliseconds: number[] }[] =
  [];
for (const [task, { chart, data }] of Object.entries(MAPS)) {
  const kilobytes: number[] = [];
  const milliseconds: number[] = [];
  // The first one loads the borders and does not count.
  for (let run = 0; run <= RUNS; run += 1) {
    const start = performance.now();
    // At the same time, they would compete for the processor.
    // oxlint-disable-next-line no-await-in-loop
    const { svg } = await renderChart(
      chart,
      data,
      { width: 640, height: 400 },
      { language: "en", numberFormat: "comma-dot", timeFormat: "24h" },
    );
    if (run === 0) continue;
    milliseconds.push(performance.now() - start);
    kilobytes.push(Buffer.byteLength(svg) / 1000);
  }
  results.push({ task, kilobytes, milliseconds });
}
console.log(JSON.stringify(results));
