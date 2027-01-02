import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { getDatabase } from "#lib/database";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { type UpdateSettings, utcNow } from "@mora/core";
import { updates } from "@mora/ipc";

import { downloadUpdate, findUpdate, updateStore } from "./update-store";

const settingsKey = ["updates", "settings"] as const;
/** Mutations that change nothing of the user, so restarting does not wait for them. */
const ownKey = ["updates"] as const;

/** Whether to look for versions on opening, and when it was last done. */
export const useUpdateSettings = () =>
  useQuery({
    queryKey: settingsKey,
    queryFn: async () => (await getDatabase()).updates.getSettings(),
  });

export const useChangeUpdateSettings = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async (changes: Partial<UpdateSettings>) =>
      (await getDatabase()).updates.updateSettings(changes),
    invalidates: [settingsKey],
    result: () => ({ title: t("settings.saved") }),
    scope: "update-settings",
  });
};

export const useInstalledVersion = () =>
  useQuery({
    queryKey: ["updates", "installed"],
    queryFn: updates.installedVersion,
  });

/**
 * Looks for a new version. On opening the app nobody asked for it, so only a
 * new version is told: without internet nothing is shown.
 */
export const useFindUpdate = ({ isAsked }: { isAsked: boolean }) => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const showError = useErrorToast();
  return useMutation({
    mutationKey: ownKey,
    mutationFn: async () => {
      const isFound = await findUpdate();
      await (
        await getDatabase()
      ).updates.updateSettings({
        lastCheckedAt: utcNow(),
      });
      return isFound;
    },
    onSuccess: async (isFound) => {
      if (isAsked && !isFound) toast.success(t("updates.upToDate"));
      await client.invalidateQueries({ queryKey: settingsKey });
    },
    onError: isAsked ? showError : console.error,
  });
};

/** Waits for the changes that are still being saved. */
const waitForChanges = (client: QueryClient) =>
  new Promise<void>((resolve) => {
    const isSaving = () =>
      client.isMutating({
        predicate: ({ options }) => options.mutationKey !== ownKey,
      }) > 0;
    if (!isSaving()) {
      resolve();
      return;
    }
    const stop = client.getMutationCache().subscribe(() => {
      if (isSaving()) return;
      stop();
      resolve();
    });
  });

/** Replaces the app with the downloaded version and opens it again. */
export const useInstallUpdate = () => {
  const client = useQueryClient();
  return useMutation({
    mutationKey: ownKey,
    mutationFn: async () => {
      await waitForChanges(client);
      await updates.install();
    },
    onError: useErrorToast(),
  });
};

/** Downloads the version. If the dialog was closed, a toast says it is ready. */
export const useDownloadUpdate = ({ onInstall }: { onInstall: () => void }) => {
  const { t } = useTranslation();
  return useMutation({
    mutationKey: ownKey,
    mutationFn: downloadUpdate,
    onSuccess: () => {
      const { isOpen, update } = updateStore.getState();
      if (isOpen || update.status !== "ready") return;
      toast.success(t("updates.readyTitle", { version: update.next.version }), {
        description: t("updates.readyToast"),
        duration: Number.POSITIVE_INFINITY,
        closeButton: true,
        action: { label: t("updates.restart"), onClick: onInstall },
      });
    },
    onError: useErrorToast(),
  });
};
