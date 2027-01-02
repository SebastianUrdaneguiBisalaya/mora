import { geoArea } from "d3-geo";

import type { MapShapes } from "@mora/core";

import { type Area, MapFileError } from "./map-file";

type Point = [number, number];
type Shape = MapShapes["features"][number]["geometry"]["coordinates"];

/** With more, a chart takes too long to draw: see `benchmarks/maps`. Brazil has 5,570 municipalities. */
export const MAX_PLACES = 10_000;

/**
 * Points across the longest side of a map. Each border is moved to the nearest
 * one, so neighbors still match, and a chart of 1,000 pixels does not show it.
 */
const RESOLUTION = 8000;

const readRing = (ring: unknown): Point[] => {
  if (!Array.isArray(ring)) throw new MapFileError("not-a-map");
  return ring.map((point: unknown): Point => {
    if (!Array.isArray(point)) throw new MapFileError("not-a-map");
    const [x, y]: unknown[] = point;
    if (
      typeof x !== "number" ||
      typeof y !== "number" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      throw new MapFileError("not-a-map");
    // Some files go a little beyond because of rounding.
    if (Math.abs(x) > 180.01 || Math.abs(y) > 90.01)
      throw new MapFileError("projected");
    return [Math.max(-180, Math.min(180, x)), Math.max(-90, Math.min(90, y))];
  });
};

const readPolygons = ({ geometry }: Area): Shape => {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map((rings) => {
    if (!Array.isArray(rings)) throw new MapFileError("not-a-map");
    return rings.map(readRing);
  });
};

/** Zero if the ring has nothing inside. */
const areaOf = (ring: readonly Point[]) => {
  let area = 0;
  let previous = ring.at(-1);
  for (const point of ring) {
    if (previous) area += (point[0] - previous[0]) * (point[1] + previous[1]);
    previous = point;
  }
  return area;
};

/** The longitudes a map takes: how wide it is, and its center if it crosses the 180th meridian. */
const spanOf = (shapes: readonly Shape[]) => {
  const taken = Array.from({ length: 360 }, () => false);
  for (const point of shapes.flat(3))
    taken[Math.min(359, Math.floor(point[0] + 180))] = true;
  // The widest empty stretch is what the map leaves out.
  let widest = { start: 0, length: 0 };
  let length = 0;
  for (let index = 0; index < 720; index += 1) {
    length = taken[index % 360] ? 0 : length + 1;
    if (length > widest.length && length <= 360)
      widest = { start: index - length + 1, length };
  }
  const start = (widest.start + widest.length) % 360;
  const width = 360 - widest.length;
  // Without a clear empty stretch, it is a map of the world.
  const isSplit = start + width > 360 && widest.length > 20;
  return { width, center: isSplit ? ((start + width / 2) % 360) - 180 : null };
};

/** 1, 2 or 5 by a power of ten, so the numbers that are stored are short. */
const roundStep = (size: number) => {
  const power = 10 ** Math.floor(Math.log10(size));
  const digit = [5, 2, 1].find((candidate) => candidate * power <= size) ?? 1;
  return digit * power;
};

const snap = (ring: readonly Point[], step: number): Point[] => {
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
  const write = (value: number) =>
    Number((Math.round(value / step) * step).toFixed(decimals));
  const snapped: Point[] = [];
  let last: Point | undefined;
  for (const [x, y] of ring) {
    const point: Point = [write(x), write(y)];
    if (last && point[0] === last[0] && point[1] === last[1]) continue;
    snapped.push(point);
    last = point;
  }
  return snapped;
};

/** D3 reads a ring as what is at its right. The other way, it is the rest of the planet. */
const isInverted = (ring: Point[]) =>
  // Measured as D3 does: on a plane, a tiny ring can seem to go the other way.
  geoArea({ type: "Polygon", coordinates: [ring] }) > 2 * Math.PI;

const wind = (ring: Point[], isHole: boolean) =>
  isInverted(ring) === isHole ? ring : ring.toReversed();

const isVisible = (ring: Point[]) => ring.length > 3 && areaOf(ring) !== 0;

const simplify = (shape: Shape, step: number): Shape =>
  shape.flatMap((rings) => {
    const [outline, ...holes] = rings.map((ring) => snap(ring, step));
    if (!outline || !isVisible(outline)) return [];
    return [
      [
        wind(outline, false),
        ...holes.filter(isVisible).map((ring) => wind(ring, true)),
      ],
    ];
  });

/** About one meter. */
const FINEST = 0.00001;

/** How to read each place of a file. */
export interface PlaceReader {
  name: (properties: Area["properties"]) => string | null;
  code?: (properties: Area["properties"]) => string | null;
  parent?: (properties: Area["properties"]) => string | null;
}

/**
 * The shapes of a map, without the detail that a chart cannot show and with
 * the borders in the order that D3 needs. Parts of the same place are joined.
 */
export const toShapes = (
  areas: readonly Area[],
  { name, code, parent }: PlaceReader,
): MapShapes => {
  if (areas.length > MAX_PLACES) throw new MapFileError("too-many-places");
  const named = areas.flatMap((area) => {
    const text = name(area.properties);
    return text === null ? [] : [{ area, name: text }];
  });
  if (named.length === 0) throw new MapFileError("no-names");

  const shapes = named.map(({ area }) => readPolygons(area));
  const { width, center } = spanOf(shapes);
  let south = 90;
  let north = -90;
  for (const [, y] of shapes.flat(3)) {
    south = Math.min(south, y);
    north = Math.max(north, y);
  }
  const step = Math.max(
    FINEST,
    roundStep(Math.max(width, north - south, FINEST * RESOLUTION) / RESOLUTION),
  );

  const features = named.flatMap(
    ({ area, name: text }, index): MapShapes["features"] => {
      const shape = shapes[index] ?? [];
      const simple = simplify(shape, step);
      // A tiny place keeps its shape, or it would disappear from the map.
      const coordinates = simple.length > 0 ? simple : simplify(shape, FINEST);
      if (coordinates.length === 0) return [];
      return [
        {
          type: "Feature",
          id: String(index + 1),
          properties: {
            name: text,
            code: code?.(area.properties) ?? null,
            parent: parent?.(area.properties) ?? null,
          },
          geometry: { type: "MultiPolygon", coordinates },
        },
      ];
    },
  );
  if (features.length === 0) throw new MapFileError("no-areas");
  return { type: "FeatureCollection", center, features };
};
