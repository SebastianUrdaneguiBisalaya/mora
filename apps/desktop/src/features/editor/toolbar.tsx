import { useHotkeys } from "@usehotkeys/react";
import {
  ChartColumnIcon,
  FrameIcon,
  ImageIcon,
  MousePointer2Icon,
  PaletteIcon,
  SquareIcon,
  Table2Icon,
  TypeIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@mora/ui/components/button";
import { ButtonGroup } from "@mora/ui/components/button-group";
import { Separator } from "@mora/ui/components/separator";

import { Hint } from "./hint";
import type { Editor } from "./use-editor";

const tools = [
  ["select", "v", MousePointer2Icon],
  ["chart", "g", ChartColumnIcon],
  ["text", "t", TypeIcon],
  ["shape", "r", SquareIcon],
  ["image", "i", ImageIcon],
  ["format", "f", FrameIcon],
  ["data", "d", Table2Icon],
  ["theme", "m", PaletteIcon],
] as const;

/** Leave text fields, modal dialogs and menu navigation to their owners. */
export const shortcut = {
  scope: "canvas",
  priority: 10,
  ignoreInputs: true,
  enabled: () =>
    !document.querySelector(
      '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]',
    ),
};

type Tool = (typeof tools)[number][0];
type Props = {
  editor: Editor;
  isDataOpen: boolean;
  actions: Partial<Record<Tool, () => void>>;
};

function ToolButton({
  tool,
  editor,
  isDataOpen,
  actions,
}: Props & { tool: (typeof tools)[number] }) {
  const [name, key, Icon] = tool;
  const { t } = useTranslation();
  const action = actions[name];
  const label = t(`editor.${name}`);
  const hint = action
    ? ""
    : t(
        name === "theme"
          ? "editor.later"
          : name === "chart"
            ? "editor.needData"
            : "editor.needPiece",
      );
  useHotkeys(key, () => action?.(), {
    ...shortcut,
    enabled: () => Boolean(action) && shortcut.enabled(),
  });
  return (
    <Hint label={label} hotkey={key} note={hint} side="right">
      <Button
        variant="ghost"
        size="icon-lg"
        aria-disabled={!action}
        aria-label={label}
        aria-description={hint}
        aria-pressed={name === "data" ? isDataOpen : editor.view.tool === name}
        className="aria-disabled:opacity-50 aria-pressed:bg-muted"
        onClick={action}
      >
        <Icon />
      </Button>
    </Hint>
  );
}

/** Keep unavailable tools focusable so their explanations are reachable. */
export function Toolbar(props: Props) {
  const { t } = useTranslation();
  return (
    <ButtonGroup
      aria-label={t("editor.tools")}
      orientation="vertical"
      className="absolute top-1/2 left-4 z-10 max-h-full -translate-y-1/2 gap-1 overflow-y-auto rounded-[14px] border bg-card p-1 shadow-sm"
    >
      {tools.slice(0, 6).map((tool) => (
        <ToolButton key={tool[0]} {...props} tool={tool} />
      ))}
      <Separator className="mx-2 my-1 w-auto!" />
      {tools.slice(6).map((tool) => (
        <ToolButton key={tool[0]} {...props} tool={tool} />
      ))}
    </ButtonGroup>
  );
}
