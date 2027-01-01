import { useQuery } from "@tanstack/react-query";

import { getDatabase } from "#lib/database";
import { imageUrl } from "#utils/read-photo";
import type { Id } from "@mora/core";

/** Address of a stored image, or `undefined` while it is read or if there is none. */
export const useImageUrl = (id: Id | null): string | undefined => {
  const { data } = useQuery({
    queryKey: ["images", id],
    queryFn: async () => (id ? (await getDatabase()).images.get(id) : null),
    // Whoever shows an image has something to show without it.
    throwOnError: false,
  });
  return data ? imageUrl(data) : undefined;
};
