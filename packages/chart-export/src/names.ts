/** Most bytes of a name, so it fits in any disk with its number and extension. */
const MAX_BYTES = 200;
const encoder = new TextEncoder();

/** Names that Windows keeps for devices, with any extension. */
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;

/** Writes a text as a file name that is valid on macOS and Windows. */
const toFileName = (text: string) => {
  let name = text
    .normalize("NFC")
    .replaceAll(/[\p{Cc}\p{Zl}\p{Zp}/\\:*?"<>|]+/gu, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
  while (encoder.encode(name).length > MAX_BYTES)
    name = Array.from(name).slice(0, -1).join("");
  // Windows drops the dots and spaces at the end, and files that start with a dot are hidden.
  name = name.replace(/^[. ]+/, "").replace(/[. ]+$/, "");
  return RESERVED.test(name) ? `_${name}` : name;
};

/** Names that only differ in this are the same file on macOS and Windows. */
const key = (text: string) => text.trim().toLowerCase();

/**
 * Names the files of several pieces, all different. Pieces with the same title
 * also say where they will be shared, and then they are numbered.
 */
export const exportNames = (
  pieces: readonly { title: string; place: string }[],
): { name: string; fileName: string }[] => {
  const used = new Set<string>();
  return pieces.map(({ title, place }) => {
    const isRepeated =
      pieces.filter((other) => key(other.title) === key(title)).length > 1;
    const name = isRepeated ? `${title.trim()}, ${place}` : title.trim();
    const fileName = toFileName(name) || toFileName(place) || "Mora";
    let mark = "";
    for (let count = 2; used.has(key(fileName + mark)); count += 1)
      mark = ` (${count})`;
    used.add(key(fileName + mark));
    return { name: name + mark, fileName: fileName + mark };
  });
};
