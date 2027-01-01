import { type ReactElement, type ReactNode, useState } from "react";
import { HexColorPicker } from "react-colorful";

import { type Color, colorSchema } from "@mora/core";
import { Input } from "@mora/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@mora/ui/components/popover";

interface ColorFieldsProps {
  value: Color;
  /** It is called at each step while dragging. */
  onValueChange: (value: Color) => void;
  label: string;
}

/** The controls that choose a color, for a popover that has more fields. */
export function ColorFields({ value, onValueChange, label }: ColorFieldsProps) {
  // What is being written, until it is a color.
  const [draft, setDraft] = useState<string>();
  const change = (text: string) => {
    const color = colorSchema.safeParse(text);
    setDraft(color.success ? undefined : text);
    if (color.success) onValueChange(color.data);
  };
  return (
    <>
      <HexColorPicker color={value} onChange={change} />
      <Input
        aria-label={label}
        aria-invalid={draft !== undefined}
        value={draft ?? value}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => change(event.target.value.trim())}
        onBlur={() => setDraft(undefined)}
      />
    </>
  );
}

/** Chooses a color, by eye or by its hexadecimal value. */
export function ColorPicker({
  children,
  actions,
  ...fields
}: ColorFieldsProps & {
  /** What opens it. */
  children: ReactElement;
  /** More that can be done with the color, under it. */
  actions?: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger render={children} />
      <PopoverContent aria-label={fields.label} className="w-auto gap-3">
        <ColorFields {...fields} />
        {actions}
      </PopoverContent>
    </Popover>
  );
}
