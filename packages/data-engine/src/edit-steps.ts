import type {
  Dataset,
  FilterStep,
  GroupStep,
  SortStep,
  Step,
} from "@mora/core";

import { compile, StepError } from "./compile";

/** Whether the steps can run on a dataset. The time zone does not matter for it. */
const fits = (dataset: Dataset, steps: readonly Step[]) => {
  try {
    compile(dataset, steps, "UTC");
    return true;
  } catch (error) {
    if (error instanceof StepError) return false;
    throw error;
  }
};

/** Leaves out the steps that lost their column because of a change before them. */
const keepFitting = (
  dataset: Dataset,
  start: readonly Step[],
  rest: readonly Step[],
) => {
  const kept = [...start];
  for (const step of rest) {
    kept.push(step);
    if (!fits(dataset, kept)) kept.pop();
  }
  return kept;
};

/**
 * The steps that a dataset can run. Its columns may have changed since they
 * were stored, with another sheet, type or version of the file.
 */
export const keepValidSteps = (
  dataset: Dataset,
  steps: readonly Step[],
): Step[] => keepFitting(dataset, [], steps);

/** Adds a filter on the columns that are seen now. */
export const addFilter = (
  steps: readonly Step[],
  filter: FilterStep,
): Step[] => [...steps, filter];

/** Changes a filter in its place. */
export const replaceFilter = (
  steps: readonly Step[],
  index: number,
  filter: FilterStep,
): Step[] => steps.with(index, filter);

/** Removes a step, and the later ones that needed its columns. */
export const removeStep = (
  dataset: Dataset,
  steps: readonly Step[],
  index: number,
): Step[] =>
  steps[index]?.kind === "group"
    ? setGroup(dataset, steps, null)
    : steps.toSpliced(index, 1);

/**
 * Sets the only group of a table, or removes it with `null`. The filters that
 * were before it stay before. What came after stays if its columns still exist.
 */
export const setGroup = (
  dataset: Dataset,
  steps: readonly Step[],
  group: GroupStep | null,
): Step[] => {
  const position = steps.findIndex(({ kind }) => kind === "group");
  // A new group goes after every filter, and the order applies to its result.
  const isBefore = (step: Step, index: number) =>
    position < 0 ? step.kind === "filter" : index < position;
  const before = steps.filter(isBefore);
  const after = steps.filter(
    (step, index) => !isBefore(step, index) && step.kind !== "group",
  );
  return keepFitting(dataset, group ? [...before, group] : before, after);
};

/** Sets the only order of a table, or removes it with `null`. */
export const setSort = (
  steps: readonly Step[],
  sort: SortStep | null,
): Step[] => [
  ...steps.filter(({ kind }) => kind !== "sort"),
  ...(sort ? [sort] : []),
];
