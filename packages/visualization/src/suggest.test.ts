import { expect, test } from "bun:test";

import { chartTypeSchema, type Column } from "@mora/core";

import { checkChart } from "./encodings";
import { chartGroups } from "./groups";
import { fillChart, suggestChart } from "./suggest";

const columns: Column[] = [
  { name: "Ventas", type: "number" },
  { name: "Mes", type: "date" },
  { name: "Canal", type: "text" },
  { name: "Margen", type: "percentage" },
  { name: "Región", type: "place" },
];

test("every chart is in one group of the gallery", () => {
  const all = Object.values(chartGroups).flat();
  expect(all.toSorted()).toEqual(chartTypeSchema.options.toSorted());
});

test("the columns go where they fit, with their calculation", () => {
  expect(fillChart("line", "a", columns).encodings).toEqual({
    x: { column: "Mes", aggregation: null },
    y: { column: "Ventas", aggregation: "sum" },
  });
  expect(fillChart("combined", "a", columns).encodings).toEqual({
    x: { column: "Mes", aggregation: null },
    y: { column: "Ventas", aggregation: "sum" },
    y2: { column: "Margen", aggregation: "average" },
  });
  expect(fillChart("choropleth", "a", columns).encodings).toEqual({
    place: { column: "Región", aggregation: null },
    color: { column: "Margen", aggregation: "average" },
  });
  expect(fillChart("scatter", "a", columns).encodings).toEqual({
    x: { column: "Ventas", aggregation: null },
    y: { column: "Margen", aggregation: null },
  });
});

test("coordinates are recognized by their name", () => {
  const places: Column[] = [
    { name: "Ventas", type: "number" },
    { name: "Lat", type: "number" },
    { name: "Lon", type: "number" },
  ];
  expect(fillChart("point-map", "a", places).encodings).toMatchObject({
    latitude: { column: "Lat" },
    longitude: { column: "Lon" },
  });
});

test("what starts on a date does not end in a figure", () => {
  const gantt = fillChart("gantt", "a", columns);
  expect(gantt.encodings.x?.column).toBe("Mes");
  expect(gantt.encodings.x2).toBeUndefined();
  const withEnd: Column[] = [...columns, { name: "Fin", type: "date" }];
  expect(fillChart("gantt", "a", withEnd).encodings.x2?.column).toBe("Fin");
});

test("another type keeps the columns and the settings it can use", () => {
  const line = {
    ...fillChart("line", "a", columns),
    options: { curve: "smooth", showPoints: true },
  };
  line.encodings.y = { column: "Ventas", aggregation: "median" };
  line.encodings.color = { column: "Canal", aggregation: null };
  const area = fillChart("area", "a", columns, line);
  expect(area.encodings).toEqual(line.encodings);
  expect(area.options).toEqual({ curve: "smooth" });
  const pie = fillChart("pie", "a", columns, line);
  expect(pie.encodings).toEqual({
    color: { column: "Canal", aggregation: null },
    size: { column: "Ventas", aggregation: "median" },
  });
});

test("what is missing is said, or counted if it can be", () => {
  const names: Column[] = [{ name: "Canal", type: "text" }];
  expect(fillChart("bar", "a", names).encodings.y).toEqual({
    column: "Canal",
    aggregation: "count",
  });
  const gantt = fillChart("gantt", "a", names);
  expect(checkChart(gantt, names).map(({ reason }) => reason)).toEqual([
    "missing-channel",
    "missing-channel",
  ]);
});

test("the first chart follows the columns", () => {
  expect(suggestChart("a", [])).toBeUndefined();
  expect(suggestChart("a", columns)?.type).toBe("line");
  expect(suggestChart("a", [{ name: "Canal", type: "text" }])?.type).toBe(
    "bar",
  );
  expect(suggestChart("a", [{ name: "Edad", type: "number" }])).toBeDefined();
});
