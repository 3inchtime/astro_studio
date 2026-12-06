import { motion, AnimatePresence } from "framer-motion";
import { Check, LoaderCircle, X } from "lucide-react";
import { IconButton } from "./IconButton";
import { useId } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
  error?: string | null;
}

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  loading = false,
  error = null,
}: ConfirmDialogProps) {
  const titleId = useId();
  const dialogRef = useDialogFocus({ open, onClose: onCancel, busy: loading });
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center studio-modal-backdrop px-4"
          onClick={() => { if (!loading) onCancel(); }}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="studio-floating-panel studio-dialog w-full max-w-sm rounded-xl p-0 outline-none"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-busy={loading}
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
              <h2
                id={titleId}
                className="text-body-lg font-semibold tracking-tight text-foreground"
              >
                {title}
              </h2>
            </div>

            {description && <p className="mt-2 px-5 text-sm leading-relaxed text-muted">{description}</p>}
            {error ? (
              <div
                role="alert"
                className="mx-5 mt-4 whitespace-pre-wrap break-words rounded-[10px] border border-error/15 bg-error/8 px-3 py-2 text-xs text-error"
              >
                {error}
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border-subtle bg-surface-muted px-5 py-3">
              <IconButton showLabel
                icon={X}
                label={cancelLabel}
                onClick={onCancel}
                disabled={loading}
                className="studio-control"
              />
              <IconButton showLabel
                icon={loading ? LoaderCircle : Check}
                label={confirmLabel}
                onClick={onConfirm}
                disabled={loading}
                className="studio-control-danger"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
