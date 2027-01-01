import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { OptionSelect } from "#features/data";
import { useFormatter } from "#providers/preferences-provider";
import { ColorPicker } from "#shared/components/color-picker";
import { TYPEFACES } from "@mora/chart-themes";
import { type Color, type ThemeTokens, themeTokensSchema } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Field, FieldTitle } from "@mora/ui/components/field";

const LINE_WIDTHS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
/** Enough to tell them apart. */
const MOST_COLORS = 12;
const SELECT = "w-full data-[size=default]:h-9";

/** A value of a theme, with its name above. */
export function StyleField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Field>
      <FieldTitle className="text-[13px]">{label}</FieldTitle>
      {children}
    </Field>
  );
}

/** A color of a theme. Pressing it changes it. */
export function ColorSwatch({
  label,
  value,
  onValueChange,
  actions,
}: {
  label: string;
  value: Color;
  onValueChange: (value: Color) => void;
  actions?: ReactNode;
}) {
  return (
    <ColorPicker
      value={value}
      label={label}
      onValueChange={onValueChange}
      actions={actions}
    >
      <Button
        variant="outline"
        size="icon"
        aria-label={`${label}, ${value}`}
        // The color is of the chart and not of the interface.
        style={{ backgroundColor: value }}
      />
    </ColorPicker>
  );
}

/** The colors of the series, in their order. */
export function SeriesColorsField({
  value: colors,
  onValueChange,
}: {
  value: ThemeTokens["seriesColors"];
  onValueChange: (value: ThemeTokens["seriesColors"]) => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const last = colors.at(-1);
  return (
    <StyleField label={t("editor.seriesColors")}>
      <div className="flex flex-wrap gap-2">
        {colors.map((color, index) => (
          <ColorSwatch
            // The colors can repeat, and their place is what they mean.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            label={t("editor.seriesColor", { position: number(index + 1) })}
            value={color}
            onValueChange={(next) => onValueChange(colors.with(index, next))}
            actions={
              colors.length > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onValueChange(colors.toSpliced(index, 1))}
                >
                  {t("steps.remove")}
                </Button>
              )
            }
          />
        ))}
        {last && colors.length < MOST_COLORS && (
          <Button
            variant="outline"
            size="icon"
            aria-label={t("editor.addColor")}
            onClick={() => onValueChange([...colors, last])}
          >
            <PlusIcon />
          </Button>
        )}
      </div>
    </StyleField>
  );
}

/** One of the typefaces of the app, or the one the theme already has. */
export function TypefaceField({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const names = [...new Set([...Object.keys(TYPEFACES), value])];
  return (
    <StyleField label={label}>
      <OptionSelect
        label={label}
        value={value}
        options={names.map((name) => ({ value: name, label: name }))}
        onValueChange={onValueChange}
        className={SELECT}
      />
    </StyleField>
  );
}

/** Which lines of the grid are drawn. */
export function GridField({
  value,
  onValueChange,
}: {
  value: ThemeTokens["grid"];
  onValueChange: (value: ThemeTokens["grid"]) => void;
}) {
  const { t } = useTranslation();
  return (
    <StyleField label={t("editor.grid")}>
      <OptionSelect
        label={t("editor.grid")}
        value={value}
        options={themeTokensSchema.shape.grid.options.map((grid) => ({
          value: grid,
          label: t(`editor.grids.${grid}`),
        }))}
        onValueChange={onValueChange}
        className={SELECT}
      />
    </StyleField>
  );
}

/** How thick the lines are, in pixels. */
export function LineWidthField({
  value,
  onValueChange,
}: {
  value: number;
  onValueChange: (value: number) => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const widths = [...new Set([...LINE_WIDTHS, value])].toSorted(
    (one, other) => one - other,
  );
  return (
    <StyleField label={t("editor.lineWidth")}>
      <OptionSelect
        label={t("editor.lineWidth")}
        value={String(value)}
        options={widths.map((width) => ({
          value: String(width),
          label: t("editor.pixels", { width: number(width) }),
        }))}
        onValueChange={(next) => onValueChange(Number(next))}
        className={SELECT}
      />
    </StyleField>
  );
}
