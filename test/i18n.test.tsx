// Keyframes in the interface's language (Safelight 3.2.11). Its text is keyed
// by the English: the panel, the badge, the grid menu and the run's summary
// read it through api.i18n, and what it registers (the panel's title, the
// shortcut) Safelight translates under the same keys. Every locale file
// translates every key the extension shows; en.json holds only the English
// plural forms.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import manifest from "../safelight.json";
import { activate, deactivate } from "../src/index";
import { createMarks } from "../src/marks";
import { KeyframesPanel } from "../src/Panel";
import { initRuntime } from "../src/rt";
import type { CatalogPhoto } from "../src/safelight";
import { createSession } from "../src/session";
import { fakeApi, type FakePhoto, type Message } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, Message> => JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const forms = (message: Message): string[] =>
  typeof message === "string" ? [message] : Object.values(message).filter((form) => form !== undefined);
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => {
  cleanup();
  deactivate();
});

const at = (second: number) => `2026:11:29 18:00:${String(second).padStart(2, "0")}`;

/** Eight frames a second apart, all at exposure 0; the shutter doubles after frame 4. */
function frames(extra: Partial<Record<string, Partial<FakePhoto>>> = {}): FakePhoto[] {
  return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
    id: `f${n}`,
    taken: at(n),
    params: { exposure: 0 },
    exif: { shutterSpeed: n <= 4 ? "1/100" : "1/50", iso: 400, aperture: 8 },
    ...extra[`f${n}`],
  }));
}
const IDS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `f${n}`);

function setup(photos: FakePhoto[], keyframes = ["f1", "f8"], options: Parameters<typeof fakeApi>[1] = {}) {
  const rig = fakeApi(photos, options);
  initRuntime(rig.api);
  const marks = createMarks(rig.api);
  marks.toggle(keyframes);
  const session = createSession(rig.api, marks);
  rig.select(IDS);
  render(<KeyframesPanel session={session} marks={marks} />);
  return { rig, marks, session };
}

/** Every key Keyframes shows: what it registers, the badge and the grid menu,
 *  and what the panel asks for in each state it has, every summary included. */
async function shownKeys(): Promise<Set<string>> {
  const keys = new Set<string>([manifest.name]);
  const rig = fakeApi([{ id: "a" }, { id: "b" }]);
  activate(rig.api);
  for (const p of rig.panels) keys.add(p.title);
  for (const k of rig.keybindings) keys.add(k.label);
  const label = rig.menuItems[0].label;
  if (typeof label === "function") {
    label(["a"]);
    rig.menuItems[0].onClick(["a"]);
    label(["a"]);
  }
  const Badge = rig.badges[0].component;
  render(<Badge photo={{ id: "a" } as CatalogPhoto} />);
  for (const k of rig.asked) keys.add(k);
  cleanup();
  deactivate();

  const runs: (() => Promise<Set<string>>)[] = [
    // Too few keyframes: the button asks for more, and a run says why it stopped.
    async () => {
      const ctx = setup(frames(), ["f1"]);
      await act(() => ctx.session.run());
      return ctx.rig.asked;
    },
    // A frame that can't be read, a setting change evened out and a frame with no exposure settings.
    async () => {
      const ctx = setup(frames({ f3: { unreadable: "gone" }, f6: { exif: { iso: 400, aperture: 8 } } }));
      act(() => ctx.session.setEvenSettings(true));
      await act(() => ctx.session.run());
      return ctx.rig.asked;
    },
    async () => {
      const ctx = setup(frames({ f8: { unreadable: "gone" } }));
      await act(() => ctx.session.run());
      return ctx.rig.asked;
    },
    // Every frame already blended.
    async () => {
      const ctx = setup(frames());
      ctx.rig.api.catalog.applyParamPatches = async () => 0;
      await act(() => ctx.session.run());
      return ctx.rig.asked;
    },
    // A run that fails as it writes.
    async () => {
      const ctx = setup(frames());
      ctx.rig.api.catalog.applyParamPatches = async () => {
        throw new Error("disk full");
      };
      await act(() => ctx.session.run());
      return ctx.rig.asked;
    },
    // Stopped while reading, then while writing.
    async () => {
      const ctx = setup(frames());
      const release = ctx.rig.hold();
      fireEvent.click(screen.getByRole("button", { name: "Blend 6 frames" }));
      ctx.session.stop();
      await act(async () => {
        release();
        while (ctx.session.store.getState().busy) await new Promise((r) => setTimeout(r, 0));
      });
      const hold = ctx.rig.holdCommit();
      fireEvent.click(screen.getByRole("button", { name: "Blend 6 frames" }));
      await act(async () => {
        while (ctx.rig.commits.length === 0) await new Promise((r) => setTimeout(r, 0));
      });
      await act(async () => {
        hold();
        while (ctx.session.store.getState().busy) await new Promise((r) => setTimeout(r, 0));
      });
      return ctx.rig.asked;
    },
  ];
  for (const run of runs) {
    for (const k of await run()) keys.add(k);
    cleanup();
  }
  return keys;
}

describe("Keyframes in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", async () => {
    const keys = [...(await shownKeys())].sort();
    for (const code of manifest.languages.available.filter((c) => c !== "en")) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) for (const form of forms(table[k])) expect(placeholders(form), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("gives English only the plural forms of keys it shows", async () => {
    const keys = await shownKeys();
    for (const [k, message] of Object.entries(locale("en"))) {
      expect(keys.has(k), k).toBe(true);
      expect(typeof message, k).toBe("object");
      for (const form of forms(message)) expect(placeholders(form), k).toEqual(placeholders(k));
    }
  });

  it("counts, offers the run and sums it up in the language in use", async () => {
    const de = locale("de");
    const ctx = setup(frames(), ["f1", "f8"], { language: "de", messages: de });
    expect(screen.getByText("2 Keyframes von 8 ausgewählten")).toBeTruthy();
    expect(screen.getByRole("radio", { name: String(de.Smooth) })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "6 Bilder überblenden" }));
    await act(async () => {
      while (ctx.session.store.getState().busy) await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByRole("status").textContent).toBe("6 Bilder zwischen 2 Keyframes überblendet.");
    expect(ctx.rig.commits[0].label).toBe("Blend keyframes");
  });

  it("picks the singular where the count is one, in English too", () => {
    setup(frames(), ["f1"], { language: "fr", messages: locale("fr") });
    expect(screen.getByText("1 image clé sur 8 sélectionnées")).toBeTruthy();
    cleanup();
    setup(frames(), ["f1"]);
    expect(screen.getByText("1 keyframe in 8 selected")).toBeTruthy();
  });
});
