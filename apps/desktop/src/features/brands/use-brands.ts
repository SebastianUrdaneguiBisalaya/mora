import { queryOptions, useQuery } from "@tanstack/react-query";

import { getDatabase } from "#lib/database";
import { readAllPages } from "@mora/core";

/** Every brand, to choose one and to show the one of each project. */
export const brandsQuery = queryOptions({
  queryKey: ["brands"],
  queryFn: async () => readAllPages((await getDatabase()).brands.list),
});

/** Reads the brands. */
export const useBrands = () => useQuery(brandsQuery);
