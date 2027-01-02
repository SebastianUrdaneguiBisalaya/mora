import { z } from "zod";

import { chartSchema } from "./chart";
import { noteSchema } from "./note";
import {
  colorSchema,
  frameSchema,
  idSchema,
  nameSchema,
  sizeSchema,
  utcDateSchema,
} from "./primitives";
import { themeTokensSchema } from "./theme";

/** Where a piece will be shared. Only a custom format stores its size. */
export const formatSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("x") }),
  z.object({ kind: z.literal("linkedin") }),
  z.object({ kind: z.literal("instagram") }),
  z.object({ kind: z.literal("a4") }),
  z.object({ kind: z.literal("custom"), size: sizeSchema }),
]);
export type Format = z.infer<typeof formatSchema>;

/** A chart with the text around it. */
export const chartContentSchema = z.object({
  kind: z.literal("chart"),
  title: z.string(),
  subtitle: z.string(),
  source: z.string(),
  showLogo: z.boolean(),
  chart: chartSchema,
  notes: z.array(noteSchema),
  /** Changes to the project's theme that apply only to this chart. */
  style: themeTokensSchema.partial(),
});
export type ChartContent = z.infer<typeof chartContentSchema>;

const elementBase = { id: idSchema, frame: frameSchema };

/** Something placed inside a composition. Later elements are drawn on top. */
export const elementSchema = z.discriminatedUnion("kind", [
  chartContentSchema.extend(elementBase),
  z.object({
    ...elementBase,
    kind: z.literal("text"),
    text: z.string(),
    role: z.enum(["title", "subtitle", "body", "caption"]),
  }),
  z.object({
    ...elementBase,
    kind: z.literal("shape"),
    shape: z.enum(["rectangle", "ellipse", "line"]),
    color: colorSchema,
  }),
  z.object({
    ...elementBase,
    kind: z.literal("image"),
    imageId: idSchema,
    /** Description for people who cannot see the image. */
    alternativeText: z.string(),
  }),
]);
export type PieceElement = z.infer<typeof elementSchema>;

/** Several elements arranged by the user, like an A4 report. */
export const compositionContentSchema = z.object({
  kind: z.literal("composition"),
  elements: z.array(elementSchema),
});
export type CompositionContent = z.infer<typeof compositionContentSchema>;

/** What the user shares: a chart or a composition, with a format and a place on the canvas. */
export const pieceSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  /** `null` in those that had none when names were added: their title is used. */
  name: nameSchema.nullable(),
  format: formatSchema,
  frame: frameSchema,
  content: z.discriminatedUnion("kind", [
    chartContentSchema,
    compositionContentSchema,
  ]),
  createdAt: utcDateSchema,
  updatedAt: utcDateSchema,
});
export type Piece = z.infer<typeof pieceSchema>;
