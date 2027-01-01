import { queryOptions, useQuery } from "@tanstack/react-query";

import { getDatabase } from "#lib/database";
import type { Id } from "@mora/core";

/** Every query about datasets starts with it, to refresh them together. */
export const datasetsKey = ["datasets"] as const;

const datasetsQuery = (projectId: Id) =>
  queryOptions({
    queryKey: [...datasetsKey, projectId],
    queryFn: async () =>
      (await getDatabase()).datasets.listByProject(projectId),
  });

/** Reads the tables of a project. */
export const useDatasets = (projectId: Id) =>
  useQuery(datasetsQuery(projectId));
