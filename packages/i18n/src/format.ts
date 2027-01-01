import type { NumberFormat, UtcDate } from "@mora/core";

import type { Preferences } from "./preferences";

const separators: Record<NumberFormat, { group: string; decimal: string }> = {
  "comma-dot": { group: ",", decimal: "." },
  "dot-comma": { group: ".", decimal: "," },
  // A non-breaking space, so a figure never splits in two lines.
  "space-comma": { group: "\u00a0", decimal: "," },
};

const kilobyte = { name: "kilobyte", size: 1e3 };
const sizeUnits = [
  { name: "gigabyte", size: 1e9 },
  { name: "megabyte", size: 1e6 },
  kilobyte,
];

/** Shows values the way the user chose. */
export interface Formatter {
  number: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** `84 MB`. In powers of 1000, like the Finder. */
  fileSize: (bytes: number) => string;
  /** `31 Dec 2025`, in the order of the language. */
  date: (value: UtcDate) => string;
  /** `18:30` or `6:30 PM`. */
  time: (value: UtcDate) => string;
  dateTime: (value: UtcDate) => string;
  /** How long ago: `12 min ago`, `Yesterday`, and the date when it is older. */
  relative: (value: UtcDate, now?: Date) => string;
  /** The same, to go inside a sentence: `yesterday`. */
  relativeInline: (value: UtcDate, now?: Date) => string;
  /** `today` or `yesterday`. `null` when it is older. */
  nearDay: (value: UtcDate, now?: Date) => string | null;
  /**
   * A date of the user's data, which already is in their time zone. With a
   * `unit`, only that part: `Dec 2025` or `2025`.
   */
  localDate: (value: string, unit?: "month" | "year" | null) => string;
  /** Reads a number as `number` writes it. `null` if it is not one. */
  parseNumber: (text: string) => number | null;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The only way to show numbers, dates and times. Separators come from the
 * profile and not from the language: Spanish is written with both formats.
 */
export const createFormatter = ({
  language,
  numberFormat,
  timeZone,
  timeFormat,
}: Omit<Preferences, "appearance">): Formatter => {
  const separator = separators[numberFormat];
  const hourCycle = timeFormat === "24h" ? "h23" : "h12";
  const date = new Intl.DateTimeFormat(language, {
    timeZone,
    dateStyle: "medium",
  });
  const time = new Intl.DateTimeFormat(language, {
    timeZone,
    timeStyle: "short",
    hourCycle,
  });
  const dateTime = new Intl.DateTimeFormat(language, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle,
  });

  // Creating one is slow, and a table shows hundreds of numbers at once.
  const numberFormats = new Map<string, Intl.NumberFormat>();
  const numberFormatOf = (options?: Intl.NumberFormatOptions) => {
    const key = JSON.stringify(options ?? {});
    const format =
      numberFormats.get(key) ??
      new Intl.NumberFormat(language, { useGrouping: true, ...options });
    numberFormats.set(key, format);
    return format;
  };
  const number: Formatter["number"] = (value, options) =>
    numberFormatOf(options)
      .formatToParts(value)
      .map((part) =>
        part.type === "group" || part.type === "decimal"
          ? separator[part.type]
          : part.value,
      )
      .join("");

  const ago = new Intl.RelativeTimeFormat(language, {
    numeric: "auto",
    style: "short",
  });
  const calendarDay = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    dateStyle: "short",
  });
  const dayMonth = new Intl.DateTimeFormat(language, {
    timeZone,
    day: "numeric",
    month: "short",
  });

  const daysAgo = (then: Date, now: Date) =>
    (Date.parse(calendarDay.format(now)) -
      Date.parse(calendarDay.format(then))) /
    DAY;

  // In UTC, so what is written is what is shown.
  const local = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { timeZone: "UTC", ...options });
  const localFormats = {
    day: local({ dateStyle: "medium" }),
    instant: local({ dateStyle: "medium", timeStyle: "short", hourCycle }),
    month: local({ month: "short", year: "numeric" }),
    year: local({ year: "numeric" }),
  };

  const relative = (then: Date, now: Date) => {
    const days = daysAgo(then, now);
    const elapsed = now.getTime() - then.getTime();
    if (elapsed < MINUTE) return ago.format(0, "second");
    if (elapsed < HOUR)
      return ago.format(-Math.floor(elapsed / MINUTE), "minute");
    if (days === 0) return ago.format(-Math.floor(elapsed / HOUR), "hour");
    if (days === 1) return ago.format(-1, "day");
    const sameYear =
      calendarDay.format(then).slice(0, 4) ===
      calendarDay.format(now).slice(0, 4);
    return (sameYear ? dayMonth : date).format(then);
  };

  return {
    number,
    relative: (value, now = new Date()) => {
      const text = relative(new Date(value), now);
      return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
    },
    relativeInline: (value, now = new Date()) => relative(new Date(value), now),
    nearDay: (value, now = new Date()) => {
      const days = daysAgo(new Date(value), now);
      return days === 0 || days === 1 ? ago.format(-days, "day") : null;
    },
    localDate: (value, unit) => {
      const at = new Date(value.includes("T") ? `${value}Z` : value);
      // Data comes from files: it is better to show it than to fail.
      if (Number.isNaN(at.getTime())) return value;
      return localFormats[
        unit ?? (value.includes("T") ? "instant" : "day")
      ].format(at);
    },
    parseNumber: (text) => {
      const plain = text
        .replace(/\s/g, "")
        .replaceAll(separator.group, "")
        .replace(separator.decimal, ".");
      return /^-?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : null;
    },
    fileSize: (bytes) => {
      const unit = sizeUnits.find(({ size }) => bytes >= size) ?? kilobyte;
      return number(bytes / unit.size, {
        style: "unit",
        unit: unit.name,
        maximumFractionDigits: bytes < 10 * unit.size ? 1 : 0,
      });
    },
    date: (value) => date.format(new Date(value)),
    time: (value) => time.format(new Date(value)),
    dateTime: (value) => dateTime.format(new Date(value)),
  };
};
