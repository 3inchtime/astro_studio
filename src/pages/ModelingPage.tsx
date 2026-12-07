import { useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, CopyPlus, Plus, Redo2, RotateCw, Undo2 } from "lucide-react";
import { IconButton } from "../components/common/IconButton";
import { useCanvasDocumentSession } from "../features/canvas/useCanvasDocumentSession";
import { DesignServicePicker } from "../features/promo/DesignServicePicker";
import { DesignSettingsLink } from "../features/promo/DesignSettingsLink";
import ModelDocumentEditor from "../features/promo/model/ModelDocumentEditor";
import { generationErrorMessage } from "../lib/generationMessages";
import "../features/promo/PromoWorkspace.css";
import "./ModelingPage.css";

export default function ModelingPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const [initialDocument] = useState(() => {
    const requested = new URLSearchParams(location.search).get("document");
    if (requested) return requested;
    try { return localStorage.getItem("astro-modeling-document"); } catch { return null; }
  });
  const session = useCanvasDocumentSession(null, initialDocument, true);
  const { selectedDocumentId, loadedDocumentId, documents, content } = session;
  const variant = content.promo?.variants.find(item => item.id === content.promo?.activeVariantId);
  const displayName = (name: string, index: number) =>
    name.trim() && name !== "Untitled Canvas" ? name : t("nav.modeling") + " " + (index + 1);
  const editing = session.isEditorReady && !!variant && !!loadedDocumentId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(generationErrorMessage(cause) ?? t("canvas.saveStatus.error")); }
    finally { pending.current = false; setBusy(false); }
  }
  function create() {
    void run(async () => {
      const names = new Set(documents.map(doc => doc.name));
      const base = t("nav.modeling");
      let index = 1;
      while (names.has(base + " " + index)) index++;
      await session.handleCreateDocument(base + " " + index);
    });
  }
  const settings = new URLSearchParams({
    tab: "model", returnTo: "/modeling?" + new URLSearchParams({ document: loadedDocumentId ?? "" }),
  });
  return (
    <section className="promo-workspace modeling-workspace" aria-label={t("nav.modeling")}>
      <header className="modeling-toolbar">
        <h1>{t("nav.modeling")}</h1>
        {documents.length > 1 && <select aria-label={t("studio.canvas.documents")}
          value={selectedDocumentId ?? ""} disabled={busy || session.isTransitioning}
          onChange={e => { setError(""); session.handleSelectDocument(e.target.value); }}>
          {!selectedDocumentId && <option value="" disabled />}
          {documents.map((doc, index) => <option key={doc.id} value={doc.id}>{displayName(doc.name, index)}</option>)}
        </select>}
        {documents.length === 1 && <span>{displayName(documents[0].name, 0)}</span>}
        {documents.length > 0 && <IconButton icon={Plus} label={t("modeling.new")} disabled={busy || session.isTransitioning} onClick={create} />}
        {editing && <div className="modeling-history">
          <span role="status">{session.saveStatusLabel}</span>
          <IconButton icon={Undo2} label={t("canvas.tool.undo")} disabled={!session.history.past.length} onClick={session.handleUndo} />
          <IconButton icon={Redo2} label={t("canvas.tool.redo")} disabled={!session.history.future.length} onClick={session.handleRedo} />
        </div>}
      </header>
      {error && <p className="promo-error" role="alert">{error}</p>}
      {session.hasSaveError && <div className="modeling-feedback" role="alert">
        {session.saveStatusLabel}
        {session.hasSaveConflict
          ? <IconButton icon={CopyPlus} label={t("canvas.saveCopy")} onClick={() => void session.handleSaveCopy()} />
          : <IconButton icon={RotateCw} label={t("canvas.retrySave")} onClick={session.handleRetrySave} />}
      </div>}
      {session.listFailed || session.hasLoadError || session.isReadOnlyPromo ? <div className="modeling-feedback" role="alert">
        {t(session.isReadOnlyPromo ? "promoLayout.unsupported" : "canvas.loadError")}
        {session.listFailed && <IconButton icon={RotateCw} label={t("canvas.retryLoad")} onClick={() => void session.reloadDocuments()} />}
        {session.hasLoadError && <IconButton icon={RotateCw} label={t("canvas.retryLoad")} onClick={session.handleRetryLoad} />}
      </div> : editing ? (
        <div className="promo-production">
          <ModelDocumentEditor key={JSON.stringify([loadedDocumentId, variant.id])} documentId={loadedDocumentId}
            session={session} variant={variant} servicePicker={<DesignServicePicker role="modeling" needsVision={!!content.promo?.model?.references.length}>
              <DesignSettingsLink href={"/settings?" + settings + "#llm-services"} className="promo-settings-link"
                label={t("settings.llm.servicesHeading")} run={run} />
            </DesignServicePicker>} />
        </div>
      ) : session.listPending || (documents.length > 0 && !session.isEditorReady) ? <p role="status">{t("canvas.loading")}</p> : (
        <div className="modeling-start">
          <Box size={60} strokeWidth={1} aria-hidden="true" />
          <button type="button" className="promo-primary" onClick={create} disabled={busy}>
            <Plus size={17} aria-hidden="true" />{t("modeling.new")}
          </button>
        </div>
      )}
    </section>
  );
}
