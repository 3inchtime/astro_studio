import { Sparkles, Undo2, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { motion } from "framer-motion";

import { useRef } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useTranslation } from "react-i18next";

interface OptimizePromptModalProps {
  open: boolean;
  originalPrompt: string;
  optimizedPrompt: string;
  onUseOptimized: () => void;
  onKeepOriginal: () => void;
  onOptimizedChange: (value: string) => void;
}

export default function OptimizePromptModal({
  open,
  originalPrompt,
  optimizedPrompt,
  onUseOptimized,
  onKeepOriginal,
  onOptimizedChange,
}: OptimizePromptModalProps) {
  const { t } = useTranslation();
  const overlayRef = useRef<HTMLDivElement>(null);

  const dialogRef = useDialogFocus({ open, onClose: onKeepOriginal });

  if (!open) return null;

  return (
    <motion.div
      ref={overlayRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center studio-modal-backdrop px-4"
      onClick={(e) => {
        if (e.target === overlayRef.current) onKeepOriginal();
      }}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="studio-floating-panel studio-dialog w-full max-w-[720px] rounded-xl"
        role="dialog"
        aria-modal="true"
        aria-label={t("generate.llm.modalTitle")}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-primary/10 bg-primary/5">
              <Sparkles size={14} className="text-primary" strokeWidth={2} />
            </div>
            <h2 className="text-sm font-semibold text-foreground">
              {t("generate.llm.modalTitle")}
            </h2>
          </div>
          <IconButton
            icon={X}
            label={t("favorites.cancel")}
            onClick={onKeepOriginal}
            className="focus-ring flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-subtle hover:text-foreground"
          />
        </div>

        {/* Two-column comparison */}
        <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
          {/* Original */}
          <div className="flex flex-col gap-2">
            <span className="text-body-sm font-semibold text-muted">
              {t("generate.llm.original")}
            </span>
            <textarea
              aria-label={t("generate.llm.original")}
              readOnly
              value={originalPrompt}
              rows={8}
              className="focus-ring w-full resize-y rounded-md border-l-2 border-border bg-subtle px-3 py-2 text-body-sm leading-relaxed text-muted"
            />
          </div>

          {/* Optimized */}
          <div className="flex flex-col gap-2">
            <span className="text-body-sm font-semibold text-primary">
              {t("generate.llm.optimized")}
            </span>
            <textarea
              aria-label={t("generate.llm.optimized")}
              value={optimizedPrompt}
              onChange={(e) => onOptimizedChange(e.target.value)}
              rows={8}
              className="studio-input focus-ring w-full resize-y rounded-lg px-3 py-2 text-body-sm leading-relaxed"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-5 py-4">
          <motion.button
            aria-label={t("generate.llm.keepOriginal")}
            title={t("generate.llm.keepOriginal")}
            onClick={onKeepOriginal}
            whileTap={{ scale: 0.97 }}
            className="studio-control focus-ring inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-4 text-body-sm font-medium"
          >
            <Undo2 size={17} aria-hidden="true" />
          </motion.button>
          <motion.button
            aria-label={t("generate.llm.useOptimized")}
            title={t("generate.llm.useOptimized")}
            onClick={onUseOptimized}
            whileTap={{ scale: 0.97 }}
            className="studio-control-primary focus-ring inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-4 text-body-sm font-medium"
          >
            <Sparkles size={17} aria-hidden="true" />
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
