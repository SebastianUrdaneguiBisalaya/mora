import type { Cell, Column, Frame } from "@mora/core";

/**
 * Where a chart draws some data. `frame` is the room its mark takes, and it has
 * no size when the mark is a point of a line.
 */
export interface ChartMark {
  /** The cells it stands for, as they are in the data, by the name of their column. */
  values: Readonly<Record<string, Cell>>;
  frame: Frame;
}

/** A drawn column, to find its cells from what a library has in a mark. */
export interface FieldReader {
  /** Name of the column in the library. */
  key: string;
  column: string;
  type: Column["type"];
  /** What the chart calls it. */
  title: string;
  /** The cells, by how Vega may have them. */
  cells: ReadonlyMap<string, Cell>;
}

/** Prepares a column. `drawn` are its `cells` as they were given to Flint. */
export const fieldReader = (
  key: string,
  column: Column,
  cells: readonly Cell[],
  drawn: readonly Cell[],
  title: string,
): FieldReader => {
  const found = new Map<string, Cell>();
  const add = (name: string, cell: Cell) => {
    if (!found.has(name)) found.set(name, cell);
  };
  for (const [index, value] of drawn.entries()) {
    const cell = cells[index] ?? null;
    add(String(value), cell);
    // Vega turns dates into milliseconds.
    if (column.type === "date" && value !== null)
      add(String(Date.parse(String(value))), cell);
  }
  const { name, type } = column;
  return { key, column: name, type, title, cells: found };
};

/** Names that Flint gives to the same data in some of its charts. */
const ALIASES = { calendarDate: "__flintCalendarDate" };

/** What Vega draws: marks with items, and groups whose items have more marks. */
interface SceneMark {
  marktype: string;
  role: string;
  items: readonly Item[];
}
interface Item {
  x?: number;
  y?: number;
  bounds: { x1: number; y1: number; x2: number; y2: number };
  datum?: unknown;
  /** Only in groups. */
  items?: readonly SceneMark[];
  /** `false` where a line has a gap. */
  defined?: boolean;
  startAngle?: number;
  endAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isMark = (value: unknown): value is SceneMark =>
  isObject(value) &&
  typeof value.marktype === "string" &&
  typeof value.role === "string" &&
  Array.isArray(value.items);

const point = (x: number, y: number) => ({ x, y, width: 0, height: 0 });

/** Room of an item inside its group, or `null` if it has no place. */
const frameOf = (marktype: string, item: Item) => {
  const { x = 0, y = 0, bounds } = item;
  switch (marktype) {
    case "line":
    case "trail":
    case "area":
    case "symbol":
      return item.defined === false ? null : point(x, y);
    case "arc": {
      // Its bounds are those of a square, which can have its center outside.
      const angle = ((item.startAngle ?? 0) + (item.endAngle ?? 0)) / 2;
      const radius = ((item.innerRadius ?? 0) + (item.outerRadius ?? 0)) / 2;
      return point(x + radius * Math.sin(angle), y - radius * Math.cos(angle));
    }
    case "shape":
      return bounds.x2 < bounds.x1
        ? null
        : point((bounds.x1 + bounds.x2) / 2, (bounds.y1 + bounds.y2) / 2);
    case "rect":
    case "rule":
      return {
        x: bounds.x1,
        y: bounds.y1,
        width: bounds.x2 - bounds.x1,
        height: bounds.y2 - bounds.y1,
      };
    default:
      // Texts go next to the mark they name.
      return null;
  }
};

const valuesOf = (
  datum: unknown,
  readers: readonly FieldReader[],
): ChartMark["values"] => {
  if (!isObject(datum)) return {};
  return Object.fromEntries(
    readers.flatMap(({ key, column, cells }) => {
      const value =
        datum[key] ??
        (datum.type === "Feature" ? datum.id : datum[ALIASES.calendarDate]);
      const name = value instanceof Date ? value.getTime() : value;
      if (
        typeof name !== "string" &&
        typeof name !== "number" &&
        typeof name !== "boolean"
      )
        return [];
      const cell = cells.get(String(name));
      return cell === undefined ? [] : [[column, cell]];
    }),
  );
};

/** The parts around the plot, which are not data. */
const AROUND = /axis|legend|title|header|footer/;

const collect = (
  mark: SceneMark,
  readers: readonly FieldReader[],
  from: { x: number; y: number },
): ChartMark[] => {
  if (AROUND.test(mark.role)) return [];
  return mark.items.flatMap((item) => {
    if (mark.marktype === "group") {
      const corner = { x: from.x + (item.x ?? 0), y: from.y + (item.y ?? 0) };
      return (item.items ?? []).flatMap((inner) =>
        collect(inner, readers, corner),
      );
    }
    const frame = frameOf(mark.marktype, item);
    if (!frame) return [];
    const values = valuesOf(item.datum, readers);
    if (Object.keys(values).length === 0) return [];
    return [
      {
        values,
        frame: { ...frame, x: frame.x + from.x, y: frame.y + from.y },
      },
    ];
  });
};

/**
 * The marks of a drawing that stand for cells of the data, in the order they
 * are drawn. `origin` is where the drawing starts inside its SVG.
 */
export const marksOf = (
  /** What `view.scenegraph()` returns. Vega's types do not say what it has. */
  scenegraph: unknown,
  readers: readonly FieldReader[],
  origin: { x: number; y: number },
): ChartMark[] => {
  const root = isObject(scenegraph) ? scenegraph.root : undefined;
  return isMark(root) ? collect(root, readers, origin) : [];
};
