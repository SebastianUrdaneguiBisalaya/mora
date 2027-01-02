import type { Id } from "@mora/core";
import { createHistory } from "@mora/design-system";

/** What was done to a project, to undo it. */
export type Journal = ReturnType<typeof createHistory>;

const journals = new Map<Id, Journal>();
/** How to tell the open editors that something changed outside them. */
const editors = new Map<Id, () => void>();

/**
 * The journal of a project. Agents also write in those that are not open, so
 * the user can undo it when they open them.
 */
export const journalOf = (projectId: Id): Journal => {
  const journal = journals.get(projectId) ?? createHistory();
  journals.set(projectId, journal);
  return journal;
};

/**
 * Links a journal to its editor while it is open. Closing it forgets what was
 * done. Returns how to close it.
 */
export const openJournal = (
  projectId: Id,
  journal: Journal,
  onOutsideChange: () => void,
): (() => void) => {
  journals.set(projectId, journal);
  editors.set(projectId, onOutsideChange);
  return () => {
    if (journals.get(projectId) === journal) journals.delete(projectId);
    if (editors.get(projectId) === onOutsideChange) editors.delete(projectId);
  };
};

/** Whether the user has the project open. */
export const isOpen = (projectId: Id): boolean => editors.has(projectId);

/** Makes an open editor show what changed outside it. */
export const notifyEditor = (projectId: Id) => editors.get(projectId)?.();
