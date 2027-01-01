import { describe, expect, test } from "bun:test";

import { createFormatter } from "./format";
import { detectPreferences } from "./preferences";

const base = {
  language: "es",
  numberFormat: "comma-dot",
  timeZone: "America/Lima",
  timeFormat: "24h",
} as const;

/** `Intl` uses special spaces that vary between versions. */
const plain = (text: string) => text.replace(/\s/g, " ");

describe("createFormatter", () => {
  test("separators follow the profile and not the language", () => {
    for (const language of ["en", "es"] as const) {
      const number = (
        numberFormat: "comma-dot" | "dot-comma" | "space-comma",
      ) =>
        plain(
          createFormatter({ ...base, language, numberFormat }).number(-1234.56),
        );
      expect(number("comma-dot")).toBe("-1,234.56");
      expect(number("dot-comma")).toBe("-1.234,56");
      expect(number("space-comma")).toBe("-1 234,56");
    }
  });

  test("sizes use the closest unit", () => {
    const { fileSize } = createFormatter({
      ...base,
      numberFormat: "dot-comma",
    });
    expect(plain(fileSize(118_784))).toBe("119 kB");
    expect(plain(fileSize(4_250_000))).toBe("4,3 MB");
    expect(plain(fileSize(84_000_000))).toBe("84 MB");
    expect(plain(fileSize(1_200_000_000))).toBe("1,2 GB");
  });

  test("dates are shown in the user's time zone", () => {
    const lateInLima = "2026-01-01T04:30:00.000Z";
    const spanish = createFormatter(base);
    expect(spanish.date(lateInLima)).toBe("31 dic 2025");
    expect(spanish.time(lateInLima)).toBe("23:30");
    expect(
      createFormatter({ ...base, timeZone: "Europe/Madrid" }).date(lateInLima),
    ).toBe("1 ene 2026");
  });

  test("recent dates say how long ago, by the user's calendar", () => {
    const now = new Date("2026-01-02T15:00:00.000Z");
    const { relative } = createFormatter(base);
    const at = (value: string) => plain(relative(value, now));
    expect(at("2026-01-02T14:59:30.000Z")).toBe("Ahora");
    expect(at("2026-01-02T14:48:00.000Z")).toBe("Hace 12 min");
    expect(at("2026-01-02T11:30:00.000Z")).toBe("Hace 3 h");
    // Already January 2 in UTC, but still January 1 in Lima.
    expect(at("2026-01-02T03:00:00.000Z")).toBe("Ayer");
    expect(at("2026-01-01T03:00:00.000Z")).toBe("31 dic 2025");
  });

  test("the time format is independent of the language", () => {
    const midnight = "2025-12-31T05:05:00.000Z";
    expect(createFormatter({ ...base, language: "en" }).time(midnight)).toBe(
      "00:05",
    );
    expect(
      plain(createFormatter({ ...base, timeFormat: "12h" }).time(midnight)),
    ).toBe("12:05 a. m.");
  });
});

describe("detectPreferences", () => {
  test("reads the format of each region", () => {
    expect(detectPreferences("es-PE", "America/Lima")).toMatchObject({
      language: "es",
      numberFormat: "comma-dot",
      timeZone: "America/Lima",
    });
    expect(detectPreferences("es-ES")).toMatchObject({
      language: "es",
      numberFormat: "dot-comma",
      timeFormat: "24h",
    });
    expect(detectPreferences("en-US")).toMatchObject({
      language: "en",
      numberFormat: "comma-dot",
      timeFormat: "12h",
    });
    expect(detectPreferences("fr-FR")).toMatchObject({
      language: "en",
      numberFormat: "space-comma",
    });
  });
});
