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

  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(event.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setSearchQuery("");
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen) {
        setIsOpen(false);
        setSearchQuery("");
        triggerRef.current?.focus();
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
    setIsOpen(false);
    setSearchQuery("");
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setIsOpen(!isOpen);
    } else if (event.key === "ArrowDown" && !isOpen) {
      event.preventDefault();
      setIsOpen(true);
    }
  };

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
        aria-labelledby={label ? labelId : undefined}
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        onKeyDown={handleKeyDown}
        className="custom-select-trigger focus-ring"
      >
        <span className="custom-select-value">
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
            role="listbox"
            aria-labelledby={label ? labelId : undefined}
            data-select-popup="" style={position} className="custom-select-panel"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}

            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Search Input */}
            {options.length > 5 && (
              <div className="custom-select-search">
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("sidebar.search")} aria-label={t("sidebar.search")}
                  className="custom-select-search-input"
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            )}

            {/* Options List */}
            <div className="custom-select-options">
              {filteredOptions.length === 0 ? (
                <div className="custom-select-empty">{t("sidebar.noResults")}</div>
              ) : (
                filteredOptions.map((option) => (
                  <button
                    key={option.value}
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
