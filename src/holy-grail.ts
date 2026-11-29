// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// Evening out setting changes: a day-to-night time-lapse shot with the
// shutter, aperture or ISO stepped every so often jumps in brightness at each
// step. Each frame's camera exposure is read from its EXIF, runs of equal
// settings are plateaus, and the correction turns the steps into a ramp
// through the plateaus' middles.

export interface ExposureReading {
  seconds: number | null;
  iso?: number;
  aperture?: number;
}

/** Readings within this many stops of a plateau's first frame are on it. */
const SAME_SETTINGS = 0.05;

const usable = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Each frame's camera exposure in stops, log2(t · ISO / N²), on a scale where
 *  only differences mean anything. A factor no frame records is left out (a
 *  manual lens has no aperture); a frame that lacks one the others record has
 *  no reading. */
export function cameraStops(readings: readonly ExposureReading[]): (number | null)[] {
  const anyIso = readings.some((r) => usable(r.iso));
  const anyAperture = readings.some((r) => usable(r.aperture));
  return readings.map((r) => {
    if (!usable(r.seconds)) return null;
    if (anyIso && !usable(r.iso)) return null;
    if (anyAperture && !usable(r.aperture)) return null;
    let stops = Math.log2(r.seconds);
    if (anyIso) stops += Math.log2(r.iso!);
    if (anyAperture) stops -= 2 * Math.log2(r.aperture!);
    return stops;
  });
}

export interface StepCorrections {
  /** Stops to add to each frame's Exposure; zero for a frame without a reading. */
  corrections: number[];
  /** How many setting changes there were: plateaus less one. */
  steps: number;
  /** Frames without a reading. */
  unread: number;
}

/** The corrections that take the camera's steps out of `stops` (in frame
 *  order): the smooth curve runs straight through each plateau's middle frame
 *  at its exposure and is flat before the first middle and after the last;
 *  each frame's correction is that curve less its own exposure. */
export function stepCorrections(stops: readonly (number | null)[]): StepCorrections {
  const plateaus: { middle: number; stops: number }[] = [];
  let run: { first: number; last: number; stops: number } | null = null;
  const close = () => run && plateaus.push({ middle: (run.first + run.last) / 2, stops: run.stops });
  stops.forEach((value, i) => {
    if (value === null) return;
    if (run && Math.abs(value - run.stops) <= SAME_SETTINGS) run.last = i;
    else {
      close();
      run = { first: i, last: i, stops: value };
    }
  });
  close();

  const smoothAt = (i: number): number => {
    if (i <= plateaus[0].middle) return plateaus[0].stops;
    const k = plateaus.findIndex((p) => p.middle >= i);
    if (k < 0) return plateaus[plateaus.length - 1].stops;
    const a = plateaus[k - 1];
    const b = plateaus[k];
    return a.stops + ((b.stops - a.stops) * (i - a.middle)) / (b.middle - a.middle);
  };

  return {
    corrections: stops.map((value, i) => (value === null || plateaus.length < 2 ? 0 : smoothAt(i) - value)),
    steps: Math.max(0, plateaus.length - 1),
    unread: stops.filter((value) => value === null).length,
  };
}
