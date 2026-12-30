// What the live Goodreads widget adds to the shelf: shared by the reading page and home.

export interface ArrivalGroups {
  readonly recent: readonly string[];
  readonly undated: readonly string[];
}

/**
 * Splits the books the page doesn't have yet. Goodreads lists the newest first, so one above
 * every book we have a date for has just been added; one further down is an old entry that
 * never had a date.
 */
export function groupArrivals(
  liveOrder: readonly string[],
  known: ReadonlySet<string>,
  dated: ReadonlySet<string>,
): ArrivalGroups {
  const firstDated = liveOrder.findIndex((key) => dated.has(key));
  const isFresh = (key: string): boolean => !known.has(key);
  return firstDated === -1
    ? { recent: [], undated: liveOrder.filter(isFresh) }
    : { recent: liveOrder.slice(0, firstDated).filter(isFresh), undated: liveOrder.slice(firstDated).filter(isFresh) };
}

/** The widget's covers are 98px thumbnails ("._SX98_.jpg"): ask for one sharp enough for the shelf. */
export const sharpCoverUrl = (url: string): string => url.replace(/\._S[XY]\d+_(?=\.\w+$)/, "._SY475_");
