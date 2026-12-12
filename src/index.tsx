// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// The entry point: Safelight imports dist/index.js and calls activate() once
// with the API, scoped to this extension.

import { createMarks, type Marks } from "./marks";
import { KeyframesPanel } from "./Panel";
import { initRuntime, React } from "./rt";
import type { SafelightAPI, ThumbnailBadgeProps } from "./safelight";
import { EXTENSION_ID, createSession } from "./session";

export const PANEL_ID = `${EXTENSION_ID}.panel`;
export const BADGE_ID = `${EXTENSION_ID}.badge`;
export const MENU_ID = `${EXTENSION_ID}.toggle`;
export const KEYBINDING_ID = `${EXTENSION_ID}.toggle-keyframe`;

let marks: Marks | null = null;

export function activate(host: SafelightAPI): void {
  initRuntime(host);
  const current = createMarks(host);
  marks = current;
  const session = createSession(host, current);

  function KeyframeBadge({ photo }: ThumbnailBadgeProps) {
    const marked = current.store((s) => s.ids.has(photo.id));
    const t = host.i18n.useT();
    if (!marked) return null;
    const { ThumbnailBadge } = host.components;
    return <ThumbnailBadge title={t("Keyframe")}>◆</ThumbnailBadge>;
  }

  host.registerPanel({
    id: PANEL_ID,
    title: "Keyframes",
    component: () => <KeyframesPanel session={session} marks={current} />,
    defaultDock: { module: "library", direction: "right", order: 6, width: 300, height: 200 },
  });
  host.registerThumbnailBadge({ id: BADGE_ID, component: KeyframeBadge, order: 125 });
  host.registerGridMenuItem({
    id: MENU_ID,
    label: (ids) => host.i18n.t(ids.length > 0 && ids.every((id) => current.has(id)) ? "Unmark keyframe" : "Mark as keyframe"),
    order: 220,
    enabled: (ids) => ids.length > 0,
    onClick: (ids) => current.toggle(ids),
  });
  host.registerKeybinding({
    id: KEYBINDING_ID,
    label: "Toggle keyframe",
    category: "Library",
    defaultCombo: "",
    handler: () => current.toggle(host.catalog.targetIds()),
  });
  host.registerCatalogHooks({
    id: `${EXTENSION_ID}.marks`,
    async onPhotoRemove({ photo }) {
      current.forget(photo.id);
    },
  });
}

export function deactivate(): void {
  marks?.dispose();
  marks = null;
}
