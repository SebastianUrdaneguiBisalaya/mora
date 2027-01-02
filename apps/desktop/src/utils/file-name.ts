/** The last part of a path, on macOS and Windows. */
export const fileName = (path: string) => path.split(/[/\\]/).at(-1) ?? path;
