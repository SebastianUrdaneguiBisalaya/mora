import { z } from "zod";

import type { MapShapes } from "@mora/core";

import { readAreas, textOf } from "./map-file";
import { toShapes } from "./shapes";

/**
 * The licenses of geoBoundaries that only ask for credit, with a short name.
 * Those that also apply to what is made with the map, like CC BY-SA, and those
 * that are not clear are left out: they would reach the charts of the user.
 */
const LICENSES: [RegExp, string][] = [
  [/share-?alike|non-?commercial|no-?deriv/i, ""],
  [/^(creative commons )?attribution 4\.0|attribution 4\.0/i, "CC BY 4.0"],
  [/attribution 3\.0 intergovernmental/i, "CC BY 3.0 IGO"],
  [/attribution 3\.0/i, "CC BY 3.0"],
  [/attribution 2\.5 india/i, "CC BY 2.5 IN"],
  [/attribution 2\.5/i, "CC BY 2.5"],
  [/^CC0/i, "CC0"],
  [/^public domain$/i, "Public domain"],
  [/PDDL/, "PDDL"],
  [/open data commons attribution/i, "ODC-BY"],
  // It asks for credit in what is made with the data, and nothing else.
  [/open database license/i, "ODbL"],
  [/etalab/i, "Etalab 2.0"],
  [/open government licence v/i, "OGL"],
  [/open government canada/i, "OGL Canada"],
  [/data license germany - attribution/i, "dl-de/by-2-0"],
  [/korea open government license type 1/i, "KOGL 1"],
  [/singapore open data/i, "Singapore ODL"],
  [/swisstopo/i, "swisstopo"],
  [/^national institute of statistics \(INE\)/i, "INE"],
  [/^MIT$/, "MIT"],
];

const shortLicense = (license: string) =>
  LICENSES.find(([pattern]) => pattern.test(license))?.[1] ?? "";

const entrySchema = z.object({
  boundaryISO: z.string().length(3),
  boundaryName: z.string().min(1),
  boundaryType: z.string().regex(/^ADM[0-5]$/),
  boundaryCanonical: z.string(),
  boundarySource: z.string(),
  boundaryLicense: z.string(),
  admUnitCount: z.coerce.number().int().positive(),
  simplifiedGeometryGeoJSON: z.url(),
});

/** A map that can be downloaded. */
export interface CatalogMap {
  /** ISO 3166-1 code of three letters. */
  country: string;
  /** In English. */
  countryName: string;
  level: number;
  /** What its places are called, in English. `null` if it is not known. */
  kind: string | null;
  placeCount: number;
  credit: string;
  url: string;
}

const UNKNOWN_KINDS = new Set(["", "unknown", "gbopen", "n/a", "none"]);

/** The maps of geoBoundaries that can be used in any chart. */
export const readCatalog = (text: string): CatalogMap[] =>
  z
    .array(z.unknown())
    .parse(JSON.parse(text))
    .flatMap((item): CatalogMap[] => {
      // One wrong entry must not hide the rest.
      const entry = entrySchema.safeParse(item).data;
      const license = entry && shortLicense(entry.boundaryLicense);
      if (!entry || !license) return [];
      const kind = entry.boundaryCanonical.trim();
      const source = entry.boundarySource.trim().replaceAll(/\s+/g, " ");
      return [
        {
          country: entry.boundaryISO,
          countryName: entry.boundaryName,
          level: Number(entry.boundaryType.slice(3)),
          kind: UNKNOWN_KINDS.has(kind.toLowerCase())
            ? null
            : kind.charAt(0).toUpperCase() + kind.slice(1),
          placeCount: entry.admUnitCount,
          credit: `${source ? `${source}, ` : ""}geoBoundaries (${license})`,
          url: entry.simplifiedGeometryGeoJSON,
        },
      ];
    });

/** The shapes of a map of geoBoundaries. */
export const readDownload = (text: string, level: number): MapShapes =>
  toShapes(readAreas(text), {
    name: (properties) =>
      textOf(properties.shapeName) ?? textOf(properties.Name),
    code: (properties) => textOf(properties.shapeISO),
    // The division just above. A country is in every one, so it tells nothing.
    parent: (properties) =>
      level > 1 ? textOf(properties[`ADM${level - 1}_NAME`]) : null,
  });
