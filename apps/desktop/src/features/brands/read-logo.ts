import { readPhoto } from "#utils/read-photo";
import type { NewImage } from "@mora/database";
import {
  encodeSvgBase64,
  MAX_SVG_BYTES,
  sanitizeSvg,
  SvgError,
} from "@mora/design-system";

/** Maximum accepted raster logo size in bytes (5 MiB). */
export const MAX_RASTER_LOGO_BYTES = 5 * 1024 * 1024;

/** Why a logo file could not be accepted. */
export type LogoErrorCode =
  "too-large-raster" | "too-large-svg" | "invalid-svg" | "invalid";

/** Raised when a logo file is unsupported, too large or unreadable. */
export class LogoError extends Error {
  override name = "LogoError";

  constructor(readonly code: LogoErrorCode) {
    super(`Invalid logo: ${code}`);
  }
}

const isSvgFile = (file: File): boolean =>
  file.type === "image/svg+xml" || /\.svg$/i.test(file.name);

const isRasterFile = (file: File): boolean =>
  file.type === "image/png" || file.type === "image/jpeg";

/**
 * Reads a PNG, JPEG or SVG brand logo ready to be stored. Raster logos keep
 * their aspect ratio; SVGs are sanitized before encoding.
 */
export const readLogo = async (file: File): Promise<NewImage> => {
  if (isSvgFile(file)) {
    if (file.size > MAX_SVG_BYTES) throw new LogoError("too-large-svg");
    const raw = await file.text();
    try {
      const clean = sanitizeSvg(raw);
      return {
        mediaType: "image/svg+xml",
        content: encodeSvgBase64(clean),
      };
    } catch (error) {
      if (error instanceof SvgError && error.code === "too-large")
        throw new LogoError("too-large-svg");
      throw new LogoError("invalid-svg");
    }
  }

  if (!isRasterFile(file)) throw new LogoError("invalid");
  if (file.size > MAX_RASTER_LOGO_BYTES)
    throw new LogoError("too-large-raster");
  try {
    return await readPhoto(file, false);
  } catch {
    throw new LogoError("invalid");
  }
};
