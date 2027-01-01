import { useQueries, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useDataEngine } from "#features/data";
import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useFormatter, usePreferences } from "#providers/preferences-provider";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import type { Dataset, Piece, Project } from "@mora/core";

import { identity, maxRows, preview, thumbnail, TooManyRows } from "./preview";

/** Cache drawings independently of positions, selection and viewport changes. */
export function usePreviews(
  project: Project,
  pieces: Piece[],
  datasets?: Dataset[],
) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const engine = useDataEngine();
  const preferences = usePreferences();
  const { data: style, dataUpdatedAt } = useSuspenseQuery({
    queryKey: ["identity", project.brandId, project.theme],
    queryFn: () => identity(project),
    // Brands and themes are edited in other screens.
    staleTime: 0,
  });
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
        dataUpdatedAt,
      ],
      enabled: datasets !== undefined,
      queryFn: () =>
        preview(piece, project, datasets ?? [], engine, preferences, style),
      gcTime: 15000,
      throwOnError: false,
    })),
    combine: (queries) => ({
      ready: queries.every((q) => !q.isPending),
      urls: queries.flatMap((q) => (q.data ? [q.data.url] : [])),
      drawings: queries.map(({ data, error }) => ({
        url: data?.url,
        message:
          error instanceof TooManyRows
            ? t("editor.large", { limit: number(maxRows) })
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
    color: style.theme.tokens.seriesColors[0] ?? style.theme.tokens.textColor,
    drawings: results.drawings,
  };
}
