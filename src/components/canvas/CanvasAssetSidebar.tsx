import { IconButton } from "../common/IconButton";
import { FileImage, FilePlus2, Files, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/desktop";
import type { CanvasDocument } from "../../types";

interface CanvasAssetSidebarProps {
  documents: CanvasDocument[];
  selectedDocumentId: string | null;
  onSelectDocument: (documentId: string) => void;
  onCreateDocument: () => void;
  onClose?: () => void;
}

export default function CanvasAssetSidebar({
  documents,
  selectedDocumentId,
  onSelectDocument,
  onCreateDocument,
  onClose,
}: CanvasAssetSidebarProps) {
  const { t } = useTranslation();

  return (
    <aside className="canvas-documents-list flex h-full min-h-0 flex-col border-r border-border-subtle bg-surface">
      <div className="border-b border-border-subtle px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Files size={16} strokeWidth={1.8} />
              <span>{t("canvas.assetsTitle")}</span>
            </div>
            <div className="mt-1 text-xs text-muted">
              {t("canvas.assetCount", { count: documents.length })}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onCreateDocument}
              className="focus-ring flex size-9 items-center justify-center rounded-md text-foreground transition-colors hover:bg-subtle"
              aria-label={t("canvas.newCanvas")}
              title={t("canvas.newCanvas")}
            >
              <FilePlus2 size={16} strokeWidth={1.8} />
            </button>
            {onClose && (
              <IconButton
                icon={X}
                label={t("studio.canvas.closePanel")}
                size={15}
                onClick={onClose}
                className="focus-ring flex size-8 items-center justify-center rounded-md text-muted hover:bg-subtle"
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
        {documents.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-4 text-center text-sm text-muted">
            {t("canvas.assetsEmpty")}
          </div>
        ) : (
          <div className="space-y-1">
            {documents.map((document) => (
              <div key={document.id} className="canvas-document-tile">
                <button
                  type="button"
                  onClick={() => onSelectDocument(document.id)}
                  title={document.name}
                  aria-label={document.name}
                  aria-current={selectedDocumentId === document.id ? "true" : undefined}
                  data-has-preview={Boolean(document.preview_path)}
                  className="canvas-document-thumbnail focus-ring after:absolute after:inset-0 after:rounded-[inherit]"
                >
                  {document.preview_path
                    ? <img alt="" loading="lazy" className="h-full w-full object-contain" src={document.preview_path.startsWith("data:") ? document.preview_path : toAssetUrl(document.preview_path)} />
                    : <FileImage size={16} strokeWidth={1.5} />}
                </button>
                <span className="canvas-document-meta">
                  <span className="line-clamp-2 break-all font-medium">{document.name}</span>
                  <span className="text-xs tabular-nums text-muted">{document.width} × {document.height}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
