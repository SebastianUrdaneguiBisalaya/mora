/** First letter of each name, in capitals. Empty if there are no names. */
export const initials = (...names: string[]): string =>
  names
    .map((name) => name.trim().match(/^./u)?.[0].toLocaleUpperCase() ?? "")
    .join("");
