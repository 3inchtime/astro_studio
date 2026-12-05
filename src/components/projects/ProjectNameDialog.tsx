import { IconButton } from "../common/IconButton";
import { useTranslation } from "react-i18next";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { FormEvent, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Check } from "lucide-react";

interface ProjectNameDialogProps {
  open: boolean;
  title: string;
  label: string;
  initialName?: string;
  submitLabel: string;
  cancelLabel: string;
  requiredMessage: string;
  error?: string | null;
  loading?: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

export default function ProjectNameDialog({
  open,
  title,
  label,
  initialName = "",
  submitLabel,
  cancelLabel,
  requiredMessage,
  error = null,
  loading = false,
  onSubmit,
  onCancel,
}: ProjectNameDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const [validationError, setValidationError] = useState<string | null>(null);
  const wasOpenRef = useRef(open);
  const dialogRef = useDialogFocus({ open, onClose: onCancel, busy: loading });

  useEffect(() => {
    if (!wasOpenRef.current && open) {
      setName(initialName);
      setValidationError(null);
    }
    wasOpenRef.current = open;
  }, [initialName, open]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError(requiredMessage);
      return;
    }
    onSubmit(trimmedName);
  }

  const visibleError = validationError ?? error;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-[60] flex items-center justify-center studio-modal-backdrop px-4"
          onClick={() => { if (!loading) onCancel(); }}
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="studio-floating-panel studio-dialog w-full max-w-sm rounded-xl p-5"
            onClick={(event) => event.stopPropagation()}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-name-dialog-title"
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="project-name-dialog-title"
                className="text-body-lg font-semibold tracking-tight text-foreground"
              >
                {title}
              </h2>
              <button
                type="button"
                onClick={onCancel}
                disabled={loading}
                className="flex h-7 w-7 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={t("studio.closeDialog", { defaultValue: "Close dialog" })}
                title={t("studio.closeDialog", { defaultValue: "Close dialog" })}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5">
              <label htmlFor="project-name-input" className="text-xs font-medium text-foreground">
                {label}
              </label>
              <input
                id="project-name-input"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setValidationError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                disabled={loading}
                className="studio-input focus-ring mt-2 h-10 w-full rounded-lg px-3 text-body-sm disabled:cursor-not-allowed disabled:opacity-60"
                data-autofocus
              />

              {visibleError ? (
                <div
                  role="alert"
                  className="mt-3 rounded-[10px] border border-error/15 bg-surface px-3 py-2 text-xs text-error"
                >
                  {visibleError}
                </div>
              ) : null}

              <div className="mt-5 flex justify-end gap-2">
                <IconButton
                  type="button"
                  onClick={onCancel}
                  disabled={loading}
                  className="rounded-[10px] border border-border-subtle px-4 py-2 text-body-sm font-medium text-foreground transition-colors hover:border-border hover:bg-subtle hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  icon={X}
                  label={cancelLabel}
                />
                <IconButton
                  type="submit"
                  disabled={loading}
                  className="rounded-[10px] bg-primary px-4 py-2 text-body-sm font-medium text-primary-foreground transition-colors hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                  icon={Check}
                  label={submitLabel}
                />
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
