import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { hasTauriRuntime } from "../../../lib/desktop";
import { Box, Upload } from "lucide-react";
import { MAX_MODEL_BYTES } from "./glb";
import type { ModelStrings } from "./strings";

export default function ModelDropZone({ words, busy, onPick, onDropFile }: {
  words: ModelStrings; busy: boolean; onPick: () => void; onDropFile: (file: File | string) => void;
}) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasTauriRuntime()) return;
    let active = true;
    const stop = getCurrentWindow().onDragDropEvent(({ payload }) => {
      if (!active) return;
      if (payload.type === "leave") { setOver(false); return; }
      // WKWebView reports AppKit points. On Windows Wry reports device pixels.
      const scale = /Mac/.test(navigator.platform) ? 1 : window.devicePixelRatio || 1;
      const hit = document.elementFromPoint(payload.position.x / scale, payload.position.y / scale);
      const inside = !busy && Boolean(hit && zone.current?.contains(hit));
      setOver(inside && payload.type !== "drop");
      if (!inside || payload.type !== "drop") return;
      const path = payload.paths[0];
      if (payload.paths.length !== 1 || !/\.(glb|json)$/i.test(path)) { setError(words.fileRequirements); return; }
      setError("");
      onDropFile(path);
    });
    return () => {
      active = false;
      void stop.then(unlisten => unlisten());
    };
  }, [busy, onDropFile, words]);
  return <div ref={zone} className="modeling-start" data-dragging={over || undefined}
    onDragOver={event => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = busy ? "none" : "copy";
      setOver(!busy);
    }}
    onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false); }}
    onDrop={event => {
      event.preventDefault();
      setOver(false);
      if (busy) return;
      const files = event.dataTransfer.files;
      if (files.length !== 1 || !/\.(glb|json)$/i.test(files[0].name)) { setError(words.fileRequirements); return; }
      if (files[0].size > MAX_MODEL_BYTES) { setError(words.modelTooLarge); return; }
      setError("");
      onDropFile(files[0]);
    }}>
    <div className="modeling-start-art" aria-hidden="true"><Box size={70} strokeWidth={0.9} /></div>
    <h2>{words.noModel}</h2>
    <button type="button" className="promo-primary" onClick={() => { setError(""); onPick(); }} disabled={busy}>
      <Upload size={17} aria-hidden="true" />{words.uploadModel}
    </button>
    <span>{words.dropModel}</span>
    <span className="text-xs text-muted">{words.fileRequirements}</span>
    {error && <p role="alert" className="promo-error">{error}</p>}
  </div>;
}
