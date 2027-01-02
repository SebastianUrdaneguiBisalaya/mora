import { useNavigate, useSearch } from "@tanstack/react-router";
import { FolderIcon, PlusIcon, SearchXIcon } from "lucide-react";
import { type ReactNode, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { Screen } from "#shared/components/screen";
import { useShortcut } from "#shared/hooks/use-shortcut";
import { Button } from "@mora/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@mora/ui/components/empty";
import { Skeleton } from "@mora/ui/components/skeleton";

import { ProjectFilters } from "./project-filters";
import { ProjectGrid } from "./project-grid";
import type { ProjectsSearch } from "./projects-search";
import { useCreateProject } from "./use-project-mutations";
import { useProjects } from "./use-projects";

/** Every project of the user. */
export function ProjectsScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search, brand } = useSearch({ from: "/main/projects" });
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useProjects({
    search,
    brand,
  });
  const create = useCreateProject();
  useShortcut(
    "newProject",
    create.isPending ? undefined : () => create.mutate(),
  );

  const setFilters = useCallback(
    (filters: ProjectsSearch) =>
      void navigate({
        to: ".",
        search: (previous) => ({ ...previous, ...filters }),
        replace: true,
      }),
    [navigate],
  );
  const projects = useMemo(
    () => data?.pages.flatMap(({ items }) => items),
    [data],
  );
  const readMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const isFiltered = search !== undefined || brand !== undefined;

  const createButton = (
    <Button disabled={create.isPending} onClick={() => create.mutate()}>
      <PlusIcon data-icon="inline-start" />
      {t("projects.new")}
    </Button>
  );
  return (
    <Screen
      title={t("navigation.projects")}
      actions={
        <>
          <ProjectFilters
            value={{ search, brand }}
            onValueChange={setFilters}
          />
          {createButton}
        </>
      }
    >
      {!projects && <LoadingGrid />}
      {projects && projects.length > 0 && (
        <ProjectGrid
          projects={projects}
          onEndReached={
            hasNextPage && !isFetchingNextPage ? readMore : undefined
          }
        />
      )}
      {projects?.length === 0 &&
        (isFiltered ? (
          <Message
            icon={<SearchXIcon />}
            title={t("projects.noResults")}
            description={t("projects.noResultsDescription")}
          >
            <Button
              variant="outline"
              onClick={() =>
                setFilters({ search: undefined, brand: undefined })
              }
            >
              {t("projects.clear")}
            </Button>
          </Message>
        ) : (
          <Message
            icon={<FolderIcon />}
            title={t("projects.emptyTitle")}
            description={t("projects.emptyDescription")}
          >
            {createButton}
          </Message>
        ))}
    </Screen>
  );
}

/** Shown only if reading takes long enough to be noticed. */
function LoadingGrid() {
  return (
    <div className="grid animate-in grid-cols-3 gap-x-6 gap-y-8 delay-300 duration-200 fill-mode-backwards fade-in">
      {["a", "b", "c", "d", "e", "f"].map((key) => (
        <div key={key} className="flex flex-col gap-3">
          <Skeleton className="h-56 rounded-xl" />
          <Skeleton className="h-10" />
        </div>
      ))}
    </div>
  );
}

function Message({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle className="text-base">{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{children}</EmptyContent>
    </Empty>
  );
}
