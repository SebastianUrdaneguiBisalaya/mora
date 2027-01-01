import { queryOptions, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { type ChartTheme, moraThemeKeys, moraThemes } from "@mora/chart-themes";
import {
  readAllPages,
  type ThemeDraft,
  type ThemeReference,
  type ThemeTokens,
} from "@mora/core";
import { libraryThemes } from "@mora/visualization";

/** Every query about the user's themes starts with it, to refresh them together. */
export const themesKey = ["themes"] as const;

const customThemesQuery = queryOptions({
  queryKey: themesKey,
  queryFn: async () => readAllPages((await getDatabase()).themes.list),
});

/** Number of projects using each theme of the user. It changes with them. */
export const useThemeCounts = () =>
  useQuery({
    queryKey: [...projectsKey, "themes"],
    queryFn: async () => (await getDatabase()).themes.countProjects(),
  });

/** A theme that can be chosen, wherever it comes from. */
export interface ThemeOption extends ChartTheme {
  reference: ThemeReference;
  name: string;
}

/** Every theme: the user's, Mora's and the library's. */
export const useThemes = (): { themes: ThemeOption[]; isPending: boolean } => {
  const { t } = useTranslation();
  const { data: custom = [], isPending } = useQuery(customThemesQuery);
  return {
    isPending,
    themes: [
      ...custom.map(({ id, name, library, tokens }) => ({
        reference: { origin: "custom" as const, id },
        name,
        library,
        tokens,
      })),
      ...moraThemeKeys.map((key) => ({
        reference: { origin: "mora" as const, key },
        name: t(`editor.themes.${key}`),
        library: null,
        tokens: moraThemes[key],
      })),
      ...Object.entries(libraryThemes).map(([key, { label, tokens }]) => ({
        reference: { origin: "library" as const, key },
        name: label,
        library: key,
        tokens,
      })),
    ],
  };
};

/** Tells a theme from the others. */
export const themeKey = (reference: ThemeReference): string =>
  `${reference.origin} ${reference.origin === "custom" ? reference.id : reference.key}`;

/** The changed values, if they are of the theme the project has now. */
export const tokensOfDraft = (
  draft: ThemeDraft | null,
  current: ThemeReference,
): ThemeTokens | undefined =>
  draft && themeKey(draft.reference) === themeKey(current)
    ? draft.tokens
    : undefined;
