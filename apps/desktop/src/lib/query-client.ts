import { QueryClient } from "@tanstack/react-query";

/**
 * Data lives in this computer: it works without internet, it only changes
 * through the app, and repeating a failed read gives the same error.
 */
const local = { networkMode: "always", retry: false } as const;

/** Cache of everything read from the database. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      ...local,
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      // The router shows the error in place of the screen.
      throwOnError: true,
    },
    mutations: local,
  },
});
