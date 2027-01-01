import type { ReactNode } from "react";

import type { ChartContent } from "@mora/core";
import { Label } from "@mora/ui/components/label";
import { Switch } from "@mora/ui/components/switch";

/** What each tab edits. */
export interface TabProps {
  content: ChartContent;
  /** Saves some of the values of the chart. */
  onEdit: (changes: Partial<ChartContent>) => void;
}

/** A group of fields with its title. */
export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex h-5 items-center justify-between">
        <h2 className="font-heading text-[15px] font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Something that is on or off, in one line. */
export function SwitchRow({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Label className="h-8 justify-between font-normal">
      {label}
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </Label>
  );
}
