/**
 * Writes the boundaries of Peru's departments from Natural Earth, which is in
 * the public domain. Run it with `make peru-boundaries`.
 */
import { z } from "zod";

const SOURCE =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces.geojson";
const TARGET = `${import.meta.dir}/../packages/visualization/src/boundaries/peru.json`;

const pointSchema = z.tuple([z.number(), z.number()]);
type Point = z.infer<typeof pointSchema>;
const polygonSchema = z.array(z.array(pointSchema));

const featureSchema = z.object({
  properties: z.object({
    adm0_a3: z.string(),
    iso_3166_2: z.string(),
    name: z.string().nullable(),
  }),
  geometry: z.discriminatedUnion("type", [
    z.object({ type: z.literal("Polygon"), coordinates: polygonSchema }),
    z.object({
      type: z.literal("MultiPolygon"),
      coordinates: z.array(polygonSchema),
    }),
  ]),
});
type Feature = z.infer<typeof featureSchema>;
const sourceSchema = z.object({ features: z.array(featureSchema) });

/** About 100 meters: invisible in a chart. Neighbors round to the same points. */
const round = ([longitude, latitude]: Point): Point => [
  Math.round(longitude * 1000) / 1000,
  Math.round(latitude * 1000) / 1000,
];
const same = (a: Point | undefined, b: Point | undefined) =>
  a?.[0] === b?.[0] && a?.[1] === b?.[1];

const ringsOf = ({ geometry }: Feature): Point[][] => {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map((rings) => {
    const [outer, ...holes] = rings;
    if (!outer || holes.length > 0)
      throw new Error("Expected polygons without holes");
    const points = outer.map(round);
    return points.filter((point, index) => !same(point, points[index - 1]));
  });
};

/** Identifies an edge, with its direction. */
const edge = (from: Point, to: Point) => JSON.stringify([from, to]);

/**
 * Joins rings by removing the edges two of them share. Natural Earth draws the
 * province of Lima apart from its department.
 */
const join = (rings: Point[][]): Point[][] => {
  const edges = new Map<string, [Point, Point]>();
  for (const ring of rings)
    for (const [index, to] of ring.entries()) {
      const from = ring[index - 1];
      if (!from) continue;
      if (!edges.delete(edge(to, from))) edges.set(edge(from, to), [from, to]);
    }
  const joined: Point[][] = [];
  while (edges.size > 0) {
    const ring: Point[] = [];
    let next = edges.entries().next().value;
    while (next) {
      const [key, [from, to]] = next;
      edges.delete(key);
      if (ring.length === 0) ring.push(from);
      ring.push(to);
      next = same(ring[0], to)
        ? undefined
        : [...edges].find(([, [start]]) => same(start, to));
    }
    if (!same(ring[0], ring.at(-1))) throw new Error("A ring does not close");
    joined.push(ring);
  }
  return joined;
};

/** D3 fills the other side of the planet unless rings go clockwise. */
const clockwise = (ring: Point[]): Point[] => {
  let area = 0;
  for (const [index, [x, y]] of ring.entries()) {
    const previous = ring[index - 1];
    if (previous) area += (x - previous[0]) * (y + previous[1]);
  }
  return area > 0 ? ring : ring.toReversed();
};

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`Natural Earth answered ${response.status}`);
const { features } = sourceSchema.parse(await response.json());

const departments = new Map<string, { name: string; rings: Point[][] }>();
for (const feature of features) {
  const { adm0_a3, iso_3166_2, name } = feature.properties;
  if (adm0_a3 !== "PER") continue;
  const department = departments.get(iso_3166_2);
  departments.set(iso_3166_2, {
    name: department?.name ?? name ?? iso_3166_2,
    rings: [...(department?.rings ?? []), ...ringsOf(feature)],
  });
}
if (departments.size !== 25)
  throw new Error(`Expected 25 departments, found ${departments.size}`);

await Bun.write(
  TARGET,
  `${JSON.stringify({
    type: "FeatureCollection",
    features: [...departments]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([id, { name, rings }]) => ({
        type: "Feature",
        id,
        properties: { name },
        geometry: {
          type: "MultiPolygon",
          coordinates: join(rings).map((ring) => [clockwise(ring)]),
        },
      })),
  })}\n`,
);
