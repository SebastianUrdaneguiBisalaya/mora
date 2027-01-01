import { expect, test } from "bun:test";

import type { Dataset, FilterStep, GroupStep, SortStep } from "@mora/core";

import {
  addFilter,
  keepValidSteps,
  removeStep,
  setGroup,
  setSort,
} from "./edit-steps";

const dataset: Dataset = {
  id: crypto.randomUUID(),
  name: "sales.csv",
  source: { kind: "pasted" },
  columns: [
    { name: "City", type: "place" },
    { name: "Sales", type: "number" },
  ],
  rowsId: crypto.randomUUID(),
  rowCount: 0,
  importedAt: "2026-01-01T00:00:00.000Z",
};

const filter = (column: string): FilterStep => ({
  kind: "filter",
  column,
  operator: "is-not-empty",
});
const sort = (column: string): SortStep => ({
  kind: "sort",
  by: [{ column, direction: "ascending" }],
});
const group = (name: string): GroupStep => ({
  kind: "group",
  by: [{ column: "City", unit: null }],
  aggregates: [{ name, column: "Sales", aggregation: "sum" }],
});

test("a new group goes after the filters and drops an order it cannot keep", () => {
  const steps = [sort("Sales"), filter("Sales")];
  expect(setGroup(dataset, steps, group("Total"))).toEqual([
    filter("Sales"),
    group("Total"),
  ]);
  expect(setGroup(dataset, [sort("City")], group("Total"))).toEqual([
    group("Total"),
    sort("City"),
  ]);
});

test("changing or removing the group keeps only what still fits", () => {
  const steps = [
    filter("Sales"),
    group("Total"),
    filter("Total"),
    filter("City"),
    sort("Total"),
  ];
  expect(setGroup(dataset, steps, group("Sum"))).toEqual([
    filter("Sales"),
    group("Sum"),
    filter("City"),
  ]);
  const ungrouped = [filter("Sales"), filter("City")];
  expect(setGroup(dataset, steps, null)).toEqual(ungrouped);
  expect(removeStep(dataset, steps, 1)).toEqual(ungrouped);
  expect(removeStep(dataset, steps, 0)).toEqual(steps.slice(1));
});

test("there is a single order, after the rest", () => {
  const steps = addFilter([sort("City")], filter("City"));
  expect(setSort(steps, sort("Sales"))).toEqual([
    filter("City"),
    sort("Sales"),
  ]);
  expect(setSort(steps, null)).toEqual([filter("City")]);
});

test("steps whose column is gone are left out", () => {
  const steps = [filter("Gone"), filter("City"), group("Total"), sort("Gone")];
  expect(keepValidSteps(dataset, steps)).toEqual([
    filter("City"),
    group("Total"),
  ]);
});
