import { queryOptions, useQuery } from "@tanstack/react-query";

import { getDatabase } from "../lib/database";

/** The user's profile, or `null` before the onboarding. */
export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => (await getDatabase()).profile.get(),
  // It is read before the router exists, so the app shows its error itself.
  throwOnError: false,
});

/** Reads the profile. */
export const useProfile = () => useQuery(profileQuery);
