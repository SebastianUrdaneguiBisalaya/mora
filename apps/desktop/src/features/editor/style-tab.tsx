import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { OptionSelect } from "#features/data";
import type { ChartTheme } from "@mora/chart-themes";
import { chartContentSchema, type ThemeTokens } from "@mora/core";

import { Section, type TabProps } from "./panel-parts";
import {
  GridField,
  LineWidthField,
  SeriesColorsField,
  StyleField,
} from "./theme-fields";
import { themeKey, useThemes } from "./themes";
import { useAutosave } from "./use-autosave";

const fieldsSchema = chartContentSchema.pick({ style: true });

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
  const { themes } = useThemes();
  const form = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: { style: initial },
  });
  useAutosave(form, onEdit);
  const style = useWatch({ control: form.control, name: "style" });
  const change = (next: Partial<ThemeTokens>) =>
    form.setValue("style", { ...style, ...next });

  const { seriesColors, grid, lineWidth } = { ...theme.tokens, ...style };
  const currentTheme = themes.find(({ tokens }) => isSame(tokens, style));
  const isProject = Object.keys(withoutLabels(style)).length === 0;
  const current = isProject
    ? "project"
    : currentTheme
      ? themeKey(currentTheme.reference)
      : "changed";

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
            ...themes.map(({ reference, name }) => ({
              value: themeKey(reference),
              label: name,
            })),
          ]}
          onValueChange={(next) => {
            const { directLabels } = style;
            const chosen = themes.find(
              ({ reference }) => themeKey(reference) === next,
            );
            form.setValue("style", {
              ...(chosen && withoutLabels(chosen.tokens)),
              ...(directLabels !== undefined && { directLabels }),
            });
          }}
          className="w-full data-[size=default]:h-9"
        />
      </StyleField>
      <SeriesColorsField
        value={seriesColors}
        onValueChange={(next) => change({ seriesColors: next })}
      />
      <GridField
        value={grid}
        onValueChange={(next) => change({ grid: next })}
      />
      <LineWidthField
        value={lineWidth}
        onValueChange={(next) => change({ lineWidth: next })}
      />
    </Section>
  );
}
