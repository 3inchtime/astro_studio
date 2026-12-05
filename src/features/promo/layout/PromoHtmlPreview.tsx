import { IconButton } from "../../../components/common/IconButton";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Maximize, Scan } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../../lib/api";
import { getCanvasObjectBounds } from "../../../lib/canvas/bounds";
import { exportCanvasFrame } from "../../../lib/canvas/export";
import { getCanvasLayersBackToFront } from "../../../lib/canvas/document";
import { layoutCanvasText, normalizeTextStyle } from "../../../lib/canvas/text";
import type {
  CanvasDocumentContent,
  CanvasLayer,
  CanvasObject,
} from "../../../types";
import { projectPromoVariant, slotCrop } from "./layout";

function RasterLayer({
  content,
  layer,
}: {
  content: CanvasDocumentContent;
  layer: CanvasLayer;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    exportCanvasFrame({ ...content, layers: [layer] }, { transparent: true })
      .then((result) => {
        if (alive) setUrl(result);
      })
      .catch(() => {
        if (alive) setUrl("");
      });
    return () => {
      alive = false;
    };
  }, [content, layer]);
  return url ? (
    <img aria-hidden="true" alt="" className="promo-raster" src={url} />
  ) : null;
}

interface Props {
  content: CanvasDocumentContent;
  versionLabel?: string;
  pending?: boolean;
  selection: string[];
  onSelect: (id: string, extend: boolean) => void;
  onMove: (ids: string[], dx: number, dy: number) => void;
  onEditText: (id: string) => void;
}
export default function PromoHtmlPreview({
  content,
  versionLabel,
  pending,
  selection,
  onSelect,
  onMove,
  onEditText,
}: Props) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.32);
  const [actualSize, setActualSize] = useState(false);
  const scale = actualSize ? 1 : fitScale;
  const [drag, setDrag] = useState<{
    ids: string[];
    dx: number;
    dy: number;
  } | null>(null);
  const start = useRef<{ x: number; y: number; ids: string[] } | null>(null);
  const preview = useMemo(() => projectPromoVariant(content), [content]);
  const frame = content.frame;
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width && rect.height)
        setFitScale(
          Math.max(
            0.025,
            Math.min(
              (rect.width - 48) / frame.width,
              (rect.height - 48) / frame.height,
              1,
            ),
          ),
        );
    };
    measure();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : undefined;
    observer?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [frame.width, frame.height]);

  function drawObject(
    object: CanvasObject,
    layer: CanvasLayer,
    raster: boolean,
  ) {
    const positioned = "x" in object;
    const rect = positioned ? object : getCanvasObjectBounds(object);
    if (!rect) return null;
    const role = content.promo?.layout.roles[object.id];
    const label = role ? t(`promoLayout.${role}`) : t("promoLayout.shape");
    const dragDelta = drag?.ids.includes(object.id) ? drag : null;
    const locked =
      layer.locked ||
      Boolean(content.promo?.layout.lockedIds.includes(object.id));
    const active = selection.includes(object.id);
    const style: React.CSSProperties = {
      left: rect.x - frame.x + (dragDelta?.dx ?? 0),
      top: rect.y - frame.y + (dragDelta?.dy ?? 0),
      width: rect.width,
      height: rect.height,
      transform: positioned ? `rotate(${object.rotation}deg)` : undefined,
      opacity: raster ? 1 : object.opacity,
    };
    if (!raster && (object.type === "rectangle" || object.type === "ellipse"))
      Object.assign(style, {
        background: object.fill,
        border:
          object.size > 0
            ? `${object.size}px solid ${object.color}`
            : undefined,
        borderRadius: object.type === "ellipse" ? "50%" : 0,
      });
    const crop = slotCrop(content, object.id);
    const textStyle =
      object.type === "text" ? normalizeTextStyle(object) : null;
    const runs = object.type === "text" ? layoutCanvasText(object) : null;
    return (
      <div
        key={object.id}
        className="promo-object"
        style={style}
        data-chosen={active || undefined}
      >
        {!raster && object.type === "image" && (
          <img
            draggable={false}
            alt=""
            src={toAssetUrl(object.image_path)}
            style={{
              objectFit: crop?.fit ?? "fill",
              objectPosition: crop
                ? `${crop.x * 100}% ${crop.y * 100}%`
                : undefined,
            }}
          />
        )}
        {!raster &&
          object.type === "text" &&
          textStyle &&
          runs &&
          runs.runs.map((run, i) => (
            <span
              key={i}
              className="promo-text-run"
              style={{
                left: run.x,
                top: run.y,
                fontFamily: textStyle.fontFamily,
                fontWeight: textStyle.fontWeight,
                fontStyle: textStyle.fontStyle,
                fontSize: object.fontSize,
                color: object.color,
                letterSpacing: runs.nativeTracking
                  ? textStyle.letterSpacing
                  : 0,
              }}
            >
              {run.text}
            </span>
          ))}
        {!raster && role === "hero" && object.type === "rectangle" && (
          <span
            className="promo-visual-placeholder"
            style={{ fontSize: Math.min(rect.width, rect.height) * 0.043 }}
          >
            <ImagePlus size="1.65em" />
            {t("promoLayout.hero")}
          </span>
        )}
        <button
          type="button"
          className="promo-object-target"
          data-object-id={object.id}
          aria-label={object.type === "text" ? `${label} · ${object.text}` : label}
          title={label}
          aria-pressed={active}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            const extend = event.shiftKey || event.metaKey || event.ctrlKey;
            const moveIds = active && !extend ? selection : [object.id];
            if (!active || extend) onSelect(object.id, extend);
            if (
              extend ||
              locked ||
              moveIds.some((id) => content.promo?.layout.lockedIds.includes(id))
            )
              return;
            start.current = { x: event.clientX, y: event.clientY, ids: moveIds };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!start.current) return;
            const s = start.current;
            setDrag({
              ids: s.ids,
              dx: Math.round((event.clientX - s.x) / scale),
              dy: Math.round((event.clientY - s.y) / scale),
            });
          }}
          onPointerCancel={() => {
            start.current = null;
            setDrag(null);
          }}
          onPointerUp={(event) => {
            const s = start.current;
            start.current = null;
            setDrag(null);
            if (s) {
              const dx = Math.round((event.clientX - s.x) / scale),
                dy = Math.round((event.clientY - s.y) / scale);
              if (dx || dy) onMove(s.ids, dx, dy);
            }
          }}
          onClick={(e) => {
            e.currentTarget.focus({ preventScroll: true });
            if (e.detail === 0) onSelect(object.id, e.shiftKey);
          }}
          onDoubleClick={() => {
            if (object.type === "text" && !locked) onEditText(object.id);
          }}
        />
      </div>
    );
  }
  return (
    <>
      <div
        className="promo-stage"
        ref={host}
        aria-label={t("promoLayout.layout")}
        style={{ "--promo-zoom": scale } as React.CSSProperties}
      >
        <div className="promo-stage-inner">
          <div
            className="promo-sheet-wrap"
            style={{ width: frame.width * scale, height: frame.height * scale }}
          >
            <div
              className="promo-sheet"
              style={{
                width: frame.width,
                height: frame.height,
                transform: `scale(${scale})`,
              }}
            >
              {getCanvasLayersBackToFront(preview.layers)
                .filter((l) => l.visible)
                .map((layer) => {
                  const raster = layer.objects.some(
                    (o) =>
                      o.type === "stroke" ||
                      o.type === "line" ||
                      o.type === "arrow",
                  );
                  return (
                    <div key={layer.id} className="promo-sheet-layer">
                      {raster && (
                        <RasterLayer content={content} layer={layer} />
                      )}
                      {layer.objects.map((o) => drawObject(o, layer, raster))}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
      {versionLabel !== undefined && (
        <div className="promo-stage-caption">
          <div className="promo-stage-info">
            <span>{versionLabel}</span>
            <span>
              {frame.width} × {frame.height}
            </span>
            {pending && (
              <span className="promo-preview-status" role="status">
                {t("promoLayout.unappliedPreview")}
              </span>
            )}
          </div>
          <div className="promo-zoom-controls">
            <span>{Math.round(scale * 100)}%</span>
            <IconButton
              icon={Maximize}
              label={t("promoLayout.fitWindow")}
              aria-pressed={!actualSize}
              onClick={() => setActualSize(false)}
            />
            <IconButton
              icon={Scan}
              label={"100%"}
              aria-pressed={actualSize}
              onClick={() => setActualSize(true)}
            />
          </div>
        </div>
      )}
    </>
  );
}
