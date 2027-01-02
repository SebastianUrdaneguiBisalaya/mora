import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TypeIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { getDatabase } from "#lib/database";
import { checkFont, forgetTypeface, loadOwnTypefaces } from "#lib/typefaces";
import { useFormatter } from "#providers/preferences-provider";
import { useProgressToast } from "#shared/components/progress-toast";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { describeError } from "#utils/describe-error";
import { fileName } from "#utils/file-name";
import { isIncluded } from "@mora/chart-themes";
import { readAllPages } from "@mora/core";
import { typefaceFiles } from "@mora/ipc";

const typefacesKey = ["typefaces"] as const;
/** What is drawn with a typeface and must be drawn again when it changes. */
const drawingKeys = [
  typefacesKey,
  ["preview"],
  ["theme-preview"],
  ["brand-sample"],
] as const;

/** A typeface of the user, with the weights that it has. */
export interface OwnTypeface {
  family: string;
  weights: number[];
}

/** The typefaces of the user, by name. `undefined` while they are read. */
export const useTypefaces = (): OwnTypeface[] | undefined => {
  const { data } = useQuery({
    queryKey: [...typefacesKey, "list"],
    queryFn: async () => readAllPages((await getDatabase()).typefaces.list),
  });
  return useMemo(() => {
    if (!data) return undefined;
    const families = new Map<string, Set<number>>();
    for (const { family, weight } of data)
      families.set(family, (families.get(family) ?? new Set()).add(weight));
    return [...families]
      .map(([family, weights]) => ({
        family,
        weights: [...weights].toSorted((a, b) => a - b),
      }))
      .toSorted((a, b) => a.family.localeCompare(b.family));
  }, [data]);
};

/** Makes typefaces available to the interface, to show samples of them. */
export const useLoadedTypefaces = (names: readonly string[]) =>
  useQuery({
    queryKey: [...typefacesKey, "loaded", names],
    queryFn: async () => {
      await loadOwnTypefaces(names);
      return true;
    },
    enabled: names.length > 0,
    throwOnError: false,
  });

/** Time to read why some files were not added. */
const LONG = 15_000;

/** Asks for files and adds the typefaces that they have. */
export const useAddTypefaces = () => {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const client = useQueryClient();
  const progressToast = useProgressToast();

  const addOne = async (path: string) => {
    const fonts = await typefaceFiles.read(path);
    const included = fonts.find(({ family }) => isIncluded(family));
    if (included)
      return t("typefaces.alreadyIncluded", { name: included.family });
    try {
      await Promise.all(fonts.map(({ content }) => checkFont(content)));
    } catch {
      return t("errors.typeface.damaged");
    }
    await (await getDatabase()).typefaces.add(fonts);
    await Promise.all(
      [...new Set(fonts.map(({ family }) => family))].map(forgetTypeface),
    );
    return null;
  };

  const { mutate, isPending } = useMutation({
    mutationFn: async ({ id, paths }: { id: string; paths: string[] }) => {
      let isCancelled = false;
      const failed: { name: string; reason: string }[] = [];
      let added = 0;
      for (const [index, path] of paths.entries()) {
        if (isCancelled) break;
        const name = fileName(path);
        progressToast.show(id, {
          title: t("typefaces.adding", { count: paths.length }),
          description: name,
          done: index / paths.length,
          icon: TypeIcon,
          onCancel: () => {
            isCancelled = true;
          },
        });
        // One by one: each can weigh several megabytes.
        // oxlint-disable-next-line no-await-in-loop
        const reason = await addOne(path).catch((error: unknown) =>
          describeError(error, t),
        );
        if (reason === null) added += 1;
        else failed.push({ name, reason });
      }
      return { added, failed, isCancelled };
    },
    onSuccess: async ({ added, failed, isCancelled }, { id }) => {
      const reasons = failed.length > 0 && (
        <ul className="flex flex-col gap-1 pt-1">
          {failed.map(({ name, reason }) => (
            <li key={name} className="wrap-anywhere">
              <span className="font-medium text-foreground">{name}</span>
              {`: ${reason}`}
            </li>
          ))}
        </ul>
      );
      const options = {
        description: (
          <>
            {added > 0 && t("typefaces.addedCount", { count: added })}
            {reasons}
          </>
        ),
        duration: failed.length > 0 ? LONG : undefined,
      };
      if (isCancelled)
        progressToast.finish(id, "info", t("typefaces.cancelled"), options);
      else if (failed.length === 0)
        progressToast.finish(id, "success", t("typefaces.added"), options);
      else
        progressToast.finish(
          id,
          added > 0 ? "warning" : "error",
          t("typefaces.failed", {
            failed: number(failed.length),
            count: failed.length,
          }),
          options,
        );
      await Promise.all(
        drawingKeys.map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
    onError: (error, { id }) =>
      progressToast.finish(id, "error", t("errors.title"), {
        description: describeError(error, t),
      }),
  });

  return {
    isPending,
    choose: async () => {
      const paths = await typefaceFiles.choose(t("typefaces.files"));
      if (paths.length > 0) mutate({ id: crypto.randomUUID(), paths });
    },
  };
};

/** Deletes a typeface, with undo. What used it is drawn with the default one. */
export const useDeleteTypeface = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async (family: string) => {
      const ids = await (await getDatabase()).typefaces.deleteFamily(family);
      await forgetTypeface(family);
      return ids;
    },
    invalidates: drawingKeys,
    result: (ids, family) => ({
      title: t("typefaces.deleted"),
      description: family,
      undo: async () => {
        await (await getDatabase()).typefaces.restore(ids);
        await forgetTypeface(family);
      },
    }),
  });
};

/** How many brands, themes and projects use a typeface, counted when it is asked. */
export const countUses = async (family: string) =>
  (await getDatabase()).typefaces.countUses(family);
