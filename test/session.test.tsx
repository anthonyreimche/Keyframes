// A run: the selection in capture order, the looks read, each frame between
// keyframes given its blend in one commit, and the panel that drives it.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createMarks } from "../src/marks";
import { KeyframesPanel } from "../src/Panel";
import { initRuntime } from "../src/rt";
import { BLEND_LABEL, createSession } from "../src/session";
import { fakeApi, type FakePhoto } from "./support/fake-api";

afterEach(cleanup);

const at = (second: number) => `2026:11:29 18:00:${String(second).padStart(2, "0")}`;

/** Six frames a second apart, keyframes 1 (exposure 0) and 5 (exposure 2). */
function timelapse(extra: Partial<Record<string, Partial<FakePhoto>>> = {}): FakePhoto[] {
  return [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `f${n}`,
    taken: at(n),
    params: n === 1 ? { exposure: 0 } : n === 5 ? { exposure: 2 } : { exposure: -1 },
    ...extra[`f${n}`],
  }));
}

function setup(photos: FakePhoto[], keyframes = ["f1", "f5"], selection = ["f6", "f3", "f1", "f5", "f2", "f4"]) {
  const rig = fakeApi(photos);
  initRuntime(rig.api);
  const marks = createMarks(rig.api);
  marks.toggle(keyframes);
  const session = createSession(rig.api, marks);
  rig.select(selection);
  return { rig, marks, session };
}

const exposure = (rig: ReturnType<typeof fakeApi>, id: string) => rig.lookOf(id).params.exposure as number;

describe("a run", () => {
  it("blends the frames between keyframes in capture order, in one commit", async () => {
    const { rig, session } = setup(timelapse());
    session.setCurve("linear");
    await session.run();
    expect(rig.commits).toHaveLength(1);
    expect(rig.commits[0].label).toBe(BLEND_LABEL);
    expect(rig.commits[0].patches.map((p) => p.photoId)).toEqual(["f2", "f3", "f4", "f6"]);
    expect([2, 3, 4].map((n) => exposure(rig, `f${n}`))).toEqual([0.5, 1, 1.5]);
    expect(exposure(rig, "f6")).toBe(2);
    expect(session.store.getState().status).toBe("Blended 4 frames between 2 keyframes.");
  });

  it("never changes a keyframe, nor sets the process version", async () => {
    const { rig, session } = setup(timelapse());
    await session.run();
    for (const patch of rig.commits[0].patches) {
      expect(["f1", "f5"]).not.toContain(patch.photoId);
      expect(patch.params).not.toHaveProperty("processVersion");
    }
  });

  it("eases between keyframes by default", async () => {
    const { rig, session } = setup(timelapse());
    await session.run();
    expect(exposure(rig, "f2")).toBeCloseTo(2 * (3 * 0.25 ** 2 - 2 * 0.25 ** 3), 12);
    expect(exposure(rig, "f3")).toBeCloseTo(1, 12);
  });

  it("remembers the curve", () => {
    const { rig, session } = setup(timelapse());
    session.setCurve("linear");
    expect(rig.settings.curve).toBe("linear");
    const again = createSession(rig.api, createMarks(rig.api));
    expect(again.store.getState().curve).toBe("linear");
  });

  it("blends extension values and leaves each frame's computed ones", async () => {
    const photos = timelapse({
      f1: { bag: { "glow.s.amount": 0, "lens.s.profile": [1, 1, 1, 1] } },
      f3: { bag: { "lens.s.profile": [3, 3, 3, 3] } },
      f5: { bag: { "glow.s.amount": 1, "lens.s.profile": [5, 5, 5, 5] } },
    });
    const { rig, session } = setup(photos);
    session.setCurve("linear");
    await session.run();
    expect(rig.lookOf("f3").paramBag).toEqual({ "glow.s.amount": 0.5, "lens.s.profile": [3, 3, 3, 3] });
  });

  it("asks for two keyframes and changes nothing without them", async () => {
    const { rig, session } = setup(timelapse(), ["f1"]);
    await session.run();
    expect(rig.commits).toHaveLength(0);
    expect(session.store.getState().status).toBe("Mark two or more keyframes in the selection.");
  });

  it("lists a frame it can't read and blends the rest", async () => {
    const { rig, session } = setup(timelapse({ f3: { unreadable: "the file is gone" } }));
    await session.run();
    expect(rig.commits[0].patches.map((p) => p.photoId)).toEqual(["f2", "f4", "f6"]);
    expect(session.store.getState().failures).toEqual([{ filename: "f3.NEF", reason: "the file is gone" }]);
    expect(session.store.getState().status).toBe("Blended 3 frames between 2 keyframes. 1 couldn't be read.");
  });

  it("stops with nothing changed when a keyframe can't be read", async () => {
    const { rig, session } = setup(timelapse({ f5: { unreadable: "the file is gone" } }));
    await session.run();
    expect(rig.commits).toHaveLength(0);
    expect(session.store.getState().status).toBe("Couldn't read keyframe f5.NEF: the file is gone. Nothing was changed.");
  });

  it("says so when every frame already has its blend", async () => {
    const { rig, session } = setup(timelapse());
    session.setCurve("linear");
    await session.run();
    rig.commits.length = 0;
    rig.api.catalog.applyParamPatches = async () => 0;
    await session.run();
    expect(session.store.getState().status).toBe("Every frame already has its keyframes' blend.");
  });

  it("writes nothing when stopped while reading", async () => {
    const { rig, session } = setup(timelapse());
    const release = rig.hold();
    const running = session.run();
    expect(session.store.getState().busy).toBe(true);
    session.stop();
    release();
    await running;
    expect(rig.commits).toHaveLength(0);
    expect(session.store.getState()).toMatchObject({ busy: false, status: "Stopped. Nothing was changed." });
  });

  it("writes nothing when stopped after the last look is read, before the commit", async () => {
    const { rig, session } = setup(timelapse());
    const running = session.run();
    setTimeout(() => session.stop(), 0);
    await running;
    expect(rig.commits).toHaveLength(0);
    expect(session.store.getState().status).toBe("Stopped. Nothing was changed.");
  });
});

describe("evening out setting changes", () => {
  /** Eight frames, keyframes 1 and 8 at exposure 0; the shutter doubles after frame 4. */
  function holyGrail(extra: Partial<Record<string, Partial<FakePhoto>>> = {}): FakePhoto[] {
    return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
      id: `f${n}`,
      taken: at(n),
      params: { exposure: 0 },
      exif: { shutterSpeed: n <= 4 ? "1/100" : "1/50", iso: 400, aperture: 8 },
      ...extra[`f${n}`],
    }));
  }
  const ids = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `f${n}`);
  const between = (rig: ReturnType<typeof fakeApi>) => ids.slice(1, 7).map((id) => +exposure(rig, id).toFixed(6));

  it("is off until turned on, and remembered", () => {
    const { rig, session } = setup(holyGrail(), ["f1", "f8"], ids);
    expect(session.store.getState().evenSettings).toBe(false);
    session.setEvenSettings(true);
    expect(rig.settings.evenSettings).toBe(true);
    expect(createSession(rig.api, createMarks(rig.api)).store.getState().evenSettings).toBe(true);
  });

  it("turns the camera's step into a ramp in Exposure", async () => {
    const { rig, session } = setup(holyGrail(), ["f1", "f8"], ids);
    session.setCurve("linear");
    session.setEvenSettings(true);
    await session.run();
    expect(between(rig)).toEqual([0, 0.125, 0.375, -0.375, -0.125, 0]);
    expect(session.store.getState().status).toBe("Blended 6 frames between 2 keyframes. Evened out 1 setting change.");
  });

  it("adds the correction to the keyframes' blend and fades it out at each keyframe", async () => {
    // Keyframe 2 sits on the step's far side, where its own correction isn't zero.
    const photos = holyGrail({ f5: { params: { exposure: 1 } } });
    const { rig, session } = setup(photos, ["f1", "f5"], ids);
    session.setCurve("linear");
    session.setEvenSettings(true);
    await session.run();
    // Blend 0 → 1 over frames 0..4 is i/4; corrections c = [0, 0, .125, .375, -.375]; the
    // keyframes' corrections blend 0 → -.375; frames after f5 hold f5's look plus c − c(f5).
    const expected = [1, 2, 3].map((i) => i / 4 + [0, 0.125, 0.375][i - 1] - (-0.375 * i) / 4);
    expect(ids.slice(1, 4).map((id) => exposure(rig, id))).toEqual(expected.map((v) => expect.closeTo(v, 12)));
    expect(ids.slice(5).map((id) => +exposure(rig, id).toFixed(6))).toEqual([1.25, 1.375, 1.375]);
  });

  it("leaves Exposure to the keyframes' blend when it is off", async () => {
    const { rig, session } = setup(holyGrail(), ["f1", "f8"], ids);
    await session.run();
    expect(between(rig)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("says how many frames had no exposure settings", async () => {
    const { session } = setup(holyGrail({ f3: { exif: { iso: 400, aperture: 8 } } }), ["f1", "f8"], ids);
    session.setEvenSettings(true);
    await session.run();
    expect(session.store.getState().status).toBe(
      "Blended 6 frames between 2 keyframes. Evened out 1 setting change. 1 frame had no exposure settings.",
    );
  });
});

describe("the panel", () => {
  function show(keyframes?: string[], selection?: string[]) {
    const ctx = setup(timelapse(), keyframes, selection);
    render(<KeyframesPanel session={ctx.session} marks={ctx.marks} />);
    return ctx;
  }

  it("counts the keyframes in the selection and offers to blend the rest", () => {
    show();
    const count = screen.getByText("2 keyframes in 6 selected");
    expect(count.getAttribute("data-tone")).toBe("muted");
    expect(count.getAttribute("title")).toBe("Mark keyframes from the grid's menu");
    expect(screen.getByRole("button", { name: "Blend 4 frames" })).toBeTruthy();
  });

  it("asks for keyframes until the selection holds two", () => {
    const { marks } = show(["f1"]);
    const button = screen.getByRole("button", { name: "Mark two or more keyframes" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    act(() => marks.toggle(["f4"]));
    expect(screen.getByRole("button", { name: "Blend 4 frames" })).toBeTruthy();
  });

  it("turns evening out setting changes on and off", () => {
    const { session } = show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Even out setting changes" }));
    expect(session.store.getState().evenSettings).toBe(true);
  });

  it("explains evening out on the switch itself", () => {
    show();
    const toggle = screen.getByRole("checkbox", { name: "Even out setting changes" }).closest("label")!;
    expect(toggle.getAttribute("title")).toMatch(/^Smooth the jumps in brightness/);
  });

  it("switches between Smooth and Linear", () => {
    const { session } = show();
    expect(screen.getByRole("radio", { name: "Smooth" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Linear" }));
    expect(session.store.getState().curve).toBe("linear");
  });

  it("runs, shows progress with Stop, then the summary", async () => {
    const { rig, session } = show();
    const release = rig.hold();
    fireEvent.click(screen.getByRole("button", { name: "Blend 4 frames" }));
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
    await act(async () => {
      release();
      while (session.store.getState().busy) await new Promise((r) => setTimeout(r, 0));
    });
    const summary = screen.getByRole("status");
    expect(summary.textContent).toBe("Blended 4 frames between 2 keyframes.");
    expect(summary.getAttribute("data-tone")).toBe("muted");
  });
  it("can't be stopped once it is writing, and says so", async () => {
    const { rig } = show();
    const release = rig.holdCommit();
    fireEvent.click(screen.getByRole("button", { name: "Blend 4 frames" }));
    await act(async () => {
      while (rig.commits.length === 0) await new Promise((r) => setTimeout(r, 0));
    });
    const stop = screen.getByRole("button", { name: "Stop" }) as HTMLButtonElement;
    expect(stop.disabled).toBe(true);
    expect(stop.getAttribute("title")).toBe("Writing the blends. This can't be stopped");
    await act(async () => {
      release();
      while (screen.queryByRole("status") === null) await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByRole("status").textContent).toBe("Blended 4 frames between 2 keyframes.");
  });

  it("offers Stop while it reads", async () => {
    const { rig, session } = show();
    const release = rig.hold();
    fireEvent.click(screen.getByRole("button", { name: "Blend 4 frames" }));
    const stop = screen.getByRole("button", { name: "Stop" }) as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    expect(stop.getAttribute("title")).toBe("Stop and change nothing");
    await act(async () => {
      release();
      while (session.store.getState().busy) await new Promise((r) => setTimeout(r, 0));
    });
  });

  it("drops the summary when the selection changes", async () => {
    const { rig, session } = show();
    await act(() => session.run());
    expect(screen.getByRole("status")).toBeTruthy();
    act(() => rig.select(["f1", "f2", "f3", "f4", "f5"]));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("drops the list of unread frames when the selection changes", async () => {
    const ctx = setup(timelapse({ f3: { unreadable: "the file is gone" } }));
    render(<KeyframesPanel session={ctx.session} marks={ctx.marks} />);
    await act(() => ctx.session.run());
    expect(screen.getByText("f3.NEF: the file is gone")).toBeTruthy();
    act(() => ctx.rig.select(["f1", "f2"]));
    expect(screen.queryByText("f3.NEF: the file is gone")).toBeNull();
  });

  it("lists the frames it couldn't read under the summary", async () => {
    const ctx = setup(timelapse({ f3: { unreadable: "the file is gone" } }));
    render(<KeyframesPanel session={ctx.session} marks={ctx.marks} />);
    await act(() => ctx.session.run());
    const failure = screen.getByText("f3.NEF: the file is gone");
    expect(failure.getAttribute("data-tone")).toBe("muted");
    expect(failure.closest("li")).toBeTruthy();
  });
});
