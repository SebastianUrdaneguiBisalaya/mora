import type {
  Chart,
  ChartContent,
  Id,
  Piece,
  PieceElement,
  ThemeTokens,
} from "@mora/core";
import { fitText, layoutOf } from "@mora/design-system";

import type { ChartRequest } from "./charts";
import { AgentError } from "./errors";
import type { ElementChange } from "./inputs";

/** Builds a chart from what it was, after checking its table. */
export type ChangeChart = (
  chart: Chart,
  request: ChartRequest & { datasetId?: Id | undefined },
) => Promise<Chart>;

/** The changes of an agent to the texts and the data of a chart. */
export const changeChartContent = async <T extends ChartContent>(
  content: T,
  {
    title = content.title,
    subtitle = content.subtitle,
    source = content.source,
    ...request
  }: Partial<Pick<ChartContent, "title" | "subtitle" | "source">> &
    Parameters<ChangeChart>[1],
  changeChart: ChangeChart,
): Promise<T> => ({
  ...content,
  title,
  subtitle,
  source,
  chart: Object.values(request).some((value) => value !== undefined)
    ? await changeChart(content.chart, request)
    : content.chart,
});

/** What can be changed in each kind of element, besides its frame. */
const FIELDS = {
  text: ["text", "role"],
  image: ["alternativeText"],
  shape: [],
  chart: [
    "title",
    "subtitle",
    "source",
    "datasetId",
    "type",
    "encodings",
    "options",
  ],
} as const satisfies Record<
  PieceElement["kind"],
  readonly (keyof ElementChange)[]
>;

/** Pixels that rounding can add to a frame. */
const ROUNDING = 1;

const changeOne = async (
  item: PieceElement,
  { elementId, frame, ...change }: ElementChange,
  format: Piece["format"],
  tokens: ThemeTokens,
  changeChart: ChangeChart,
): Promise<PieceElement> => {
  const allowed: readonly string[] = FIELDS[item.kind];
  const given = Object.entries(change).flatMap(([name, value]) =>
    value === undefined ? [] : [name],
  );
  const wrong = given.filter((name) => !allowed.includes(name));
  if (wrong.length > 0)
    throw new AgentError(
      `The element ${elementId} is of kind "${item.kind}" and does not have: ${wrong.join(", ")}. It can change: ${["frame", ...allowed].join(", ")}.`,
    );
  if (given.length === 0 && !frame)
    throw new AgentError(`Say what to change of the element ${elementId}.`);

  const moved = { ...item, frame: { ...item.frame, ...frame } };
  let changed: PieceElement = moved;
  if (moved.kind === "text") {
    const { text = moved.text, role = moved.role } = change;
    changed = { ...moved, text, role };
    if (frame?.height === undefined)
      changed = await fitText(changed, format, tokens);
  } else if (moved.kind === "image") {
    const { alternativeText = moved.alternativeText } = change;
    changed = { ...moved, alternativeText };
  } else if (moved.kind === "chart")
    changed = await changeChartContent(moved, change, changeChart);

  const { size } = layoutOf(format);
  const { x, y, width, height } = changed.frame;
  if (
    x < -ROUNDING ||
    y < -ROUNDING ||
    x + width > size.width + ROUNDING ||
    y + height > size.height + ROUNDING
  )
    throw new AgentError(
      `The element ${elementId} would go out of the page, which has ${size.width} x ${size.height} pixels. It would be at ${JSON.stringify(roundFrame(changed))}.`,
    );
  return changed;
};

/** The frame of an element without the decimals of the layout. */
export const roundFrame = ({ frame }: Pick<PieceElement, "frame">) => ({
  x: Math.round(frame.x),
  y: Math.round(frame.y),
  width: Math.round(frame.width),
  height: Math.round(frame.height),
});

/** The elements that an agent changes, already changed. If one is wrong, none is. */
export const changeElements = (
  elements: readonly PieceElement[],
  changes: readonly ElementChange[],
  format: Piece["format"],
  tokens: ThemeTokens,
  changeChart: ChangeChart,
): Promise<PieceElement[]> =>
  Promise.all(
    changes.map((change) =>
      changeOne(
        findElement(elements, change.elementId),
        change,
        format,
        tokens,
        changeChart,
      ),
    ),
  );

/** An element of a composition, or an error that tells the agent where to look. */
export const findElement = (
  elements: readonly PieceElement[],
  id: Id,
): PieceElement => {
  const item = elements.find((one) => one.id === id);
  if (!item)
    throw new AgentError(
      `The piece has no element ${id}. Use get_piece to see the ones it has.`,
    );
  return item;
};

/** Puts the changed elements in their place. One that the user deleted stays deleted. */
export const replaceElements =
  (changed: readonly PieceElement[]) =>
  (current: Piece["content"]): Piece["content"] =>
    current.kind === "composition"
      ? {
          ...current,
          elements: current.elements.map(
            (item) => changed.find(({ id }) => id === item.id) ?? item,
          ),
        }
      : current;

/** An element as agents read it. */
export const describeElement = (item: PieceElement) => {
  const base = { elementId: item.id, kind: item.kind, frame: roundFrame(item) };
  switch (item.kind) {
    case "text":
      return { ...base, text: item.text, role: item.role };
    case "image":
      return { ...base, alternativeText: item.alternativeText };
    case "shape":
      return { ...base, shape: item.shape };
    default: {
      const { title, subtitle, source, chart } = item;
      return { ...base, title, subtitle, source, chart };
    }
  }
};
