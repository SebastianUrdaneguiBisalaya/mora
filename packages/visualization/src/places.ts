import {
  type Cell,
  type Chart,
  findCountryCode,
  idSchema,
  type MapShapes,
  toComparable,
} from "@mora/core";

/** Which map draws some places. `auto` lets Flint choose between the world and the US. */
export const MAP_REGIONS = ["auto", "world", "us", "peru"] as const;
export type MapRegion = (typeof MAP_REGIONS)[number];

/** The map of the user a chart draws, or `null` if it uses an included one. */
export const ownMapId = ({
  type,
  options: { region },
}: Pick<Chart, "type" | "options">): string | null =>
  (type === "choropleth" || type === "point-map") &&
  idSchema.safeParse(region).success
    ? String(region)
    : null;

/**
 * Finds the places of a map by code or by name. Two places can have the same
 * name: those are only found with the one they belong to, like `Lima, Peru`.
 */
export const placeFinder = ({
  features,
}: MapShapes): ((place: string) => string | undefined) => {
  const names = new Map<string, string | undefined>();
  const codes = new Map<string, string>();
  const add = (name: string, id: string) =>
    names.set(name, names.has(name) ? undefined : id);
  for (const { id, properties } of features) {
    const { name, code, parent } = properties;
    add(toComparable(name), id);
    if (parent) add(toComparable(`${name}, ${parent}`), id);
    if (code) codes.set(toComparable(code), id);
  }
  return (place) => {
    const text = toComparable(place);
    return codes.get(text) ?? names.get(text);
  };
};

/** ISO 3166-2 codes of Peru's departments, the identifiers in `peru.json`. */
const DEPARTMENTS: Record<string, string> = {
  amazonas: "PE-AMA",
  ancash: "PE-ANC",
  apurimac: "PE-APU",
  arequipa: "PE-ARE",
  ayacucho: "PE-AYA",
  cajamarca: "PE-CAJ",
  callao: "PE-CAL",
  cusco: "PE-CUS",
  huanuco: "PE-HUC",
  huancavelica: "PE-HUV",
  ica: "PE-ICA",
  junin: "PE-JUN",
  "la libertad": "PE-LAL",
  lambayeque: "PE-LAM",
  lima: "PE-LIM",
  loreto: "PE-LOR",
  "madre de dios": "PE-MDD",
  moquegua: "PE-MOQ",
  pasco: "PE-PAS",
  piura: "PE-PIU",
  puno: "PE-PUN",
  "san martin": "PE-SAM",
  tacna: "PE-TAC",
  tumbes: "PE-TUM",
  ucayali: "PE-UCA",
  // Other ways to write them
  cuzco: "PE-CUS",
  "prov. const. del callao": "PE-CAL",
  "provincia constitucional del callao": "PE-CAL",
};
const CODES = new Set(Object.values(DEPARTMENTS));

/** ISO 3166-2 code of a department of Peru, by its name or its code. */
export const findDepartment = (place: string): string | undefined => {
  const code = place.trim().toUpperCase();
  if (CODES.has(code)) return code;
  const name = toComparable(place).replace(
    /^(departamento|region|gobierno regional)( de)? /,
    "",
  );
  return DEPARTMENTS[name];
};

/**
 * Chooses the map for some places and writes each one as that map names it.
 * Flint only reads English names, so countries become ISO codes. A place that
 * is not recognized stays as it is, and Flint warns about it.
 */
export const locate = (
  places: readonly Cell[],
  wanted: MapRegion,
): { region: MapRegion; keyOf: (place: Cell) => Cell } => {
  const names = [
    ...new Set(places.filter((place) => typeof place === "string")),
  ];
  const isMost = (find: (name: string) => string | undefined) =>
    names.filter((name) => find(name) !== undefined).length * 2 > names.length;
  let region = wanted;
  if (wanted === "auto") {
    if (isMost(findDepartment)) region = "peru";
    else if (isMost(findCountryCode)) region = "world";
  }
  const find =
    region === "peru"
      ? findDepartment
      : region === "world"
        ? findCountryCode
        : undefined;
  return {
    region,
    keyOf: (place) =>
      typeof place === "string" ? (find?.(place) ?? place) : place,
  };
};
