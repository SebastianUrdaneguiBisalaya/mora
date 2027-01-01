import type { Color, Frame, Note, Size } from "@mora/core";
import type { ChartMark } from "@mora/visualization";

import { element } from "./svg";
import { drawText, type TextLook, wrapText } from "./text";

/** A note in its place. */
export interface PlacedNote {
  id: string;
  /** Room of its text. */
  frame: Frame;
  /** The data it points to. */
  target: Frame;
}

/** Widest a note can be, in units. */
const MAX_WIDTH = 168;
/** Space between the connector and what it joins. */
const GAP = 6;

/**
 * The mark that a note points to, or `undefined` if its data is no longer in
 * the chart. Several marks can stand for the same data, like the background and
 * the bar of a bullet chart: it is the one that says the most, and the one on top.
 */
export const findMark = (
  anchor: Note["anchor"],
  marks: readonly ChartMark[],
): ChartMark | undefined => {
  const wanted = Object.entries(anchor);
  let best: ChartMark | undefined;
  let most = 0;
  for (const mark of marks) {
    const count = Object.keys(mark.values).length;
    if (
      count >= most &&
      wanted.every(
        ([column, cell]) =>
          Object.hasOwn(mark.values, column) && mark.values[column] === cell,
      )
    ) {
      best = mark;
      most = count;
    }
  }
  return best;
};

const keyOf = (values: ChartMark["values"]) =>
  JSON.stringify(
    Object.entries(values).toSorted(([one], [other]) => (one < other ? -1 : 1)),
  );
const namesOf = ({ values }: ChartMark) =>
  Object.fromEntries(
    Object.entries(values).filter(([, cell]) => typeof cell === "string"),
  );

/**
 * Everything a note can point to, without repeating. Only the names and dates
 * identify the data if they are enough, so a note stays when its figure changes.
 */
export const anchorsOf = (
  marks: readonly ChartMark[],
): { anchor: Note["anchor"]; frame: Frame }[] => {
  // The data behind each set of names. With several, they do not tell which.
  const behind = new Map<string, Set<string>>();
  for (const mark of marks) {
    const key = keyOf(namesOf(mark));
    behind.set(key, (behind.get(key) ?? new Set()).add(keyOf(mark.values)));
  }
  const anchors = new Map<string, { anchor: Note["anchor"]; frame: Frame }>();
  for (const mark of marks) {
    const names = namesOf(mark);
    const isEnough =
      Object.keys(names).length > 0 && behind.get(keyOf(names))?.size === 1;
    const anchor = isEnough ? names : mark.values;
    if (Object.keys(anchor).length > 0)
      anchors.set(keyOf(anchor), { anchor, frame: mark.frame });
  }
  return [...anchors.values()];
};

/** Where to put a new note: towards the center of the piece, where there is room. */
export const offsetFor = (
  { x, y, width, height }: Frame,
  size: Size,
  scale: number,
): Note["offset"] => {
  const isRight = x + width / 2 > size.width / 2;
  const isLow = y + height / 2 > size.height / 2;
  const room = Math.min(40, size.width / scale / 8);
  return {
    x: isRight ? -(MAX_WIDTH + room) : room,
    y: isLow ? -room * 1.5 : room,
  };
};

const clamp = (value: number, least: number, most: number) =>
  Math.max(least, Math.min(value, most));

interface Point {
  x: number;
  y: number;
}

/** The point of a frame that is closest to another one. */
const nearest = (frame: Frame, { x, y }: Point): Point => ({
  x: clamp(x, frame.x, frame.x + frame.width),
  y: clamp(y, frame.y, frame.y + frame.height),
});

/** Moves a point towards another one. */
const towards = (from: Point, to: Point, distance: number): Point => {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const amount = length === 0 ? 0 : distance / length;
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
  };
};

const write = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** The line from a text to its data, or `null` if they are too close for one. */
const connectorPath = (
  text: Frame,
  target: Frame,
  kind: "curved" | "straight",
): string | null => {
  const center = {
    x: text.x + text.width / 2,
    y: text.y + text.height / 2,
  };
  const goal = nearest(target, center);
  const closest = nearest(text, goal);
  const isBeside = goal.x < text.x || goal.x > text.x + text.width;
  // A curve leaves from the middle of a side, as if it continued the text.
  const edge =
    kind === "curved" && isBeside ? { x: closest.x, y: center.y } : closest;
  if (Math.hypot(goal.x - edge.x, goal.y - edge.y) < GAP * 3) return null;
  if (kind === "straight")
    return `M${write(towards(edge, goal, GAP))}L${write(towards(goal, edge, GAP))}`;
  if (isBeside) {
    const start = { x: edge.x + Math.sign(goal.x - edge.x) * GAP, y: edge.y };
    const isLevel = Math.abs(goal.y - edge.y) < GAP * 2;
    // It leaves sideways and arrives from above or below.
    const corner = { x: goal.x, y: start.y };
    const end = towards(goal, isLevel ? start : corner, GAP);
    return `M${write(start)}C${write(towards(start, corner, Math.abs(goal.x - start.x) * 0.7))} ${write(towards(corner, end, Math.abs(end.y - corner.y) * 0.4))} ${write(end)}`;
  }
  // Right above or below the text there is no room to turn: it only bends.
  const start = towards(edge, goal, GAP);
  const end = towards(goal, edge, GAP);
  const bend = (end.y - start.y) * 0.25;
  const middle = { x: (start.x + end.x) / 2 + bend, y: (start.y + end.y) / 2 };
  return `M${write(start)}Q${write(middle)} ${write(end)}`;
};

/**
 * Draws the notes of a chart, each one next to its data and inside the piece.
 * Those whose data is no longer there are returned in `missing`.
 */
export const drawNotes = (
  notes: readonly Note[],
  marks: readonly ChartMark[],
  bounds: Size,
  look: { text: TextLook; line: Color; background: Color },
): { svg: string; placed: PlacedNote[]; missing: string[] } => {
  const placed: PlacedNote[] = [];
  const missing: string[] = [];
  const lines: string[] = [];
  const texts: string[] = [];
  const widest = Math.min(MAX_WIDTH, bounds.width - GAP * 2);
  for (const { id, text, anchor, offset, connector } of notes) {
    const target = findMark(anchor, marks)?.frame;
    if (!target) {
      missing.push(id);
      continue;
    }
    const block = wrapText(text, widest, look.text);
    const middle = {
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
    };
    const frame = {
      x: clamp(middle.x + offset.x, GAP, bounds.width - block.width - GAP),
      y: clamp(middle.y + offset.y, GAP, bounds.height - block.height - GAP),
      width: block.width,
      height: block.height,
    };
    placed.push({ id, frame, target });
    texts.push(drawText(block, frame.x, frame.y, look.background));
    const path =
      connector === "none" ? null : connectorPath(frame, target, connector);
    if (path)
      lines.push(
        element("path", {
          d: path,
          fill: "none",
          stroke: look.line,
          "stroke-width": 1.25,
          "stroke-linecap": "round",
        }),
      );
  }
  // No line goes over the text of another note.
  return { svg: [...lines, ...texts].join(""), placed, missing };
};
