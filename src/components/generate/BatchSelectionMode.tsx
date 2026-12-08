import { useState } from "react";
import { Download, Trash2, X, CheckSquare, Square } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import "./BatchSelectionMode.css";

interface BatchSelectionModeProps {
  totalImages: number;
  onDownloadSelected: (imageIds: string[]) => void;
  onDeleteSelected: (imageIds: string[]) => void;
  onExit: () => void;
}

export default function BatchSelectionMode({
  totalImages,
  onDownloadSelected,
  onDeleteSelected,
  onExit,
}: BatchSelectionModeProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const handleToggleAll = () => {
    if (selectedIds.size === totalImages) {
      setSelectedIds(new Set());
    } else {
      // In real implementation, this would get all image IDs
      const allIds = Array.from({ length: totalImages }, (_, i) => `img-${i}`);
      setSelectedIds(new Set(allIds));
    }
  };

  const handleDownload = () => {
    if (selectedIds.size > 0) {
      onDownloadSelected(Array.from(selectedIds));
      setSelectedIds(new Set());
      onExit();
    }
  };

  const handleDelete = () => {
    if (selectedIds.size > 0) {
      if (confirm(`Delete ${selectedIds.size} selected images?`)) {
        onDeleteSelected(Array.from(selectedIds));
        setSelectedIds(new Set());
        onExit();
      }
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        className="batch-selection-toolbar"
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="batch-selection-info">
          <button
            type="button"
            onClick={handleToggleAll}
            className="batch-select-all focus-ring"
            aria-label={
              selectedIds.size === totalImages
                ? "Deselect all"
                : "Select all"
            }
          >
            {selectedIds.size === totalImages ? (
              <CheckSquare size={20} />
            ) : (
              <Square size={20} />
            )}
          </button>
          <span className="batch-count">
            {selectedIds.size} of {totalImages} selected
          </span>
        </div>

        <div className="batch-actions">
          <button
            type="button"
            onClick={handleDownload}
            disabled={selectedIds.size === 0}
            className="batch-action-btn focus-ring"
            aria-label="Download selected"
          >
            <Download size={18} />
            <span>Download</span>
          </button>

          <button
            type="button"
            onClick={handleDelete}
            disabled={selectedIds.size === 0}
            className="batch-action-btn danger focus-ring"
            aria-label="Delete selected"
          >
            <Trash2 size={18} />
            <span>Delete</span>
          </button>

          <div className="batch-divider" />

          <button
            type="button"
            onClick={onExit}
            className="batch-exit-btn focus-ring"
            aria-label="Exit batch selection"
          >
            <X size={18} />
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
