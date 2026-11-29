// The order frames run in: capture time, then file name, undated frames last.

import { describe, expect, it } from "vitest";
import { captureOrder } from "../src/order";

interface Item {
  name: string;
  time: number | null;
}

const order = (items: Item[]) =>
  captureOrder(
    items,
    (i) => i.time,
    (i) => i.name,
  ).map((i) => i.name);

describe("captureOrder", () => {
  it("puts frames in capture order, whatever order they came in", () => {
    expect(
      order([
        { name: "c", time: 3000 },
        { name: "a", time: 1000 },
        { name: "b", time: 2000 },
      ]),
    ).toEqual(["a", "b", "c"]);
  });

  it("orders frames taken in the same instant by file name, numbers by value", () => {
    expect(
      order([
        { name: "IMG_10.CR3", time: 1000 },
        { name: "IMG_9.CR3", time: 1000 },
        { name: "IMG_8.CR3", time: 0 },
      ]),
    ).toEqual(["IMG_8.CR3", "IMG_9.CR3", "IMG_10.CR3"]);
  });

  it("puts frames without a time after the rest, by file name", () => {
    expect(
      order([
        { name: "z", time: null },
        { name: "y", time: 5 },
        { name: "b", time: null },
        { name: "x", time: 9 },
      ]),
    ).toEqual(["y", "x", "b", "z"]);
  });
});
