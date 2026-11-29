// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// The Library panel: the curve, how many keyframes the selection holds, and the run.

import type { Marks } from "./marks";
import { api, React } from "./rt";
import type { Session } from "./session";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function KeyframesPanel({ session, marks }: { session: Session; marks: Marks }) {
  const ui = api.ui;
  const { curve, evenSettings, busy, progress, status, failures } = session.store((s) => s);
  const selectedIds = api.stores.useCatalogStore((s) => s.selectedIds);
  const keyIds = marks.store((s) => s.ids);

  const keyframes = [...selectedIds].filter((id) => keyIds.has(id)).length;
  const frames = selectedIds.size - keyframes;
  const enough = keyframes >= 2;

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
      <span title="Smooth the jumps in brightness where the camera's shutter, aperture or ISO was changed during the sequence (a holy-grail time-lapse)">
        <ui.Toggle checked={evenSettings} onChange={session.setEvenSettings} label="Even out setting changes" ariaLabel="Even out setting changes" />
      </span>
      <div style={{ color: ui.tokens.textMuted, fontSize: 11 }} title="Mark keyframes from the grid's menu">
        {plural(keyframes, "keyframe")} in {selectedIds.size} selected
      </div>
      {busy ? (
        <ui.Row gap={8}>
          <div style={{ flex: 1 }}>
            <ui.ProgressBar value={progress ? progress.done / Math.max(1, progress.total) : 0} />
          </div>
          <ui.Button size="sm" onClick={session.stop} title="Stop and change nothing">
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
          {enough ? `Blend ${plural(frames, "frame")}` : "Mark two or more keyframes in the selection"}
        </ui.Button>
      )}
      {status && <div style={{ color: ui.tokens.textMuted, fontSize: 11 }}>{status}</div>}
      {failures.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 16, color: ui.tokens.textMuted, fontSize: 11 }}>
          {failures.map((f, i) => (
            <li key={i}>
              {f.filename}: {f.reason}
            </li>
          ))}
        </ul>
      )}
    </ui.Stack>
  );
}
