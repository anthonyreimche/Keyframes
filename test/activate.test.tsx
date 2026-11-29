// What activate() registers: the Keyframes panel in the Library, the keyframe
// badge, the grid menu item and its action, and the removal hook, each named
// under the manifest's id.

import { cleanup, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import manifest from "../safelight.json";
import { BADGE_ID, KEYBINDING_ID, MENU_ID, PANEL_ID, activate, deactivate } from "../src/index";
import { MARKS_KEY } from "../src/marks";
import { EXTENSION_ID } from "../src/session";
import type { CatalogPhoto } from "../src/safelight";
import { fakeApi } from "./support/fake-api";

afterEach(() => {
  cleanup();
  deactivate();
});

const photo = (id: string) => ({ id }) as CatalogPhoto;

function activated() {
  const rig = fakeApi([{ id: "a" }, { id: "b" }]);
  activate(rig.api);
  return rig;
}

describe("activate", () => {
  it("registers the panel in the Library", () => {
    const rig = activated();
    expect(rig.panels).toHaveLength(1);
    expect(rig.panels[0]).toMatchObject({ id: PANEL_ID, title: "Keyframes", defaultDock: { module: "library" } });
  });

  it("marks and unmarks the targeted photos from the grid menu", () => {
    const rig = activated();
    const item = rig.menuItems.find((m) => m.id === MENU_ID)!;
    const label = item.label as (ids: string[]) => string;
    expect(label(["a"])).toBe("Mark as keyframe");
    item.onClick(["a", "b"]);
    expect(rig.settings[MARKS_KEY]).toEqual(["a", "b"]);
    expect(label(["a", "b"])).toBe("Unmark keyframe");
    expect(label(["a", "c"])).toBe("Mark as keyframe");
    item.onClick(["a", "b"]);
    expect(rig.settings[MARKS_KEY]).toEqual([]);
  });

  it("toggles the target photos from an unbound Library action", () => {
    const rig = activated();
    const action = rig.keybindings.find((k) => k.id === KEYBINDING_ID)!;
    expect(action).toMatchObject({ label: "Toggle keyframe", category: "Library", defaultCombo: "" });
    rig.target(["b"]);
    action.handler();
    expect(rig.settings[MARKS_KEY]).toEqual(["b"]);
  });

  it("badges keyframes only", () => {
    const rig = activated();
    rig.menuItems.find((m) => m.id === MENU_ID)!.onClick(["a"]);
    const Badge = rig.badges.find((b) => b.id === BADGE_ID)!.component;
    render(
      <>
        <Badge photo={photo("a")} />
        <Badge photo={photo("b")} />
      </>,
    );
    expect(screen.getAllByTitle("Keyframe")).toHaveLength(1);
  });

  it("forgets a photo the catalogue removes", async () => {
    const rig = activated();
    rig.menuItems.find((m) => m.id === MENU_ID)!.onClick(["a", "b"]);
    await rig.hooks[0].onPhotoRemove!({ photo: photo("a"), dir: {} as FileSystemDirectoryHandle, fileName: "a.NEF" });
    await Promise.resolve();
    expect(rig.settings[MARKS_KEY]).toEqual(["b"]);
  });

  it("names its contributions under the manifest's id", () => {
    expect(EXTENSION_ID).toBe(manifest.id);
    for (const id of [PANEL_ID, BADGE_ID, MENU_ID, KEYBINDING_ID]) expect(id.startsWith(`${manifest.id}.`)).toBe(true);
    const rig = activated();
    expect(rig.hooks[0].id.startsWith(`${manifest.id}.`)).toBe(true);
  });
});
