import { expect, test } from "bun:test";

import type { Chart, Column } from "@mora/core";

import { chartSteps, checkChart } from "./encodings";

const columns: Column[] = [
  { name: "Región", type: "text" },
  { name: "Ventas", type: "number" },
];
const bar = (encodings: Chart["encodings"]): Chart => ({
  type: "bar",
  datasetId: "00000000-0000-4000-8000-000000000000",
  encodings,
  options: {},
});
const region = { column: "Región", aggregation: null };
const sales = { column: "Ventas", aggregation: null };

test("a chart that calculates becomes a group step", () => {
  expect(
    chartSteps(
      bar({
        x: region,
        y: { column: "Ventas", aggregation: "sum" },
        color: region,
        opacity: { column: "Región", aggregation: "count" },
      }),
    ),
  ).toEqual([
    {
      kind: "group",
      by: [{ column: "Región", unit: null }],
      aggregates: [
        { name: "sum(Ventas)", column: "Ventas", aggregation: "sum" },
        { name: "count(Región)", column: "Región", aggregation: "count" },
      ],
    },
  ]);
  expect(chartSteps(bar({ x: region, y: sales }))).toEqual([]);
});

test("bars can go sideways", () => {
  expect(checkChart(bar({ x: region, y: sales }), columns)).toEqual([]);
  expect(checkChart(bar({ x: sales, y: region }), columns)).toEqual([]);
});

test("a chart says which columns it misses", () => {
  const accepts = ["number", "percentage"] as const;
  expect(checkChart(bar({ x: region }), columns)).toEqual([
    { reason: "missing-channel", channel: "y", accepts },
  ]);
  expect(checkChart(bar({ x: region, y: region }), columns)).toEqual([
    { reason: "wrong-type", channel: "y", accepts },
  ]);
  expect(
    checkChart(
      bar({ x: region, y: { column: "Precio", aggregation: null } }),
      columns,
    ),
  ).toEqual([{ reason: "missing-column", channel: "y", accepts }]);
  // Counting texts gives a number.
  expect(
    checkChart(
      bar({ x: region, y: { column: "Región", aggregation: "count" } }),
      columns,
    ),
  ).toEqual([]);
});
