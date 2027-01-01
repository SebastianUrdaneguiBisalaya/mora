import { formatHotkey } from "@usehotkeys/core";
import type { ComponentProps, ReactElement } from "react";

import { Kbd } from "@mora/ui/components/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@mora/ui/components/tooltip";

/** The name of a button and its shortcut, with the pointer or the keyboard on it. */
export function Hint({
  label,
  hotkey,
  note,
  side = "bottom",
  children,
}: {
  label: string;
  hotkey: string;
  note?: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side}>
        {label}
        <Kbd>{formatHotkey(hotkey)}</Kbd>
        {note}
      </TooltipContent>
    </Tooltip>
  );
}
