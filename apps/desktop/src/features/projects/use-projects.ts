import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
} from "@tanstack/react-query";

import { getDatabase } from "#lib/database";
import { type Id, nextOffset } from "@mora/core";

import type { ProjectsSearch } from "./projects-search";

/** Every query about projects starts with it, to refresh them together. */
export const projectsKey = ["projects"] as const;

const projectsQuery = ({ search, brand }: ProjectsSearch) =>
  infiniteQueryOptions({
    queryKey: [...projectsKey, "list", { search, brand }],
    queryFn: async ({ pageParam }) =>
      (await getDatabase()).projects.list({
        search,
        brandId: brand,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    // The list does not blink while the user types.
    placeholderData: keepPreviousData,
  });

/** Reads the projects that match, page by page. */
export const useProjects = (search: ProjectsSearch) =>
  useInfiniteQuery(projectsQuery(search));

/** One project, or `null` if it does not exist. */
export const projectQuery = (id: Id) =>
  queryOptions({
    queryKey: [...projectsKey, "one", id],
    queryFn: async () => (await getDatabase()).projects.get(id),
  });
