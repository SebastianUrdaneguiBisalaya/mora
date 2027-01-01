import { type ChartTheme, withStyle } from "@mora/chart-themes";
import type { Chart, ChartContent, Frame, Size } from "@mora/core";
import {
  type ChartData,
  ChartError,
  type ChartMark,
  type ChartPreferences,
  type ChartProblem,
  type ChartWarning,
  renderChart,
} from "@mora/visualization";

import { secondaryColor } from "./looks";
import { drawNotes, type PlacedNote } from "./notes";
import { element, embed } from "./svg";
import { drawText, type TextLook, wrapText } from "./text";

/** An image ready to draw. */
export interface PieceImage {
  /** With its bytes inside, as `data:image/png;base64,...`. */
  url: string;
  size: Size;
}

/** Who signs the pieces. */
export interface PieceBrand {
  name: string;
  logo: PieceImage | null;
}

/** What is needed to draw the charts of a piece, apart from the piece. */
export interface ChartContext {
  /** From `resolveTheme`. */
  theme: ChartTheme;
  preferences: ChartPreferences;
  brand: PieceBrand | null;
  /** The data of a chart: the result of its steps and then of `chartSteps`. */
  dataOf: (chart: Chart) => ChartData | Promise<ChartData>;
}

/** A chart drawn with the text around it. */
export interface ChartBlock {
  svg: string;
  /** Room of the chart itself. */
  plot: Frame;
  /** Where its data is, to anchor a note to it. */
  marks: ChartMark[];
  /** Preserve dates and percentages for offline tooltips. */
  columns: ChartData["columns"];
  notes: PlacedNote[];
  /** Notes that are not drawn because their data is no longer in the chart. */
  missingNotes: string[];
  warnings: ChartWarning[];
  /** Why the chart is not drawn. Its texts are. */
  problems: readonly ChartProblem[];
}

/** Sizes of a block, in units. */
export interface BlockLook {
  padding: number;
  titleSize: number;
  subtitleSize: number;
  /** Between the chart and the texts above and below. */
  gap: number;
}

/** A chart that is the whole piece. */
export const wholePiece = (titleSize: number): BlockLook => ({
  padding: 30,
  titleSize,
  subtitleSize: 13.5,
  gap: 17,
});

/** A chart among the text of a report. */
export const insideReport: BlockLook = {
  padding: 0,
  titleSize: 13,
  subtitleSize: 11.5,
  gap: 9,
};

const TITLE_GAP = 8;
const SOURCE_SIZE = 11.5;
const LOGO_HEIGHT = 20;
/** A logo with a long word in it does not take the place of the source. */
const LOGO_MAX_WIDTH = 96;
const LOGO_GAP = 7;
/** Part of the block that is always left for the chart. */
const LEAST_PLOT = 0.45;
/** Each time the texts take too much, they shrink this much. */
const SHRINK = 0.92;
const SMALLEST = 0.5;

const drawBrand = (
  { name, logo }: PieceBrand,
  look: TextLook,
  shrink: number,
  room: number,
) => {
  const scale =
    logo &&
    Math.min(LOGO_HEIGHT / logo.size.height, LOGO_MAX_WIDTH / logo.size.width) *
      shrink;
  const image = {
    width: logo && scale ? logo.size.width * scale : 0,
    height: logo && scale ? logo.size.height * scale : 0,
  };
  const indent = logo ? image.width + LOGO_GAP * shrink : 0;
  const text = wrapText(name, room - indent, look);
  const height = Math.max(image.height, text.height);
  return {
    width: indent + text.width,
    height,
    draw: (x: number, y: number) =>
      (logo
        ? element("image", {
            x,
            y: y + (height - image.height) / 2,
            ...image,
            href: logo.url,
          })
        : "") + drawText(text, x + indent, y + (height - text.height) / 2),
  };
};

/**
 * Draws a chart with its title, subtitle, notes, source and brand in a room of
 * the size given, in units. Long texts take more lines; if they leave too
 * little for the chart, they all get smaller.
 */
export const drawChartBlock = async (
  content: ChartContent,
  size: Size,
  look: BlockLook,
  context: ChartContext,
  /** Tells apart the identifiers of each chart in a piece. */
  prefix: string,
): Promise<ChartBlock> => {
  const theme = withStyle(context.theme, content.style);
  const { tokens } = theme;
  const muted = secondaryColor(tokens);
  const inner = Math.max(size.width - look.padding * 2, 1);
  const brand = content.showLogo ? context.brand : null;

  const measure = (shrink: number) => {
    const small = { size: SOURCE_SIZE * shrink, line: 1.3 };
    const title = wrapText(content.title, inner, {
      font: tokens.titleFont,
      size: look.titleSize * shrink,
      line: 1.2,
      weight: 600,
      color: tokens.textColor,
      spacing: -0.01,
      balanced: true,
    });
    const subtitle = wrapText(content.subtitle, inner, {
      font: tokens.textFont,
      size: look.subtitleSize * shrink,
      line: 1.4,
      weight: 400,
      color: muted,
    });
    const signature =
      brand &&
      drawBrand(
        brand,
        {
          ...small,
          font: tokens.textFont,
          weight: 600,
          color: tokens.textColor,
        },
        shrink,
        inner / 2,
      );
    const source = wrapText(
      content.source,
      signature ? inner - signature.width - look.gap : inner,
      { ...small, font: tokens.textFont, weight: 400, color: muted },
    );
    const between = title.height && subtitle.height ? TITLE_GAP * shrink : 0;
    const head = title.height + between + subtitle.height;
    const foot = Math.max(source.height, signature?.height ?? 0);
    const gap = look.gap * shrink;
    const top = look.padding + (head && head + gap);
    const bottom = look.padding + (foot && foot + gap);
    return {
      title,
      subtitle,
      subtitleTop: look.padding + title.height + between,
      source,
      signature,
      foot,
      top,
      room: size.height - top - bottom,
    };
  };

  let shrink = 1;
  let texts = measure(shrink);
  const least = (size.height - look.padding * 2) * LEAST_PLOT;
  while (texts.room < least && shrink * SHRINK >= SMALLEST) {
    shrink *= SHRINK;
    texts = measure(shrink);
  }

  const room = {
    width: Math.max(Math.floor(inner), 1),
    height: Math.max(Math.floor(texts.room), 1),
  };
  let plot: Frame = { x: look.padding, y: texts.top, ...room };
  let chart = "";
  let columns: ChartData["columns"] = [];
  let marks: ChartMark[] = [];
  let warnings: ChartWarning[] = [];
  let problems: readonly ChartProblem[] = [];
  try {
    const data = await context.dataOf(content.chart);
    columns = data.columns;
    const rendered = await renderChart(
      content.chart,
      data,
      room,
      context.preferences,
      theme,
    );
    const { drawn } = rendered;
    // One that almost fills the width starts where the title does. Narrower
    // ones, like a pie, stay in the center.
    const isWide = drawn.width > room.width * 0.75;
    const corner = {
      x: plot.x - (isWide ? drawn.x : 0),
      y: plot.y,
    };
    plot = {
      ...drawn,
      x: corner.x + drawn.x,
      y: corner.y + drawn.y,
    };
    chart = embed(rendered.svg, { ...corner, ...room }, prefix);
    ({ warnings } = rendered);
    marks = rendered.marks.map(({ values, frame }) => ({
      values,
      frame: { ...frame, x: frame.x + corner.x, y: frame.y + corner.y },
    }));
  } catch (error) {
    // The rest of the piece is still good, and the editor says what is missing.
    if (!(error instanceof ChartError)) throw error;
    ({ problems } = error);
  }

  const notes =
    problems.length > 0
      ? { svg: "", placed: [], missing: [] }
      : drawNotes(content.notes, marks, size, {
          text: {
            font: tokens.textFont,
            size: 12,
            line: 1.4,
            weight: 600,
            color: tokens.textColor,
          },
          line: muted,
          background: tokens.background,
        });

  const footTop = size.height - look.padding - texts.foot;
  const svg = [
    element("rect", {
      width: size.width,
      height: size.height,
      fill: tokens.background,
    }),
    drawText(texts.title, look.padding, look.padding),
    drawText(texts.subtitle, look.padding, texts.subtitleTop),
    chart,
    notes.svg,
    drawText(
      texts.source,
      look.padding,
      footTop + (texts.foot - texts.source.height) / 2,
    ),
    texts.signature?.draw(
      size.width - look.padding - texts.signature.width,
      footTop + (texts.foot - texts.signature.height) / 2,
    ) ?? "",
  ].join("");
  return {
    svg,
    plot,
    marks,
    columns,
    notes: notes.placed,
    missingNotes: notes.missing,
    warnings,
    problems,
  };
};
