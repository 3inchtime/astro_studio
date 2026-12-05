import { IconButton } from "../common/IconButton";
import { Filter, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import type { GallerySearchConfig } from "../../lib/galleryFilterConfig";
import CollectionHeading from "./CollectionHeading";
import DateRangeFilterField from "./DateRangeFilterField";

interface GallerySearchBarProps {
  config: GallerySearchConfig;
  total: number;
  query: string;
  hasActiveFilters: boolean;
  onQueryChange: (query: string) => void;
  onSearch: () => void;
  onReset: () => void;
  actions?: ReactNode;
  headingLevel?: "page" | "section";
}

export default function GallerySearchBar({
  config, total, query, hasActiveFilters, onQueryChange, onSearch, onReset,
  actions, headingLevel = "page",
}: GallerySearchBarProps) {
  return (
    <>
      <CollectionHeading title={config.title} total={total} actions={actions} section={headingLevel === "section"} />
      <form
        role="search"
        aria-label={config.title}
        onSubmit={(event) => { event.preventDefault(); onSearch(); }}
        className="proof-tools flex flex-wrap items-center"
      >
        <label className="proof-search">
          <Search size={15} />
          <input
            value={query}
            aria-label={config.searchLabel}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                onSearch();
              }
            }}
            placeholder={config.searchPlaceholder}
            className="studio-input focus-ring"
          />
        </label>
        {config.fields.map((field) => field.type === "date-range" ? (
          <DateRangeFilterField key={field.key} label={field.label} value={field.value} displayValue={field.displayValue} locale={field.locale} presets={field.presets} onChange={field.onChange} />
        ) : (
          <label key={field.key} className="proof-filter">
            <SlidersHorizontal size={14} />
            <select
              value={field.value}
              aria-label={field.label}
              onChange={(event) => field.onChange(event.target.value)}
              className="select-control studio-input focus-ring"
            >
              {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        ))}
        <div className="proof-filter-actions">
          <IconButton
            type="submit"
            className="studio-control-primary focus-ring"
            icon={Filter}
            label={config.applyFilters}
          />
          <IconButton
            type="button"
            disabled={!hasActiveFilters}
            onClick={onReset}
            className="studio-control focus-ring"
            icon={RotateCcw}
            label={config.resetFilters}
          />
        </div>
      </form>
    </>
  );
}
