import { formatHotkey } from "@usehotkeys/core";
import { useShortcuts } from "@usehotkeys/react";
import type { ComponentProps, ReactElement } from "react";

import type { ShortcutAction } from "#lib/hotkeys";
import { Kbd } from "@mora/ui/components/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@mora/ui/components/tooltip";

/** The name of a button and its shortcut, with the pointer or the keyboard on it. */
export function Hint({
  label,
  action,
  note,
  side = "bottom",
  children,
}: {
  label: string;
  action: ShortcutAction;
  note?: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
  children: ReactElement;
}) {
  const key = useShortcuts().find((item) => item.action === action)?.keys[0];
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side}>
        {label}
        {key && <Kbd>{formatHotkey(key)}</Kbd>}
        {note}
      </TooltipContent>
    </Tooltip>
  );
}
