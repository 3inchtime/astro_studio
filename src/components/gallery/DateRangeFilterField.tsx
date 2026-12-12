import { IconButton } from "../common/IconButton";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, Check, Eraser } from "lucide-react";
import { DayPicker, type DayPickerLocale } from "react-day-picker";
import "react-day-picker/style.css";
import {
  buildPresetRange,
  fromDayPickerRange,
  toDayPickerRange,
  type DateRangeFilterValue,
  type DateRangePresetId,
} from "../../lib/dateRangeFilters";
import { cn } from "../../lib/utils";
import { useDialogFocus } from "../../hooks/useDialogFocus";

interface DateRangeFilterFieldProps {
  label: string;
  value: DateRangeFilterValue;
  displayValue: string;
  locale: DayPickerLocale;
  presets: {
    today: string;
    last7Days: string;
    last30Days: string;
    thisMonth: string;
    clear: string;
    done: string;
  };
  onChange: (value: DateRangeFilterValue) => void;
}

const presetOrder: DateRangePresetId[] = [
  "today",
  "last7Days",
  "last30Days",
  "thisMonth",
];

function getPreviousMonthStart(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth() - 1, 1);
}

export default function DateRangeFilterField({
  label,
  value,
  displayValue,
  locale,
  presets,
  onChange,
}: DateRangeFilterFieldProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogRef = useDialogFocus({ open, onClose: () => setOpen(false) });
  const selectedRange = useMemo(() => toDayPickerRange(value), [value]);
  const displayStartMonth = useMemo(() => getPreviousMonthStart(), [open]);
  const hasValue = Boolean(value.from || value.to);

  useLayoutEffect(() => {
    const trigger = rootRef.current;
    const panel = dialogRef.current;
    if (!open || !trigger || !panel) return;
    const position = () => {
      const rect = trigger.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 8));
      const top = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - panel.offsetHeight - 8));
      Object.assign(panel.style, { top: top + "px", left: left + "px" });
    };
    const dismiss = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!trigger.contains(target) && !panel.contains(target)) setOpen(false);
    };
    position();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(position) : null;
    observer?.observe(panel);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    document.addEventListener("mousedown", dismiss);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      document.removeEventListener("mousedown", dismiss);
    };
  }, [open, dialogRef]);

  return (
    <div
      ref={rootRef}
      className="proof-date relative"
    >
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={event => {
          if (!open) event.currentTarget.focus();
          setOpen(!open);
        }}
        aria-label={`${label}: ${displayValue}`}
        title={`${label}: ${displayValue}`}
        className={cn("studio-control focus-ring flex w-full items-center gap-2 px-2.5 text-left",
          hasValue || open ? "border-primary" : "border-control-border", "hover:studio-control-hover")}
      >
        <CalendarDays size={15} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate font-medium">{displayValue}</span>
        <ChevronDown
          size={14}
          strokeWidth={1.9}
          className={cn("shrink-0 text-muted transition-transform duration-150", open ? "rotate-180" : "")}
        />
      </button>

      {open && createPortal(
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
          className="proof-date-dialog studio-floating-panel fixed z-50 max-h-[calc(100dvh-16px)] w-[min(492px,calc(100vw-16px))] overflow-auto rounded-[12px] p-2.5"
        >
          <div className="mb-2 grid grid-cols-4 gap-1">
            {presetOrder.map(id => (
              <button key={id} type="button" onClick={() => onChange(buildPresetRange(id))}
                className="focus-ring min-h-9 rounded-lg bg-subtle px-1 text-xs font-medium hover:bg-border-subtle">
                {presets[id]}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-[12px] border border-border-subtle bg-surface p-1.5">
            <DayPicker
              mode="range"
              selected={selectedRange}
              onSelect={(range) => onChange(fromDayPickerRange(range))}
              showOutsideDays={false}
              numberOfMonths={2}
              defaultMonth={displayStartMonth}
              locale={locale}
              className="astro-day-picker"
            />
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-foreground">
                {displayValue}
              </p>
              <p className="text-xs text-muted">
                {value.from && value.to
                  ? `${value.from} → ${value.to}`
                  : label}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <IconButton
                type="button"
                onClick={() => onChange({ from: "", to: "" })}
                className="studio-control focus-ring rounded-[8px] px-2 py-1 text-xs font-medium hover:studio-control-hover"
                icon={Eraser}
                label={presets.clear}
              />
              <IconButton
                type="button"
                onClick={() => setOpen(false)}
                className="studio-control-primary focus-ring rounded-[8px] px-2.5 py-1 text-xs font-semibold"
                showLabel icon={Check}
                label={presets.done}
              />
            </div>
          </div>
        </div>, document.body
      )}
    </div>
  );
}
