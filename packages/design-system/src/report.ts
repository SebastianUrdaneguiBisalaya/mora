import type {
  ChartContent,
  CompositionContent,
  Format,
  Frame,
  Id,
  PieceElement,
  Size,
  ThemeTokens,
} from "@mora/core";
import { loadTypefaces } from "@mora/visualization";

import { layoutOf } from "./formats";
import { textLook, type TextRole } from "./looks";
import { wrapText } from "./text";

/** What an A4 report says. Empty texts and lists take no room. */
export interface ReportContent {
  brand: { name: string; logo: { imageId: Id; size: Size } | null } | null;
  /** Goes at the top right, like the name of the document. */
  label: string;
  title: string;
  introduction: string;
  /** The first one takes the whole width, and the rest go in pairs. */
  charts: readonly ChartContent[];
  /** Goes after the charts, next to the last one if there is room. */
  closing: { title: string; text: string } | null;
  source: string;
}

/** A report that is arranged. */
export interface ArrangedReport {
  content: CompositionContent;
  /** With `false`, its charts go over the foot or out of the page. */
  fits: boolean;
}

/** In units, like everything here. */
const MARGIN = { x: 52, top: 48, bottom: 36 };
const GAP = 24;
const COLUMN_GAP = 28;
const LOGO_HEIGHT = 22;
const LOGO_MAX_WIDTH = 96;
/** The first chart is this much taller than the others. */
const FIRST = 1.35;
/** With more charts than fit, they go out of the page, and the user moves them. */
const LEAST_HEIGHT = 90;

/**
 * Arranges an A4 report: what it says, one thing under the other, and its
 * charts in the room that is left. The result is a composition like any other,
 * so the user can then move and change each part.
 */
export const arrangeReport = async (
  { brand, label, title, introduction, charts, closing, source }: ReportContent,
  tokens: ThemeTokens,
): Promise<ArrangedReport> => {
  await loadTypefaces([tokens.titleFont, tokens.textFont]);
  const { size, scale } = layoutOf({ kind: "a4" });
  const page = { width: size.width / scale, height: size.height / scale };
  const width = page.width - MARGIN.x * 2;
  const elements: PieceElement[] = [];

  const place = ({ x, y, width: w, height: h }: Frame) => ({
    id: crypto.randomUUID(),
    frame: { x: x * scale, y: y * scale, width: w * scale, height: h * scale },
  });
  const measure = (text: string, role: TextRole, room: number) =>
    wrapText(text, room, textLook(role, tokens));
  /** Adds a text and returns its height. */
  const write = (
    text: string,
    role: TextRole,
    at: { x: number; y: number; width: number },
  ): number => {
    const { height } = measure(text, role, at.width);
    if (height > 0)
      elements.push({ ...place({ ...at, height }), kind: "text", text, role });
    return height;
  };
  /** Writes against the right margin and returns what it takes. */
  const writeAtRight = (text: string, y: number) => {
    const block = measure(text, "caption", width / 2);
    // A bit more, so that rounding never sends its last word to another line.
    const room = block.width + 1;
    write(text, "caption", {
      x: page.width - MARGIN.x - room,
      y,
      width: room,
    });
    return { width: block.width, height: block.height };
  };

  let y = MARGIN.top;
  const atRight = writeAtRight(label, y + 3);
  let header = atRight.height;
  if (brand) {
    let x = MARGIN.x;
    if (brand.logo) {
      const { imageId, size: logo } = brand.logo;
      const ratio = Math.min(
        LOGO_HEIGHT / logo.height,
        LOGO_MAX_WIDTH / logo.width,
      );
      const frame = {
        x,
        y,
        width: logo.width * ratio,
        height: logo.height * ratio,
      };
      elements.push({
        ...place(frame),
        kind: "image",
        imageId,
        alternativeText: brand.name,
      });
      x += frame.width + 8;
      header = Math.max(header, frame.height);
    }
    const room = page.width - MARGIN.x - atRight.width - COLUMN_GAP - x;
    header = Math.max(
      header,
      write(brand.name, "subtitle", { x, y: y + 2, width: room }) + 2,
    );
  }
  if (header > 0) y += header + GAP;
  for (const [text, role] of [
    [title, "title"],
    [introduction, "body"],
  ] as const) {
    const height = write(text, role, { x: MARGIN.x, y, width });
    if (height > 0) y += height + GAP;
  }

  const number = measure("1", "caption", width);
  const footer = Math.max(
    measure(source, "caption", width * 0.8).height,
    number.height,
  );
  const footerTop = page.height - MARGIN.bottom - footer;

  // Each row has one part or two, side by side.
  type Part = ChartContent | NonNullable<ReportContent["closing"]>;
  const [first, ...others] = charts;
  const rest: Part[] = closing ? [...others, closing] : others;
  const rows: Part[][] = first ? [[first]] : [];
  for (let index = 0; index < rest.length; index += 2)
    rows.push(rest.slice(index, index + 2));

  const half = (width - COLUMN_GAP) / 2;
  const widthIn = (row: Part[]) => (row.length > 1 ? half : width);
  const closingHeight = (part: Part, room: number) =>
    "chart" in part
      ? 0
      : measure(part.title, "subtitle", room).height +
        8 +
        measure(part.text, "body", room).height;
  /** Rows without charts only take what their text needs. */
  const needed = rows.map((row) =>
    Math.max(0, ...row.map((part) => closingHeight(part, widthIn(row)))),
  );
  const weights = rows.map((row, index) =>
    row.some((part) => "chart" in part) ? (index === 0 ? FIRST : 1) : 0,
  );
  const fixed = needed.reduce(
    (sum, height, index) => sum + (weights[index] ? 0 : height),
    0,
  );
  const shared =
    (footerTop - y - rows.length * GAP - fixed) /
    Math.max(
      1,
      weights.reduce<number>((sum, weight) => sum + weight, 0),
    );
  for (const [index, row] of rows.entries()) {
    const weight = weights[index] ?? 0;
    const height = Math.max(
      needed[index] ?? 0,
      weight && Math.max(LEAST_HEIGHT, shared * weight),
    );
    const room = widthIn(row);
    for (const [column, part] of row.entries()) {
      const at = { x: MARGIN.x + column * (half + COLUMN_GAP), y, width: room };
      if ("chart" in part)
        elements.push({
          ...part,
          ...place({ ...at, height }),
          // The page has its own.
          source: "",
          showLogo: false,
        });
      else {
        const heading = write(part.title, "subtitle", at);
        write(part.text, "body", { ...at, y: y + heading + 8 });
      }
    }
    y += height + GAP;
  }

  // Half a unit, for what is lost when adding decimals.
  const fits = y - GAP <= footerTop + 0.5;
  write(source, "caption", { x: MARGIN.x, y: footerTop, width: width * 0.8 });
  writeAtRight("1", footerTop);
  return { content: { kind: "composition", elements }, fits };
};

type TextElement = Extract<PieceElement, { kind: "text" }>;

/** A text with the height that it needs for its width, in a format. */
export const fitText = async (
  item: TextElement,
  format: Format,
  tokens: ThemeTokens,
): Promise<TextElement> => {
  await loadTypefaces([tokens.titleFont, tokens.textFont]);
  const { scale } = layoutOf(format);
  const look = textLook(item.role, tokens);
  const { height } = wrapText(item.text, item.frame.width / scale, look);
  return height > 0
    ? { ...item, frame: { ...item.frame, height: height * scale } }
    : item;
};
