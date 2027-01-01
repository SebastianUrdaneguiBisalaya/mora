import { getCurrentWindow, type Theme } from "@tauri-apps/api/window";

/** Makes the native title bar match the interface. `null` follows the operating system. */
export const setWindowTheme = (theme: Theme | null) =>
  getCurrentWindow().setTheme(theme);
