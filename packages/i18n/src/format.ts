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

  const number: Formatter["number"] = (value, options) =>
    new Intl.NumberFormat(language, { useGrouping: true, ...options })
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

  const relative = (then: Date, now: Date) => {
    const [thatDay, today] = [
      calendarDay.format(then),
      calendarDay.format(now),
    ];
    const elapsed = now.getTime() - then.getTime();
    if (elapsed < MINUTE) return ago.format(0, "second");
    if (elapsed < HOUR)
      return ago.format(-Math.floor(elapsed / MINUTE), "minute");
    if (thatDay === today)
      return ago.format(-Math.floor(elapsed / HOUR), "hour");
    if (Date.parse(today) - Date.parse(thatDay) === DAY)
      return ago.format(-1, "day");
    const sameYear = thatDay.slice(0, 4) === today.slice(0, 4);
    return (sameYear ? dayMonth : date).format(then);
  };

  return {
    number,
    relative: (value, now = new Date()) => {
      const text = relative(new Date(value), now);
      return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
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
