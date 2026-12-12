// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// The running extension: the curve and run state in one store, and the
// engine's ties to Safelight (the selection, each photo's stored look, the
// value descriptors, the catalogue commit). The panel only reads the store and
// calls this.

import { descriptorRules, type Curve } from "./blend";
import { run, type EngineDeps, type Failure, type RunResult } from "./engine";
import type { Marks } from "./marks";
import type { AppStore, CatalogPhoto, SafelightAPI } from "./safelight";

export const EXTENSION_ID = "keyframes";
export const BLEND_LABEL = "Blend keyframes";

export interface KeyframesState {
  curve: Curve;
  evenSettings: boolean;
  busy: boolean;
  /** The commit is running and can no longer be stopped. */
  writing: boolean;
  progress: { done: number; total: number } | null;
  status: string;
  failures: Failure[];
  /** The selection the status and failures describe. */
  statusFor: ReadonlySet<string>;
}

export interface Session {
  store: AppStore<KeyframesState>;
  run(): Promise<void>;
  stop(): void;
  setCurve(curve: Curve): void;
  setEvenSettings(on: boolean): void;
}

type Translate = SafelightAPI["i18n"]["t"];

/** The run's outcome in the language in use as it ends: one message a sentence. */
function summary(res: RunResult, t: Translate): string {
  if (res.error) {
    return "unreadKeyframe" in res.error
      ? t("Couldn't read keyframe {filename}: {reason}. Nothing was changed.", { ...res.error.unreadKeyframe })
      : t("Mark two or more keyframes in the selection.");
  }
  if (res.cancelled) return t("Stopped. Nothing was changed.");
  const parts = [
    res.changed === 0
      ? t("Every frame already has its keyframes' blend.")
      : t("Blended {count} frames between {keyframes} keyframes.", { count: res.changed, keyframes: res.keyframes }),
  ];
  if (res.steps) parts.push(t("Evened out {count} setting changes.", { count: res.steps }));
  if (res.unread) parts.push(t("{count} frames had no exposure settings.", { count: res.unread }));
  if (res.failures.length) parts.push(t("{count} couldn't be read.", { count: res.failures.length }));
  return parts.join(" ");
}

export function createSession(api: SafelightAPI, marks: Marks): Session {
  const catalog = api.stores.useCatalogStore;
  const store = api.stores.create<KeyframesState>()(() => ({
    curve: api.settings.get<Curve>("curve", "smooth") === "linear" ? "linear" : "smooth",
    evenSettings: api.settings.get<unknown>("evenSettings", false) === true,
    busy: false,
    writing: false,
    progress: null,
    status: "",
    failures: [],
    statusFor: new Set<string>(),
  }));

  let abort: AbortController | null = null;
  const photoOf = (id: string): CatalogPhoto | undefined => catalog.getState().photos.find((p) => p.id === id);

  const deps: EngineDeps = {
    getLook: (id) => api.catalog.getLook(id),
    commit: (patches, label) => api.catalog.applyParamPatches(patches, label),
    isKeyframe: (id) => marks.has(id),
    nameOf: (id) => photoOf(id)?.filename ?? id,
    timeOf: (id) => {
      const photo = photoOf(id);
      return photo ? api.library.captureTimeMs(photo.exif) : null;
    },
    exposureOf: (id) => {
      const exif = photoOf(id)?.exif;
      return { seconds: exif ? api.library.shutterSeconds(exif) : null, iso: exif?.iso, aperture: exif?.aperture };
    },
    rules: descriptorRules((key) => api.params.get(key)),
  };

  return {
    store,
    async run() {
      if (store.getState().busy) return;
      abort = new AbortController();
      const ids = [...catalog.getState().selectedIds];
      store.setState({ busy: true, progress: null, status: "", failures: [], statusFor: new Set(ids) });
      try {
        const res = await run(
          {
            ids,
            curve: store.getState().curve,
            evenSettings: store.getState().evenSettings,
            label: BLEND_LABEL,
            signal: abort.signal,
            onProgress: (done, total) => store.setState({ progress: { done, total } }),
            onWriting: () => store.setState({ writing: true }),
          },
          deps,
        );
        store.setState({ status: summary(res, api.i18n.t), failures: res.failures });
      } catch (error) {
        store.setState({ status: api.i18n.t("The run failed: {reason}", { reason: error instanceof Error ? error.message : String(error) }) });
      } finally {
        abort = null;
        store.setState({ busy: false, writing: false, progress: null });
      }
    },
    stop: () => abort?.abort(),
    setCurve(curve) {
      store.setState({ curve });
      api.settings.set("curve", curve);
    },
    setEvenSettings(on) {
      store.setState({ evenSettings: on });
      api.settings.set("evenSettings", on);
    },
  };
}
