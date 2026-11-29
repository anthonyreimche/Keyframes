// Taking the camera's setting steps out of a time-lapse: each frame's camera
// exposure from its EXIF, plateaus of equal settings, and the correction that
// makes the steps a smooth ramp.

import { describe, expect, it } from "vitest";
import { cameraStops, stepCorrections, type ExposureReading } from "../src/holy-grail";

const reading = (seconds: number | null, iso?: number, aperture?: number): ExposureReading => ({ seconds, iso, aperture });

describe("cameraStops", () => {
  it("is log2 of shutter × ISO / f-number², in stops", () => {
    const [a, b, c] = cameraStops([reading(1 / 100, 100, 4), reading(1 / 50, 100, 4), reading(1 / 100, 100, 2.8)]);
    expect(b! - a!).toBeCloseTo(1, 12);
    expect(c! - a!).toBeCloseTo(Math.log2(16 / 7.84), 12);
  });

  it("leaves out a factor no frame records, as for a manual lens", () => {
    const [a, b] = cameraStops([reading(1 / 100, 100), reading(1 / 100, 200)]);
    expect(b! - a!).toBeCloseTo(1, 12);
  });

  it("has no reading for a frame that lacks a factor the others record", () => {
    expect(cameraStops([reading(1 / 100, 100, 4), reading(1 / 100, undefined, 4), reading(null, 100, 4)])).toEqual([
      Math.log2(1 / 100 * 100 / 16),
      null,
      null,
    ]);
  });
});

describe("stepCorrections", () => {
  it("corrects nothing while the settings stay the same", () => {
    expect(stepCorrections([0, 0, 0, 0])).toEqual({ corrections: [0, 0, 0, 0], steps: 0, unread: 0 });
  });

  it("turns one step into a ramp between the two plateaus' middles", () => {
    // Plateaus [0..3] at 0 (middle 1.5) and [4..7] at 1 (middle 5.5).
    const { corrections, steps } = stepCorrections([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(steps).toBe(1);
    const smooth = corrections.map((c, i) => c + (i < 4 ? 0 : 1));
    expect(smooth.map((v) => +v.toFixed(6))).toEqual([0, 0, 0.125, 0.375, 0.625, 0.875, 1, 1]);
  });

  it("keeps the correction to under half a step", () => {
    const stops = [0, 0, 0, 1 / 3, 1 / 3, 1 / 3, 2 / 3, 2 / 3, 2 / 3, 1, 1, 1];
    const { corrections, steps } = stepCorrections(stops);
    expect(steps).toBe(3);
    for (const c of corrections) expect(Math.abs(c)).toBeLessThanOrEqual(1 / 6 + 1e-12);
    const smooth = corrections.map((c, i) => c + stops[i]);
    for (let i = 1; i < smooth.length; i++) expect(smooth[i]).toBeGreaterThanOrEqual(smooth[i - 1] - 1e-12);
  });

  it("treats readings within 0.05 stops as one plateau", () => {
    expect(stepCorrections([0, 0.02, -0.03, 0.01]).steps).toBe(0);
  });

  it("gives no correction to a frame without a reading and counts it", () => {
    const { corrections, unread } = stepCorrections([0, 0, null, 1, 1]);
    expect(corrections[2]).toBe(0);
    expect(unread).toBe(1);
  });
});
