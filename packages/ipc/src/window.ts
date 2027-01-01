import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow, type Theme } from "@tauri-apps/api/window";

/** Makes the native title bar match the interface. `null` follows the operating system. */
export const setWindowTheme = (theme: Theme | null) =>
  getCurrentWindow().setTheme(theme);

/**
 * Follows the files dragged from outside the app over any part of the window.
 * The browser events do not give their paths. Returns how to stop.
 */
export const onFileDrop = ({
  onDragChange,
  onDrop,
}: {
  onDragChange: (isOver: boolean) => void;
  onDrop: (paths: string[]) => void;
}): (() => void) => {
  const listening = getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === "enter") onDragChange(payload.paths.length > 0);
    if (payload.type === "leave") onDragChange(false);
    if (payload.type === "drop") {
      onDragChange(false);
      if (payload.paths.length > 0) onDrop(payload.paths);
    }
  });
  return () => void listening.then((stop) => stop());
};
