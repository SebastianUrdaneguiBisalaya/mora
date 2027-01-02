import { queryOptions, useQuery } from "@tanstack/react-query";

import { getDatabase } from "#lib/database";
import type { Id } from "@mora/core";

/** Every query about datasets starts with it, to refresh them together. */
export const datasetsKey = ["datasets"] as const;

const RECENT_FILES = 3;

const datasetsQuery = (projectId: Id) =>
  queryOptions({
    queryKey: [...datasetsKey, "project", projectId],
    queryFn: async () =>
      (await getDatabase()).datasets.listByProject(projectId),
  });

/** Reads the tables of a project. */
export const useDatasets = (projectId: Id) =>
  useQuery(datasetsQuery(projectId));

/** Reads the files used last in any project. */
export const useRecentFiles = () =>
  useQuery({
    queryKey: [...datasetsKey, "recent"],
    queryFn: async () =>
      (await getDatabase()).datasets.listRecentFiles(RECENT_FILES),
    // Deleting a project, done elsewhere, also changes them.
    refetchOnMount: "always",
  });
