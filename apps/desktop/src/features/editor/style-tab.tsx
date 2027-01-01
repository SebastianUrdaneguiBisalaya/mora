import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { OptionSelect } from "#features/data";
import { getDatabase } from "#lib/database";
import { useFormatter } from "#providers/preferences-provider";
import { ColorPicker } from "#shared/components/color-picker";
import { type ChartTheme, moraThemeKeys, moraThemes } from "@mora/chart-themes";
import {
  chartContentSchema,
  readAllPages,
  type ThemeTokens,
  themeTokensSchema,
} from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Field, FieldTitle } from "@mora/ui/components/field";
import { libraryThemes } from "@mora/visualization";

import { Section, type TabProps } from "./panel-parts";
import { useAutosave } from "./use-autosave";

const fieldsSchema = chartContentSchema.pick({ style: true });
const LINE_WIDTHS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
/** Enough to tell them apart. */
const MOST_COLORS = 12;

/** The labels are chosen in the tab of the chart, not with the theme. */
const withoutLabels = ({
  directLabels: _,
  ...others
}: Partial<ThemeTokens>): Partial<ThemeTokens> => others;
const write = (tokens: Partial<ThemeTokens>) =>
  JSON.stringify(
    Object.entries(withoutLabels(tokens)).toSorted(([one], [other]) =>
      one < other ? -1 : 1,
    ),
  );
const isSame = (one: Partial<ThemeTokens>, other: Partial<ThemeTokens>) =>
  write(one) === write(other);

/** How the chart looks, apart from the theme of its project. */
export function StyleTab({
  content: { style: initial },
  onEdit,
  theme,
}: TabProps & { theme: ChartTheme }) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const { data: custom = [] } = useQuery({
    queryKey: ["themes"],
    queryFn: async () => readAllPages((await getDatabase()).themes.list),
  });
  const form = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: { style: initial },
  });
  useAutosave(form, onEdit);
  const style = useWatch({ control: form.control, name: "style" });
  const change = (next: Partial<ThemeTokens>) =>
    form.setValue("style", { ...style, ...next });

  const { seriesColors, grid, lineWidth } = { ...theme.tokens, ...style };
  const themes: { value: string; label: string; tokens: ThemeTokens }[] = [
    ...custom.map(({ id, name, tokens }) => ({
      value: id,
      label: name,
      tokens,
    })),
    ...moraThemeKeys.map((key) => ({
      value: `mora ${key}`,
      label: t(`editor.themes.${key}`),
      tokens: moraThemes[key],
    })),
    ...Object.entries(libraryThemes).map(([key, { label, tokens }]) => ({
      value: `library ${key}`,
      label,
      tokens,
    })),
  ];
  const isProject = Object.keys(withoutLabels(style)).length === 0;
  const current = isProject
    ? "project"
    : (themes.find(({ tokens }) => isSame(tokens, style))?.value ?? "changed");

  const gridLabels = themeTokensSchema.shape.grid.options.map((value) => ({
    value,
    label: t(`editor.grids.${value}`),
  }));
  const widths = [...new Set([...LINE_WIDTHS, lineWidth])].toSorted(
    (one, other) => one - other,
  );
  return (
    <Section title={t("editor.tabs.style")}>
      <StyleField label={t("editor.theme")}>
        <OptionSelect
          label={t("editor.theme")}
          value={current}
          options={[
            { value: "project", label: t("editor.projectTheme") },
            ...(current === "changed"
              ? [{ value: "changed", label: t("editor.changedTheme") }]
              : []),
            ...themes,
          ]}
          onValueChange={(next) => {
            const { directLabels } = style;
            const chosen = themes.find(({ value }) => value === next);
            form.setValue("style", {
              ...(chosen && withoutLabels(chosen.tokens)),
              ...(directLabels !== undefined && { directLabels }),
            });
          }}
          className="w-full data-[size=default]:h-9"
        />
      </StyleField>
      <StyleField label={t("editor.seriesColors")}>
        <div className="flex flex-wrap gap-2">
          {seriesColors.map((color, index) => {
            const label = t("editor.seriesColor", {
              position: number(index + 1),
            });
            return (
              <ColorPicker
                // The colors can repeat, and their place is what they mean.
                // oxlint-disable-next-line react/no-array-index-key
                key={index}
                value={color}
                label={label}
                onValueChange={(next) =>
                  change({ seriesColors: seriesColors.with(index, next) })
                }
                actions={
                  seriesColors.length > 1 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        change({
                          seriesColors: seriesColors.toSpliced(index, 1),
                        })
                      }
                    >
                      {t("steps.remove")}
                    </Button>
                  )
                }
              >
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`${label}, ${color}`}
                  // The color is of the chart and not of the interface.
                  style={{ backgroundColor: color }}
                />
              </ColorPicker>
            );
          })}
          {seriesColors.length < MOST_COLORS && (
            <Button
              variant="outline"
              size="icon"
              aria-label={t("editor.addColor")}
              onClick={() =>
                change({
                  seriesColors: [
                    ...seriesColors,
                    seriesColors.at(-1) ?? theme.tokens.textColor,
                  ],
                })
              }
            >
              <PlusIcon />
            </Button>
          )}
        </div>
      </StyleField>
      <StyleField label={t("editor.grid")}>
        <OptionSelect
          label={t("editor.grid")}
          value={grid}
          options={gridLabels}
          onValueChange={(next) => change({ grid: next })}
          className="w-full data-[size=default]:h-9"
        />
      </StyleField>
      <StyleField label={t("editor.lineWidth")}>
        <OptionSelect
          label={t("editor.lineWidth")}
          value={String(lineWidth)}
          options={widths.map((width) => ({
            value: String(width),
            label: t("editor.pixels", { width: number(width) }),
          }))}
          onValueChange={(next) => change({ lineWidth: Number(next) })}
          className="w-full data-[size=default]:h-9"
        />
      </StyleField>
    </Section>
  );
}

function StyleField({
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
