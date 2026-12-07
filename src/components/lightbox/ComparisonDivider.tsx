import { ChevronsLeftRight } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

export default function ComparisonDivider({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  function update(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.parentElement!.getBoundingClientRect();
    if (rect.width > 0) onChange(Math.min(100, Math.max(0, Math.round((event.clientX - rect.left) / rect.width * 100))));
  }
  return <>
    <div aria-hidden="true" className="proof-divider-line" style={{ left: value + "%" }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        input.current?.focus({ preventScroll: true });
        update(event);
      }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) update(event); }}>
      <span><ChevronsLeftRight size={17} /></span>
    </div>
    <input ref={input} type="range" min="0" max="100" value={value}
      className="proof-divider-range" aria-label={t("collectionDesign.divider")}
      onChange={event => onChange(Number(event.target.value))} />
  </>;
}
