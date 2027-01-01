import { z } from "zod";

import { type Id, type Image, imageSchema, stored, utcNow } from "@mora/core";

import type { Driver, Statement } from "./driver";
import { createRepository, type Repository } from "./repository";

const contentSchema = z.string().min(1);

/** An image before being stored. */
export type NewImage = Pick<ImageWithContent, "mediaType" | "content">;

/** An image with its bytes, in Base64. */
export interface ImageWithContent extends Image {
  content: string;
}

/** Images never change: to replace one, create another and delete the first. */
export interface ImageRepository extends Pick<
  Repository<Image>,
  "delete" | "restore"
> {
  get: (id: Id) => Promise<ImageWithContent | null>;
  create: (image: NewImage) => Promise<Image>;
}

/** Prepares an image, for whoever must store it along with something else. */
export const insertImage = ({
  mediaType,
  content,
}: NewImage): { image: Image; statement: Statement } => {
  const now = utcNow();
  const validatedType = imageSchema.shape.mediaType.parse(mediaType);
  const validatedContent = contentSchema.parse(content);
  const image: Image = {
    id: crypto.randomUUID(),
    mediaType: validatedType,
    createdAt: now,
  };
  return {
    image,
    statement: {
      sql: "INSERT INTO images (id, data, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      params: [
        image.id,
        stored.image.serialize(image),
        validatedContent,
        now,
        now,
      ],
    },
  };
};

/** Builds the repository of images. Their bytes live in their own column, out of the JSON. */
export const createImageRepository = (driver: Driver): ImageRepository => {
  const records = createRepository({
    driver,
    table: "images",
    format: stored.image,
  });
  return {
    delete: records.delete,
    restore: records.restore,

    get: async (id) => {
      const [rows] = await driver.run([
        {
          sql: "SELECT data, content FROM images WHERE id = ? AND deleted_at IS NULL",
          params: [id],
        },
      ]);
      const row = rows?.[0];
      if (typeof row?.data !== "string" || typeof row.content !== "string")
        return null;
      return { ...stored.image.parse(row.data), content: row.content };
    },

    create: async (draft) => {
      const { image, statement } = insertImage(draft);
      await driver.run([statement]);
      return image;
    },
  };
};
