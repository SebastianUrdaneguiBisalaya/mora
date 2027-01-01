/** Queries, aggregations and transformations over the imported data. */
export { type StepErrorReason, StepError } from "./compile";
export { createDataEngine, type DataEngine } from "./engine";
export {
  addFilter,
  keepValidSteps,
  removeStep,
  replaceFilter,
  setGroup,
  setSort,
} from "./edit-steps";
export type { ReadingHints, Retyped } from "./retype";
export type { ColumnSummary, Distribution, Range } from "./summary";
