import type { NewImage } from "@mora/database";

/** Twice the largest size it is shown at, for sharp screens. */
const SIDE = 256;

/** Address of a stored image, to show it in the interface. */
export const imageUrl = ({ mediaType, content }: NewImage): string =>
  `data:${mediaType};base64,${content}`;

/**
 * Reads a photo and crops it to a small square, so a large file does not make
 * the database grow. Rejects if the file is not an image.
 */
export const readPhoto = async (file: File): Promise<NewImage> => {
  const mediaType = file.type === "image/png" ? "image/png" : "image/jpeg";
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");
  const side = Math.min(bitmap.width, bitmap.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    SIDE,
    SIDE,
  );
  bitmap.close();
  const content = canvas.toDataURL(mediaType, 0.9).split(",")[1];
  if (!content) throw new Error("The photo could not be converted");
  return { mediaType, content };
};
