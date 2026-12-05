import { useLayoutEffect, useRef, useState } from "react";
import { referenceCanvas } from "./ReferenceImage";
import { differenceColors, differencePixels } from "./difference";
import type { ModelStrings } from "./strings";
import type { ReferenceView } from "./types";

export const DIFFERENCE_LIMIT = 512;
export function DifferenceOverlay({
  view,
  readModel,
  words,
}: {
  view: ReferenceView;
  readModel: () => ImageData | undefined;
  words: ModelStrings;
}) {
  const output = useRef<HTMLCanvasElement>(null);
  const [message, setMessage] = useState<
    "pending" | "maskUnavailable" | undefined
  >("pending");
  useLayoutEffect(() => {
    let active = true;
    setMessage("pending");
    async function compare() {
      const original = await referenceCanvas(view, DIFFERENCE_LIMIT);
      if (!active || !output.current) return;
      const model = readModel();
      if (!model) return;
      const ctx = original.getContext("2d");
      if (!ctx) throw new Error("maskUnavailable");
      const { width, height } = original;
      const reference = ctx.getImageData(0, 0, width, height);
      const result = new ImageData(
        differencePixels(reference, model),
        width,
        height,
      );
      const canvas = output.current;
      canvas.width = width;
      canvas.height = height;
      const paint = canvas.getContext("2d");
      if (!paint) throw new Error("maskUnavailable");
      paint.putImageData(result, 0, 0);
      setMessage(undefined);
    }
    compare().catch(() => {
      if (active) setMessage("maskUnavailable");
    });
    return () => {
      active = false;
    };
  }, [view, readModel]);
  return (
    <>
      <canvas
        ref={output}
        className="model-difference"
        aria-label={words.differenceView}
        hidden={!!message}
      />
      {message && (
        <div className="model-difference-message" role="status">
          {words[message]}
        </div>
      )}
    </>
  );
}
export function DifferenceLegend({ words }: { words: ModelStrings }) {
  return (
    <figcaption className="model-difference-legend">
      {(["referenceOnly", "modelOnly", "sharedArea"] as const).map((key) => (
        <span key={key}>
          <i
            style={{
              backgroundColor: "rgb(" + differenceColors[key].join(",") + ")",
            }}
          />
          {words[key]}
        </span>
      ))}
    </figcaption>
  );
}
