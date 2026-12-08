import { toAssetUrl } from "../../lib/desktop";
import { Eye, EyeOff, Layers3, Lock, LockOpen, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CanvasLayer } from "../../types";

interface CanvasLayersPanelProps {
  layers: CanvasLayer[];
  activeLayerId: string | null;
  onSelectLayer: (layerId: string) => void;
  onAddLayer: () => void;
  onToggleLayerVisibility: (layerId: string) => void;
  onToggleLayerLock: (layerId: string) => void;
}

export default function CanvasLayersPanel({
  layers,
  activeLayerId,
  onSelectLayer,
  onAddLayer,
  onToggleLayerVisibility,
  onToggleLayerLock,
}: CanvasLayersPanelProps) {
  const { t } = useTranslation();

  return (
    <section className="bg-surface">
      <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <Layers3 size={14} strokeWidth={1.8} />
          <span>{t("canvas.layersTitle")}</span>
        </div>
        <button
          type="button"
          aria-label={t("canvas.newLayer")}
          title={t("canvas.newLayer")}
          onClick={onAddLayer}
          className="studio-control focus-ring inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-foreground hover:studio-control-hover"
        >
          <Plus size={15} strokeWidth={1.8} />
        </button>
      </div>

      <div className="space-y-2 p-3">
        {layers.map((layer) => {
          const selected = layer.id === activeLayerId;
          const image = layer.objects.find(object => object.type === "image");
          return (
            <div
              key={layer.id}
              className={`flex items-center gap-1 rounded-lg border px-2 py-2 transition-colors duration-[var(--motion-feedback)] ${
                selected
                  ? "border-primary/25 bg-primary/8"
                  : "border-transparent bg-surface-muted"
              }`}
            >
              <button type="button" className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded text-start"
                  aria-label={layer.name}
                  aria-pressed={selected}
                  onClick={() => onSelectLayer(layer.id)}
                >
                  {image ? <img alt="" loading="lazy" className="size-9 shrink-0 rounded object-contain"
                    src={image.image_path.startsWith("data:") ? image.image_path : toAssetUrl(image.image_path)} />
                    : <Layers3 size={20} className="shrink-0 text-muted" />}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{layer.name}</span>
                    <span className="text-xs text-muted">{t("canvas.objectCount", { count: layer.objects.length })}</span>
                  </span>
              </button>

              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  aria-label={layer.visible ? t("canvas.hideLayer") : t("canvas.showLayer")}
                  title={layer.visible ? t("canvas.hideLayer") : t("canvas.showLayer")}
                  onClick={() => onToggleLayerVisibility(layer.id)}
                  className="studio-control focus-ring inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-foreground hover:studio-control-hover"
                >
                  {layer.visible ? (
                    <Eye size={14} strokeWidth={1.8} />
                  ) : (
                    <EyeOff size={14} strokeWidth={1.8} />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={layer.locked ? t("canvas.unlockLayer") : t("canvas.lockLayer")}
                  title={layer.locked ? t("canvas.unlockLayer") : t("canvas.lockLayer")}
                  onClick={() => onToggleLayerLock(layer.id)}
                  className="studio-control focus-ring inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-foreground hover:studio-control-hover"
                >
                  {layer.locked ? (
                    <Lock size={14} strokeWidth={1.8} />
                  ) : (
                    <LockOpen size={14} strokeWidth={1.8} />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
