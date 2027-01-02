import { createHotkeys, type Keymap } from "@usehotkeys/core";

/** Parts of the app with shortcuts, in the order the list shows them. */
export const shortcutGroups = ["general", "projects", "editor"] as const;

/**
 * Every shortcut of the app, with the key of its name in the translations.
 * The list of shortcuts is read from here, so add the new ones here too.
 */
const keymap = {
  openShortcuts: { keys: "?", label: "shortcuts.title", group: "general" },
  openSettings: {
    keys: "mod+,",
    label: "navigation.settings",
    group: "general",
  },
  goToProjects: {
    keys: "mod+1",
    label: "navigation.projects",
    group: "general",
  },
  goToBrands: { keys: "mod+2", label: "navigation.brands", group: "general" },
  newProject: { keys: "mod+n", label: "projects.new", group: "projects" },
  searchProjects: {
    keys: "mod+f",
    label: "projects.search",
    group: "projects",
  },
  select: { keys: "v", label: "editor.select", group: "editor" },
  chart: { keys: "g", label: "editor.chart", group: "editor" },
  text: { keys: "t", label: "editor.text", group: "editor" },
  shape: { keys: "r", label: "editor.shape", group: "editor" },
  image: { keys: "i", label: "editor.image", group: "editor" },
  format: { keys: "f", label: "editor.format", group: "editor" },
  data: { keys: "d", label: "editor.data", group: "editor" },
  theme: { keys: "m", label: "editor.theme", group: "editor" },
  undo: { keys: "mod+z", label: "common.undo", group: "editor" },
  redo: {
    keys: ["mod+shift+z", "mod+y"],
    label: "editor.redo",
    group: "editor",
  },
  duplicate: { keys: "mod+d", label: "shortcuts.duplicate", group: "editor" },
  deletePiece: {
    keys: ["delete", "backspace"],
    label: "shortcuts.delete",
    group: "editor",
  },
  resize: {
    keys: ["alt+w", "alt+a", "alt+s", "alt+d"],
    label: "shortcuts.resize",
    group: "editor",
  },
  pan: {
    keys: ["shift+w", "shift+a", "shift+s", "shift+d"],
    label: "shortcuts.pan",
    group: "editor",
  },
  zoomIn: { keys: ["+", "="], label: "editor.zoomIn", group: "editor" },
  zoomOut: { keys: "-", label: "editor.zoomOut", group: "editor" },
  fit: { keys: "0", label: "editor.fit", group: "editor" },
  actualSize: { keys: "1", label: "editor.actualSize", group: "editor" },
  export: { keys: "mod+e", label: "export.title", group: "editor" },
} as const satisfies Keymap;

/** Something that has a shortcut. */
export type ShortcutAction = keyof typeof keymap;

const isShortcutAction = (action: string): action is ShortcutAction =>
  Object.hasOwn(keymap, action);

/** The key of the name of a shortcut in the translations. */
export const shortcutLabel = (action: string) =>
  isShortcutAction(action) ? keymap[action].label : null;

/** The shortcuts of the app, with the keys of each action. */
export const hotkeys = createHotkeys({ keymap });
