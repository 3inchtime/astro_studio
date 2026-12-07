import { Info, Rotate3d } from "lucide-react";
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/api";
import type { GenerationResult } from "../../types";
import { cn } from "../../lib/utils";
import FavoriteButton from "../favorites/FavoriteButton";
import ProofCaption from "./ProofCaption";

interface Props {
  row: GenerationResult;
  detailId: string;
  inspected: boolean;
  selected: boolean;
  selecting: boolean;
  hoveredPreview: boolean;
  onInspect: () => void;
  imageAction: ButtonHTMLAttributes<HTMLButtonElement>;
  selectionControl: ReactNode;
  moveHandle: ReactNode;
  favoriteMode: "manage" | "status" | "hidden";
  onManageFolders?: (id: string) => void;
  dropTarget: boolean;
}

const control = "focus-ring flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/75 hover:text-white";
const reveal = "opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

export default function GalleryProofCard({ row, detailId, inspected, selected, selecting, hoveredPreview, onInspect, imageAction, selectionControl, moveHandle, favoriteMode, onManageFolders, dropTarget }: Props) {
  const { t } = useTranslation();
  const [flipped, setFlipped] = useState(false);
  const img = row.images[0];
  const gen = row.generation;
  const aspectRatio = img.width > 0 && img.height > 0 ? `${img.width} / ${img.height}` : "1 / 1";
  const flipLabel = t(flipped ? "collectionDesign.front" : "collectionDesign.flip");
  return <article data-record-id={gen.id} data-inspected={inspected || undefined} data-drop-target={dropTarget || undefined}
    className={cn("proof-print group", selected && "ring-2 ring-accent")}>
    <div className="proof-card-stage relative overflow-hidden" style={{ aspectRatio }} data-flipped={flipped || undefined} data-selecting={selecting || undefined}>
      {flipped ? <div className="proof-card-back">
        <dl>{[
          ["gallery.model", gen.engine], ["gallery.size", gen.size], ["gallery.format", gen.output_format.toUpperCase()], ["gallery.quality", gen.quality],
        ].map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
      </div> : <button type="button" data-image-action {...imageAction}
        className="proof-image focus-ring block h-full w-full cursor-pointer overflow-hidden text-left" style={{ aspectRatio }}>
        <img data-preview-image-id={img.id} src={toAssetUrl(img.thumbnail_path || img.file_path)}
          alt={gen.prompt} className="h-full w-full object-cover" draggable={false} decoding="async" loading="lazy" />
      </button>}
      {!flipped && row.images.length > 1 && <span className="proof-image-count">{row.images.length}</span>}
      {selectionControl}
      {moveHandle && <div className={cn("absolute bottom-2 right-2", reveal)}>{moveHandle}</div>}
      <div className={cn("absolute right-2 top-2 flex items-center gap-1", !flipped && reveal)}>
        {favoriteMode !== "hidden" && <div className={cn(control, favoriteMode === "manage" && "opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100")}>
          <FavoriteButton imageId={img.id} size={14} className="text-white hover:bg-transparent hover:text-white"
            onClick={favoriteMode === "manage" ? () => onManageFolders?.(img.id) : undefined} />
        </div>}
        <button type="button" title={flipLabel} aria-label={flipLabel} aria-pressed={flipped} className={control}
          onClick={() => setFlipped(value => !value)}><Rotate3d size={15} aria-hidden /></button>
        <button type="button" id={detailId} aria-current={inspected || undefined} aria-label={t("gallery.detail")}
          title={t("gallery.detail")} onClick={onInspect} className={control}><Info size={14} aria-hidden /></button>
      </div>
    </div>
    <ProofCaption row={row} detailId={detailId} hover={hoveredPreview && !selecting && !flipped} />
  </article>;
}
