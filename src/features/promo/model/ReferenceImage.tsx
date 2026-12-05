import { useEffect, useRef } from "react";
import type { ReferenceView } from "./types";
import { imageTransform, orientedSize } from "./calibration";
import { loadImageSource } from "./modelAssets";
export async function referenceCanvas(view: ReferenceView, limit = 2048) {
  const image = await loadImageSource(view.image.path);
  const [width, height] = orientedSize(view),
    ratio = Math.min(1, limit / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("missingReference");
  ctx.scale(canvas.width / width, canvas.height / height);
  imageTransform(view, ctx);
  const [x, y, w, h] = view.crop;
  ctx.drawImage(image, x, y, w, h, -w / 2, -h / 2, w, h);
  return canvas;
}
export function ReferenceImage({
  view,
  opacity,
  onError,
}: {
  view: ReferenceView;
  opacity: number;
  onError: (error: string) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    const canvas = ref.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    referenceCanvas(view)
      .then((texture) => {
        if (!active || !ref.current) return;
        const canvas = ref.current;
        canvas.width = texture.width;
        canvas.height = texture.height;
        canvas.getContext("2d")?.drawImage(texture, 0, 0);
      })
      .catch((e) => {
        if (active) onError(String(e.message ?? e));
      });
    return () => {
      active = false;
    };
  }, [view.image.path, view.crop, view.quarterTurns, view.mirrored, onError]);
  return (
    <canvas
      ref={ref}
      className="model-reference"
      aria-hidden="true"
      style={{ opacity }}
    />
  );
}
