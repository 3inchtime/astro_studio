import "./HistoryImage.css";
import { useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { importCanvasAsset, pickSourceImages, toAssetUrl } from "../../lib/api";

interface HistoryImageProps {
  compact?: boolean;
  onUnavailable?: () => void;
  owner: "generation" | "extraction";
  recordId: string;
  index?: number;
  path: string;
  thumbnail?: string;
  className?: string;
  style?: CSSProperties;
  onRelink?: (path: string) => void;
}

export default function HistoryImage({ compact, onUnavailable, owner, recordId, index, path, thumbnail, className, style, onRelink }: HistoryImageProps) {
  const { t } = useTranslation();
  const [replacement, setReplacement] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const source = replacement || path;
  const filename = source.split(/[\\/]/).pop() || source;
  async function relink() {
    setBusy(true);
    setError("");
    try {
      const [chosen] = await pickSourceImages();
      if (!chosen) return;
      const asset = await importCanvasAsset(chosen);
      await invoke("relink_history_image", { owner, recordId, index: index ?? null, oldPath: source, newPath: asset.file_path });
      setReplacement(asset.file_path);
      setFailed(false);
      onRelink?.(asset.file_path);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setBusy(false); }
  }
  if (failed) return <div className="history-image-unavailable">
    {thumbnail && thumbnail !== source && <img alt="" className="history-fallback-thumbnail" src={toAssetUrl(thumbnail)} onError={event => { event.currentTarget.hidden = true; }} />}
    <strong title={source}>{filename}</strong>
    {!compact && <span>{t("nodes.editCompare.unavailable")}</span>}
    <button type="button" className="focus-ring" onClick={() => void relink()} disabled={busy}>{t("generationDesign.relink")}</button>
    {error && <span role="alert">{error}</span>}
  </div>;
  return <img src={toAssetUrl(source)} alt={filename} className={className} style={style} loading="lazy"
    onError={() => { setFailed(true); onUnavailable?.(); }} />;
}
