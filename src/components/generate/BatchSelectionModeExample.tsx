import { useState } from "react";
import { CheckSquare } from "lucide-react";
import BatchSelectionMode from "./BatchSelectionMode";
import { saveImageToFile } from "../../lib/api";

/**
 * Example: How to integrate BatchSelectionMode into an image grid
 *
 * This component shows how to:
 * 1. Toggle batch selection mode
 * 2. Track selected images
 * 3. Handle batch download
 * 4. Handle batch delete
 */

interface ImageItem {
  id: string;
  path: string;
  thumbnail?: string;
}

export default function BatchSelectionModeExample() {
  // Sample images
  const [images, setImages] = useState<ImageItem[]>([
    { id: "img-1", path: "/sample1.jpg", thumbnail: "/sample1-thumb.jpg" },
    { id: "img-2", path: "/sample2.jpg", thumbnail: "/sample2-thumb.jpg" },
    { id: "img-3", path: "/sample3.jpg", thumbnail: "/sample3-thumb.jpg" },
    { id: "img-4", path: "/sample4.jpg", thumbnail: "/sample4-thumb.jpg" },
  ]);

  // Batch selection state
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Toggle selection for an image
  const toggleSelection = (imageId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(imageId)) {
        next.delete(imageId);
      } else {
        next.add(imageId);
      }
      return next;
    });
  };

  // Handle batch download
  const handleBatchDownload = async (ids: string[]) => {
    for (const id of ids) {
      const image = images.find((img) => img.id === id);
      if (image) {
        try {
          await saveImageToFile(image.path);
        } catch (error) {
          console.error(`Failed to download ${id}:`, error);
        }
      }
    }
    // Clear selection after download
    setSelectedIds(new Set());
    setBatchMode(false);
  };

  // Handle batch delete
  const handleBatchDelete = (ids: string[]) => {
    // Remove deleted images
    setImages((current) => current.filter((img) => !ids.includes(img.id)));
    // Clear selection
    setSelectedIds(new Set());
    setBatchMode(false);
  };

  // Exit batch mode
  const handleExit = () => {
    setBatchMode(false);
    setSelectedIds(new Set());
  };

  return (
    <div className="batch-selection-example">
      {/* Toolbar */}
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">My Images</h2>
        {!batchMode && (
          <button
            onClick={() => setBatchMode(true)}
            className="studio-control inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
          >
            <CheckSquare size={16} />
            <span>Select Multiple</span>
          </button>
        )}
      </div>

      {/* Image Grid */}
      <div className="proof-image-grid grid grid-cols-2 gap-4 md:grid-cols-4">
        {images.map((image) => (
          <div
            key={image.id}
            className={`proof-image-item group relative overflow-hidden rounded-lg border transition-all ${
              selectedIds.has(image.id)
                ? "border-signal ring-2 ring-signal"
                : "border-border"
            }`}
            onClick={() => {
              if (batchMode) {
                toggleSelection(image.id);
              }
            }}
          >
            {/* Selection Checkbox (only in batch mode) */}
            {batchMode && (
              <div className="absolute left-2 top-2 z-10">
                <input
                  type="checkbox"
                  checked={selectedIds.has(image.id)}
                  onChange={() => toggleSelection(image.id)}
                  className="h-5 w-5 cursor-pointer rounded accent-signal"
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            )}

            {/* Image */}
            <div className="aspect-square bg-surface-muted">
              <img
                src={image.thumbnail || image.path}
                alt={`Image ${image.id}`}
                className="h-full w-full object-cover"
              />
            </div>

            {/* Hover Actions (only when NOT in batch mode) */}
            {!batchMode && (
              <div className="proof-image-actions absolute bottom-0 left-0 right-0 translate-y-full bg-surface/95 backdrop-blur-sm transition-transform group-hover:translate-y-0">
                <div className="flex items-center justify-center gap-2 p-2">
                  <button className="rounded-lg px-3 py-1 text-xs hover:bg-surface-muted">
                    View
                  </button>
                  <button className="rounded-lg px-3 py-1 text-xs hover:bg-surface-muted">
                    Download
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Batch Selection Toolbar */}
      {batchMode && (
        <BatchSelectionMode
          totalImages={images.length}
          onDownloadSelected={handleBatchDownload}
          onDeleteSelected={handleBatchDelete}
          onExit={handleExit}
        />
      )}
    </div>
  );
}
