import { z } from "zod";

/** Most items a single page can have. */
export const MAX_PAGE_SIZE = 200;

/**
 * Asks for a part of a list. Repositories, the data engine and the MCP tools
 * share it, so a screen or an agent reads any list the same way.
 *
 * It uses a position and not a cursor because a table with a million rows must
 * be able to jump to any of them.
 */
export const pageRequestSchema = z.object({
  /** How many items to skip. */
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
});
export type PageRequest = z.input<typeof pageRequestSchema>;

/** Part of a list. */
export interface Page<T> {
  items: T[];
  offset: number;
  /** Items of the whole list, not of this page. */
  total: number;
}

/** Schema of a page, to validate the ones that come from outside. */
export const pageSchema = <Item extends z.ZodType>(item: Item) =>
  z.object({
    items: z.array(item),
    offset: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  });

/** Where the next page starts, or `null` if this is the last one. */
export const nextOffset = ({
  items,
  offset,
  total,
}: Page<unknown>): number | null => {
  const next = offset + items.length;
  return items.length > 0 && next < total ? next : null;
};

/** Reads every page. Only for lists that are short by nature, like the brands. */
export const readAllPages = async <T>(
  read: (request: PageRequest) => Promise<Page<T>>,
): Promise<T[]> => {
  const all: T[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    // Each page depends on where the previous one ended.
    // oxlint-disable-next-line no-await-in-loop
    const page: Page<T> = await read({ offset, limit: MAX_PAGE_SIZE });
    all.push(...page.items);
    offset = nextOffset(page);
  }
  return all;
};
