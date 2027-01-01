import { getTimezone } from "countries-and-timezones";

import type { Language } from "@mora/core";

/** A time zone the user can choose. */
export interface TimeZone {
  id: string;
  /** `Lima, Peru (UTC−5)`. */
  label: string;
}

/** Current difference with UTC, like `UTC−5`. It changes with daylight saving. */
const offsetOf = (timeZone: string, now: Date) =>
  new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(now)
    .find(({ type }) => type === "timeZoneName")
    ?.value.replace(/[+-]0$/, "")
    .replace("GMT", "UTC")
    .replace("-", "−") ?? "UTC";

/**
 * Every time zone, sorted by its name in the given language.
 *
 * `current` is included even if the system lists it under another name, which
 * happens when a city changed its identifier.
 */
export const listTimeZones = (
  language: Language,
  current: string,
  now = new Date(),
): TimeZone[] => {
  const countries = new Intl.DisplayNames(language, { type: "region" });
  const ids = new Set([...Intl.supportedValuesOf("timeZone"), current]);
  return [...ids]
    .filter((id) => !id.startsWith("Etc/") || id === current)
    .map((id) => {
      const city = id.split("/").at(-1)?.replaceAll("_", " ") ?? id;
      // The main country of the zone comes first.
      const code = getTimezone(id)?.countries[0];
      const place = code ? `${city}, ${countries.of(code) ?? code}` : city;
      const offset = offsetOf(id, now);
      return { id, label: place === offset ? place : `${place} (${offset})` };
    })
    .toSorted((a, b) => a.label.localeCompare(b.label, language));
};
