import { useTranslation } from "react-i18next";

import { getDatabase } from "#lib/database";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import type { Profile } from "@mora/core";
import type { Draft, NewImage } from "@mora/database";

import { profileQuery } from "./use-profile";

/** Changes some fields of the profile. The interface follows them at once. */
export const useUpdateProfile = () => {
  const { i18n } = useTranslation();
  return useDataMutation({
    mutationFn: async ({
      newPhoto,
      ...changes
    }: Partial<Draft<Profile>> & { newPhoto?: NewImage }) =>
      (await getDatabase()).profile.update(changes, newPhoto),
    invalidates: [profileQuery.queryKey],
    // In the new language, when that is what changed.
    result: ({ language }) => ({
      title: i18n.t("settings.saved", { lng: language }),
    }),
    // Each change starts from the stored profile, so they must not overlap.
    scope: "profile",
  });
};
