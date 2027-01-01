import { cn } from "cn";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ColorFields } from "#shared/components/color-picker";
import { isLightColor } from "#utils/is-light-color";
import { type Brand, type Color, nameSchema } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Field, FieldLabel } from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@mora/ui/components/popover";

type BrandColor = Brand["colors"][number];

const MAX_COLORS = 8;
const NEW_COLOR_PALETTE: Color[] = [
  "#2f5d62",
  "#a86a12",
  "#1f5f8b",
  "#7a3b4a",
  "#4b7f52",
  "#5b7fa6",
];

/** Horizontal color strip where the first color leads and each opens a popover editor. */
export function BrandColorStrip({
  colors,
  onDraftChange,
  onCommit,
}: {
  colors: BrandColor[];
  onDraftChange: (colors: BrandColor[]) => void;
  onCommit: (colors: BrandColor[]) => void;
}) {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [keys, setKeys] = useState(() => colors.map(() => crypto.randomUUID()));
  const snapshotRef = useRef<BrandColor[] | null>(null);
  const latestRef = useRef<BrandColor[]>(colors);

  if (keys.length !== colors.length) {
    setKeys(colors.map((_, idx) => keys[idx] ?? crypto.randomUUID()));
  }

  const commitIfChanged = () => {
    const previous = snapshotRef.current;
    snapshotRef.current = null;
    if (!previous) return;
    const normalized = latestRef.current.map((entry, index) => {
      const parsedName = nameSchema.safeParse(entry.name);
      return {
        name: parsedName.success
          ? parsedName.data
          : (previous[index]?.name ??
            t("brands.defaultColorNames.extra", { number: index + 1 })),
        value: entry.value,
      };
    });
    if (JSON.stringify(normalized) !== JSON.stringify(previous)) {
      onDraftChange(normalized);
      onCommit(normalized);
    }
  };

  const addColor = () => {
    if (colors.length >= MAX_COLORS) return;
    const nextValue =
      NEW_COLOR_PALETTE[colors.length % NEW_COLOR_PALETTE.length] ?? "#4b7f52";
    const next: BrandColor[] = [
      ...colors,
      {
        name: t("brands.defaultColorNames.extra", {
          number: colors.length + 1,
        }),
        value: nextValue,
      },
    ];
    onDraftChange(next);
    onCommit(next);
    setKeys((prev) => [...prev, crypto.randomUUID()]);
    // Closing the editor compares against these: without the new color in
    // both, it would store the previous list again.
    snapshotRef.current = next;
    latestRef.current = next;
    setOpenIndex(next.length - 1);
  };

  const removeColor = (index: number) => {
    if (colors.length <= 1) return;
    const next = colors.filter((_, idx) => idx !== index);
    snapshotRef.current = null;
    setOpenIndex(null);
    setKeys((prev) => prev.filter((_, idx) => idx !== index));
    onDraftChange(next);
    onCommit(next);
  };

  return (
    <section
      aria-label={t("brands.colors")}
      className="flex min-h-46 overflow-hidden rounded-xl border @[720px]:col-span-7 @[720px]:min-h-0"
    >
      {colors.map((color, index) => (
        <Swatch
          key={keys[index] ?? `${color.value}-${color.name}`}
          color={color}
          isFirst={index === 0}
          canRemove={colors.length > 1}
          open={openIndex === index}
          onOpenChange={(nextOpen) => {
            if (nextOpen) {
              snapshotRef.current = colors;
              latestRef.current = colors;
              setOpenIndex(index);
            } else if (openIndex === index) {
              setOpenIndex(null);
              commitIfChanged();
            }
          }}
          onChange={(updated) => {
            const next = colors.map((entry, idx) =>
              idx === index ? updated : entry,
            );
            latestRef.current = next;
            onDraftChange(next);
          }}
          onRemove={() => removeColor(index)}
        />
      ))}
      <button
        type="button"
        disabled={colors.length >= MAX_COLORS}
        aria-label={t("brands.addColor")}
        onClick={addColor}
        className="flex w-10 shrink-0 items-center justify-center border-l bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-40"
      >
        <PlusIcon className="size-4" />
      </button>
    </section>
  );
}

function Swatch({
  color,
  isFirst,
  canRemove,
  open,
  onOpenChange,
  onChange,
  onRemove,
}: {
  color: BrandColor;
  isFirst: boolean;
  canRemove: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (color: BrandColor) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const nameId = useId();
  const isLight = isLightColor(color.value);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t("brands.editColor", { name: color.name })}
            className={cn(
              "flex min-w-0 flex-col items-start justify-end p-3.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/70 focus-visible:ring-inset",
              isFirst ? "flex-[2.2]" : "flex-1",
              isLight ? "text-black" : "text-white",
            )}
            // Each swatch displays a user brand color, not a theme token.
            style={{ backgroundColor: color.value }}
          />
        }
      >
        <span className="w-full truncate text-sm leading-5 font-medium">
          {color.name}
        </span>
        <span className="text-[13px] leading-4 uppercase tabular-nums opacity-85">
          {color.value}
        </span>
      </PopoverTrigger>
      <PopoverContent className="w-auto" align="start">
        <div className="flex flex-col gap-3">
          <Field className="gap-1.5">
            <FieldLabel htmlFor={nameId} className="text-[0.8125rem]">
              {t("brands.colorName")}
            </FieldLabel>
            <Input
              id={nameId}
              value={color.name}
              maxLength={nameSchema.maxLength ?? 120}
              autoComplete="off"
              className="h-8 text-[0.8125rem]"
              onChange={({ currentTarget }) =>
                onChange({ ...color, name: currentTarget.value })
              }
            />
          </Field>
          <ColorFields
            value={color.value}
            label={t("brands.editColor", { name: color.name })}
            onValueChange={(value) => onChange({ ...color, value })}
          />
          {canRemove && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onRemove}
              className="w-full justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2Icon data-icon="inline-start" />
              {t("brands.removeColor")}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
