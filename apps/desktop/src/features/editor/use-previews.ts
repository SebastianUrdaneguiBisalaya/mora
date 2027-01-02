import {
  useQueries,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useDeferredValue, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useDataEngine } from "#features/data";
import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useFormatter, usePreferences } from "#providers/preferences-provider";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import type { Dataset, Piece, Project, ThemeDraft } from "@mora/core";

import {
  contextOf,
  identity,
  maxRows,
  preview,
  thumbnail,
  TooManyRows,
  withDraft,
} from "./preview";
import { tokensOfDraft } from "./themes";

type Preview = Awaited<ReturnType<typeof preview>>;

/** Cache drawings independently of positions, selection and viewport changes. */
export function usePreviews(
  current: Project,
  pieces: Piece[],
  datasets: Dataset[] | undefined,
  currentDraft: ThemeDraft | null,
) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const engine = useDataEngine();
  // Changing the brand or the theme keeps the canvas while the new one is read.
  const project = useDeferredValue(current);
  const draft = tokensOfDraft(useDeferredValue(currentDraft), project.theme);
  const queries = useQueryClient();
  const preferences = usePreferences();
  const { data: saved, dataUpdatedAt } = useSuspenseQuery({
    queryKey: ["identity", project.brandId, project.theme],
    queryFn: () => identity(project),
    // Brands and themes are edited in other screens.
    staleTime: 0,
  });
  const style = withDraft(saved, draft);
  const contextFor = (piece: Piece) =>
    contextOf(piece, project, datasets ?? [], engine, preferences, style);
  const results = useQueries({
    queries: pieces.map((piece) => ({
      queryKey: [
        "preview",
        piece.id,
        piece.format,
        piece.content,
        project.steps,
        datasets,
        preferences,
        project.theme,
        project.brandId,
        draft,
        dataUpdatedAt,
      ],
      enabled: datasets !== undefined,
      queryFn: () => preview(piece, contextFor(piece)),
      gcTime: 15000,
      // The last drawing stays until the new one is ready, so it does not blink.
      placeholderData: () =>
        queries
          .getQueryCache()
          .findAll({ queryKey: ["preview", piece.id] })
          .toSorted(
            (one, other) => other.state.dataUpdatedAt - one.state.dataUpdatedAt,
          )
          .map((query) => queries.getQueryData<Preview>(query.queryKey))
          .find((data) => data !== undefined),
      throwOnError: false,
    })),
    combine: (all) => ({
      ready: all.every((q) => !q.isPending && !q.isPlaceholderData),
      urls: all.flatMap((q) => (q.data ? [q.data.url] : [])),
      drawings: all.map(({ data, error }) => ({
        url: data?.url,
        composed: data,
        message:
          error instanceof TooManyRows
            ? t("editor.large", { limit: number(maxRows) })
            : data?.isMapMissing
              ? t("editor.missingMap")
              : error || data?.failed
                ? t("editor.problem")
                : data?.warning
                  ? t("editor.warning")
                  : undefined,
      })),
    }),
  });
  const { mutate } = useDataMutation({
    scope: "thumbnail-" + project.id,
    mutationFn: async ({
      snapshot,
      urls,
    }: {
      snapshot: Piece[];
      urls: string[];
    }) => {
      const svg = urls.length ? await thumbnail(snapshot, urls) : null;
      await (await getDatabase()).projects.saveThumbnail(project.id, svg);
    },
    invalidates: [[...projectsKey, "list"]],
    result: () => null,
  });
  // Once scheduled the final write must survive navigation back to projects.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    if (results.ready) {
      const urls = results.urls.length === pieces.length ? results.urls : [];
      timer.current = setTimeout(() => mutate({ snapshot: pieces, urls }), 450);
    }
  }, [mutate, pieces, results.ready, results.urls]);
  return {
    engine,
    /** What a piece is drawn with now, to write it to a file. */
    contextFor,
    theme: style.theme,
    /** The theme as it is saved, without the changes of the user. */
    savedTheme: saved.theme,
    source: style.source,
    color: style.theme.tokens.seriesColors[0] ?? style.theme.tokens.textColor,
    drawings: results.drawings,
  };
}
/** What the canvas and the panel show of each piece. */
export type Previews = ReturnType<typeof usePreviews>;
