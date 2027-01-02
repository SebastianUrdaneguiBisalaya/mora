import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { brandsQuery } from "#features/brands";
import { getDatabase } from "#lib/database";
import { queryClient } from "#lib/query-client";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { copyName } from "#utils/copy-name";
import { defaultTheme, type Project } from "@mora/core";

import { projectsKey } from "./use-projects";

/** Creates an empty project, with the default brand, and shows it in the list. */
export const createProject = async (name: string): Promise<Project> => {
  const brands = await queryClient.ensureQueryData(brandsQuery);
  const project = await (
    await getDatabase()
  ).projects.create({
    name,
    brandId: brands.find((brand) => brand.useInNewProjects)?.id ?? null,
    theme: defaultTheme,
    themeDraft: null,
    datasetIds: [],
    steps: {},
  });
  await queryClient.invalidateQueries({ queryKey: projectsKey });
  return project;
};

/** Creates a project and opens it. */
export const useCreateProject = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return useDataMutation({
    mutationFn: async () => {
      const project = await createProject(t("projects.untitled"));
      await navigate({
        to: "/projects/$projectId",
        params: { projectId: project.id },
      });
      return project;
    },
    invalidates: [projectsKey],
    result: () => ({ title: t("projects.created") }),
  });
};

/** Changes the name of a project. */
export const useRenameProject = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({ id, name }: Pick<Project, "id" | "name">) =>
      (await getDatabase()).projects.update(id, { name }),
    invalidates: [projectsKey],
    result: ({ name }) => ({
      title: t("projects.renamed"),
      description: name,
    }),
  });
};

/** Copies a project with its pieces. */
export const useDuplicateProject = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({ id, name }: Project) =>
      (await getDatabase()).projects.duplicate(
        id,
        copyName(name, (text) => t("projects.copyName", { name: text })),
      ),
    invalidates: [projectsKey],
    result: ({ name }) => ({
      title: t("projects.duplicated"),
      description: name,
    }),
  });
};

/** Deletes a project. It can be undone until the app is closed. */
export const useDeleteProject = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({ id }: Project) =>
      (await getDatabase()).projects.delete(id),
    invalidates: [projectsKey],
    result: (_, { id, name }) => ({
      title: t("projects.deleted"),
      description: name,
      undo: async () => (await getDatabase()).projects.restore(id),
    }),
  });
};
