import type { HotkeyHandler } from "@usehotkeys/core";
import {
  useHotkeyAction,
  type UseHotkeyActionOptions,
} from "@usehotkeys/react";

import type { ShortcutAction } from "#lib/hotkeys";

/** Dialogs and menus have their own keys. The sheet of data is not modal. */
const isOverlayOpen = () =>
  document.querySelector(
    '[role="dialog"]:not([data-non-modal]),[role="alertdialog"],[role="menu"],[role="listbox"]',
  ) !== null;

/** Runs an action with its shortcut, except in text fields, dialogs and menus. */
export const useShortcut = (
  action: ShortcutAction,
  /** Without it, the shortcut does nothing for now. */
  handler: HotkeyHandler | undefined,
  {
    isEnabled,
    layout,
  }: Pick<UseHotkeyActionOptions, "layout"> & {
    /** Asked when the keys are pressed. */
    isEnabled?: () => boolean;
  } = {},
) =>
  useHotkeyAction(action, (event, context) => handler?.(event, context), {
    layout,
    ignoreInputs: true,
    enabled: () =>
      handler !== undefined && !isOverlayOpen() && (isEnabled?.() ?? true),
  });
