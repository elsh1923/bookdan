// Saved hotels (the wishlist) are kept on the phone and on the server. This is how the server's answer to a sync is applied to the phone's list.

export interface SavedLists {
  saved: string[]; // hotel ids on this phone
  savedRemoved: string[]; // removed here and not yet told to the server
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The server's list replaces the phone's, except for what the guest changed while the sync was on its way; `unsent` says there is such a change.
 * A list that did not change is returned as the very same array: the sync runs when a list changes, so a new copy of the same hotels would make it
 * run again, and again, for as long as the app is open.
 */
export function mergeSaved(local: SavedLists, ids: string[], sent: { add: string[]; remove: string[] }): SavedLists & { unsent: boolean } {
  const addedSince = local.saved.filter((x) => !sent.add.includes(x) && !ids.includes(x));
  const removedSince = local.savedRemoved.filter((x) => !sent.remove.includes(x));
  const saved = [...addedSince, ...ids.filter((x) => !removedSince.includes(x))];
  return {
    saved: sameList(saved, local.saved) ? local.saved : saved,
    savedRemoved: sameList(removedSince, local.savedRemoved) ? local.savedRemoved : removedSince,
    unsent: addedSince.length > 0 || removedSince.length > 0,
  };
}
