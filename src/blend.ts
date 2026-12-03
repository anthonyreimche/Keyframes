// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// The look a frame gets from the keyframes around it. Both keyframes' looks are
// walked together: numbers blend, objects blend over the keys both hold, and
// arrays of one shape blend element by element (by id when the elements carry
// one). Anything else keeps the earlier keyframe's value.

import type { DevelopParams, ParamDescriptor } from "./safelight";

export type Curve = "smooth" | "linear";

export interface Look {
  params: Partial<DevelopParams>;
  /** The runtime param bag: extension values by qualified key. */
  paramBag: Record<string, unknown>;
}

/** A keyframe: its place in the sequence and its look. */
export interface Keyframe {
  index: number;
  look: Look;
}

/** What a frame is given: settings, and the bag keys it takes from its keyframes. */
export interface Blend {
  params: Partial<DevelopParams>;
  /** The runtime param bag: extension values by qualified key. */
  paramBag: Record<string, unknown>;
}

/** How an extension value takes part: blended, held from the earlier keyframe,
 *  or left as each frame has it. */
export type BagRule = "blend" | "hold" | "own";

export interface Rules {
  bagRule(key: string): BagRule;
  defaultOf(key: string): unknown;
  /** A bag key met inside a value (a mask's bag) that must not blend. */
  holdsNested(key: string): boolean;
  /** A blended value of `key` put on its slider's step, since the slider prints it as stored. */
  snap(key: string, value: unknown): unknown;
}

const FLOAT_TYPES: ReadonlySet<string> = new Set(["float", "vec2", "vec3", "vec4", "mat3", "mat4"]);

/** The most whole steps a mode's or small count's slider spans. Ordinary
 *  sliders that move in ones span far more (0 to 100, -100 to 100). */
const MODE_STEPS = 16;

/** Whether a value can sit between two settings: a float uniform, unless its
 *  slider picks one of a few whole positions (a mode such as 0, 1, 2, or a small
 *  count) or it is a single float with no slider range at all (an on/off flag). */
function blends(d: ParamDescriptor): boolean {
  if (!FLOAT_TYPES.has(d.glslType)) return false;
  if (d.glslType === "float" && !d.length && !d.range) return false;
  const step = d.range?.step ?? 0;
  return !(step >= 1 && d.range && (d.range.max - d.range.min) / step <= MODE_STEPS);
}

const decimalsOf = (n: number) => (String(n).split(".")[1] ?? "").length;

function onStep(value: unknown, min: number, step: number): unknown {
  if (Array.isArray(value)) return value.map((v) => onStep(v, min, step));
  if (!isNumber(value)) return value;
  const snapped = min + Math.round((value - min) / step) * step;
  return Number(snapped.toFixed(Math.max(decimalsOf(min), decimalsOf(step))));
}

/** Rules from the descriptors of the installed extensions' values: values that
 *  can sit between two settings blend, others hold, and computed values or
 *  values no installed extension describes stay each frame's own. */
export function descriptorRules(describe: (key: string) => ParamDescriptor | undefined): Rules {
  return {
    bagRule(key) {
      const d = describe(key);
      if (!d || d.computed) return "own";
      return blends(d) ? "blend" : "hold";
    },
    defaultOf: (key) => describe(key)?.default,
    holdsNested(key) {
      const d = describe(key);
      return d !== undefined && (d.computed || !blends(d));
    },
    snap(key, value) {
      const range = describe(key)?.range;
      return range?.step && range.step > 0 ? onStep(value, range.min, range.step) : value;
    },
  };
}

/** Where one segment sits: the frame positions of the keyframes before, at
 *  either end of, and after it, and how far along it the frame is. */
interface Span {
  xPrev: number | null;
  xA: number;
  xB: number;
  xNext: number | null;
  t: number;
  curve: Curve;
}

type Plain = Record<string, unknown>;

const isPlain = (v: unknown): v is Plain => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const idOf = (v: unknown): string | undefined => (isPlain(v) && typeof v.id === "string" ? v.id : undefined);

/** A shape-preserving tangent (Fritsch–Carlson) at a keyframe between slopes
 *  `d0` over `h0` frames and `d1` over `h1`: zero at a peak or a flat. */
function tangent(d0: number, h0: number, d1: number, h1: number): number {
  if (d0 * d1 <= 0) return 0;
  const w1 = 2 * h1 + h0;
  const w2 = h1 + 2 * h0;
  return (w1 + w2) / (w1 / d0 + w2 / d1);
}

function blendNumber(a: number, b: number, prev: unknown, next: unknown, s: Span): number {
  if (a === b) return a;
  const { t } = s;
  if (s.curve === "linear") return a + (b - a) * t;
  const h = s.xB - s.xA;
  const d = (b - a) / h;
  const mA = s.xPrev !== null && isNumber(prev) ? tangent((a - prev) / (s.xA - s.xPrev), s.xA - s.xPrev, d, h) : 0;
  const mB = s.xNext !== null && isNumber(next) ? tangent(d, h, (next - b) / (s.xNext - s.xB), s.xNext - s.xB) : 0;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * mA + (-2 * t3 + 3 * t2) * b + (t3 - t2) * h * mB;
}

/** The neighbour's element matching `a[i]`: by id in id-keyed arrays, else at
 *  the same place in an array of the same length. */
function neighbourAt(neighbour: unknown, a: unknown[], i: number, byId: boolean): unknown {
  if (!Array.isArray(neighbour)) return undefined;
  if (byId) return neighbour.find((el) => idOf(el) === idOf(a[i]));
  return neighbour.length === a.length ? neighbour[i] : undefined;
}

function walk(a: unknown, b: unknown, prev: unknown, next: unknown, s: Span, rules: Rules): unknown {
  if (isNumber(a) && isNumber(b)) return blendNumber(a, b, prev, next, s);
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return a;
    const byId = a.length > 0 && a.every((el) => idOf(el) !== undefined);
    if (byId && a.some((el, i) => idOf(el) !== idOf(b[i]))) return a;
    return a.map((el, i) => walk(el, b[i], neighbourAt(prev, a, i, byId), neighbourAt(next, a, i, byId), s, rules));
  }
  if (isPlain(a) && isPlain(b)) {
    const out: Plain = {};
    for (const [key, value] of Object.entries(a)) {
      out[key] =
        key in b && !rules.holdsNested(key)
          ? rules.snap(key, walk(value, b[key], isPlain(prev) ? prev[key] : undefined, isPlain(next) ? next[key] : undefined, s, rules))
          : value;
    }
    return out;
  }
  return a;
}

/** The look frame `index` gets from `keyframes` (two or more, in order): the
 *  first keyframe's before it, the last one's after, and a blend between. Its
 *  settings, without the process version, and the bag keys it takes: those of
 *  the keyframes and of `ownBag` (the frame's own bag) that installed
 *  extensions describe and don't compute. */
export function blendAt(keyframes: readonly Keyframe[], index: number, curve: Curve, rules: Rules, ownBag: Plain = {}): Blend {
  const k = Math.max(0, keyframes.findIndex((_, i) => i === keyframes.length - 1 || keyframes[i + 1].index > index));
  const A = keyframes[k];
  const B = keyframes[Math.min(k + 1, keyframes.length - 1)];
  const P = keyframes[k - 1];
  const N = keyframes[k + 2];
  const t = B.index === A.index ? 0 : Math.min(1, Math.max(0, (index - A.index) / (B.index - A.index)));
  const span: Span = { xPrev: P?.index ?? null, xA: A.index, xB: B.index, xNext: N?.index ?? null, t, curve };

  const params = walk(A.look.params, B.look.params, P?.look.params, N?.look.params, span, rules) as Partial<DevelopParams>;
  delete params.processVersion;

  const keys = new Set([...keyframes.flatMap((kf) => Object.keys(kf.look.paramBag)), ...Object.keys(ownBag)]);
  const paramBag: Plain = {};
  for (const key of keys) {
    const rule = rules.bagRule(key);
    if (rule === "own") continue;
    const at = (kf: Keyframe | undefined) => (kf ? (kf.look.paramBag[key] ?? rules.defaultOf(key)) : undefined);
    paramBag[key] = rule === "hold" ? at(A) : rules.snap(key, walk(at(A), at(B), at(P), at(N), span, rules));
  }
  return { params, paramBag };
}
