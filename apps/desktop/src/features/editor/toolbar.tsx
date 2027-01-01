import { useHotkeys } from "@usehotkeys/react";
import {
  ChartColumnIcon,
  CircleIcon,
  FrameIcon,
  ImageIcon,
  MousePointer2Icon,
  PaletteIcon,
  SlashIcon,
  SquareIcon,
  Table2Icon,
  TypeIcon,
} from "lucide-react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@mora/ui/components/button";
import { ButtonGroup } from "@mora/ui/components/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";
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

const shapes = [
  ["rectangle", SquareIcon],
  ["ellipse", CircleIcon],
  ["line", SlashIcon],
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
  /** Tools that open something, and if it is open. */
  pressed: Partial<Record<Tool, boolean>>;
  actions: Partial<Record<Tool, () => void>>;
  onShape: (shape: (typeof shapes)[number][0]) => void;
};

function ToolButton({
  tool,
  editor,
  pressed,
  actions,
  onShape,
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
  const button = (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-disabled={!action}
      aria-label={label}
      aria-description={hint}
      aria-pressed={pressed[name] ?? editor.view.tool === name}
      className="aria-disabled:opacity-50 aria-pressed:bg-muted"
      // The menu of shapes opens by itself.
      onClick={name === "shape" ? undefined : action}
    >
      <Icon />
    </Button>
  );
  const hinted = (trigger: ReactElement) => (
    <Hint label={label} hotkey={key} note={hint} side="right">
      {trigger}
    </Hint>
  );
  if (name !== "shape") return hinted(button);
  return (
    <DropdownMenu
      open={editor.view.tool === "shape"}
      onOpenChange={(open) =>
        editor.setView({ tool: open ? "shape" : "select" })
      }
    >
      {hinted(<DropdownMenuTrigger render={button} />)}
      <DropdownMenuContent side="right" className="w-40">
        {shapes.map(([shape, ShapeIcon]) => (
          <DropdownMenuItem key={shape} onClick={() => onShape(shape)}>
            {/* A line goes down to the right, unlike its icon. */}
            <ShapeIcon
              className={shape === "line" ? "-scale-x-100" : undefined}
            />
            {t(`editor.shapes.${shape}`)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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
