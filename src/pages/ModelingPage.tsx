import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Box, CopyPlus, Plus, Redo2, RotateCw, Undo2, X } from "lucide-react";
import { IconButton } from "../components/common/IconButton";
import { useLayoutContext } from "../components/layout/AppLayout";
import { useCanvasDocumentSession } from "../features/canvas/useCanvasDocumentSession";
import { createCanvasDocument, getCanvasDocument, saveCanvasDocument } from "../features/canvas/commands";
import { readFrameDocument, readFrameTarget, bindFrameDocument, publishNodeFrame, type FrameTarget } from "../features/nodes/frameBridge";
import { persistNodeImage } from "../features/nodes/browserImages";
import { modelStrings } from "../features/promo/model/strings";
import { attachModel } from "../features/promo/model/viewerDocument";
import ModelDropZone from "../features/promo/model/ModelDropZone";
import { importDroppedModel, pickGlb } from "../features/promo/model/modelAssets";
import { generationErrorMessage } from "../lib/generationMessages";
import "../features/promo/PromoWorkspace.css";
import "./ModelingPage.css";

const ModelDocumentEditor = lazy(() => import("../features/promo/model/ModelDocumentEditor"));

export default function ModelingPage() {
  const { search } = useLocation();
  const { activeProjectId } = useLayoutContext();
  const projectId = new URLSearchParams(search).get("project") || activeProjectId;
  const navigate = useNavigate();
  const target = useMemo(() => readFrameTarget(search), [search]);
  return <ModelLibrary key={JSON.stringify([projectId, search])} target={target} projectId={projectId}
    requested={new URLSearchParams(search).get("document")} onClose={() => navigate(-1)} />;
}

export function ModelLibrary({ target, requested, projectId, onClose, dialog = false }: {
  target: FrameTarget | null;
  requested?: string | null;
  projectId: string | null;
  onClose: () => void;
  dialog?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const words = modelStrings(i18n.language);
  const [starting] = useState(() => {
    try {
      const bound = target ? readFrameDocument(target, "model") : null;
      return { id: bound?.documentId ?? requested ??
        (target ? null : localStorage.getItem("astro-modeling-document:" + (projectId ?? "")) ??
          (!projectId ? localStorage.getItem("astro-modeling-document") : null)),
        cameraId: bound?.cameraId, missing: !!target && !bound };
    } catch { return { id: null, cameraId: undefined, missing: !!target }; }
  });
  const [chosen, setChosen] = useState(starting.id);
  const session = useCanvasDocumentSession(projectId, starting.id, true);
  const { selectedDocumentId, loadedDocumentId, documents, content } = session;
  const variant = content.promo?.variants.find(item => item.id === content.promo?.activeVariantId);
  const editing = session.isEditorReady && !!variant && !!loadedDocumentId && (!target || chosen === loadedDocumentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(false);
  const selection = useRef(0);
  const renderedSelection = selection.current;
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useLayoutEffect(() => {
    if (!loadedDocumentId || selectedDocumentId !== loadedDocumentId || !session.isEditorReady ||
        !variant || session.hasLoadError || session.isReadOnlyPromo) return;
    if (target) {
      if (chosen !== loadedDocumentId || starting.missing) return;
      try {
        const bound = readFrameDocument(target, "model");
        if (bound?.documentId !== loadedDocumentId) bindFrameDocument(target, "model", loadedDocumentId);
      } catch { setError(t("nodes.errors.saveFailed")); }
    } else {
      try { localStorage.setItem("astro-modeling-document:" + (projectId ?? ""), loadedDocumentId); }
      catch { /* Optional preference. */ }
    }
  }, [chosen, target, loadedDocumentId, selectedDocumentId, session.isEditorReady, variant?.id,
      session.hasLoadError, session.isReadOnlyPromo, starting.missing, projectId, t]);

  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) {
      const key = generationErrorMessage(cause);
      if (mounted.current) setError((key && words[key as keyof typeof words]) || key || t("canvas.saveStatus.error"));
    }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  function select(id: string) {
    if (!mounted.current) return;
    selection.current++;
    setChosen(id);
    session.handleSelectDocument(id);
  }
  async function uploadNew(dropped?: File | string) {
    const file = dropped ? await importDroppedModel(dropped) : await pickGlb();
    if (!file || !mounted.current || selection.current !== renderedSelection) return;
    const model = attachModel(undefined, file);
    const created = await createCanvasDocument(projectId, file.name, true);
    const { content, revision } = await getCanvasDocument(created.id);
    await saveCanvasDocument(created.id, { ...content, promo: { ...content.promo!, model } }, null, revision);
    if (!mounted.current || selection.current !== renderedSelection) return;
    await session.reloadDocuments();
    if (mounted.current && selection.current === renderedSelection) select(created.id);
  }
  async function publish(path: string, cameraId: string) {
    if (!target || !loadedDocumentId) return;
    const stillEditing = () => mounted.current && selection.current === renderedSelection &&
      chosen === loadedDocumentId && session.isDocumentReady(loadedDocumentId);
    if (!stillEditing()) return;
    const output = await persistNodeImage(path);
    if (!stillEditing()) return;
    publishNodeFrame(target, "model", loadedDocumentId, output, cameraId);
    back();
  }
  function back() {
    selection.current++;
    onClose();
  }
  const waiting = session.listPending || (chosen === selectedDocumentId && !!chosen && !session.isEditorReady);
  return <section className="promo-workspace modeling-workspace" aria-label={t("nav.modeling")}>
    <header className="modeling-toolbar">
      {target && !dialog && <IconButton icon={ArrowLeft} label={t("canvasNode.back")} onClick={back} />}
      <Box className="modeling-page-icon" size={22} aria-hidden="true" />
      <h1>{t("nav.modeling")}</h1>
      {documents.length > 0 && <select aria-label={t("studio.canvas.documents")}
        value={(target ? chosen : selectedDocumentId) ?? ""} disabled={busy || session.isTransitioning || starting.missing}
        onChange={e => { const id = e.target.value; void run(async () => select(id)); }}>
        <option value="" disabled>{t("studio.canvas.documents")}</option>
        {documents.map((doc, index) => <option key={doc.id} value={doc.id}>
          {doc.name.trim() && doc.name !== "Untitled Canvas" ? doc.name : t("nav.modeling") + " " + (index + 1)}
        </option>)}
      </select>}
      {editing && <IconButton showLabel icon={Plus} label={t("modeling.new")} disabled={busy || session.isTransitioning} onClick={() => void run(uploadNew)} />}
      {editing && <div className="modeling-history">
        <span role="status">{session.saveStatusLabel}</span>
        <IconButton icon={Undo2} label={t("canvas.tool.undo")} disabled={!session.history.past.length} onClick={session.handleUndo} />
        <IconButton icon={Redo2} label={t("canvas.tool.redo")} disabled={!session.history.future.length} onClick={session.handleRedo} />
      </div>}
      {dialog && <IconButton icon={X} className="model-dialog-close" label={t("nodes.close")} onClick={back} />}
    </header>
    {error && <p className="promo-error" role="alert">{error}</p>}
    {session.hasSaveError && <div className="modeling-feedback" role="alert">
      {session.saveStatusLabel}
      {session.hasSaveConflict
        ? <IconButton icon={CopyPlus} label={t("canvas.saveCopy")} onClick={() => void session.handleSaveCopy()} />
        : <IconButton icon={RotateCw} label={t("canvas.retrySave")} onClick={session.handleRetrySave} />}
    </div>}
    {starting.missing ? <p role="alert">{t("nodes.errors.missingNode")}</p> :
      session.listFailed || session.hasLoadError || session.isReadOnlyPromo ? <div className="modeling-feedback" role="alert">
        {t(session.isReadOnlyPromo ? "promoLayout.unsupported" : "canvas.loadError")}
        {session.listFailed && <IconButton icon={RotateCw} label={t("canvas.retryLoad")} onClick={() => void session.reloadDocuments()} />}
        {session.hasLoadError && <IconButton icon={RotateCw} label={t("canvas.retryLoad")} onClick={session.handleRetryLoad} />}
      </div> : editing ? (
        <div className="promo-production">
          <Suspense fallback={<p role="status">{t("canvas.loading")}</p>}>
            <ModelDocumentEditor key={JSON.stringify([loadedDocumentId, variant.id])} documentId={loadedDocumentId}
              session={session} variant={variant} initialCameraId={loadedDocumentId === starting.id ? starting.cameraId : undefined}
              onCapturedSource={publish} />
          </Suspense>
        </div>
      ) : waiting ? <p role="status">{t("canvas.loading")}</p> : (
        <ModelDropZone words={words} busy={busy} onPick={() => void run(uploadNew)}
          onDropFile={file => void run(() => uploadNew(file))} />
      )}
  </section>;
}
