import { getDatabase } from "#lib/database";
import type { Face } from "@mora/chart-export/fonts";
import { isIncluded, shareWeights } from "@mora/chart-themes";

interface OwnTypeface {
  faces: Face[];
  /** What the browser has, to take it out when it changes. */
  loaded: FontFace[];
}

/** Those already read, by family. One that does not exist has no faces. */
const typefaces = new Map<string, Promise<OwnTypeface>>();
/** The faces ready to be embedded. */
const ready = new Map<string, Face[]>();

const typeOf = (content: string) =>
  // `OTTO`, how the fonts with PostScript outlines start.
  content.startsWith("T1RUT") ? "font/otf" : "font/ttf";

const bytesOf = (content: string) =>
  Uint8Array.from(atob(content), (character) => character.charCodeAt(0));

/** Checks that the browser can draw with a font. It rejects some that other programs read. */
export const checkFont = async (content: string): Promise<void> => {
  await new FontFace("Mora check", bytesOf(content)).load();
};

const read = async (family: string): Promise<OwnTypeface> => {
  const fonts = await (await getDatabase()).typefaces.readFamily(family);
  const shares = shareWeights(fonts);
  const loaded = await Promise.all(
    shares.map(({ font, weights }) =>
      new FontFace(family, bytesOf(font.content), {
        weight: weights.join(" "),
      }).load(),
    ),
  );
  for (const face of loaded) document.fonts.add(face);
  const faces = shares.map(({ font, weights }) => ({
    family,
    weights,
    url: `data:${typeOf(font.content)};base64,${font.content}`,
    isBundled: false,
  }));
  return { faces, loaded };
};

/** Makes the typefaces of the user available to measure and draw with them. */
export const loadOwnTypefaces = async (
  names: readonly string[],
): Promise<void> => {
  await Promise.all(
    names
      .filter((name) => !isIncluded(name))
      .map(async (name) => {
        let reading = typefaces.get(name);
        if (!reading) {
          reading = read(name);
          typefaces.set(name, reading);
        }
        try {
          const { faces } = await reading;
          if (typefaces.get(name) === reading) ready.set(name, faces);
        } catch (error) {
          // The next time it is read again.
          if (typefaces.get(name) === reading) typefaces.delete(name);
          throw error;
        }
      }),
  );
};

/** Forgets a typeface that changed or was deleted. */
export const forgetTypeface = async (family: string): Promise<void> => {
  const reading = typefaces.get(family);
  typefaces.delete(family);
  ready.delete(family);
  const previous = await reading?.catch(() => null);
  for (const face of previous?.loaded ?? []) document.fonts.delete(face);
};

/** The typefaces of the user that were used so far. */
export const ownFaces = (): Face[] => [...ready.values()].flat();
