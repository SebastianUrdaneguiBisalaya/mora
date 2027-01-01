import type { Size } from "@mora/core";

type Point = readonly [number, number];

/** Farthest a border can move, in pixels. Even at 3x it is under half a pixel. */
const TOLERANCE = 0.15;

/** Room around the drawing, in pixels, because its groups are moved inside it. */
const MARGIN = 120;

/** Squared distance from a point to a segment. */
const distance = ([x, y]: Point, [ax, ay]: Point, [bx, by]: Point) => {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const along =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length));
  return (x - ax - along * dx) ** 2 + (y - ay - along * dy) ** 2;
};

/** Douglas-Peucker, without recursion because a coast has thousands of points. */
const simplifyLine = (points: readonly Point[]): Point[] => {
  const kept = new Set([0, points.length - 1]);
  const pending: [number, number][] = [[0, points.length - 1]];
  for (let range = pending.pop(); range; range = pending.pop()) {
    const [from, to] = range;
    const start = points[from];
    const end = points[to];
    if (!start || !end) continue;
    let farthest = 0;
    let most = TOLERANCE ** 2;
    for (let index = from + 1; index < to; index += 1) {
      const point = points[index];
      const far = point ? distance(point, start, end) : 0;
      if (far > most) {
        farthest = index;
        most = far;
      }
    }
    if (farthest > 0) {
      kept.add(farthest);
      pending.push([from, farthest], [farthest, to]);
    }
  }
  return points.filter((_, index) => kept.has(index));
};

const write = (value: number) => String(Math.round(value * 10) / 10);

/** Where a segment crosses a line of the box. `axis` is 0 for `x` and 1 for `y`. */
const crossing = (a: Point, b: Point, axis: 0 | 1, limit: number): Point => {
  const along = (limit - a[axis]) / (b[axis] - a[axis]);
  return axis === 0
    ? [limit, a[1] + along * (b[1] - a[1])]
    : [a[0] + along * (b[0] - a[0]), limit];
};

/** Cuts a closed shape by each side of a box: Sutherland-Hodgman. */
const clip = (
  points: readonly Point[],
  width: number,
  height: number,
): readonly Point[] => {
  const sides = [
    { axis: 0, limit: -MARGIN, sign: 1 },
    { axis: 0, limit: width + MARGIN, sign: -1 },
    { axis: 1, limit: -MARGIN, sign: 1 },
    { axis: 1, limit: height + MARGIN, sign: -1 },
  ] as const;
  let shape = points;
  for (const { axis, limit, sign } of sides) {
    const isInside = (point: Point) => (point[axis] - limit) * sign >= 0;
    const cut: Point[] = [];
    for (const [index, point] of shape.entries()) {
      const before = shape.at(index - 1) ?? point;
      if (isInside(point) !== isInside(before))
        cut.push(crossing(before, point, axis, limit));
      if (isInside(point)) cut.push(point);
    }
    shape = cut;
  }
  return shape;
};

/** `M1,2L3,4Z` with fewer points, or as it was if it has anything but lines. */
const simplifyPath = (path: string, width: number, height: number) => {
  if (/[^MLZ\d.,e-]/.test(path)) return path;
  return path
    .split("M")
    .slice(1)
    .map((part) => {
      const isClosed = part.endsWith("Z");
      const points = part
        .replace("Z", "")
        .split("L")
        .map((pair): Point => {
          const [x = 0, y = 0] = pair.split(",").map(Number);
          return [x, y];
        });
      // Maps that show one region also draw the rest of the world outside.
      const visible = isClosed ? clip(points, width, height) : points;
      const line = simplifyLine(visible)
        .map(([x, y]) => `${write(x)},${write(y)}`)
        .filter((pair, index, all) => pair !== all[index - 1]);
      // What became a single point, or a shape without an inside.
      if (line.length < (isClosed ? 3 : 2)) return "";
      return `M${line.join("L")}${isClosed ? "Z" : ""}`;
    })
    .join("");
};

/**
 * Takes out of a map the detail that cannot be seen. A map has the same borders
 * at any size, so a small one would weigh over a megabyte.
 */
export const simplifyMap = (svg: string, { width, height }: Size): string =>
  svg
    .replace(
      / d="([^"]*)"/g,
      (_, path: string) => ` d="${simplifyPath(path, width, height)}"`,
    )
    // A place without data has nothing to read aloud.
    .replace(/ aria-label="[^"]*: null[^"]*"/g, ' aria-hidden="true"');
