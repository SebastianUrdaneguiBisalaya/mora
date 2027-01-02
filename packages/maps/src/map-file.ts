import { feature } from "topojson-client";
import { z } from "zod";

/** Why a file is not a map that can be used. */
export type MapFileProblem =
  /** It is not JSON, or not GeoJSON or TopoJSON. */
  | "not-a-map"
  /** It only has points or lines. */
  | "no-areas"
  /** Its coordinates are not longitudes and latitudes. */
  | "projected"
  | "too-many-places"
  /** The property chosen has no names. */
  | "no-names";

/** The file is not a map that Mora can use. */
export class MapFileError extends Error {
  override name = "MapFileError";

  constructor(readonly problem: MapFileProblem) {
    super(`The map cannot be used: ${problem}`);
  }
}

const propertiesSchema = z.record(z.string(), z.unknown());

const areaSchema = z.object({
  properties: propertiesSchema.nullish().transform((value) => value ?? {}),
  geometry: z.object({
    type: z.enum(["Polygon", "MultiPolygon"]),
    // Checked point by point when the shapes are prepared: there are millions.
    coordinates: z.array(z.unknown()),
  }),
});
/** A place as it comes in the file. */
export type Area = z.infer<typeof areaSchema>;

const collectionSchema = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(z.unknown()),
  crs: z
    .object({ properties: z.object({ name: z.string() }).partial() })
    .partial()
    .nullish(),
});

const topologySchema = z.looseObject({
  type: z.literal("Topology"),
  arcs: z.array(z.array(z.array(z.number()).min(2))),
  transform: z
    .object({
      scale: z.tuple([z.number(), z.number()]),
      translate: z.tuple([z.number(), z.number()]),
    })
    .optional(),
  objects: z.record(z.string(), z.looseObject({ type: z.string() })),
});

/** Names of the systems that use degrees. */
const IN_DEGREES = /CRS84|4326|4269|4258/i;

const sizeOf = (layer: Record<string, unknown>) =>
  Array.isArray(layer.geometries) ? layer.geometries.length : 1;

/** The layer with more places: a file can also have the outline of the country. */
const fromTopology = (content: unknown): unknown => {
  const parsed = topologySchema.safeParse(content);
  if (!parsed.success) throw new MapFileError("not-a-map");
  const layer = Object.values(parsed.data.objects).toSorted(
    (a, b) => sizeOf(b) - sizeOf(a),
  )[0];
  if (!layer) throw new MapFileError("no-areas");
  try {
    // Checked above as far as the library needs; the result is checked again.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const [topology, object] = [parsed.data, layer] as unknown as Parameters<
      typeof feature
    >;
    const result = feature(topology, object);
    return result.type === "FeatureCollection"
      ? result
      : { type: "FeatureCollection", features: [result] };
  } catch {
    // An arc that does not exist.
    throw new MapFileError("not-a-map");
  }
};

const typeSchema = z.looseObject({ type: z.string() });

/** The places of a GeoJSON or TopoJSON file. Points and lines are left out. */
export const readAreas = (text: string): Area[] => {
  let content: unknown;
  try {
    content = JSON.parse(text.replace(/^\ufeff/, ""));
  } catch {
    throw new MapFileError("not-a-map");
  }
  const type = typeSchema.safeParse(content).data?.type;
  if (type === "Topology") content = fromTopology(content);
  else if (type === "Feature")
    content = { type: "FeatureCollection", features: [content] };
  const collection = collectionSchema.safeParse(content);
  if (!collection.success) throw new MapFileError("not-a-map");
  const system = collection.data.crs?.properties?.name;
  if (system && !IN_DEGREES.test(system)) throw new MapFileError("projected");
  const areas = collection.data.features.flatMap((item) => {
    const area = areaSchema.safeParse(item);
    return area.success ? [area.data] : [];
  });
  if (areas.length === 0) throw new MapFileError("no-areas");
  return areas;
};

/** A property as text, or `null` if it does not name anything. */
export const textOf = (value: unknown): string | null => {
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
};

/** A property that could name the places. */
export interface NameProperty {
  name: string;
  samples: string[];
  /** How many places it tells apart. */
  distinct: number;
}

const LIKELY = /^(shapename|name|nombre|nom|nome|name_?\d|nomb.*|.*name.*)$/i;
/** Share of the places that must have a value. */
const ENOUGH = 0.9;
const SAMPLES = 3;

/** The properties that could name the places, from most to least likely. */
export const nameProperties = (areas: readonly Area[]): NameProperty[] => {
  const values = new Map<string, string[]>();
  for (const { properties } of areas)
    for (const [name, value] of Object.entries(properties)) {
      const text = textOf(value);
      if (text === null) continue;
      const known = values.get(name);
      if (known) known.push(text);
      else values.set(name, [text]);
    }
  const scoreOf = ({ name, distinct, samples }: NameProperty) =>
    (LIKELY.test(name) ? 2 : 0) +
    distinct / areas.length +
    (samples.every((sample) => Number.isNaN(Number(sample))) ? 1 : 0);
  return [...values]
    .filter(([, texts]) => texts.length >= areas.length * ENOUGH)
    .map(([name, texts]) => {
      const distinct = new Set(texts);
      return {
        name,
        samples: [...distinct].slice(0, SAMPLES),
        distinct: distinct.size,
      };
    })
    .toSorted((a, b) => scoreOf(b) - scoreOf(a));
};
