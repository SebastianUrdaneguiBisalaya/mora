/** Typefaces that ship with the app, so charts look the same on any computer. */
export const TYPEFACES = {
  "DM Sans": "'DM Sans Variable', 'DM Sans', system-ui, sans-serif",
  Manrope: "'Manrope Variable', Manrope, system-ui, sans-serif",
  "Source Serif 4":
    "'Source Serif 4 Variable', 'Source Serif 4', Georgia, serif",
} as const;

/** What replaces a typeface that is missing, also in the exported files. */
export const DEFAULT_TYPEFACE = "DM Sans";

/** Whether a typeface comes with the app. */
export const isIncluded = (name: string): name is keyof typeof TYPEFACES =>
  Object.hasOwn(TYPEFACES, name);

/** The CSS `font-family` of a typeface, with the default one in case it is missing. */
export const fontFamily = (name: string): string =>
  isIncluded(name)
    ? TYPEFACES[name]
    : `'${name.replaceAll(/['"\\]/g, "")}', ${TYPEFACES[DEFAULT_TYPEFACE]}`;
