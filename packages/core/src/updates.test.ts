import { describe, expect, test } from "bun:test";

import { releaseNotes } from "./updates";

describe("releaseNotes", () => {
  const notes =
    "## English\r\n\r\n- Maps\r\n* Faster\r\n\r\n## Español\n- Mapas";

  test("returns the list of the language", () => {
    expect(releaseNotes(notes, "en")).toEqual(["Maps", "Faster"]);
    expect(releaseNotes(notes, "es")).toEqual(["Mapas"]);
  });

  test("returns every item when the language is missing", () => {
    expect(releaseNotes("# 1.2.0\n- Maps\nText", "es")).toEqual(["Maps"]);
    expect(releaseNotes("", "es")).toEqual([]);
  });
});
