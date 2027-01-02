import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { getDatabase } from "#lib/database";
import { usePreferences } from "#providers/preferences-provider";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { type AgentPermissions, nextOffset } from "@mora/core";

import { renewKey } from "./server-store";

const permissionsKey = ["agents", "permissions"] as const;
/** Every query about what agents did starts with it. */
export const activityKey = ["agents", "activity"] as const;

/** What the user lets their agents do. */
export const useAgentPermissions = () =>
  useQuery({
    queryKey: permissionsKey,
    queryFn: async () => (await getDatabase()).agents.getPermissions(),
  });

/** Turns permissions on or off. */
export const useUpdatePermissions = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async (changes: Partial<AgentPermissions>) =>
      (await getDatabase()).agents.updatePermissions(changes),
    invalidates: [permissionsKey],
    result: () => ({ title: t("settings.saved") }),
    // Each change starts from the stored ones, so they must not overlap.
    scope: "agent-permissions",
  });
};

/** Replaces the key of the agents. */
export const useRenewKey = () => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: renewKey,
    invalidates: [],
    result: () => ({ title: t("agents.renewed") }),
  });
};

/** What agents did today, the last first. */
export const useTodayActivity = () => {
  const { timeZone } = usePreferences();
  return useInfiniteQuery({
    queryKey: [...activityKey, timeZone],
    queryFn: async ({ pageParam }) =>
      (await getDatabase()).agents.listToday(timeZone, { offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    // The day may have changed since it was read.
    staleTime: 0,
  });
};
