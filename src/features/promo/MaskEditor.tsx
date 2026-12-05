import { IconButton } from "../../components/common/IconButton";
import { Brush, Eraser, FolderOpen, Save, ScanEye, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadImage } from "../../lib/canvas/export";
import { toAssetUrl } from "../../lib/desktop";
import { pickPromoImage } from "./commands";
import { extractSubject, maskToAlpha, restoreMaskAlpha } from "./composite";
import type { ProductionCopy } from "./productionCopy";
import type { PromoAsset } from "./types";

interface Props {
  source: PromoAsset;
  foreground?: PromoAsset;
  copy: ProductionCopy;
  onSave: (png: string) => Promise<void>;
  onClose: () => void;
}

export function MaskEditor({
  source,
  foreground,
  copy,
  onSave,
  onClose,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [radius, setRadius] = useState(
    Math.max(2, Math.round(source.width / 35)),
  );
  const [softness, setSoftness] = useState(0);
  const [preview, setPreview] = useState<string>();
  const [erase, setErase] = useState(false);
  const [kind, setKind] = useState<"luminance" | "alpha">("luminance");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function putMask(
    canvas: HTMLCanvasElement,
    image: HTMLImageElement,
    mode: typeof kind,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(copy.saveError);
    if (
      image.naturalWidth !== canvas.width ||
      image.naturalHeight !== canvas.height
    )
      throw new Error(copy.maskSize);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    maskToAlpha(pixels.data, mode);
    ctx.putImageData(pixels, 0, 0);
  }

  useEffect(() => {
    const canvas = ref.current;
    let active = true;
    if (canvas) {
      setBusy(true);
      Promise.all([
        loadImage(source.path),
        foreground ? loadImage(foreground.path) : undefined,
      ])
        .then(([original, cutout]) => {
          if (!active) return;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(original, 0, 0);
          const originalPixels = ctx.getImageData(
            0,
            0,
            canvas.width,
            canvas.height,
          );
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (cutout) {
            ctx.drawImage(cutout, 0, 0);
            const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
            restoreMaskAlpha(pixels.data, originalPixels.data);
            ctx.putImageData(pixels, 0, 0);
          } else if (
            originalPixels.data.some((v, i) => i % 4 === 3 && v < 255)
          ) {
            const pixels = originalPixels.data;
            for (let i = 3; i < pixels.length; i += 4)
              pixels[i] = pixels[i] > 0 ? 255 : 0;
            maskToAlpha(pixels, "alpha");
            ctx.putImageData(originalPixels, 0, 0);
          }
        })
        .catch((e) => {
          if (active) setError(String(e));
        })
        .finally(() => {
          if (active) setBusy(false);
        });
    }
    setPreview(undefined);
    return () => {
      active = false;
    };
  }, [foreground?.id]);

  function paint(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const ctx = canvas.getContext("2d");
    if (!ctx || busy || preview) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((event.clientY - rect.top) * canvas.height) / rect.height;
    ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    ctx.strokeStyle = ctx.fillStyle = "#fff";
    ctx.lineCap = "round";
    ctx.lineWidth = radius * 2;
    ctx.beginPath();
    if (softness > 0) {
      const start = last.current ?? { x, y };
      const distance = Math.hypot(x - start.x, y - start.y);
      const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius / 3)));
      for (let i = 1; i <= steps; i++) {
        const px = start.x + ((x - start.x) * i) / steps;
        const py = start.y + ((y - start.y) * i) / steps;
        const gradient = ctx.createRadialGradient(
          px,
          py,
          radius * (1 - softness),
          px,
          py,
          radius,
        );
        gradient.addColorStop(0, "white");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gradient;
        ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
      }
    } else if (last.current) {
      ctx.moveTo(last.current.x, last.current.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    last.current = { x, y };
    ctx.globalCompositeOperation = "source-over";
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="production-mask">
      <div className="production-mask-stage" data-preview={!!preview}>
        <img
          src={preview ?? toAssetUrl(source.path)}
          alt={preview ? copy.foreground : copy.source}
          draggable={false}
        />
        <canvas
          ref={ref}
          aria-label={copy.mask}
          width={source.width}
          height={source.height}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            last.current = null;
            paint(event);
          }}
          onPointerMove={(event) => {
            if (last.current) paint(event);
          }}
          onPointerUp={() => {
            last.current = null;
          }}
          onPointerCancel={() => {
            last.current = null;
          }}
        />
      </div>
      <div className="production-actions">
        <IconButton icon={Brush} label={copy.add} aria-pressed={!erase} onClick={() => setErase(false)} />
        <IconButton icon={Eraser} label={copy.erase} aria-pressed={erase} onClick={() => setErase(true)} />
        <label>
          {copy.radius}
          <input
            type="range"
            min="1"
            max={Math.max(10, source.width / 5)}
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
          />
        </label>
        <label>
          {copy.softness}
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(softness * 100)}
            onChange={(e) => setSoftness(Number(e.target.value) / 100)}
          />
        </label>
        <IconButton
          icon={ScanEye}
          label={copy.previewMask}
          aria-pressed={!!preview}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              if (preview) setPreview(undefined);
              else if (ref.current)
                setPreview(await extractSubject(source, ref.current));
            })
          }
        />
        <select
          aria-label={copy.loadMask}
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option value="luminance">{copy.grayscale}</option>
          <option value="alpha">{copy.alpha}</option>
        </select>
        <IconButton
          icon={FolderOpen}
          label={copy.loadMask}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const picked = await pickPromoImage();
              if (picked && ref.current) {
                putMask(ref.current, await loadImage(picked.path), kind);
                setPreview(undefined);
              }
            })
          }
        />
        <IconButton
          icon={Save}
          label={copy.save}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const canvas = ref.current;
              if (!canvas) return;
              const ctx = canvas.getContext("2d")!;
              const data = ctx.getImageData(
                0,
                0,
                canvas.width,
                canvas.height,
              ).data;
              let visible = false,
                transparent = false;
              for (
                let i = 3;
                i < data.length && !(visible && transparent);
                i += 4
              ) {
                visible ||= data[i] > 0;
                transparent ||= data[i] < 255;
              }
              if (!visible || !transparent)
                throw new Error(copy.onlyTransparent);
              await onSave(await extractSubject(source, canvas));
            })
          }
        />
        <IconButton icon={X} label={copy.cancel} onClick={onClose} />
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
