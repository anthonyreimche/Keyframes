// Which photos are keyframes: kept in the extension's settings, shared with
// other windows, and dropped for photos the catalogue no longer holds.

import { describe, expect, it } from "vitest";
import { createMarks, MARKS_KEY } from "../src/marks";
import { fakeApi } from "./support/fake-api";

describe("keyframe marks", () => {
  it("marks photos and remembers them", () => {
    const rig = fakeApi([]);
    const marks = createMarks(rig.api);
    marks.toggle(["a", "b"]);
    expect(marks.has("a")).toBe(true);
    expect(marks.has("c")).toBe(false);
    expect(rig.settings[MARKS_KEY]).toEqual(["a", "b"]);
  });

  it("starts from the marks it remembered", () => {
    const rig = fakeApi([]);
    rig.settings[MARKS_KEY] = ["x"];
    expect(createMarks(rig.api).has("x")).toBe(true);
  });

  it("marks all the targets unless every one is marked, then unmarks them", () => {
    const rig = fakeApi([]);
    const marks = createMarks(rig.api);
    marks.toggle(["a"]);
    marks.toggle(["a", "b"]);
    expect([marks.has("a"), marks.has("b")]).toEqual([true, true]);
    marks.toggle(["a", "b"]);
    expect([marks.has("a"), marks.has("b")]).toEqual([false, false]);
    expect(rig.settings[MARKS_KEY]).toEqual([]);
  });

  it("follows a change another window made", () => {
    const rig = fakeApi([]);
    const marks = createMarks(rig.api);
    rig.changeSetting(MARKS_KEY, ["far"]);
    expect(marks.has("far")).toBe(true);
    expect(marks.store.getState().ids.has("far")).toBe(true);
  });

  it("reads only photo ids from what it remembered", () => {
    const rig = fakeApi([]);
    rig.settings[MARKS_KEY] = ["ok", 3, null];
    expect([...createMarks(rig.api).store.getState().ids]).toEqual(["ok"]);
    rig.settings[MARKS_KEY] = "nonsense";
    expect(createMarks(rig.api).store.getState().ids.size).toBe(0);
  });

  it("forgets removed photos in one write", async () => {
    const rig = fakeApi([]);
    const marks = createMarks(rig.api);
    marks.toggle(["a", "b", "c"]);
    let writes = 0;
    rig.api.settings.onChange(() => void writes++);
    marks.forget("a");
    marks.forget("b");
    marks.forget("never-marked");
    await Promise.resolve();
    expect(writes).toBe(1);
    expect(rig.settings[MARKS_KEY]).toEqual(["c"]);
  });
});
