import type { Dataset } from "@mora/core";
import type { FileState } from "@mora/ipc";

/** How the file of a dataset is now, compared with what was imported. */
export type SourceStatus = "current" | "changed" | "missing";

/** `state` is `null` if the file is not there. Pasted tables never change. */
export const sourceStatus = (
  { source }: Dataset,
  state: FileState | null,
): SourceStatus => {
  if (source.kind === "pasted") return "current";
  if (!state) return "missing";
  // By size and date, because reading 200 MB each time would be slow.
  return state.sizeInBytes === source.sizeInBytes &&
    state.modifiedAt === Date.parse(source.modifiedAt)
    ? "current"
    : "changed";
};

/** Positions of the columns two imports share, before and after. */
export const sharedColumns = (
  before: Pick<Dataset, "columns">,
  after: Pick<Dataset, "columns">,
): [number, number][] =>
  before.columns.flatMap(({ name }, index): [number, number][] => {
    const next = after.columns.findIndex((column) => column.name === name);
    return next < 0 ? [] : [[index, next]];
  });
