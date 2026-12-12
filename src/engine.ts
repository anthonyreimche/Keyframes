// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// One run: the frames in capture order, every look read, and each frame that
// isn't a keyframe given its blend, with the camera's setting steps taken out
// of Exposure when asked, all in one commit.

import { blendAt, type Curve, type Keyframe, type Look, type Rules } from "./blend";
import { cameraStops, stepCorrections, type ExposureReading } from "./holy-grail";
import { captureOrder } from "./order";
import type { DevelopParams } from "./safelight";

export interface Failure {
  filename: string;
  reason: string;
}

export interface FramePatch {
  photoId: string;
  params: Partial<DevelopParams>;
  paramBag: Record<string, unknown>;
}

export interface EngineDeps {
  getLook(id: string): Promise<Look>;
  commit(patches: FramePatch[], label: string): Promise<number>;
  isKeyframe(id: string): boolean;
  nameOf(id: string): string;
  timeOf(id: string): number | null;
  /** The camera's shutter, ISO and aperture for the frame, from its EXIF. */
  exposureOf(id: string): ExposureReading;
  rules: Rules;
}

export interface RunOptions {
  ids: readonly string[];
  curve: Curve;
  /** Take the camera's setting steps out of Exposure. */
  evenSettings: boolean;
  label: string;
  signal?: AbortSignal;
  onProgress?(done: number, total: number): void;
  /** The commit is starting; from here the run can't be stopped. */
  onWriting?(): void;
}

export interface RunResult {
  changed: number;
  keyframes: number;
  /** Setting changes evened out, and frames with no exposure settings to read. */
  steps: number;
  unread: number;
  failures: Failure[];
  cancelled: boolean;
  /** Why nothing ran: fewer than two keyframes, or a keyframe that couldn't be read. */
  error?: { tooFewKeyframes: true } | { unreadKeyframe: Failure };
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** How long reading may hold the thread before letting the panel draw and a
 *  Stop press land. */
const YIELD_MS = 16;

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function run(opts: RunOptions, deps: EngineDeps): Promise<RunResult> {
  const frames = captureOrder(opts.ids, deps.timeOf, deps.nameOf);
  const keyIds = frames.filter(deps.isKeyframe);
  const result: RunResult = { changed: 0, keyframes: keyIds.length, steps: 0, unread: 0, failures: [], cancelled: false };
  if (keyIds.length < 2) return { ...result, error: { tooFewKeyframes: true } };

  const looks = new Map<string, Look>();
  let since = Date.now();
  for (const [done, id] of frames.entries()) {
    if (Date.now() - since >= YIELD_MS) {
      await nextTask();
      since = Date.now();
    }
    if (opts.signal?.aborted) return { ...result, cancelled: true };
    try {
      looks.set(id, await deps.getLook(id));
    } catch (error) {
      if (deps.isKeyframe(id)) return { ...result, error: { unreadKeyframe: { filename: deps.nameOf(id), reason: reasonOf(error) } } };
      result.failures.push({ filename: deps.nameOf(id), reason: reasonOf(error) });
    }
    opts.onProgress?.(done + 1, frames.length);
  }
  await nextTask();
  if (opts.signal?.aborted) return { ...result, cancelled: true };

  const keyframes: Keyframe[] = frames.flatMap((id, index) => (deps.isKeyframe(id) ? [{ index, look: looks.get(id)! }] : []));
  let correction = (_index: number) => 0;
  if (opts.evenSettings) {
    const steps = stepCorrections(cameraStops(frames.map(deps.exposureOf)));
    const atKeyframes = keyframes.map((kf) => ({ index: kf.index, look: { params: { exposure: steps.corrections[kf.index] }, paramBag: {} } }));
    correction = (index) => steps.corrections[index] - (blendAt(atKeyframes, index, opts.curve, deps.rules).params.exposure ?? 0);
    result.steps = steps.steps;
    result.unread = steps.unread;
  }

  const patches: FramePatch[] = frames.flatMap((id, index) => {
    const own = looks.get(id);
    if (deps.isKeyframe(id) || !own) return [];
    const blend = blendAt(keyframes, index, opts.curve, deps.rules, own.paramBag);
    const params = blend.params;
    if (opts.evenSettings && typeof params.exposure === "number") params.exposure += correction(index);
    return [{ photoId: id, params, paramBag: blend.paramBag }];
  });
  if (patches.length > 0) {
    opts.onWriting?.();
    result.changed = await deps.commit(patches, opts.label);
  }
  return result;
}
