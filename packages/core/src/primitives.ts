import { z } from "zod";

/** Identifier of everything Mora stores. Its type is a plain string. */
export const idSchema = z.uuid();
export type Id = z.infer<typeof idSchema>;

/** ISO 8601 instant ending in `Z`. Offsets are rejected so stored dates are always UTC. */
export const utcDateSchema = z.iso.datetime();
export type UtcDate = z.infer<typeof utcDateSchema>;

/** The current instant, in the only format `utcDateSchema` accepts. */
export const utcNow = (): UtcDate => new Date().toISOString();

/** Color as `#RRGGBB`, the format every chart backend and exporter understands. */
export const colorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .toLowerCase();
export type Color = z.infer<typeof colorSchema>;

/** Name written by the user. */
export const nameSchema = z.string().trim().min(1).max(120);

/** Width and height in pixels. */
export const sizeSchema = z.object({
  width: z.number().int().min(1).max(10_000),
  height: z.number().int().min(1).max(10_000),
});
export type Size = z.infer<typeof sizeSchema>;

/** Position and size in pixels. Positions can be negative: the canvas has no origin corner. */
export const frameSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});
export type Frame = z.infer<typeof frameSchema>;

/** A single cell of a dataset. */
export const cellSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);
export type Cell = z.infer<typeof cellSchema>;
