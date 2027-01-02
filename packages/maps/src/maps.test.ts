import { describe, expect, test } from "bun:test";

import {
  MapFileError,
  nameProperties,
  readAreas,
  readCatalog,
  readDownload,
  textOf,
  toShapes,
} from "./index";

type Ring = [number, number][];

const square = (x: number, y: number, size = 1): Ring => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
const area = (properties: Record<string, unknown>, ...rings: Ring[]) => ({
  type: "Feature",
  properties,
  geometry: { type: "Polygon", coordinates: rings },
});
const fileOf = (...features: unknown[]) =>
  JSON.stringify({ type: "FeatureCollection", features });
const byName = {
  name: (properties: Record<string, unknown>) => textOf(properties.name),
};
const shapesOf = (...features: unknown[]) =>
  toShapes(readAreas(fileOf(...features)), byName);

const problemOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    if (error instanceof MapFileError) return error.problem;
    throw error;
  }
  return null;
};

describe("map files", () => {
  test("a TopoJSON file uses its layer with more places", () => {
    const topology = {
      type: "Topology",
      arcs: [square(0, 0), square(2, 0), square(0, 0, 3)],
      objects: {
        country: { type: "Polygon", arcs: [[2]], properties: { name: "All" } },
        regions: {
          type: "GeometryCollection",
          geometries: [
            { type: "Polygon", arcs: [[0]], properties: { name: "A" } },
            { type: "Polygon", arcs: [[1]], properties: { name: "B" } },
          ],
        },
      },
    };
    const areas = readAreas(JSON.stringify(topology));
    expect(areas.map(({ properties }) => properties.name)).toEqual(["A", "B"]);
    const broken = { ...topology, arcs: [] };
    expect(problemOf(() => readAreas(JSON.stringify(broken)))).toBe(
      "not-a-map",
    );
  });

  test("what is not a map is rejected, and says why", () => {
    const point = {
      type: "Feature",
      properties: {},
      geometry: { type: "Point", coordinates: [0, 0] },
    };
    expect(problemOf(() => readAreas("name,value"))).toBe("not-a-map");
    expect(problemOf(() => readAreas('{"a": 1}'))).toBe("not-a-map");
    expect(problemOf(() => readAreas(fileOf(point)))).toBe("no-areas");
    const meters = area({ name: "A" }, square(500_000, 8_600_000, 1000));
    expect(problemOf(() => shapesOf(meters))).toBe("projected");
    const broken = {
      type: "Feature",
      properties: { name: "A" },
      geometry: { type: "Polygon", coordinates: [[[0, "1"]]] },
    };
    expect(problemOf(() => shapesOf(broken))).toBe("not-a-map");
    expect(problemOf(() => shapesOf(area({}, square(0, 0))))).toBe("no-names");
  });

  test("the property with the names comes first", () => {
    const places = ["Lima", "Cusco", "Puno"].map((NOMBDEP, index) =>
      area(
        { id: index, country: "Peru", NOMBDEP, note: null },
        square(index, 0),
      ),
    );
    const properties = nameProperties(readAreas(fileOf(...places)));
    expect(properties[0]).toEqual({
      name: "NOMBDEP",
      samples: ["Lima", "Cusco", "Puno"],
      distinct: 3,
    });
    expect(properties.map(({ name }) => name)).not.toContain("note");
  });
});

describe("shapes", () => {
  const clockwise = square(0, 0).toReversed();

  test("borders go in the order that D3 needs, whatever the file has", () => {
    for (const ring of [square(0, 0), clockwise])
      expect(
        shapesOf(area({ name: "A" }, ring)).features[0]?.geometry.coordinates,
      ).toEqual([[clockwise]]);
  });

  test("neighbors still share their border, and tiny places remain", () => {
    const border: Ring = [
      [10.00012, 0],
      [10.00049, 5.00013],
      [10.00051, 10],
    ];
    const west: Ring = [[0, 0], ...border, [0, 10], [0, 0]];
    const east: Ring = [[20, 0], ...border, [20, 10], [20, 0]];
    const { features } = shapesOf(
      area({ name: "West" }, west),
      area({ name: "East" }, east),
      area({ name: "Islet" }, square(5, 20, 0.0005)),
    );
    const [one, other, islet] = features.map(({ geometry }) =>
      geometry.coordinates.flat(2).map(String),
    );
    expect(one?.filter((point) => other?.includes(point)).length).toBe(3);
    expect(islet?.length).toBe(5);
  });

  test("a map that crosses the 180th meridian has a center", () => {
    const fiji = shapesOf(
      area({ name: "West" }, square(177, -18)),
      area({ name: "East" }, square(-180, -18)),
    );
    // It is found by whole degrees.
    expect(Math.abs((fiji.center ?? 0) - 179)).toBeLessThan(1);
    expect(shapesOf(area({ name: "A" }, square(0, 0))).center).toBeNull();
  });
});

describe("geoBoundaries", () => {
  const entry = {
    boundaryISO: "PER",
    boundaryName: "Peru",
    boundaryType: "ADM2",
    boundaryCanonical: "Provinces",
    boundarySource: "IGN",
    boundaryLicense: "Creative Commons Attribution 4.0 (CC BY 4.0)",
    admUnitCount: "196",
    simplifiedGeometryGeoJSON: "https://www.geoboundaries.org/data/a.geojson",
  };
  const withLicense = (boundaryLicense: string) => ({
    ...entry,
    boundaryLicense,
  });

  test("only maps that ask for nothing but credit are offered", () => {
    const catalog = readCatalog(
      JSON.stringify([
        entry,
        withLicense("Creative Commons Attribution-ShareAlike 3.0 Unported"),
        withLicense("Other - Direct Permission"),
        { boundaryISO: "XXX" },
      ]),
    );
    expect(catalog).toEqual([
      {
        country: "PER",
        countryName: "Peru",
        level: 2,
        kind: "Provinces",
        placeCount: 196,
        credit: "IGN, geoBoundaries (CC BY 4.0)",
        url: entry.simplifiedGeometryGeoJSON,
      },
    ]);
  });

  test("each place keeps its code and the larger one it belongs to", () => {
    const text = fileOf(
      area(
        { shapeName: "Abancay", shapeISO: "", ADM1_NAME: "Apurímac" },
        square(0, 0),
      ),
    );
    expect(readDownload(text, 2).features[0]?.properties).toEqual({
      name: "Abancay",
      code: null,
      parent: "Apurímac",
    });
  });
});
