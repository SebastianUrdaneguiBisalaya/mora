import { z } from "zod";

import {
  aggregationSchema,
  chartChannelSchema,
  chartSchema,
  exportFormatSchema,
  formatSchema,
  frameSchema,
  idSchema,
  MAX_PAGE_SIZE,
  nameSchema,
  pageRequestSchema,
} from "@mora/core";

/** Characters of a table written in a message. A larger one must be a file. */
export const MAX_TABLE_TEXT = 1_000_000;

/** More would be too small to read in one page. */
export const MAX_REPORT_CHARTS = 8;

const textSchema = z.string().trim().max(500);

/**
 * A place in this computer. Not a network one: only opening it would send the
 * credentials of the user to another computer on Windows.
 */
export const pathSchema = z
  .string()
  .max(4096)
  .regex(
    /^(?:\/(?!\/)|[a-z]:[\\/](?![\\/]))[^\0]*$/i,
    "Use an absolute path of this computer",
  );

const page = {
  offset: pageRequestSchema.shape.offset.describe(
    "Items to skip. Use nextOffset of the previous page.",
  ),
  limit: pageRequestSchema.shape.limit.describe(
    `Items of the page, ${MAX_PAGE_SIZE} at most.`,
  ),
};

const longTextSchema = z.string().trim().max(3000);

/** What draws a chart, wherever it is. */
const drawing = {
  type: chartSchema.shape.type
    .optional()
    .describe("A type of list_chart_types. If missing, Mora suggests one."),
  encodings: z
    .partialRecord(
      chartChannelSchema,
      z.strictObject({
        column: z.string().min(1).max(500),
        aggregation: aggregationSchema
          .nullable()
          .default(null)
          .describe("How to join the rows of each group. null draws them all."),
      }),
    )
    .optional()
    .describe(
      "Column of each channel. If missing, Mora chooses the ones that fit better.",
    ),
  options: chartSchema.shape.options
    .refine((options) => Object.keys(options).length <= 50, "Too many options")
    .optional()
    .describe("Settings of the chart type, from list_chart_types."),
  title: textSchema.optional(),
  subtitle: textSchema.optional(),
};

const pieceName = nameSchema
  .optional()
  .describe("Names the piece in the project and its file. Not drawn.");

const chart = {
  ...drawing,
  source: textSchema
    .optional()
    .describe("Where the data comes from, shown under the chart."),
  name: pieceName,
  format: formatSchema
    .optional()
    .describe("Where it will be shared, which decides its size."),
};

const elementChange = z.strictObject({
  elementId: idSchema.describe("From get_piece."),
  frame: frameSchema
    .partial()
    .optional()
    .describe("Place and size in pixels of the page. Only what changes."),
  text: longTextSchema
    .min(1)
    .optional()
    .describe("Only in texts. Its height adapts."),
  role: z
    .enum(["title", "subtitle", "body", "caption"])
    .optional()
    .describe("Only in texts: how it looks."),
  alternativeText: textSchema
    .optional()
    .describe("Only in images: what they show, for who cannot see them."),
  datasetId: idSchema.optional().describe("Only in charts, like the rest."),
  ...drawing,
  source: textSchema.optional(),
});
/** What an agent changes of an element of a composition. */
export type ElementChange = z.output<typeof elementChange>;

/** What each tool takes. Unknown fields are refused, so a typo is noticed. */
export const inputs = {
  listProjects: z.strictObject({
    search: z.string().max(200).optional().describe("Text in the name."),
    ...page,
  }),
  listInProject: z.strictObject({ projectId: idSchema, ...page }),
  readRows: z.strictObject({
    projectId: idSchema,
    datasetId: idSchema,
    ...page,
  }),
  listChartTypes: z.strictObject(page),
  getPiece: z.strictObject({ pieceId: idSchema }),
  createProject: z.strictObject({ name: nameSchema }),
  importFile: z.strictObject({
    projectId: idSchema,
    path: pathSchema.describe("Absolute path of a CSV, Excel or JSON file."),
    sheet: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe("Only in Excel. If missing, the first one with data."),
  }),
  addTable: z.strictObject({
    projectId: idSchema,
    name: nameSchema,
    text: z
      .string()
      .min(1)
      .max(MAX_TABLE_TEXT)
      .describe("The table as CSV, with the column names in the first line."),
  }),
  createChart: z.strictObject({
    projectId: idSchema,
    datasetId: idSchema,
    ...chart,
  }),
  editPiece: z.strictObject({
    pieceId: idSchema,
    datasetId: idSchema.optional(),
    ...chart,
  }),
  createReport: z.strictObject({
    projectId: idSchema,
    title: textSchema.min(1).describe("The main finding, as a headline."),
    introduction: longTextSchema.optional(),
    label: textSchema
      .max(80)
      .optional()
      .describe("At the top right, like the name of the document."),
    charts: z
      .array(z.strictObject({ datasetId: idSchema, ...drawing }))
      .min(1)
      .max(MAX_REPORT_CHARTS)
      .describe("The first one is the largest. The rest go in pairs."),
    closing: z
      .strictObject({ title: textSchema.min(1), text: longTextSchema.min(1) })
      .optional()
      .describe("A last text, after the charts."),
    source: textSchema
      .optional()
      .describe("Where the data comes from, at the foot of the page."),
    name: pieceName,
  }),
  editElements: z.strictObject({
    pieceId: idSchema,
    changes: z
      .array(elementChange)
      .min(1)
      .max(50)
      .refine(
        (changes) =>
          new Set(changes.map(({ elementId }) => elementId)).size ===
          changes.length,
        "Each element can only be once",
      ),
  }),
  replaceImage: z.strictObject({
    pieceId: idSchema,
    elementId: idSchema.describe("An image, from get_piece."),
    path: pathSchema.describe("Absolute path of a PNG or JPEG."),
    alternativeText: textSchema
      .optional()
      .describe("What the new image shows, for who cannot see it."),
  }),
  deletePiece: z.strictObject({ pieceId: idSchema }),
  exportPieces: z.strictObject({
    projectId: idSchema,
    pieceIds: z.array(idSchema).min(1).max(20),
    format: exportFormatSchema.default("png-2x"),
    folder: pathSchema
      .optional()
      .describe("Folder that exists. If missing, the last one the user chose."),
  }),
};
