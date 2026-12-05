import { IconButton } from "../common/IconButton";
import { ListChecks } from "lucide-react";
import { useCollectionSelection } from "../gallery/useCollectionSelection";
import CollectionBatchActions from "../gallery/CollectionBatchActions";
import { useMemo, useState } from "react";
import type { PreviewSource } from "../../lib/store";
import { useTranslation } from "react-i18next";
import CollectionStatus from "../gallery/CollectionStatus";
import type { GenerationResult, GenerationSearchFilters } from "../../types";
import GallerySearchBar from "../gallery/GallerySearchBar";
import GenerationGrid from "../gallery/GenerationGrid";
import EmptyCollectionState from "../gallery/EmptyCollectionState";
import PaginationControls from "../gallery/PaginationControls";
import { createGallerySearchConfig } from "../../lib/galleryFilterConfig";
import { compactFilters, isFilterActive, updateFilterValue } from "../../lib/galleryFilters";

export default function ProjectImagePanel({
  inspectedId,
  appliedSearch,
  loading = false,
  error = false,
  results,
  total,
  page,
  pageSize,
  onSearch,
  onSelect,
  onPreview,
  onManageFolders,
}: {
  inspectedId?: string;
  appliedSearch: { query: string; filters: GenerationSearchFilters };
  loading?: boolean;
  error?: boolean;
  results: GenerationResult[];
  total: number;
  page: number;
  pageSize: number;
  onSearch: (query: string, filters: GenerationSearchFilters, page: number) => Promise<void>;
  onSelect: (result: GenerationResult) => void;
  onPreview?: (result: GenerationResult, index: number, source?: PreviewSource) => void;
  onManageFolders: (imageId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const selectable = results.filter(row => row.images.length > 0);
  const selection = useCollectionSelection(selectable.map(row => row.generation.id));
  const [selectionMode, setSelectionMode] = useState(false);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<GenerationSearchFilters>({});

  const config = useMemo(
    () => ({
      ...createGallerySearchConfig(
        t,
        filters,
        (key, value) =>
          setFilters((current) => updateFilterValue(current, key, value)),
        i18n.resolvedLanguage ?? i18n.language,
      ),
      title: t("projects.imagesTitle"),
    }),
    [filters, i18n.language, i18n.resolvedLanguage, t],
  );

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="project-image-panel">
        <GallerySearchBar
          headingLevel="section"
          actions={<IconButton
            type="button"
            aria-pressed={selectionMode || selection.selectedIds.size > 0}
            disabled={!selectable.length && !selectionMode}
            onClick={() => {
              if (selectionMode || selection.selectedIds.size) {
                setSelectionMode(false);
                selection.clear();
              } else setSelectionMode(true);
            }}
            className="proof-select studio-control focus-ring h-9 rounded-lg px-3 text-xs"
            icon={ListChecks}
            label={t("export.select", { defaultValue: "Select images" })}
          />}
          config={config}
          total={total}
          query={query}
          hasActiveFilters={isFilterActive(filters, query) || isFilterActive(appliedSearch.filters, appliedSearch.query)}
          onQueryChange={setQuery}
          onSearch={() => void onSearch(query, compactFilters(filters), 1)}
          onReset={() => {
            setQuery("");
            setFilters({});
            void onSearch("", {}, 1);
          }}
        />

      <CollectionBatchActions rows={selectable} selectedIds={selection.selectedIds} selectionMode={selectionMode}
        onSelectLoaded={selection.selectLoaded} onClear={() => { selection.clear(); setSelectionMode(false); }}
        onSucceeded={(ids, action) => {
          selection.remove(ids);
          if (ids.length && action === "delete") void onSearch(appliedSearch.query, appliedSearch.filters, 1);
        }} />
      {/* Gallery Grid */}
      <div className="proof-scroll">
        <CollectionStatus loading={loading} error={error} onRetry={() => void onSearch(appliedSearch.query, appliedSearch.filters, page)} />
        {results.length === 0 ? (!loading && !error && (
          <EmptyCollectionState
            filtered={isFilterActive(appliedSearch.filters, appliedSearch.query)}
            title={t("projects.imagesEmptyTitle")}
            subtitle={t("projects.imagesEmptyHint")}
          />
        )) : (
          <>
            <GenerationGrid
              results={results}
              inspectedId={inspectedId}
              selectedIds={selection.selectedIds}
              selectionMode={selectionMode || selection.selectedIds.size > 0}
              onToggleSelection={selection.toggle}
              favoriteMode="manage"
              onSelect={onSelect}
              onPreview={onPreview}
              onManageFolders={onManageFolders}
            />
            <div className="mt-5">
              <PaginationControls
                page={page}
                totalPages={totalPages}
                onPageChange={(nextPage) => void onSearch(appliedSearch.query, appliedSearch.filters, nextPage)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
