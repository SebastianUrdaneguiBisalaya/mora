import { nameSchema } from "@mora/core";

/** Longest name the user can give to something. */
export const MAX_NAME = nameSchema.maxLength ?? 120;

/**
 * Name of a copy. `mark` adds what says it is one, which must fit even if the
 * original name is as long as possible.
 */
export const copyName = (name: string, mark: (name: string) => string) =>
  mark(name.slice(0, MAX_NAME - mark("").length));
