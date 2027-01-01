import type { ChartChannel, Frame, Size } from "@mora/core";

import type { EChartsContext } from "./echarts-options";
import { columnNameOf } from "./encodings";
import type { ChartMark } from "./marks";

/**
 * What ECharts knows of a chart that it drew. Its types keep it private and its
 * version is exact, so the tests notice if it changes.
 */
interface Drawn {
  getModel: () => { getSeries: () => Series[] };
}
interface Series {
  get: (name: string) => unknown;
  getData: () => List;
}
interface List {
  count: () => number;
  getName: (index: number) => string;
  getItemGraphicEl: (index: number) => Shape | undefined;
  tree?: { root: TreeNode };
  graph?: { edgeData: List; eachEdge: (visit: (edge: Edge) => void) => void };
}
interface TreeNode {
  name: string;
  dataIndex: number;
  children: TreeNode[];
  getLayout: () => Partial<Size> | undefined;
}
interface Edge {
  dataIndex: number;
  node1: { id: string };
  node2: { id: string };
}
interface Shape {
  shape?: {
    points?: readonly (readonly [number, number])[];
    cx?: number;
    cy?: number;
    r0?: number;
    r?: number;
    startAngle?: number;
    endAngle?: number;
  };
  getBoundingRect: () => Frame;
  getComputedTransform: () => ArrayLike<number> | null;
}

const isDrawn = (chart: object): chart is Drawn =>
  "getModel" in chart && typeof chart.getModel === "function";

const seriesOf = (chart: object): Series[] =>
  isDrawn(chart) ? chart.getModel().getSeries() : [];

/** Every part of a tree with the names that lead to it, without its root. */
const partsOf = (
  root: TreeNode,
  path: readonly string[] = [],
): { node: TreeNode; path: readonly string[] }[] =>
  root.children.flatMap((node) => {
    const own = [...path, node.name];
    return [{ node, path: own }, ...partsOf(node, own)];
  });

/** The size that each part of a treemap got, by its path. */
export const treemapRooms = (chart: object): Map<string, Size> => {
  const root = seriesOf(chart)[0]?.getData().tree?.root;
  return new Map(
    (root ? partsOf(root) : []).map(({ node, path }) => {
      const { width = 0, height = 0 } = node.getLayout() ?? {};
      return [path.join("\n"), { width, height }];
    }),
  );
};

const point = (x: number, y: number): Frame => ({ x, y, width: 0, height: 0 });

const frameOf = (shape: Shape): Frame => {
  const { cx, cy, r0, r, startAngle, endAngle } = shape.shape ?? {};
  const [a = 1, , , d = 1, left = 0, top = 0] = Array.from(
    shape.getComputedTransform() ?? [],
  );
  if (
    cx !== undefined &&
    cy !== undefined &&
    r0 !== undefined &&
    r !== undefined &&
    startAngle !== undefined &&
    endAngle !== undefined
  ) {
    const angle = (startAngle + endAngle) / 2;
    const middle = (r0 + r) / 2;
    return point(
      left + cx + middle * Math.cos(angle),
      top + cy + middle * Math.sin(angle),
    );
  }
  const { x, y, width, height } = shape.getBoundingRect();
  return {
    x: left + x * a,
    y: top + y * d,
    width: width * a,
    height: height * d,
  };
};

const placed = (data: List, index: number) => {
  const shape = data.getItemGraphicEl(index);
  return shape && frameOf(shape);
};

const each = (data: List) =>
  Array.from({ length: data.count() }, (_, index) => index);

/** Where each part of a chart of ECharts is, as `marksOf` does with Vega. */
export const echartsMarks = (
  drawing: object,
  { chart, readers }: EChartsContext,
): ChartMark[] => {
  const cellIn = (
    channel: ChartChannel,
    name: string | undefined,
  ): [string, ChartMark["values"][string]][] => {
    const encoding = chart.encodings[channel];
    const reader = readers.find(
      ({ column }) => encoding && column === columnNameOf(encoding),
    );
    const cell = name === undefined ? undefined : reader?.cells.get(name);
    return reader && cell !== undefined ? [[reader.column, cell]] : [];
  };
  const mark = (
    frame: Frame | undefined,
    ...cells: ReturnType<typeof cellIn>[]
  ): ChartMark[] => {
    const values = Object.fromEntries(cells.flat());
    return frame && Object.keys(values).length > 0 ? [{ values, frame }] : [];
  };

  return seriesOf(drawing).flatMap((series): ChartMark[] => {
    const data = series.getData();
    switch (chart.type) {
      case "treemap":
      case "sunburst":
      case "tree": {
        const levels = (["color", "group", "detail"] as const).filter(
          (channel) => chart.encodings[channel],
        );
        const root =
          // A tree also draws where all its branches start.
          chart.type === "tree" ? data.tree?.root.children[0] : data.tree?.root;
        return (root ? partsOf(root) : []).flatMap(({ node, path }) =>
          mark(
            placed(data, node.dataIndex),
            ...levels.map((channel, level) => cellIn(channel, path[level])),
          ),
        );
      }
      case "sankey":
      case "network": {
        const marks = each(data).flatMap((index) => {
          const name = data.getName(index);
          const frame = placed(data, index);
          // The same place can be where something starts and where it ends.
          return (["x", "y"] as const).flatMap((channel) =>
            mark(frame, cellIn(channel, name)),
          );
        });
        data.graph?.eachEdge(({ dataIndex, node1, node2 }) => {
          const frame = data.graph && placed(data.graph.edgeData, dataIndex);
          const middle =
            frame &&
            point(frame.x + frame.width / 2, frame.y + frame.height / 2);
          marks.push(
            ...mark(middle, cellIn("x", node1.id), cellIn("y", node2.id)),
          );
        });
        return marks;
      }
      case "parallel-coordinates": {
        const name = series.get("name");
        return each(data).flatMap((index) => {
          const end = data.getItemGraphicEl(index)?.shape?.points?.at(-1);
          return mark(
            end && point(end[0], end[1]),
            cellIn("color", typeof name === "string" ? name : undefined),
          );
        });
      }
      case "gauge": {
        const center = series.get("center");
        const [x, y]: unknown[] = Array.isArray(center) ? center : [];
        return typeof x === "number" && typeof y === "number"
          ? mark(
              point(x, y),
              cellIn("metric", data.getName(0).replaceAll("\n", " ")),
            )
          : [];
      }
      default:
        return each(data).flatMap((index) =>
          mark(placed(data, index), cellIn("y", data.getName(index))),
        );
    }
  });
};
