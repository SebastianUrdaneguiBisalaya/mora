import { toComparable } from "./text";

/** Codes of `Intl` that are not countries. */
const NOT_COUNTRIES = new Set(["EU", "EZ", "QO", "UN", "XA", "XB", "ZZ"]);

/** Codes no longer in use. `Intl` gives them the name of the one that replaced them. */
const OLD_CODES = new Set(
  "BU CS DD DY FX HV NH QU RH SU TP UK VD YD YU ZR".split(" "),
);

/** What people write and `Intl` does not know. */
const ALIASES = {
  "ee. uu.": "US",
  eeuu: "US",
  usa: "US",
  uk: "GB",
  "costa de marfil": "CI",
  "ivory coast": "CI",
  birmania: "MM",
  myanmar: "MM",
  holanda: "NL",
  "republica checa": "CZ",
  "czech republic": "CZ",
  turkey: "TR",
};

const LETTERS = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");

/** Countries by code and by name, in the languages of the app. Built on first use. */
let countries: { codes: Set<string>; names: Map<string, string> } | undefined;

const getCountries = () => {
  if (countries) return countries;
  const displays = ["es", "en"].map(
    (language) =>
      new Intl.DisplayNames(language, { type: "region", fallback: "none" }),
  );
  const codes = new Set<string>();
  const names = new Map<string, string>(Object.entries(ALIASES));
  for (const code of LETTERS.flatMap((a) => LETTERS.map((b) => a + b))) {
    if (NOT_COUNTRIES.has(code)) continue;
    for (const display of displays) {
      const name = display.of(code);
      if (name === undefined) continue;
      codes.add(code);
      if (!OLD_CODES.has(code)) names.set(toComparable(name), code);
    }
  }
  countries = { codes, names };
  return countries;
};

/** Whether a text is an ISO 3166-1 code of two letters, in upper case. */
export const isCountryCode = (text: string): boolean =>
  getCountries().codes.has(text);

/** ISO code of a country by its name in English or Spanish, without minding case or accents. */
export const findCountryCode = (name: string): string | undefined =>
  getCountries().names.get(toComparable(name));
