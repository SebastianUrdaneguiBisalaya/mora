import { toComparable } from "@mora/core";
import type { ImportedTable } from "@mora/ipc";

/** Headers that say it. `departamento` is not here: it can be one of a company. */
const PLACE_NAMES = new Set([
  "pais",
  "region",
  "provincia",
  "distrito",
  "ciudad",
  "comuna",
  "municipio",
  "country",
  "province",
  "district",
  "city",
  "county",
]);

/** Codes of `Intl` that are not countries. */
const NOT_COUNTRIES = new Set(["EU", "EZ", "QO", "UN", "XA", "XB", "ZZ"]);

/** Most values must be countries, because lists also have rows like "Other". */
const ENOUGH = 0.8;

const LETTERS = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");

/** Countries by code and by name, in the languages of the app. Built on first use. */
let countries: { codes: Set<string>; names: Set<string> } | undefined;

const getCountries = () => {
  if (countries) return countries;
  const displays = ["es", "en"].map(
    (language) =>
      new Intl.DisplayNames(language, { type: "region", fallback: "none" }),
  );
  const codes = new Set<string>();
  const names = new Set(["ee. uu.", "eeuu", "usa", "uk"]);
  for (const code of LETTERS.flatMap((a) => LETTERS.map((b) => a + b))) {
    if (NOT_COUNTRIES.has(code)) continue;
    for (const display of displays) {
      const name = display.of(code);
      if (name === undefined) continue;
      codes.add(code);
      names.add(toComparable(name));
    }
  }
  countries = { codes, names };
  return countries;
};

/** Whether a text column has places, by its header or because its values are countries. */
export const isPlace = ({
  name,
  type,
  samples,
}: ImportedTable["columns"][number]): boolean => {
  if (type !== "text" || samples.length === 0) return false;
  if (PLACE_NAMES.has(toComparable(name))) return true;
  const { codes, names } = getCountries();
  // Two codes could be a yes and a no: SI and NO are Slovenia and Norway.
  if (samples.length > 2 && samples.every((sample) => codes.has(sample)))
    return true;
  const found = samples.filter((sample) => names.has(toComparable(sample)));
  return found.length / samples.length >= ENOUGH;
};
