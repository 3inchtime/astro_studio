import { useRef } from "react";
import { Check, CircleStop, FileImage, ScanLine, X } from "lucide-react";
import { IconButton } from "../../../components/common/IconButton";
import { toAssetUrl } from "../../../lib/desktop";
import type { SculptureStep } from "./sculptureHarness";
import type { SculptureFiles } from "./sculptureFiles";
import type { SculptureRegistration } from "./sculptureRegistration";
import type { ModelStrings } from "./strings";

const example = JSON.stringify(
  {
    version: 1,
    target: [0, 0.5, 0],
    height: 1.5,
    views: [0, 120, 240].map((azimuth) => ({
      file: azimuth + ".png",
      azimuth,
      elevation: 15,
    })),
  },
  null,
  2,
);

interface Props {
  words: ModelStrings;
  files?: SculptureFiles;
  saved?: SculptureRegistration;
  steps: SculptureStep[];
  busy: boolean;
  running: boolean;
  preview: boolean;
  ready: boolean;
  onFiles: (files: File[]) => void;
  onRun: () => void;
  onStop: () => void;
  onApply: () => void;
  onDiscard: () => void;
}
export function SculpturePanel({
  words: t,
  files,
  saved,
  steps,
  busy,
  running,
  preview,
  ready,
  onFiles,
  onRun,
  onStop,
  onApply,
  onDiscard,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const sources = files?.sources ?? saved?.views;
  return (
    <section className="model-section model-sculpture" aria-label={t.sculpture}>
      <p>{t.sculptureInputHint}</p>
      <details>
        <summary>{t.sculptureManifest}</summary>
        <p>{t.sculptureCalibration}</p>
        <pre>{example}</pre>
      </details>
      <input
        type="file"
        ref={input}
        hidden
        multiple
        accept=".json,.png"
        aria-label={t.importSculptureViews}
        onChange={(event) => {
          const selected = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (selected.length) onFiles(selected);
        }}
      />
      <IconButton
        showLabel
        icon={FileImage}
        label={t.importSculptureViews}
        disabled={busy || preview}
        onClick={() => input.current?.click()}
      />
      {sources && (
        <ul className="model-sculpture-views">
          {sources.map((v) => (
            <li key={v.file}>
              <img src={"png" in v ? v.png : toAssetUrl(v.image.path)} alt="" />
              <span title={v.file}>{v.file}</span>
              <small>
                {v.azimuth}° / {v.elevation}°
              </small>
            </li>
          ))}
        </ul>
      )}
      {!preview && (
        <IconButton
          showLabel
          icon={ScanLine}
          label={busy ? t.pending : t.previewSculpture}
          className="model-primary"
          disabled={busy || !sources}
          onClick={onRun}
        />
      )}
      {running && (
        <IconButton
          showLabel
          icon={CircleStop}
          label={t.stopSculpture}
          onClick={onStop}
        />
      )}
      {steps.length > 0 && (
        <ol
          aria-label={t.sculptureFit}
          className="model-sculpture-steps"
          aria-live="polite"
        >
          {steps.map((s, i) => (
            <li key={i}>
              <span>
                {s.resolution}³ ·{" "}
                {s.phase === "relief" && t.sculptureRelief + " · "}
                {s.phase === "appearance" && t.sculptureAppearance + " · "}
                {s.colorError && (
                  <>
                    {t.sculptureColorError}{" "}
                    {(s.colorError.before * 255).toFixed(1)} →{" "}
                    {(s.colorError.after * 255).toFixed(1)} / 255 ·{" "}
                  </>
                )}
                {t.sculptureFit} {Math.round(s.fit * 1000) / 10}% ·{" "}
                {s.accepted ? t.sculptureKept : t.visualRollback}
              </span>
              {s.reviewer && (
                <small>
                  {s.reviewer === "vision"
                    ? t.sculptureVision
                    : s.reviewer === "unavailable"
                      ? t.sculptureUnavailable
                      : t.sculptureGeometry}
                </small>
              )}
              {s.reason && (
                <small>{t[s.reason as keyof ModelStrings] ?? s.reason}</small>
              )}
            </li>
          ))}
        </ol>
      )}
      {preview && (
        <div className="model-actions">
          <IconButton
            showLabel
            icon={Check}
            label={t.accept}
            disabled={busy || !ready}
            onClick={onApply}
          />
          <IconButton
            showLabel
            icon={X}
            label={t.cancelCorrection}
            disabled={busy}
            onClick={onDiscard}
          />
        </div>
      )}
    </section>
  );
}
