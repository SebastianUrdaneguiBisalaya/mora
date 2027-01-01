import type { Locale, LocaleFormatters } from "vega";

import type { Cell, Column } from "@mora/core";
import { createFormatter, type Formatter, type Preferences } from "@mora/i18n";

/** The preferences that change what a chart says. */
export type ChartPreferences = Pick<
  Preferences,
  "language" | "numberFormat" | "timeFormat"
>;

/** Thousands, millions and so on, as each language shortens them. */
const SUFFIXES = {
  en: { k: "K", M: "M", G: "B", T: "T" },
  // In Spanish a billion is a million millions.
  es: { k: " mil", M: " M", G: " mil M", T: " B" },
} as const;

/** A pattern of D3 with the hours the user chose and, in Spanish, the day before the month. */
const withPreferences = (
  pattern: string,
  { language, timeFormat }: ChartPreferences,
): string => {
  const hours =
    timeFormat === "24h"
      ? pattern.replace(
          /%-?I(:%M(?::%S)?)?( ?)%p/g,
          (_, rest) => `%H${rest ?? ":%M"}`,
        )
      : pattern
          .replace(/%H:00/g, "%-I %p")
          .replace(/%H:%M(:%S)?/g, (_, seconds) => `%-I:%M${seconds ?? ""} %p`);
  return language === "es"
    ? hours.replace(/%(b|B) %(-?d)/g, "%$2 %$1").replace(/(%-?d %[bB]),/g, "$1")
    : hours;
};

/** Names of months and days as `Intl` writes them, for D3. */
const names = (
  language: string,
  count: number,
  options: Intl.DateTimeFormatOptions,
  dateAt: (index: number) => number,
) => {
  const format = new Intl.DateTimeFormat(language, {
    timeZone: "UTC",
    ...options,
  });
  return Array.from({ length: count }, (_, index) =>
    format.format(dateAt(index)),
  );
};
const monthAt = (index: number) => Date.UTC(2026, index, 1);
/** The 4th of January of 2026 is a Sunday, where D3 starts. */
const dayAt = (index: number) => Date.UTC(2026, 0, 4 + index);

/** What D3 writes at each level of a time axis, so its hours can change too. */
const TIME_PATTERNS = {
  milliseconds: ".%L",
  seconds: ":%S",
  minutes: "%I:%M",
  hours: "%I %p",
  date: "%a %d",
  week: "%b %d",
  month: "%B",
  quarter: "%B",
  year: "%Y",
};

/** Separators of the user and names of their language, as Vega asks for them. */
export const chartLocale = (preferences: ChartPreferences): Locale => {
  const { language } = preferences;
  const formatter = createFormatter({ ...preferences, timeZone: "UTC" });
  // Read from the formatter, so charts and the rest of the app always agree.
  const [thousands = ",", , decimal = "."] =
    formatter.number(1_000_000.5).match(/\D/g) ?? [];
  // The types of Vega ask for lists of an exact length, like 12 months.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return {
    number: {
      decimal,
      thousands,
      grouping: [3],
      currency: ["", ""],
      percent: formatter.number(0, { style: "percent" }).replace("0", ""),
    },
    time: {
      dateTime: "%x %X",
      date: "%d/%m/%Y",
      time: "%H:%M:%S",
      periods: language === "es" ? ["a. m.", "p. m."] : ["AM", "PM"],
      months: names(language, 12, { month: "long" }, monthAt),
      shortMonths: names(language, 12, { month: "short" }, monthAt),
      days: names(language, 7, { weekday: "long" }, dayAt),
      shortDays: names(language, 7, { weekday: "short" }, dayAt),
    },
  } as Locale;
};

/**
 * Changes what a locale of D3 cannot: the order of a date, the hours and the
 * suffixes of large numbers. Flint writes every chart in English and asks Vega
 * for each date and number, so this is the one place where they change.
 */
export const localizeFormats = (
  formats: LocaleFormatters,
  preferences: ChartPreferences,
): LocaleFormatters => {
  const suffixes: Record<string, string> = SUFFIXES[preferences.language];
  const shorten =
    (format: (value: number) => string) =>
    (value: number): string =>
      format(value).replace(
        /(?<=\d)[kMGT]$/,
        (suffix) => suffixes[suffix] ?? suffix,
      );
  const dates =
    (format: LocaleFormatters["timeFormat"]): LocaleFormatters["timeFormat"] =>
    (pattern: unknown) => {
      if (typeof pattern === "string")
        return format(withPreferences(pattern, preferences));
      const levels = Object.entries({ ...TIME_PATTERNS, ...Object(pattern) });
      // Vega also takes one pattern per level, though its types do not say it.
      return format(
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        Object.fromEntries(
          levels.map(([level, text]) => [
            level,
            withPreferences(String(text), preferences),
          ]),
        ) as unknown as string,
      );
    };
  return {
    ...formats,
    format: (pattern) => shorten(formats.format(pattern)),
    formatSpan: (...span) => shorten(formats.formatSpan(...span)),
    timeFormat: dates(formats.timeFormat),
    utcFormat: dates(formats.utcFormat),
  };
};

/** How a suffix that Flint writes itself is shortened: `K`, `M`, `B` or `T`. */
export const shortenedAs = (
  suffix: string | undefined,
  { language }: ChartPreferences,
): string => {
  const { k, M, G, T } = SUFFIXES[language];
  const own: Record<string, string> = { k, K: k, M, B: G, T };
  return suffix === undefined ? "" : (own[suffix] ?? suffix);
};

/** The same suffixes inside an expression, where Flint adds them to a number. */
export const localizeSuffixes = (
  expression: string,
  preferences: ChartPreferences,
): string =>
  expression.replace(
    /\+ (["'])([KMBT])\1/g,
    (_, quote: string, suffix: string) =>
      `+ ${quote}${shortenedAs(suffix, preferences)}${quote}`,
  );

/** A cell as the user reads it, where no library formats it. */
export const displayCell = (
  cell: Cell,
  type: Column["type"],
  formatter: Formatter,
): string => {
  if (typeof cell === "number")
    return formatter.number(
      cell,
      type === "percentage"
        ? { style: "percent", maximumFractionDigits: 1 }
        : { maximumFractionDigits: 2 },
    );
  return type === "date" && cell !== null
    ? formatter.localDate(String(cell))
    : String(cell);
};
