import { expect, test } from "bun:test";

import { anchorsOf, findMark, offsetFor } from "./notes";

const frame = { x: 10, y: 10, width: 4, height: 4 };

test("a note points to names, and to figures only if they are needed", () => {
  const marks = [
    { values: { Canal: "Web", "sum(Ventas)": 5 }, frame },
    // The same data, drawn twice.
    { values: { Canal: "Web", "sum(Ventas)": 5 }, frame },
    { values: { Canal: "Tienda", "sum(Ventas)": 3 }, frame },
  ];
  expect(anchorsOf(marks).map(({ anchor }) => anchor)).toEqual([
    { Canal: "Web" },
    { Canal: "Tienda" },
  ]);
  const points = [1, 2].map((x) => ({
    values: { Canal: "Web", Precio: x },
    frame,
  }));
  const anchors = anchorsOf(points);
  expect(anchors.map(({ anchor }) => anchor)).toEqual(
    points.map(({ values }) => values),
  );
  for (const [index, { anchor }] of anchors.entries())
    expect(findMark(anchor, points)).toBe(points[index]);
});

test("a new note goes towards the center", () => {
  const size = { width: 1600, height: 900 };
  expect(offsetFor(frame, size, 2).x).toBeGreaterThan(0);
  const corner = { ...frame, x: 1500, y: 800 };
  expect(offsetFor(corner, size, 2).x).toBeLessThan(0);
  expect(offsetFor(corner, size, 2).y).toBeLessThan(0);
});
