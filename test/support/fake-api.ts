// A stand-in Safelight API for unit tests, over real React and zustand. It has
// only what this extension uses: reading any other member throws, naming it.
// Photos hold stored looks; the catalogue's patches land on them, so a second
// run sees the first's.

import * as React from "react";
import { create } from "zustand";
import type {
  ButtonProps,
  CatalogHooksContribution,
  CatalogPhoto,
  DevelopParams,
  ExifData,
  GridMenuItemContribution,
  KeyActionContribution,
  PanelContribution,
  ParamDescriptor,
  ProgressBarProps,
  ToggleProps,
  RowProps,
  SafelightAPI,
  SegmentedControlProps,
  StackProps,
  TextProps,
  ThumbnailBadgeContribution,
} from "../../src/safelight";
import { EXTENSION_ID } from "../../src/session";
import en from "../../locales/en.json";

export interface FakePhoto {
  id: string;
  /** Capture time as EXIF writes it, e.g. "2026:11:29 18:00:05". */
  taken?: string;
  params?: Record<string, unknown>;
  bag?: Record<string, unknown>;
  /** More EXIF: shutterSpeed ("1/N"), iso, aperture. */
  exif?: Partial<ExifData>;
  /** getLook rejects with this. */
  unreadable?: string;
}

export interface Patch {
  photoId: string;
  params?: Partial<DevelopParams>;
  paramBag?: Record<string, unknown>;
}

export interface Rig {
  api: SafelightAPI;
  panels: PanelContribution[];
  badges: ThumbnailBadgeContribution[];
  menuItems: GridMenuItemContribution[];
  keybindings: KeyActionContribution[];
  hooks: CatalogHooksContribution[];
  commits: { patches: Patch[]; label: string }[];
  settings: Record<string, unknown>;
  /** Fire api.settings.onChange as another window's write would. */
  changeSetting(key: string, value: unknown): void;
  select(ids: string[]): void;
  target(ids: string[]): void;
  lookOf(id: string): { params: Record<string, unknown>; paramBag: Record<string, unknown> };
  /** Hold every getLook until the returned function is called. */
  hold(): () => void;
  /** Hold the next commit until the returned function is called. */
  holdCommit(): () => void;
  /** Every key the extension asked api.i18n for, in any language. */
  asked: Set<string>;
}

/** A locale file's message: text, or plural forms picked by `count`. */
export type Message = string | Readonly<{ other: string } & Partial<Record<string, string>>>;

/** Fills `{name}` placeholders and picks a plural form the way core does. */
function format(message: Message, values: Readonly<Record<string, string | number>> | undefined, language: string): string {
  const count = values?.count;
  const text =
    typeof message === "string"
      ? message
      : typeof count === "number"
        ? (message[`=${count}`] ?? message[new Intl.PluralRules(language).select(count)] ?? message.other)
        : message.other;
  return text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));
}

const DESCRIPTORS: ParamDescriptor[] = [
  { qualifiedKey: "glow.s.amount", glslType: "float", default: 0, range: { min: 0, max: 1 }, computed: false },
  { qualifiedKey: "lens.s.profile", glslType: "vec4", default: [0, 0, 0, 0], computed: true },
].map((d) => d as ParamDescriptor);

function exifOf(p: FakePhoto): ExifData {
  return { ...(p.taken ? { dateTimeOriginal: p.taken } : {}), ...p.exif } as ExifData;
}

/** api.library.captureTimeMs for "YYYY:MM:DD HH:MM:SS" only. */
function captureTimeMs(exif: Pick<ExifData, "dateTimeOriginal">): number | null {
  const m = exif.dateTimeOriginal?.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

/** api.library.shutterSeconds for "1/N" and "Ns" only. */
function shutterSeconds(exif: Pick<ExifData, "shutterSpeed">): number | null {
  const m = exif.shutterSpeed?.match(/^1\/(\d+)$/);
  if (m) return 1 / Number(m[1]);
  const s = exif.shutterSpeed?.match(/^(\d+)s$/);
  return s ? Number(s[1]) : null;
}

/** `messages`: the locale file of `language`; a key it lacks falls back to en.json, then to the key. */
export function fakeApi(
  photos: FakePhoto[],
  { language = "en", messages = {} }: { language?: string; messages?: Readonly<Record<string, Message>> } = {},
): Rig {
  const asked = new Set<string>();
  const english: Readonly<Record<string, Message>> = en;
  const t = (key: string, values?: Readonly<Record<string, string | number>>): string => {
    asked.add(key);
    return format(messages[key] ?? english[key] ?? key, values, language);
  };
  const panels: PanelContribution[] = [];
  const badges: ThumbnailBadgeContribution[] = [];
  const menuItems: GridMenuItemContribution[] = [];
  const keybindings: KeyActionContribution[] = [];
  const hooks: CatalogHooksContribution[] = [];
  const commits: Rig["commits"] = [];
  const settings: Record<string, unknown> = {};
  const settingListeners = new Set<(key: string, value: unknown) => void>();
  const looks = new Map(
    photos.map((p) => [p.id, { params: { exposure: 0, processVersion: 2, ...p.params }, paramBag: { ...p.bag } }]),
  );
  const gate: { promise: Promise<void> | null } = { promise: null };
  const commitGate: { promise: Promise<void> | null } = { promise: null };
  let targets: string[] = [];

  const catalog = create<{ photos: CatalogPhoto[]; selectedIds: Set<string> }>()(() => ({
    photos: photos.map((p) => ({ id: p.id, filename: `${p.id}.NEF`, exif: exifOf(p) }) as unknown as CatalogPhoto),
    selectedIds: new Set<string>(),
  }));

  const Button = ({ variant, size: _s, active: _a, full: _f, children, ...rest }: ButtonProps) =>
    React.createElement("button", { ...rest, "data-variant": variant }, children);
  const SegmentedControl = ({ value, onChange, options }: SegmentedControlProps) =>
    React.createElement(
      "div",
      { role: "radiogroup" },
      options.map((o) =>
        React.createElement("button", { key: o.value, role: "radio", "aria-checked": o.value === value, title: o.title, onClick: () => onChange(o.value) }, o.label),
      ),
    );
  const Toggle = ({ checked, onChange, label, ariaLabel, title }: ToggleProps) =>
    React.createElement(
      "label",
      { title },
      React.createElement("input", { type: "checkbox", checked, "aria-label": ariaLabel, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.checked) }),
      label,
    );
  const ProgressBar = ({ value }: ProgressBarProps) => React.createElement("progress", { value }, null);
  const Row = ({ children }: RowProps) => React.createElement("div", null, children);
  const Stack = ({ children, style }: StackProps) => React.createElement("div", { style }, children);
  const Text = ({ tone, role, title, children }: TextProps) =>
    React.createElement("span", { role, title, "data-tone": tone ?? "primary" }, children);
  const ThumbnailBadge = ({ children, title }: { children: React.ReactNode; title?: string }) =>
    React.createElement("span", { title, "data-badge": "" }, children);

  const members = {
    version: 1,
    extensionId: EXTENSION_ID,
    react: React,
    registerPanel: (c: PanelContribution) => void panels.push(c),
    registerThumbnailBadge: (c: ThumbnailBadgeContribution) => void badges.push(c),
    registerGridMenuItem: (c: GridMenuItemContribution) => void menuItems.push(c),
    registerKeybinding: (c: KeyActionContribution) => void keybindings.push(c),
    registerCatalogHooks: (c: CatalogHooksContribution) => void hooks.push(c),
    i18n: {
      t,
      useT: () => t,
      language: () => language,
      useLanguage: () => language,
      onChange: () => () => {},
    },
    settings: {
      get: <T>(key: string, fallback: T): T => (key in settings ? (settings[key] as T) : fallback),
      set: (key: string, value: unknown) => {
        settings[key] = value;
        for (const listener of settingListeners) listener(key, value);
      },
      onChange: (listener: (key: string, value: unknown) => void) => {
        settingListeners.add(listener);
        return () => void settingListeners.delete(listener);
      },
    },
    stores: { useCatalogStore: catalog, create },
    params: {
      get: (key: string) => DESCRIPTORS.find((d) => d.qualifiedKey === key),
    },
    library: { captureTimeMs, shutterSeconds },
    catalog: {
      targetIds: () => targets,
      getLook: async (id: string) => {
        if (gate.promise) await gate.promise;
        const photo = photos.find((p) => p.id === id);
        if (photo?.unreadable) throw new Error(photo.unreadable);
        const look = looks.get(id);
        if (!look) throw new Error(`photo ${id} is not in the catalogue`);
        return structuredClone(look);
      },
      applyParamPatches: async (patches: Patch[], label: string) => {
        commits.push({ patches, label });
        if (commitGate.promise) await commitGate.promise;
        for (const p of patches) {
          const look = looks.get(p.photoId)!;
          look.params = { ...look.params, ...p.params };
          look.paramBag = { ...look.paramBag, ...p.paramBag };
        }
        return patches.length;
      },
    },
    components: { ThumbnailBadge },
    ui: {
      tokens: { textPrimary: "var(--color-text-primary)", textMuted: "var(--color-text-muted)" },
      Button,
      SegmentedControl,
      Toggle,
      ProgressBar,
      Row,
      Stack,
      Text,
    },
  };

  return {
    api: strict(members, "api") as unknown as SafelightAPI,
    panels,
    badges,
    menuItems,
    keybindings,
    hooks,
    commits,
    settings,
    asked,
    changeSetting: (key, value) => {
      settings[key] = value;
      for (const listener of settingListeners) listener(key, value);
    },
    select: (ids) => catalog.setState({ selectedIds: new Set(ids) }),
    target: (ids) => void (targets = ids),
    lookOf: (id) => looks.get(id)!,
    hold: () => {
      let release!: () => void;
      gate.promise = new Promise<void>((resolve) => (release = resolve));
      return () => {
        gate.promise = null;
        release();
      };
    },
    holdCommit: () => {
      let release!: () => void;
      commitGate.promise = new Promise<void>((resolve) => (release = resolve));
      return () => {
        commitGate.promise = null;
        release();
      };
    },
  };
}

/** Wraps a plain object so reading a member it lacks throws, naming the member. */
function strict<T extends object>(target: T, path: string): T {
  return new Proxy(target, {
    get(obj, key, receiver) {
      if (typeof key === "symbol" || key === "then" || key === "toJSON") return Reflect.get(obj, key, receiver);
      if (!(key in obj)) throw new Error(`The fake API has no ${path}.${key}. Add it to test/support/fake-api.ts.`);
      const value: unknown = Reflect.get(obj, key, receiver);
      const isPlainObject = typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
      return isPlainObject && key !== "react" ? strict(value, `${path}.${key}`) : value;
    },
  });
}
