import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, FolderOpen, Frame, Images, RotateCcw } from "lucide-react";
import { IconButton } from "../../components/common/IconButton";
import { useCanvasDocumentsQuery } from "../../lib/queries/canvasDocuments";
import { createCanvasDocument } from "../../lib/api";
import { flushCanvasSaves } from "../../lib/canvas/persistence";
import { readImageSize, exportCanvasFrame } from "../../lib/canvas/export";
import { savePromoImage } from "../promo/commands";
import { bindFrameDocument, publishNodeFrame, readFrameDocument, readFrameInputs, type FrameTarget } from "../nodes/frameBridge";
import { persistNodeImage, resolveNodeImage } from "../nodes/browserImages";
import { placeFrameInputs } from "./nodeFrame";
import type { CanvasDocumentContent, CanvasFrame } from "../../types";
import type { useCanvasDocumentSession } from "./useCanvasDocumentSession";

type Session = ReturnType<typeof useCanvasDocumentSession>;
export interface CanvasNodeContext {
  target: FrameTarget;
  documentId: string;
  projectId: string | null;
  back: () => void;
  chooseDocument: () => void;
}
const actionStyle = "focus-ring inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-control-border px-2 text-xs";

export function CanvasNodeEntry({ target, projectId, children }: {
  target: FrameTarget;
  projectId: string | null;
  children: (context: CanvasNodeContext) => ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [bound, setBound] = useState(() => readFrameDocument(target, "canvas"));
  const docs = useCanvasDocumentsQuery(projectId);
  const [choosing, setChoosing] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  function back() { void navigate(-1); }
  async function choose(existing?: string) {
    if (busy) return;
    setFailed(false);
    setBusy(true);
    try {
      const id = existing ?? (await createCanvasDocument(projectId)).id;
      if (!mounted.current) return;
      bindFrameDocument(target, "canvas", id);
      if (!existing) await docs.refetch();
      setBound(readFrameDocument(target, "canvas"));
      setChoosing(false);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }

  const available = bound?.documentId && docs.data?.some(doc => doc.id === bound.documentId);
  if (!choosing && available && bound?.documentId)
    return children({target, documentId: bound.documentId, projectId, back, chooseDocument: () => setChoosing(true)});
  return <section className="flex h-full min-h-0 flex-col">
    <header className="canvas-document-bar"><IconButton icon={ArrowLeft} showLabel disabled={busy} label={t(choosing && available ? "favorites.cancel" : "canvasNode.back")} onClick={choosing && available ? () => setChoosing(false) : back}/></header>
    <div className="m-auto flex w-full max-w-md flex-col gap-3 p-6">
      <h1 className="text-lg font-semibold">{t("canvas.title")}</h1>
      {(!bound || failed) && <p role="alert">{t("canvasNode.failed")}</p>}
      {docs.isPending ? <p role="status">{t("canvas.loading")}</p> : docs.isError ?
        <button className={actionStyle} onClick={() => void docs.refetch()}>{t("canvas.retryLoad")}</button> :
        bound && <>
          <button className={actionStyle} disabled={busy} onClick={() => void choose()}>{t("canvas.newCanvas")}</button>
          <div className="flex max-h-64 flex-col overflow-y-auto">
            {docs.data?.map(doc => <button key={doc.id} className="focus-ring truncate border-b border-border p-2 text-left" disabled={busy} onClick={() => void choose(doc.id)}>{doc.name}</button>)}
          </div>
        </>}
    </div>
  </section>;
}

export function CanvasNodeControls({ context, session, activeLayerId, update, restore }: {
  context: CanvasNodeContext;
  session: Session;
  activeLayerId: string | null;
  update: (content: CanvasDocumentContent) => boolean;
  restore: (frame: CanvasFrame) => void;
}) {
  const { t } = useTranslation();
  const {target, documentId} = context;
  function readFrameState() {
    const bound = readFrameDocument(target, "canvas");
    return { bound, inputs: bound ? readFrameInputs(target) : [] };
  }
  const [{ bound, inputs }, setFrameState] = useState(readFrameState);
  useEffect(() => {
    const refresh = () => setFrameState(readFrameState());
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [target.scope, target.nodeId]);
  const fixed = bound?.fixedFrame;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  const missingInputs = inputs.some(input => !input.path);
  const ready = session.isDocumentReady(documentId);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try { await action(); }
    catch { setFailed(true); setMessage("canvasNode.failed"); }
    finally { lock.current = false; setBusy(false); }
  }
  async function place() {
    if (!activeLayerId || !session.isDocumentReady(documentId)) return;
    const images = await Promise.all(inputs.map(async ({path, id}) => {
      const source = await resolveNodeImage(path);
      return {id, path: source, ...await readImageSize(source)};
    }));
    if (!session.mountedRef.current || !session.isDocumentReady(documentId)) return;
    const current = session.historyPresentRef.current;
    const next = placeFrameInputs(current, activeLayerId, target.nodeId, images);
    if (next !== current && update(next)) await session.persistDocument(documentId, next);
  }
  async function publish() {
    if (!session.isDocumentReady(documentId)) return;
    const snapshot = session.historyPresentRef.current;
    await flushCanvasSaves();
    const png = await exportCanvasFrame(snapshot);
    const asset = await savePromoImage(documentId, png);
    const path = await persistNodeImage(asset.path);
    if (!session.mountedRef.current || !session.isDocumentReady(documentId)) return;
    if (snapshot !== session.historyPresentRef.current) throw Error("canvas changed");
    publishNodeFrame(target, "canvas", documentId, path, snapshot.frame);
    setFrameState(readFrameState());
    setMessage("canvasNode.published");
  }
  const writable = !busy && ready && !session.hasSaveConflict && bound?.documentId === documentId;
  return <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1.5 border-b border-border bg-surface px-3 py-1">
    <IconButton showLabel icon={ArrowLeft} label={t("canvasNode.back")} disabled={busy} className={actionStyle}
      onClick={() => void run(async () => {await flushCanvasSaves(); context.back();})}/>
    <IconButton icon={FolderOpen} label={t("canvasNode.choose")} disabled={busy} className={actionStyle}
      onClick={() => void run(async () => {await flushCanvasSaves(); context.chooseDocument();})}/>
    {inputs.length > 0 && <IconButton showLabel icon={Images} label={t("canvasNode.placeInputs", { count: inputs.length })}
      className={actionStyle} disabled={!writable || !activeLayerId || missingInputs || !session.content.layers.some(l => l.id === activeLayerId && l.visible && !l.locked)}
      onClick={() => void run(place)}/>}
    {fixed && <IconButton showLabel icon={RotateCcw} label={t("canvasNode.restore")} className={actionStyle} disabled={!writable}
      onClick={() => restore({...fixed})}/>}
    <IconButton showLabel icon={Frame} label={t(fixed ? "canvasNode.update" : "canvasNode.publish")}
      className={actionStyle + " studio-control-primary"} disabled={!writable} onClick={() => void run(publish)}/>
    {missingInputs && <span role="status" className="text-xs text-muted">{t("canvasNode.missingInputs")}</span>}
    {message && <span role={failed ? "alert" : "status"} className={failed ? "text-xs text-error" : "text-xs text-muted"}>{t(message)}</span>}
  </div>;
}
