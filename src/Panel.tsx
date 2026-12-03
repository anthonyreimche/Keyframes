// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// The Library panel: the curve, how many keyframes the selection holds, and the run.

import type { Marks } from "./marks";
import { api, React } from "./rt";
import type { Session } from "./session";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((id) => b.has(id));

export function KeyframesPanel({ session, marks }: { session: Session; marks: Marks }) {
  const ui = api.ui;
  const { curve, evenSettings, busy, writing, progress, status, failures, statusFor } = session.store((s) => s);
  const selectedIds = api.stores.useCatalogStore((s) => s.selectedIds);
  const keyIds = marks.store((s) => s.ids);

  const keyframes = [...selectedIds].filter((id) => keyIds.has(id)).length;
  const frames = selectedIds.size - keyframes;
  const enough = keyframes >= 2;
  const current = busy || sameIds(statusFor, selectedIds);

  return (
    <ui.Stack gap={8} style={{ padding: 12 }}>
      <ui.SegmentedControl
        value={curve}
        onChange={(value) => session.setCurve(value === "linear" ? "linear" : "smooth")}
        options={[
          { value: "smooth", label: "Smooth", title: "Ease through each keyframe without overshooting it" },
          { value: "linear", label: "Linear", title: "Change at an even rate from one keyframe to the next" },
        ]}
      />
      <ui.Toggle
        checked={evenSettings}
        onChange={session.setEvenSettings}
        label="Even out setting changes"
        ariaLabel="Even out setting changes"
        title="Smooth the jumps in brightness where the camera's shutter, aperture or ISO was changed during the sequence (a holy-grail time-lapse)"
      />
      <ui.Text tone="muted" title="Mark keyframes from the grid's menu">
        {plural(keyframes, "keyframe")} in {selectedIds.size} selected
      </ui.Text>
      {busy ? (
        <ui.Row gap={8}>
          <div style={{ flex: 1 }}>
            <ui.ProgressBar value={progress ? progress.done / Math.max(1, progress.total) : 0} />
          </div>
          <ui.Button
            size="sm"
            disabled={writing}
            onClick={session.stop}
            title={writing ? "Writing the blends. This can't be stopped" : "Stop and change nothing"}
          >
            Stop
          </ui.Button>
        </ui.Row>
      ) : (
        <ui.Button
          full
          variant="primary"
          disabled={!enough || frames === 0}
          onClick={() => void session.run()}
          title="Frames in capture order take a blend of the keyframes either side, one undoable step each. Keyframes stay as they are"
        >
          {enough ? `Blend ${plural(frames, "frame")}` : "Mark two or more keyframes"}
        </ui.Button>
      )}
      {current && status && (
        <ui.Text tone="muted" role="status">
          {status}
        </ui.Text>
      )}
      {current && failures.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 16, color: ui.tokens.textMuted }}>
          {failures.map((f, i) => (
            <li key={i}>
              <ui.Text tone="muted">
                {f.filename}: {f.reason}
              </ui.Text>
            </li>
          ))}
        </ul>
      )}
    </ui.Stack>
  );
}
