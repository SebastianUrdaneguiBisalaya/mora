import { z } from "zod";

import { idSchema, nameSchema, utcDateSchema } from "./primitives";

/** Where a map came from. */
export const mapSourceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("download"),
    /** ISO 3166-1 code of three letters. */
    country: z.string().length(3),
    /** 0 is the whole country, 1 its largest divisions, and so on. */
    level: z.number().int().min(0).max(5),
  }),
  z.object({ kind: z.literal("import"), fileName: z.string().min(1) }),
]);
export type MapSource = z.infer<typeof mapSourceSchema>;

/** A map the user downloaded or imported. Its shapes are stored apart. */
export const mapSchema = z.object({
  id: idSchema,
  name: nameSchema,
  source: mapSourceSchema,
  /** Who drew it and its license, for the foot of the charts. Empty if unknown. */
  credit: z.string().trim().max(1000),
  placeCount: z.number().int().positive(),
  createdAt: utcDateSchema,
  updatedAt: utcDateSchema,
});
export type MoraMap = z.infer<typeof mapSchema>;

const pointSchema = z.tuple([z.number(), z.number()]);

/** The shapes of a map, as GeoJSON ready to draw. */
export const mapShapesSchema = z.object({
  type: z.literal("FeatureCollection"),
  /** Longitude to center it on if it crosses the 180th meridian. */
  center: z.number().min(-180).max(180).nullable(),
  features: z
    .array(
      z.object({
        type: z.literal("Feature"),
        id: z.string().min(1),
        properties: z.object({
          name: z.string().min(1),
          /** Official code, like `PE-PUN`. */
          code: z.string().min(1).nullable(),
          /** The larger place it belongs to, to tell apart those with the same name. */
          parent: z.string().min(1).nullable(),
        }),
        geometry: z.object({
          type: z.literal("MultiPolygon"),
          coordinates: z.array(z.array(z.array(pointSchema))),
        }),
      }),
    )
    .min(1),
});
export type MapShapes = z.infer<typeof mapShapesSchema>;
