import { Layers } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/api";
import type { GenerationResult } from "../../types";

export default function GalleryStack({ rows, onExpand }: { rows: GenerationResult[]; onExpand: () => void }) {
  const { t } = useTranslation();
  return <article className="proof-stack" data-record-id={rows[0].generation.id} data-stack>
    <button type="button" className="focus-ring" onClick={onExpand}>
      <span className="proof-stack-images" aria-hidden>
        {rows.slice(0, 3).reverse().map(({ images }) => <img key={images[0].id} alt="" draggable={false} src={toAssetUrl(images[0].thumbnail_path || images[0].file_path)} />)}
      </span>
      <span><Layers size={16} aria-hidden />{t("collectionDesign.expand", { count: rows.length })}</span>
    </button>
  </article>;
}
