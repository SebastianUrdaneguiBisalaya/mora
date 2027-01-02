import { z } from "zod";

import { utcDateSchema } from "./primitives";
import type { Language } from "./profile";

/** How the app looks for new versions. */
export const updateSettingsSchema = z.object({
  checkOnOpen: z.boolean(),
  /** Last time the server answered. `null` if it never did. */
  lastCheckedAt: utcDateSchema.nullable(),
});
export type UpdateSettings = z.infer<typeof updateSettingsSchema>;

/** Until the user changes them. */
export const defaultUpdateSettings: UpdateSettings = {
  checkOnOpen: true,
  lastCheckedAt: null,
};

const LANGUAGE_HEADINGS: Record<Language, string> = {
  en: "english",
  es: "español",
};

/**
 * What changed in a version, in a language. The notes are the lists of a
 * Markdown file with a heading for each language. Without the heading, every
 * item is returned: it is better in another language than missing.
 */
export const releaseNotes = (notes: string, language: Language): string[] => {
  const items: { heading: string; text: string }[] = [];
  let heading = "";
  for (const line of notes.split(/\r?\n/)) {
    const title = /^#+\s+(.+)$/.exec(line.trim())?.[1];
    const text = /^[-*]\s+(.+)$/.exec(line.trim())?.[1];
    if (title) heading = title.trim().toLowerCase();
    if (text) items.push({ heading, text });
  }
  const own = items.filter(
    (item) => item.heading === LANGUAGE_HEADINGS[language],
  );
  return (own.length > 0 ? own : items).map(({ text }) => text);
};
