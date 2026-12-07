import { useEffect, useState } from "react";

export function Numeric({
  label,
  value,
  onValue,
  step = "any",
  min,
  max,
}: {
  label: string;
  value: number;
  onValue: (n: number) => void | boolean;
  step?: string;
  min?: number;
  max?: number;
}) {
  const [entry, setEntry] = useState(String(value));
  useEffect(() => {
    setEntry(String(Number(value.toFixed(5))));
  }, [value]);
  function apply() {
    const n = Number(entry);
    if (
      !entry.trim() ||
      !Number.isFinite(n) ||
      (min !== undefined && n < min) ||
      (max !== undefined && n > max)
    ) {
      setEntry(String(value));
      return;
    }
    if (value !== n && onValue(n) === false) setEntry(String(value));
  }
  return (
    <label className="model-field">
      <span>{label}</span>
      <input
        type="number"
        value={entry}
        step={step}
        min={min}
        max={max}
        inputMode="decimal"
        onChange={(e) => setEntry(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
