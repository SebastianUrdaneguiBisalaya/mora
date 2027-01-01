import { findCountryCode, isCountryCode, toComparable } from "@mora/core";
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

/** Most values must be countries, because lists also have rows like "Other". */
const ENOUGH = 0.8;

/** Whether a text column has places, by its header or because its values are countries. */
export const isPlace = ({
  name,
  type,
  samples,
}: ImportedTable["columns"][number]): boolean => {
  if (type !== "text" || samples.length === 0) return false;
  if (PLACE_NAMES.has(toComparable(name))) return true;
  // Two codes could be a yes and a no: SI and NO are Slovenia and Norway.
  if (samples.length > 2 && samples.every(isCountryCode)) return true;
  const found = samples.filter(
    (sample) => findCountryCode(sample) !== undefined,
  );
  return found.length / samples.length >= ENOUGH;
};
