import { Check, ChevronDown } from "lucide-react";
import { useState, useRef, useEffect, useLayoutEffect, useId, type CSSProperties } from "react";
import { motion } from "framer-motion";
import "./CustomSelect.css";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

interface CustomSelectProps {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
}

export default function CustomSelect({
  value,
  options,
  onChange,
  label,
  placeholder = "Select...",
  disabled = false,
  className = "",
  size = "md",
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { t } = useTranslation();
  const labelId = useId();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  useLayoutEffect(() => {
    if (!isOpen) return;
    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const up = below < 320 && above > below;
      const width = Math.min(Math.max(200, rect.width), window.innerWidth - 16);
      setPosition({ position: "fixed", width, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), right: "auto",
        maxHeight: Math.min(320, Math.max(0, up ? above : below)), top: up ? "auto" : rect.bottom + 4,
        bottom: up ? window.innerHeight - rect.top + 4 : "auto", zIndex: 100 });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [isOpen]);
  const selectedOption = options.find((opt) => opt.value === value);

  const filteredOptions = options.filter((opt) =>
    opt.label.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const searchable = options.length > 5;
  const enabled = filteredOptions.filter(option => !option.disabled);
  const active = enabled.find(option => option.value === (highlight ?? value)) ?? enabled[0];
  const activeId = active ? listId + "-" + filteredOptions.indexOf(active) : undefined;

  useLayoutEffect(() => {
    if (isOpen) (searchInputRef.current ?? listRef.current)?.focus({ preventScroll: true });
  }, [isOpen]);
  useLayoutEffect(() => {
    if (isOpen && activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [isOpen, activeId]);

  function close(restoreFocus: boolean) {
    setIsOpen(false);
    setSearchQuery("");
    setHighlight(null);
    if (restoreFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(event.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target as Node)
      ) {
        close(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) {
        close(true);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleEscape);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  const handleSelect = (optionValue: string) => {
    onChange(optionValue);
    close(true);
  };

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const { key } = event;
    if (!isOpen) {
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(key)) {
        event.preventDefault();
        setIsOpen(true);
      }
      return;
    }
    if (key === "Tab") {
      // Restore the trigger before native traversal so Tab follows the form, not the portal.
      close(true);
      return;
    }
    if (key === "Enter" || (key === " " && !searchable)) {
      event.preventDefault();
      if (active) handleSelect(active.value);
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      if (!active) return;
      const step = key === "ArrowDown" ? 1 : -1;
      setHighlight(enabled[(enabled.indexOf(active) + step + enabled.length) % enabled.length].value);
    }
  }

  return (
    <div className={`custom-select custom-select-${size} ${className}`}>
      {label && (
        <label className="custom-select-label" id={labelId}>
          {label}
        </label>
      )}

      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-labelledby={label ? `${labelId} ${listId}-value` : undefined}
        aria-controls={isOpen ? listId : undefined}
        disabled={disabled}
        onClick={() => isOpen ? close(true) : setIsOpen(true)}
        onKeyDown={handleKeyDown}
        className="custom-select-trigger focus-ring"
      >
        <span id={listId + "-value"} className="custom-select-value">
          {selectedOption?.label || placeholder}
        </span>
        <ChevronDown
          size={16}
          className="custom-select-icon"
          style={{
            transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>

      {isOpen && createPortal(
          <motion.div
            ref={panelRef}
            onKeyDown={handleKeyDown}
            data-select-popup="" style={position} className="custom-select-panel"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}

            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Search Input */}
            {searchable && (
              <div className="custom-select-search">
                <input
                  ref={searchInputRef}
                  type="text"
                  role="combobox"
                  aria-expanded="true"
                  aria-autocomplete="list"
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  value={searchQuery}
                  onChange={event => {
                    setSearchQuery(event.target.value);
                    setHighlight(null);
                  }}
                  placeholder={t("sidebar.search")} aria-label={t("sidebar.search")}
                  className="custom-select-search-input"
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            )}

            {/* Options List */}
            <div className="custom-select-options" ref={listRef} id={listId} role="listbox"
              aria-labelledby={label ? labelId : undefined}
              tabIndex={-1} aria-activedescendant={searchable ? undefined : activeId}>
              {filteredOptions.length === 0 ? (
                <div className="custom-select-empty">{t("sidebar.noResults")}</div>
              ) : (
                filteredOptions.map((option, index) => (
                  <button
                    key={option.value}
                    id={listId + "-" + index}
                    tabIndex={-1}
                    data-active={option === active || undefined}
                    type="button"
                    role="option" value={option.value}
                    aria-selected={option.value === value}
                    disabled={option.disabled}
                    onClick={() => handleSelect(option.value)}
                    className={`custom-select-option ${
                      option.value === value ? "selected" : ""
                    } ${option.disabled ? "disabled" : ""}`}
                  >
                    <span className="custom-select-option-label">
                      {option.label}
                    </span>
                    {option.value === value && (
                      <Check size={16} className="custom-select-check" />
                    )}
                  </button>
                ))
              )}
            </div>
          </motion.div>
      , document.body)}
    </div>
  );
}
