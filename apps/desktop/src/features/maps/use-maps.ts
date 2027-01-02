import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { MapIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { getDatabase } from "#lib/database";
import { queryClient } from "#lib/query-client";
import { useFormatter } from "#providers/preferences-provider";
import { useProgressToast } from "#shared/components/progress-toast";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { describeError } from "#utils/describe-error";
import { fileName } from "#utils/file-name";
import { type Id, type MoraMap, readAllPages } from "@mora/core";
import { IpcError, mapFiles, type MapProgress } from "@mora/ipc";
import {
  type Area,
  type CatalogMap,
  MapFileError,
  nameProperties,
  type NameProperty,
  readAreas,
  readCatalog,
  readDownload,
  textOf,
  toShapes,
} from "@mora/maps";
import type { OwnMap } from "@mora/visualization";

const mapsKey = ["maps"] as const;
const downloadKey = ["map-download"] as const;
/** Charts with a map that changed are drawn again. */
const previewKey = ["preview"] as const;

/** The maps the user downloaded or imported. */
export const useMaps = () =>
  useQuery({
    queryKey: [...mapsKey, "list"],
    queryFn: async () => readAllPages((await getDatabase()).maps.list),
  });

/** A map ready to draw, or `null` if it was deleted. */
export const readOwnMap = (id: Id): Promise<OwnMap | null> =>
  queryClient.fetchQuery({
    queryKey: [...mapsKey, "drawing", id],
    queryFn: async () => {
      const { maps } = await getDatabase();
      const [map, shapes] = await Promise.all([
        maps.get(id),
        maps.getShapes(id),
      ]);
      return map && shapes ? { shapes, credit: map.credit } : null;
    },
    staleTime: Infinity,
  });

/** The maps that can be downloaded. Reading them needs internet, so use it only when asked. */
export const useCatalog = () =>
  useQuery({
    queryKey: ["map-catalog"],
    queryFn: async () => readCatalog(await mapFiles.catalog()),
    throwOnError: false,
  });

/** Brings the content of a map with a toast that shows its progress. */
const useMapReader = () => {
  const { t } = useTranslation();
  const { fileSize } = useFormatter();
  const progressToast = useProgressToast();

  return {
    read: async (
      title: string,
      bring: (job: Parameters<typeof mapFiles.read>[1]) => Promise<string>,
      id: string,
    ) => {
      const show = ({ received, total }: MapProgress) =>
        progressToast.show(id, {
          title,
          icon: MapIcon,
          // Without the size of the file there is no percentage to show.
          done: total ? Math.min(1, received / total) : 0,
          description: total
            ? t("maps.received", {
                received: fileSize(received),
                total: fileSize(total),
              })
            : fileSize(received),
          onCancel: () => void mapFiles.cancel(id),
        });
      show({ received: 0, total: null });
      let isReading = true;
      try {
        return await bring({
          id,
          onProgress: (progress) => {
            // A late message must not bring the toast back.
            if (isReading) show(progress);
          },
        });
      } finally {
        isReading = false;
      }
    },
    fail: (id: string, name: string, error: unknown) =>
      error instanceof IpcError && error.code === "cancelled"
        ? progressToast.finish(id, "info", t("maps.cancelled"), {
            description: name,
          })
        : progressToast.finish(id, "error", t("maps.failed", { name }), {
            description: describeError(error, t),
          }),
    succeed: (id: string, name: string) =>
      progressToast.finish(id, "success", t("maps.added"), {
        description: name,
      }),
    dismiss: progressToast.dismiss,
  };
};

interface Download {
  id: string;
  map: CatalogMap;
  /** In the language of the user. */
  name: string;
}

/** Downloads a map of the catalog and keeps it. */
export const useDownloadMap = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const reader = useMapReader();
  const { mutate } = useMutation({
    mutationKey: downloadKey,
    mutationFn: async ({ id, map, name }: Download) => {
      const text = await reader.read(
        t("maps.downloading", { name }),
        (job) => mapFiles.download(map.url, job),
        id,
      );
      const shapes = readDownload(text, map.level);
      return (await getDatabase()).maps.create(
        {
          name: name.slice(0, 120),
          source: {
            kind: "download",
            country: map.country,
            level: map.level,
          },
          credit: map.credit,
          placeCount: shapes.features.length,
        },
        shapes,
      );
    },
    onSuccess: async (_, { id, name }) => {
      reader.succeed(id, name);
      await client.invalidateQueries({ queryKey: mapsKey });
    },
    onError: (error, { id, name }) => reader.fail(id, name, error),
  });
  return (map: CatalogMap, name: string) =>
    mutate({ id: crypto.randomUUID(), map, name });
};

/** What the dialog shows of a download. The cache of mutations has no types. */
const pendingSchema = z.object({ map: z.object({ url: z.string() }) });

/** Addresses of the maps being downloaded. */
export const usePendingDownloads = () =>
  useMutationState({
    filters: { mutationKey: downloadKey, status: "pending" },
    select: ({ state }) => pendingSchema.parse(state.variables).map.url,
  });

/** A file that was read and waits for the user to say what names its places. */
export interface MapFile {
  fileName: string;
  areas: Area[];
  /** From most to least likely. There is at least one. */
  properties: [NameProperty, ...NameProperty[]];
}

/** Asks for a file and reads it. */
export const useReadMapFile = (onRead: (file: MapFile) => void) => {
  const { t } = useTranslation();
  const reader = useMapReader();
  const { mutate, isPending } = useMutation({
    mutationFn: async ({
      id,
      path,
      name,
    }: {
      id: string;
      path: string;
      name: string;
    }): Promise<MapFile> => {
      const text = await reader.read(
        t("maps.reading", { name }),
        (job) => mapFiles.read(path, job),
        id,
      );
      const areas = readAreas(text);
      const [first, ...others] = nameProperties(areas);
      if (!first) throw new MapFileError("no-names");
      return { fileName: name, areas, properties: [first, ...others] };
    },
    onSuccess: (file, { id }) => {
      reader.dismiss(id);
      onRead(file);
    },
    onError: (error, { id, name }) => reader.fail(id, name, error),
  });
  return {
    isPending,
    choose: async () => {
      const path = await mapFiles.choose(t("maps.files"));
      if (path !== null)
        mutate({
          id: crypto.randomUUID(),
          path,
          name: fileName(path),
        });
    },
  };
};

/** Keeps a map of the user, with the property that names its places. */
export const useImportMap = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({
      file,
      property,
      ...draft
    }: {
      file: MapFile;
      property: string;
      name: string;
      credit: string;
    }) => {
      const shapes = toShapes(file.areas, {
        name: (properties) => textOf(properties[property]),
      });
      return (await getDatabase()).maps.create(
        {
          ...draft,
          source: { kind: "import", fileName: file.fileName },
          placeCount: shapes.features.length,
        },
        shapes,
      );
    },
    invalidates: [mapsKey],
    result: ({ name }) => ({ title: t("maps.added"), description: name }),
  });
};

/** Deletes a map, with undo. The charts that use it say that it is missing. */
export const useDeleteMap = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({ id }: MoraMap) =>
      (await getDatabase()).maps.delete(id),
    invalidates: [mapsKey, previewKey],
    result: (_, { id, name }) => ({
      title: t("maps.deleted"),
      description: name,
      undo: async () => (await getDatabase()).maps.restore(id),
    }),
  });
};

/** How many pieces use a map, counted when it is asked. */
export const countPieces = async (id: Id) =>
  (await getDatabase()).maps.countPieces(id);
