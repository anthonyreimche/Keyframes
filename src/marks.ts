// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// Which photos are keyframes: photo ids in the extension's settings, so the
// marks last and every window sees them.

import type { AppStore, SafelightAPI } from "./safelight";

export const MARKS_KEY = "keyframes";

export interface Marks {
  store: AppStore<{ ids: ReadonlySet<string> }>;
  has(id: string): boolean;
  /** Unmark `ids` when every one is a keyframe, else mark them all. */
  toggle(ids: readonly string[]): void;
  /** Drop a removed photo's mark; marks dropped together are written once. */
  forget(id: string): void;
  dispose(): void;
}

const idsFrom = (value: unknown): Set<string> =>
  new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);

export function createMarks(api: SafelightAPI): Marks {
  const store = api.stores.create<{ ids: ReadonlySet<string> }>()(() => ({ ids: idsFrom(api.settings.get<unknown>(MARKS_KEY, [])) }));
  const save = (ids: Set<string>) => {
    store.setState({ ids });
    api.settings.set(MARKS_KEY, [...ids]);
  };
  const stopListening = api.settings.onChange((key, value) => {
    if (key === MARKS_KEY) store.setState({ ids: idsFrom(value) });
  });

  const forgotten = new Set<string>();
  const flush = () => {
    const ids = new Set(store.getState().ids);
    let changed = false;
    for (const id of forgotten) changed = ids.delete(id) || changed;
    forgotten.clear();
    if (changed) save(ids);
  };

  return {
    store,
    has: (id) => store.getState().ids.has(id),
    toggle(targets) {
      if (targets.length === 0) return;
      const ids = new Set(store.getState().ids);
      const unmark = targets.every((id) => ids.has(id));
      for (const id of targets) {
        if (unmark) ids.delete(id);
        else ids.add(id);
      }
      save(ids);
    },
    forget(id) {
      if (forgotten.size === 0) queueMicrotask(flush);
      forgotten.add(id);
    },
    dispose() {
      flush();
      stopListening();
    },
  };
}
