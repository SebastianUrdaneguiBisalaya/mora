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
}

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

  return {
    number,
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
