import { useState } from "react";
export interface BandGuide {
  band: readonly [number, number];
  edges?: readonly [number, number];
  setBand: (band: [number, number]) => void;
}
export function ArmrestBand({
  guide,
  sourceWidth,
  sourceHeight,
  editable,
}: {
  guide: BandGuide;
  sourceWidth: number;
  sourceHeight: number;
  editable: boolean;
}) {
  const [drag, setDrag] = useState<{ start: number; end: number }>();
  const [y0, y1] = drag
    ? [Math.min(drag.start, drag.end), Math.max(drag.start, drag.end)]
    : guide.band;
  function yAt(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(
        sourceHeight,
        Math.round(((event.clientY - rect.top) * sourceHeight) / rect.height),
      ),
    );
  }
  return (
    <div
      aria-hidden="true"
      className={"model-band-overlay" + (editable ? " editable" : "")}
      onPointerDown={(e) => {
        if (!editable || e.button !== 0) return;
        const y = yAt(e);
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ start: y, end: y });
      }}
      onPointerMove={(e) => {
        if (drag) setDrag({ ...drag, end: yAt(e) });
      }}
      onPointerCancel={() => setDrag(undefined)}
      onPointerUp={(e) => {
        if (!drag) return;
        const y = yAt(e);
        if (Math.abs(y - drag.start) >= 1)
          guide.setBand([Math.min(y, drag.start), Math.max(y, drag.start)]);
        setDrag(undefined);
      }}
    >
      {Number.isFinite(y0) && Number.isFinite(y1) && y1 >= y0 && (
        <div
          className="model-band-lines"
          style={{
            top: (y0 / sourceHeight) * 100 + "%",
            height: ((y1 - y0) / sourceHeight) * 100 + "%",
          }}
        >
          {!drag && guide.edges && (
            <span
              style={{
                left: (guide.edges[0] / sourceWidth) * 100 + "%",
                width:
                  ((guide.edges[1] - guide.edges[0]) / sourceWidth) * 100 + "%",
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
