import { queryOptions, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { getDatabase } from "#lib/database";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { type Brand, readAllPages } from "@mora/core";
import type { Draft, NewImage } from "@mora/database";

/** Every query about brands starts with this key so changes refresh them together. */
const brandsKey = ["brands"] as const;
const brandCountsKey = [...brandsKey, "counts"] as const;
const identityKey = ["identity"] as const;
const projectsKey = ["projects"] as const;

/** Every brand, to choose one and to show the one of each project. */
export const brandsQuery = queryOptions({
  queryKey: brandsKey,
  queryFn: async () => readAllPages((await getDatabase()).brands.list),
});

/** Reads the brands. */
export const useBrands = () => useQuery(brandsQuery);

/** Number of active projects using each brand. */
export const useBrandCounts = () =>
  useQuery({
    queryKey: brandCountsKey,
    queryFn: async () => (await getDatabase()).brands.countProjects(),
  });

/** Creates a brand with its initial palette and defaults. */
export const useCreateBrand = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async (draft: Draft<Brand>) =>
      (await getDatabase()).brands.create(draft),
    invalidates: [brandsKey],
    result: ({ name }) => ({
      title: t("brands.created"),
      description: name,
    }),
  });
};

/** Updates fields of an existing brand and refreshes project previews. */
export const useUpdateBrand = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({
      id,
      changes,
    }: {
      id: string;
      changes: Partial<Draft<Brand>>;
      renamed?: boolean;
    }) => (await getDatabase()).brands.update(id, changes),
    invalidates: [brandsKey, identityKey, projectsKey],
    result: ({ name }, { renamed }) => ({
      title: t(renamed ? "brands.renamed" : "brands.updated"),
      description: name,
    }),
  });
};

/** Replaces a brand's logo atomically, with undo back to the previous image. */
export const useSetBrandLogo = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({ id, logo }: { id: string; logo: NewImage }) =>
      (await getDatabase()).brands.setLogo(id, logo),
    invalidates: [brandsKey, identityKey, ["images"]],
    result: ({ brand, previousLogoId }) => ({
      title: t("brands.logoUpdated"),
      description: brand.name,
      undo: async () =>
        (await getDatabase()).brands.restoreLogo(
          brand.id,
          previousLogoId,
          brand.logoId,
        ),
    }),
  });
};

/** Removes a brand's logo atomically, with undo. */
export const useRemoveBrandLogo = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async (id: string) =>
      (await getDatabase()).brands.removeLogo(id),
    invalidates: [brandsKey, identityKey, ["images"]],
    result: ({ brand, previousLogoId }) => ({
      title: t("brands.logoRemoved"),
      description: brand.name,
      undo: async () =>
        (await getDatabase()).brands.restoreLogo(
          brand.id,
          previousLogoId,
          null,
        ),
    }),
  });
};

/** Deletes a brand and unlinks its projects in one transaction, with undo. */
export const useDeleteBrand = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({ id }: Brand) =>
      (await getDatabase()).brands.deleteWithProjects(id),
    invalidates: [brandsKey, projectsKey, identityKey],
    result: (projectIds, { id, name }) => ({
      title: t("brands.deleted"),
      description: name,
      undo: async () =>
        (await getDatabase()).brands.restoreWithProjects(id, projectIds),
    }),
  });
};
