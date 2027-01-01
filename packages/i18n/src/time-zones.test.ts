import { describe, expect, test } from "bun:test";

import { listTimeZones } from "./time-zones";

const winter = new Date("2026-01-15T12:00:00.000Z");
const label = (id: string, language: "en" | "es" = "es", current = id) =>
  listTimeZones(language, current, winter).find((zone) => zone.id === id)
    ?.label;

describe("listTimeZones", () => {
  test("names the city, the country in the user's language and the offset", () => {
    expect(label("America/Lima")).toBe("Lima, Perú (UTC−5)");
    expect(label("America/Lima", "en")).toBe("Lima, Peru (UTC−5)");
    expect(label("America/New_York")).toBe("New York, Estados Unidos (UTC−5)");
    expect(label("Africa/Abidjan", "en")).toStartWith("Abidjan, ");
    expect(label("UTC")).toBe("UTC");
  });

  test("always includes the current one", () => {
    for (const current of ["America/Buenos_Aires", "Asia/Calcutta"])
      expect(label(current)).toBeString();
  });
});
