// The look a frame gets from the keyframes around it: what blends, what is
// held from the earlier keyframe, and what each frame keeps as its own.

import { describe, expect, it } from "vitest";
import { blendAt, descriptorRules, type Keyframe, type Look } from "../src/blend";
import type { DevelopParams, ParamDescriptor } from "../src/safelight";

const descriptor = (
  qualifiedKey: string,
  glslType: ParamDescriptor["glslType"],
  value: ParamDescriptor["default"],
  computed = false,
  range?: ParamDescriptor["range"],
) => ({ qualifiedKey, glslType, default: value, computed, range }) as ParamDescriptor;

const DESCRIPTORS = new Map(
  [
    descriptor("glow.s.amount", "float", 0, false, { min: 0, max: 1 }),
    descriptor("glow.s.tint", "vec3", [1, 1, 1]),
    descriptor("glow.s.active", "float", 0),
    descriptor("glow.s.mode", "int", 0),
    descriptor("glow.s.on", "bool", false),
    descriptor("glow.s.kind", "float", 0, false, { min: 0, max: 2, step: 1 }),
    descriptor("glow.s.radius", "float", 1, false, { min: 0, max: 15, step: 0.1 }),
    descriptor("glow.s.strength", "float", 0, false, { min: 0, max: 100, step: 1 }),
    descriptor("lens.s.profile", "vec4", [0, 0, 0, 0], true),
  ].map((d) => [d.qualifiedKey, d]),
);
const rules = descriptorRules((key) => DESCRIPTORS.get(key));

const look = (params: Record<string, unknown>, paramBag: Record<string, unknown> = {}): Look => ({
  params: { processVersion: 2, ...params } as Partial<DevelopParams>,
  paramBag,
});
const key = (index: number, l: Look): Keyframe => ({ index, look: l });

describe("blendAt between two keyframes", () => {
  const frames = [key(0, look({ exposure: 0, contrast: 10 })), key(10, look({ exposure: 2, contrast: 10 }))];

  it("draws a straight line with Linear", () => {
    expect(blendAt(frames, 5, "linear", rules).params.exposure).toBeCloseTo(1, 12);
    expect(blendAt(frames, 2, "linear", rules).params.exposure).toBeCloseTo(0.4, 12);
  });

  it("eases in and out with Smooth", () => {
    const at = (i: number) => blendAt(frames, i, "smooth", rules).params.exposure as number;
    expect(at(5)).toBeCloseTo(1, 12);
    expect(at(1)).toBeCloseTo(2 * (3 * 0.01 - 2 * 0.001), 12);
    expect(at(1)).toBeLessThan(0.2);
    expect(at(9)).toBeGreaterThan(1.8);
  });

  it("keeps a value both keyframes share exactly", () => {
    expect(blendAt(frames, 3, "smooth", rules).params.contrast).toBe(10);
  });

  it("gives frames before the first keyframe its look, and after the last the last one's", () => {
    const shifted = [key(4, look({ exposure: 0 })), key(8, look({ exposure: 2 }))];
    expect(blendAt(shifted, 0, "smooth", rules).params.exposure).toBe(0);
    expect(blendAt(shifted, 12, "linear", rules).params.exposure).toBe(2);
  });

  it("never sets the process version", () => {
    expect(blendAt(frames, 5, "linear", rules).params).not.toHaveProperty("processVersion");
  });
});

describe("blendAt through several keyframes with Smooth", () => {
  const ramp = [key(0, look({ exposure: 0 })), key(10, look({ exposure: 1 })), key(20, look({ exposure: 3 }))];

  it("passes through each keyframe without stopping in a steady climb", () => {
    const at = (i: number) => blendAt(ramp, i, "smooth", rules).params.exposure as number;
    expect(at(10)).toBe(1);
    // A tangent at the middle keyframe: frames just either side move at a rate
    // between the two segments' slopes, not zero.
    expect(at(11) - at(9)).toBeGreaterThan(0.1);
    for (let i = 0; i < 20; i++) expect(at(i + 1)).toBeGreaterThanOrEqual(at(i));
  });

  it("never overshoots a keyframe at a peak", () => {
    const peak = [key(0, look({ exposure: 0 })), key(5, look({ exposure: 1 })), key(10, look({ exposure: 0 }))];
    for (let i = 0; i <= 10; i++) {
      const v = blendAt(peak, i, "smooth", rules).params.exposure as number;
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("stays monotone between keyframes spaced unevenly", () => {
    const uneven = [key(0, look({ exposure: 0 })), key(2, look({ exposure: 1 })), key(30, look({ exposure: 1.2 }))];
    let last = -Infinity;
    for (let i = 0; i <= 30; i++) {
      const v = blendAt(uneven, i, "smooth", rules).params.exposure as number;
      expect(v).toBeGreaterThanOrEqual(last - 1e-12);
      expect(v).toBeLessThanOrEqual(1.2 + 1e-12);
      last = v;
    }
  });
});

describe("blendAt by kind of value", () => {
  it("blends nested settings key by key and arrays of the same length element by element", () => {
    const a = look({ crop: { x: 0, y: 0, width: 1, height: 1 }, toneCurve: { rgb: [{ x: 0, y: 0 }, { x: 1, y: 1 }] } });
    const b = look({ crop: { x: 0.2, y: 0, width: 0.8, height: 1 }, toneCurve: { rgb: [{ x: 0, y: 0.2 }, { x: 1, y: 1 }] } });
    const out = blendAt([key(0, a), key(2, b)], 1, "linear", rules).params;
    expect(out.crop).toEqual({ x: 0.1, y: 0, width: 0.9, height: 1 });
    expect(out.toneCurve).toEqual({ rgb: [{ x: 0, y: 0.1 }, { x: 1, y: 1 }] });
  });

  it("holds the earlier keyframe's value where the shapes differ", () => {
    const a = look({ toneCurve: { rgb: [{ x: 0, y: 0 }, { x: 1, y: 1 }] } });
    const b = look({ toneCurve: { rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.6 }, { x: 1, y: 1 }] } });
    expect(blendAt([key(0, a), key(2, b)], 1, "linear", rules).params.toneCurve).toEqual(a.params.toneCurve);
  });

  it("holds strings, booleans and nulls from the earlier keyframe", () => {
    const a = look({ uprightMode: "off", displayTransform: null, transform: { flipH: false, scale: 100 } });
    const b = look({ uprightMode: "auto", displayTransform: "agx", transform: { flipH: true, scale: 120 } });
    const out = blendAt([key(0, a), key(4, b)], 3, "linear", rules).params;
    expect(out.uprightMode).toBe("off");
    expect(out.displayTransform).toBeNull();
    expect(out.transform).toEqual({ flipH: false, scale: 115 });
  });

  it("matches masks by id and blends the ones both keyframes have", () => {
    const mask = (id: string, opacity: number, angle: number) => ({ id, opacity, components: [{ id: `${id}-c`, linear: { angle } }] });
    const a = look({ masks: [mask("sky", 100, 0)] });
    const b = look({ masks: [mask("sky", 50, 10)] });
    expect(blendAt([key(0, a), key(2, b)], 1, "linear", rules).params.masks).toEqual([mask("sky", 75, 5)]);
  });

  it("holds the earlier keyframe's masks when their ids don't line up", () => {
    const a = look({ masks: [{ id: "sky", opacity: 100 }] });
    const b = look({ masks: [{ id: "ground", opacity: 50 }] });
    expect(blendAt([key(0, a), key(2, b)], 1, "linear", rules).params.masks).toEqual(a.params.masks);
  });

  it("keeps the earlier keyframe's extra keys and blends the keys both share", () => {
    const a = look({ masks: [{ id: "m", opacity: 100, hsl: { hue: 4 } }] });
    const b = look({ masks: [{ id: "m", opacity: 0 }] });
    expect(blendAt([key(0, a), key(2, b)], 1, "linear", rules).params.masks).toEqual([{ id: "m", opacity: 50, hsl: { hue: 4 } }]);
  });
});

describe("blendAt on extension values", () => {
  it("blends float uniforms, a missing one counting as its default", () => {
    const a = look({}, { "glow.s.amount": 0.4, "glow.s.tint": [1, 0.5, 0] });
    const b = look({}, {});
    const bag = blendAt([key(0, a), key(2, b)], 1, "linear", rules).paramBag;
    expect(bag["glow.s.amount"]).toBeCloseTo(0.2, 12);
    expect(bag["glow.s.tint"]).toEqual([1, 0.75, 0.5]);
  });

  it("holds int and bool uniforms from the earlier keyframe", () => {
    const a = look({}, { "glow.s.mode": 0, "glow.s.on": false });
    const b = look({}, { "glow.s.mode": 2, "glow.s.on": true });
    expect(blendAt([key(0, a), key(2, b)], 1, "linear", rules).paramBag).toMatchObject({ "glow.s.mode": 0, "glow.s.on": false });
  });

  it("holds a float slider that moves in whole steps, a mode or a count, and blends a finer one", () => {
    const a = look({}, { "glow.s.kind": 0, "glow.s.radius": 2 });
    const b = look({}, { "glow.s.kind": 2, "glow.s.radius": 4 });
    const bag = blendAt([key(0, a), key(2, b)], 1, "linear", rules).paramBag;
    expect(bag["glow.s.kind"]).toBe(0);
    expect(bag["glow.s.radius"]).toBeCloseTo(3, 12);
  });

  it("blends a 0 to 100 slider that moves in ones, as most extension sliders do", () => {
    const a = look({}, { "glow.s.strength": 20 });
    const b = look({}, { "glow.s.strength": 60 });
    const frames = [key(0, a), key(4, b)];
    expect(blendAt(frames, 2, "linear", rules).paramBag["glow.s.strength"]).toBe(40);
    expect(blendAt(frames, 1, "linear", rules).paramBag["glow.s.strength"]).toBe(30);
  });

  it("lands a blended slider value on the slider's step", () => {
    const strength = blendAt([key(0, look({}, { "glow.s.strength": 20 })), key(3, look({}, { "glow.s.strength": 60 }))], 1, "smooth", rules);
    expect(Number.isInteger(strength.paramBag["glow.s.strength"])).toBe(true);
    const radius = blendAt([key(0, look({}, { "glow.s.radius": 2 })), key(3, look({}, { "glow.s.radius": 2.5 }))], 1, "linear", rules);
    expect(radius.paramBag["glow.s.radius"]).toBe(2.2);
  });

  it("lands a blended value inside a mask's bag on the slider's step", () => {
    const a = look({ masks: [{ id: "m", bag: { "glow.s.strength": 0 } }] });
    const b = look({ masks: [{ id: "m", bag: { "glow.s.strength": 10 } }] });
    expect(blendAt([key(0, a), key(3, b)], 1, "linear", rules).params.masks).toEqual([{ id: "m", bag: { "glow.s.strength": 3 } }]);
  });

  it("holds a single float with no slider range, an on/off flag, and blends a vector without one", () => {
    const a = look({}, { "glow.s.active": 0, "glow.s.tint": [0, 0, 0] });
    const b = look({}, { "glow.s.active": 1, "glow.s.tint": [1, 1, 1] });
    const bag = blendAt([key(0, a), key(2, b)], 1, "linear", rules).paramBag;
    expect(bag["glow.s.active"]).toBe(0);
    expect(bag["glow.s.tint"]).toEqual([0.5, 0.5, 0.5]);
  });

  it("leaves computed values and values no installed extension describes to each frame", () => {
    const a = look({}, { "lens.s.profile": [1, 2, 3, 4], "gone.s.x": 1 });
    const b = look({}, { "lens.s.profile": [5, 6, 7, 8], "gone.s.x": 3 });
    const bag = blendAt([key(0, a), key(2, b)], 1, "linear", rules).paramBag;
    expect(bag).not.toHaveProperty("lens.s.profile");
    expect(bag).not.toHaveProperty("gone.s.x");
  });

  it("puts a described value only the frame holds back to its default", () => {
    const frames = [key(0, look({})), key(2, look({}))];
    expect(blendAt(frames, 1, "linear", rules, { "glow.s.amount": 0.9, "lens.s.profile": [1, 1, 1, 1] }).paramBag).toEqual({
      "glow.s.amount": 0,
    });
  });

  it("holds an int uniform inside a mask's bag rather than blending it", () => {
    const a = look({ masks: [{ id: "m", bag: { "glow.s.amount": 0, "glow.s.mode": 1 } }] });
    const b = look({ masks: [{ id: "m", bag: { "glow.s.amount": 1, "glow.s.mode": 3 } }] });
    expect(blendAt([key(0, a), key(2, b)], 1, "linear", rules).params.masks).toEqual([
      { id: "m", bag: { "glow.s.amount": 0.5, "glow.s.mode": 1 } },
    ]);
  });
});
