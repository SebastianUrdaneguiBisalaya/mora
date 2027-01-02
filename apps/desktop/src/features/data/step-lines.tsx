import { PlusIcon, XIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@mora/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@mora/ui/components/popover";

/** Popover with the form of a step, which starts again each time it opens. */
export function StepPopover({
  trigger,
  label,
  children,
}: {
  trigger: ReactElement;
  label: ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{label}</PopoverTrigger>
      <PopoverContent align="end" className="w-96 gap-4 p-4">
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

/** List of lines of a form, to add and remove them. */
export function StepLines({
  title,
  onAdd,
  children,
}: {
  title: string;
  /** Without it, nothing else can be added. */
  onAdd: (() => void) | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <fieldset aria-label={title} className="flex min-w-0 flex-col gap-2">
      <PopoverTitle>{title}</PopoverTitle>
      {children}
      {onAdd && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onAdd}
          className="self-start"
        >
          <PlusIcon />
          {t("steps.add")}
        </Button>
      )}
    </fieldset>
  );
}

/** One line, with its fields in columns of the same width. */
export function StepLine({
  position,
  onRemove,
  children,
}: {
  position: number;
  /** Without it, the line cannot be removed. */
  onRemove: (() => void) | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 *:data-[slot=select-trigger]:min-w-0 *:data-[slot=select-trigger]:flex-1">
      {children}
      {onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("steps.removeRow", { position })}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}

/** Ends the form: applies the step, or removes the one there is. */
export function StepActions({
  unchanged,
  onRemove,
}: {
  /** The form still says what is applied. */
  unchanged: boolean;
  onRemove: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex justify-end gap-2">
      {onRemove && (
        <Button type="button" variant="ghost" onClick={onRemove}>
          {t("steps.remove")}
        </Button>
      )}
      <Button type="submit" disabled={unchanged}>
        {t("steps.apply")}
      </Button>
    </div>
  );
}
