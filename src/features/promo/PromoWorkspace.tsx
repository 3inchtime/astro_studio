import { IconButton } from "../../components/common/IconButton";
import { useInRouterContext } from "react-router-dom";
import { DesignServicePicker } from "./DesignServicePicker";
import { DesignSettingsLink } from "./DesignSettingsLink";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Box,
  Check,
  CopyPlus,
  Download,
  Group,
  Image,
  ImagePlus,
  Images,
  Layers,
  LayoutTemplate,
  LockKeyhole,
  LockKeyholeOpen,
  PanelRight,
  PanelsTopLeft,
  Plus,
  Redo2,
  RotateCw,
  Shapes,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  WandSparkles,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { exportDesign } from "./layout/exportSeries";
import { editElements, insertElement, type InsertElement, type EditElements } from "./layout/elements";
import type { useCanvasDocumentSession } from "../canvas/useCanvasDocumentSession";
import type { useCanvasGeneration } from "../canvas/useCanvasGeneration";
import { ExportPreviewDialog } from "./layout/ExportPreviewDialog";
import { generationErrorMessage } from "../../lib/generationMessages";

import { SelectionFields } from "./layout/SelectionFields";
import { getCombinedCanvasBounds } from "../../lib/canvas/bounds";
import { pickPromoImage, proposePromo } from "./commands";
import {
  applyPatch,
  bindLayoutImage,
  existingLayoutAssets,
  attachLayout,
  localBlueprint,
  validateBlueprint,
  previewLayoutChanges,
  type TargetPatch,
  withVariantAsset,
  useExistingArtwork,
} from "./layout/layout";
import type { PromoAsset, PromoCrop } from "./types";
import { changeLock, groupSelection, localChange } from "./layout/layoutEditing";
import PromoHtmlPreview from "./layout/PromoHtmlPreview";
import type { CanvasDocumentContent } from "../../types";
import type { LayoutPatch } from "./layout/types";
import "./PromoWorkspace.css";

const Production = lazy(async () => ({
  default: (await import("./PromoProduction")).PromoProduction,
}));
type Session = ReturnType<typeof useCanvasDocumentSession>;
type Generation = ReturnType<typeof useCanvasGeneration>;
interface Props {
  session: Session;
  generation: Generation;
  onClose: () => void;
  initialTab?: Tab;
}
type Tab = "layout" | "model" | "generate";

const layoutSchema = {
  width: "integer 64..8192",
  height: "integer 64..8192",
  objects: [
    {
      id: "unique slug",
      role: "exactly one hero plus title/detail/body/logo/image/shape",
      type: "text, rectangle or image (image requires assetId from supplied assets)",
      x: "px",
      y: "px",
      width: "px",
      height: "px",
      text: "copy supplied by user or editable placeholder",
      fontSize: "6..1024 for text",
      color: "#RRGGBB",
      fill: "#RRGGBB",
    },
  ],
  groups: [
    {
      id: "unique slug",
      name: "localized name",
      objectIds: ["existing object ID"],
    },
  ],
};
const patchSchema = {
  patch: {
    dx: "optional pixels",
    dy: "optional pixels",
    text: "optional",
    width: "optional pixels",
    height: "optional pixels",
    fontSize: "optional pixels",
    color: "optional #RRGGBB",
    fill: "optional #RRGGBB",
    textAlign: "optional left, center or right",
    fontWeight: "optional normal or bold",
    fontStyle: "optional normal or italic",
    wrapText: "optional boolean; wrap lines to fit text area",
    rotation: "optional degrees between -360 and 360",
    opacity: "optional 0..1",
    lineHeight: "optional 0.5..5",
    letterSpacing: "optional -32..128 pixels",
  },
};

export default function PromoWorkspace({ session, generation, onClose, initialTab = "layout" }: Props) {
  const { t, i18n } = useTranslation();
  const msg = (key: string) => t(`promoLayout.${key}`);
  const {
    content,
    historyPresentRef,
    selectedDocumentId,
    selectedObjectIds: ids,
    setSelectedObjectIds: setIds,
  } = session;
  const promo = content.promo;
  const version = promo?.variants.find((v) => v.id === promo.activeVariantId);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [captureTarget, setCaptureTarget] = useState<string>();
  const [method, setMethod] = useState<"local" | "connected">("local");
  const inRouter = useInRouterContext();
  const briefKey = "astro-studio.design-brief." + selectedDocumentId;
  const [brief, setBrief] = useState(() => {
    try {
      return localStorage.getItem(briefKey) ?? "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    try {
      if (promo || !brief) localStorage.removeItem(briefKey);
      else localStorage.setItem(briefKey, brief);
    } catch {
      /* The unfinished brief remains editable if the storage quota is full. */
    }
  }, [briefKey, brief, promo]);
  const designRole = promo && tab === "model" ? "modeling" : "layout";
  const textSettings =
    "/settings?" +
    new URLSearchParams({
      tab: "model",
      returnTo:
        "/canvas?" + new URLSearchParams({ document: selectedDocumentId ?? "", promo: tab }),
    }) + "#llm-services";
  const servicePicker = inRouter && (
    <DesignServicePicker role={designRole} needsVision={designRole === "modeling" && !!promo?.model?.references.length}>
      <DesignSettingsLink
        className="promo-settings-link"
        href={textSettings}
        label={t("settings.llm.servicesHeading")}
        run={run}
      />
    </DesignServicePicker>
  );
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const createdNotice = notice === msg("created");
  const [multi, setMulti] = useState(false);
  const [invalidFields, setInvalidFields] = useState(0);
  const [proposal, setPreview] = useState<{
    documentId: typeof selectedDocumentId;
    source: CanvasDocumentContent;
    ids: string[];
    edits: TargetPatch[];
    result: CanvasDocumentContent;
  } | null>(null);
  const preview =
    proposal &&
    proposal.documentId === selectedDocumentId &&
    proposal.source === content &&
    tab === "layout" &&
    proposal.ids.length === ids.length &&
    proposal.ids.every((id, i) => id === ids[i])
      ? proposal
      : null;
  useEffect(() => {
    if (proposal && !preview) setPreview(null);
  }, [proposal, preview]);
  const editContext = useRef({ ids, instruction, tab });
  editContext.current = { ids, instruction, tab };
  const [exportChoice, setExportChoice] = useState<{
    proposal: NonNullable<typeof preview>;
    series: boolean;
  } | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const activeTabRef = useRef<HTMLButtonElement>(null);
  const focusCreated = useRef(false);
  useEffect(() => {
    if (!promo || !focusCreated.current) return;
    focusCreated.current = false;
    (editorRef.current ?? activeTabRef.current)?.focus();
  }, [promo, tab]);
  const labels = {
    title: msg("emptyTitle"),
    detail: msg("detail"),
    body: msg("body"),
    hero: msg("hero"),
    group: msg("group"),
    version: msg("version") + " 1",
  };
  const doc = session.documents.find((d) => d.id === selectedDocumentId);
  const current = content.layers
    .flatMap((l) => l.objects)
    .find((o) => ids.length === 1 && o.id === ids[0]);
  const bounds = getCombinedCanvasBounds(content, ids);
  const selectedGroup = promo?.layout.groups.find(
    (g) => g.objectIds.length === ids.length && g.objectIds.every((id) => ids.includes(id)),
  );
  const containingGroup = current
    ? promo?.layout.groups.find((g) => g.objectIds.includes(current.id))
    : undefined;
  const locks = promo?.layout.lockedIds ?? [];
  const locked = ids.some(
    (id) =>
      locks.includes(id) || content.layers.some((l) => l.locked && l.objects.some((o) => o.id === id)),
  );
  const allExplicitlyLocked = ids.length > 0 && ids.every((id) => locks.includes(id));
  const unsupported = Boolean(promo && promo.schemaVersion !== 1);
  function showError(e: unknown) {
    const message = generationErrorMessage(e) ?? "saveError";
    if (message === "Save cancelled") return;
    setError(
      [
        "invalidLayout",
        "invalidPatch",
        "locked",
        "stale",
        "requiredHero",
        "seriesTooLarge",
        "saveError",
      ].includes(message)
        ? msg(message)
        : message,
    );
  }
  function commit(next: CanvasDocumentContent) {
    if (unsupported || !session.updateContent(next, undefined, selectedDocumentId)) throw Error("stale");
    setError("");
    setPreview(null);
    setNotice("");
  }
  function completeIfCurrent(snapshot: CanvasDocumentContent) {
    if (!session.isDocumentReady(selectedDocumentId) || snapshot !== historyPresentRef.current)
      throw Error("stale");
  }
  async function run(op: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await op();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }
  function change(selected: string[], patch: LayoutPatch) {
    try {
      commit(applyPatch(historyPresentRef.current, selected, patch));
    } catch (e) {
      showError(e);
    }
  }
  function select(id: string, extend = false) {
    setPreview(null);
    setError("");
    setIds((prev) =>
      extend || multi
        ? prev.includes(id)
          ? prev.filter((other) => other !== id)
          : [...prev, id]
        : [id],
    );
  }
  function selectTab(next: Tab) {
    setCaptureTarget(undefined);
    setTab(next);
    setNotice("");
    setPreview(null);
    setError("");
  }
  function draft(input?: "photo" | "views" | "glb") {
    void run(async () => {
      const snapshot = historyPresentRef.current;
      let photo: PromoAsset | undefined;
      let model: import("./model/types").PromoModel | undefined;
      if (input === "photo") {
        photo = await pickPromoImage();
        if (!photo) return;
      } else if (input) {
        const { pickReferenceImages, pickGlb, draftFromGlb } = await import("./model/modelAssets");
        const { createSubject } = await import("./model/types");
        model = createSubject();
        if (input === "glb") {
          const source = await pickGlb();
          if (!source) return;
          model.draft = draftFromGlb(source);
        } else {
          const views = await pickReferenceImages();
          if (!views.length) return;
          model.references = views;
        }
      }
      const assets = existingLayoutAssets(snapshot);
      if (photo) assets.push(photo);
      const description = brief.trim() || labels.title;
      const data =
        method === "local"
          ? localBlueprint(description, labels)
          : validateBlueprint(
              await proposePromo("layout", description, {
                responseSchema: layoutSchema,
                language: i18n.language,
                defaultSize: [1080, 1440],
                assets: assets.map(({ id, width, height }) => ({
                  id,
                  width,
                  height,
                })),
              }),
              assets,
            );
      completeIfCurrent(snapshot);
      let next = attachLayout(snapshot, data, labels, assets);
      if (photo) next = withVariantAsset(next, next.promo!.activeVariantId, photo);
      if (model) next = { ...next, promo: { ...next.promo!, model } };
      if (brief.trim()) next = { ...next, promo: { ...next.promo!, brief: brief.trim() } };
      commit(next);
      setIds([next.promo!.variants[0].slotId]);
      if (model) selectTab("model");
      focusCreated.current = true;
      setNotice(msg("created"));
    });
  }
  function choosePhoto() {
    if (!version || !current || locked) return;
    void run(async () => {
      const snapshot = historyPresentRef.current;
      const image = await pickPromoImage();
      if (!image) return;
      completeIfCurrent(snapshot);
      commit(
        current.id === version.slotId
          ? withVariantAsset(snapshot, version.id, image)
          : bindLayoutImage(snapshot, current.id, image),
      );
    });
  }
  function previewChange() {
    void run(async () => {
      const snapshot = historyPresentRef.current;
      const local = localChange(instruction, current?.type);
      const supplied = local
        ? { patch: local }
        : await proposePromo("patch", instruction, {
            responseSchema:
              ids.length === 1
                ? patchSchema
                : { patches: [{ ids: ["one or more supplied IDs"], patch: patchSchema.patch }] },
            language: i18n.language,
            targets: snapshot.layers
              .flatMap((l) => l.objects.filter((o) => ids.includes(o.id)))
              .map((o) => ({
                ...o,
                role: snapshot.promo?.layout.roles[o.id],
                ...(o.type === "image" && { image_path: undefined }),
              })),
          });
      const proposed = previewLayoutChanges(snapshot, ids, supplied);
      completeIfCurrent(snapshot);
      const latest = editContext.current;
      if (
        latest.tab !== tab || latest.instruction !== instruction ||
        ids.length !== latest.ids.length || ids.some((id, i) => latest.ids[i] !== id)
      ) throw Error("stale");
      setPreview({ documentId: selectedDocumentId, source: snapshot, ids: [...ids], ...proposed });
    });
  }
  function duplicate() {
    if (!promo || !version) return;
    const id = crypto.randomUUID();
    commit({
      ...content,
      promo: {
        ...promo,
        activeVariantId: id,
        variants: [
          ...promo.variants,
          {
            ...version,
            id,
            label: `${msg("version")} ${promo.variants.length + 1}`,
          },
        ],
      },
    });
  }
  function updateCrop(patch: Partial<PromoCrop>) {
    if (!version || !promo || locked) return;
    const crop = {
      fit: "cover" as const,
      x: 0.5,
      y: 0.5,
      ...version.crop,
      ...patch,
    };
    commit({
      ...content,
      promo: {
        ...promo,
        variants: promo.variants.map((v) => (v.id === version.id ? { ...v, crop } : v)),
      },
    });
  }
  function checkPreview(pending: NonNullable<typeof preview>) {
    completeIfCurrent(pending.source);
    if (pending !== preview) throw Error("stale");
  }
  function applyPreview(pending: NonNullable<typeof preview>) {
    checkPreview(pending);
    commit(pending.result);
    setInstruction("");
  }
  async function writeExport(snapshot: CanvasDocumentContent, series: boolean) {
    const exported = await exportDesign(snapshot, doc?.name ?? msg("workspace"), series);
    if (exported && session.isDocumentReady(selectedDocumentId)) {
      setNotice(msg(series ? "seriesExported" : "exported"));
    }
  }
  function exportPng(series = false) {
    if (!version || !selectedDocumentId || unsupported) return;
    if (preview) {
      setExportChoice({ proposal: preview, series });
      return;
    }
    void run(async () => {
      completeIfCurrent(content);
      await writeExport(content, series);
    });
  }
  function exportChosenVersion(apply: boolean) {
    if (!exportChoice) return;
    const { proposal: pending, series } = exportChoice;
    setExportChoice(null);
    void run(async () => {
      if (apply) applyPreview(pending);
      else checkPreview(pending);
      await writeExport(apply ? pending.result : pending.source, series);
    });
  }
  function addElement(kind: InsertElement) {
    void run(async () => {
      const snapshot = historyPresentRef.current;
      const needsImage = kind === "image" || kind === "logo";
      const asset = needsImage ? await pickPromoImage() : undefined;
      if (needsImage && !asset) return;
      completeIfCurrent(snapshot);
      const result = insertElement(snapshot, kind, msg("body"), asset);
      commit(result.content);
      setIds(result.ids);
    });
  }
  function alterElements(action: EditElements) {
    try {
      const result = editElements(historyPresentRef.current, ids, action);
      commit(result.content);
      setIds(result.ids);
    } catch (e) {
      showError(e);
    }
  }
  return (
    <div
      className="promo-workspace"
      aria-label={msg("workspace")}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          exportChoice ||
          event.altKey ||
          unsupported
        )
          return;
        const target = event.target;
        if (
          target instanceof HTMLElement &&
          (target.isContentEditable ||
            target.closest("input, textarea, select, [contenteditable=true], [role=textbox], [role=dialog]"))
        )
          return;
        if (!event.metaKey && !event.ctrlKey) {
          if (
            tab !== "layout" || busy || preview || locked || !bounds ||
            !(target instanceof HTMLElement) ||
            !target.closest(".promo-artboard, .promo-object-list, .promo-groups, [data-promo-select-group]") ||
            target.closest(".promo-stage-caption")
          ) return;
          const step = event.shiftKey ? 10 : 1;
          const movement: Record<string, LayoutPatch> = {
            ArrowLeft: { dx: -step },
            ArrowRight: { dx: step },
            ArrowUp: { dy: -step },
            ArrowDown: { dy: step },
          };
          const patch = movement[event.key];
          if (patch) {
            event.preventDefault();
            event.stopPropagation();
            change(ids, patch);
          }
          return;
        }
        const key = event.key.toLowerCase();
        if (key === "z" || key === "y") {
          event.preventDefault();
          if (key === "y" || event.shiftKey) {
            if (session.history.future.length) session.handleRedo();
          } else if (session.history.past.length) session.handleUndo();
        }
      }}
    >
      <span className="sr-only" role="status">{createdNotice ? notice : ""}</span>
      <header className="promo-topbar">
        <button
          type="button"
          className="promo-back"
          onClick={onClose}
          title={msg("canvas")}
          aria-label={msg("canvas")}
        >
          <ArrowLeft size={18} />
        </button>
        <div className="promo-heading">
          <h1 className="promo-document-title" title={doc?.name}>{doc?.name || msg("workspace")}</h1>
        </div>
        {promo && !unsupported && (
          <nav className="promo-nav" aria-label={msg("workspace")}>
            <div className="promo-tabs">
              {(["layout", "model", "generate"] as const).map((key) => {
                const Icon = { layout: PanelsTopLeft, model: Box, generate: WandSparkles }[key];
                return (
                  <IconButton
                    icon={Icon}
                    label={msg(key)}
                    size={16}
                    key={key}
                    ref={key === tab ? activeTabRef : undefined}
                    aria-pressed={key === tab}
                    onClick={() => selectTab(key)}
                  />
                );
              })}
            </div>
            <div className="promo-version">
              <select
                aria-label={msg("versions")}
                value={promo.activeVariantId}
                onChange={(e) => {
                  commit({
                    ...content,
                    promo: { ...promo, activeVariantId: e.target.value },
                  });
                }}
              >
                {promo.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                title={msg("addVersion")}
                aria-label={msg("addVersion")}
                onClick={duplicate}
              >
                <Plus size={16} />
              </button>
            </div>
            {tab === "layout" && <IconButton
                                   icon={PanelRight}
                                   label={msg("properties")}
                                   size={16}
              className="promo-inspector-toggle"
              aria-controls="promo-properties"
              aria-expanded={inspectorOpen}
              onClick={() => setInspectorOpen((open) => !open)}
                                 />}
          </nav>
        )}
        <div className="promo-actions">
          <span className="promo-save" data-warning={invalidFields > 0 || session.hasSaveError || session.hasSaveConflict || undefined} role="status">
            {invalidFields > 0 && !session.hasSaveError && !session.hasSaveConflict
              ? msg("unappliedInput")
              : session.saveStatusLabel}
          </span>
          {(session.hasSaveError || session.hasSaveConflict) && (
            <IconButton
              icon={session.hasSaveConflict ? CopyPlus : RotateCw}
              label={t(session.hasSaveConflict ? "canvas.saveCopy" : "canvas.retrySave")}
              onClick={() =>
                session.hasSaveConflict ? void session.handleSaveCopy() : session.handleRetrySave()
              }
            />
          )}
          <button
            type="button"
            onClick={session.handleUndo}
            disabled={!session.history.past.length || unsupported}
            aria-label={msg("undo")}
            title={msg("undo")}
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            onClick={session.handleRedo}
            disabled={!session.history.future.length || unsupported}
            aria-label={msg("redo")}
            title={msg("redo")}
          >
            <Redo2 size={16} />
          </button>
          {promo && !unsupported && promo.variants.length > 1 && (
            <IconButton
              icon={Layers}
              label={msg("exportSeries")}
              size={16}
              className="promo-series"
              disabled={busy}
              onClick={() => exportPng(true)}
            />
          )}
          {promo && !unsupported && (
            <IconButton showLabel
              icon={Download}
              label={msg("export")}
              size={15}
              className="promo-primary"
              disabled={busy}
              onClick={() => exportPng()}
            />
          )}
        </div>
      </header>
      {exportChoice && (
        <ExportPreviewDialog
          series={exportChoice.series}
          onExport={exportChosenVersion}
          onClose={() => setExportChoice(null)}
        />
      )}
      {unsupported ? (
        <p role="alert" className="promo-message">
          {msg("unsupported")}
        </p>
      ) : !promo ? (
        <div className="promo-start">
          <form
            className="promo-start-panel"
            onSubmit={(e) => {
              e.preventDefault();
              draft();
            }}
          >
            <div className="promo-start-heading"><LayoutTemplate size={25} strokeWidth={1.5} aria-hidden="true" /><h2>{msg("start")}</h2></div>
            <label className="promo-field">
              {msg("brief")}
              <textarea
                autoFocus
                rows={4}
                placeholder={msg("briefHint")}
                maxLength={4000}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
            </label>
            {method === "connected" && servicePicker}
            <div className="promo-start-actions">
              <select
                aria-label={msg("layout")}
                aria-describedby={method === "local" ? "promo-template-hint" : undefined}
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
              >
                <option value="local">{msg("local")}</option>
                <option value="connected">{msg("connected")}</option>
              </select>
              <button
                type="submit"
                disabled={busy || (method === "connected" && !brief.trim())}
                className="promo-primary" title={busy ? msg("busy") : msg("create")} aria-label={busy ? msg("busy") : msg("create")}
              >
                {method === "local" ? <LayoutTemplate size={16} /> : <WandSparkles size={16} />}
                {busy ? msg("busy") : msg("create")}
              </button>
            </div>
            {method === "local" && <p id="promo-template-hint" className="promo-hint">{msg("templateHint")}</p>}
            {content.layers.some((layer) => layer.objects.length > 0) && (
              <IconButton
                icon={PanelsTopLeft}
                label={msg("useCanvas")}
                disabled={busy}
                onClick={() => {
                  try {
                    const next = useExistingArtwork(historyPresentRef.current, labels, ids);
                    commit(next);
                    setIds([next.promo!.variants[0].slotId]);
                    focusCreated.current = true;
                    setNotice(msg("created"));
                  } catch (e) {
                    showError(e);
                  }
                }}
              />
            )}
            <div className="promo-start-sources" role="group" aria-label={msg("startFrom")}>
              <span>{msg("startFrom")}</span>
              <div className="promo-inline-tools">
                {(["photo", "views", "glb"] as const).map((kind, i) => {
                  const Icon = [ImagePlus, Images, Box][i];
                  return <IconButton icon={Icon} label={msg(["fromPhoto", "fromViews", "fromGlb"][i])} key={kind} disabled={busy} onClick={() => draft(kind)} />;
                })}
              </div>
            </div>
            {error && (
              <p role="alert" className="promo-error">
                {error}
              </p>
            )}
          </form>
        </div>
      ) : (
        <>

          {(error || (notice && !createdNotice)) && (
            <p
              className={error ? "promo-error promo-message" : "promo-hint promo-message"}
              role={error ? "alert" : "status"}
            >
              {error || notice}
            </p>
          )}
          {tab !== "layout" ? (
            <div className="promo-production">
              <Suspense fallback={<p role="status">{msg("busy")}</p>}>
                <Production
                  session={session}
                  generation={generation}
                  tab={tab}
                  servicePicker={servicePicker}
                  onOpenCamera={() => {
                    selectTab("model");
                    setCaptureTarget(promo.activeVariantId);
                  }}
                  onCapturedSource={tab === "model" && captureTarget === promo.activeVariantId
                    ? () => selectTab("generate")
                    : undefined}
                />
              </Suspense>
            </div>
          ) : (
            <div className="promo-edit-layout" data-inspector={inspectorOpen ? "open" : "closed"}>
              <div className="promo-artboard" ref={editorRef} role="region" aria-label={msg("layout")} tabIndex={-1}>
                <PromoHtmlPreview
                  content={preview?.result ?? content}
                  versionLabel={version?.label}
                  pending={!!preview}
                  selection={ids}
                  onSelect={select}
                  onMove={(sel, dx, dy) => change(sel, { dx, dy })}
                  onEditText={(id) => {
                    setInspectorOpen(true);
                    setIds([id]);
                    requestAnimationFrame(() => {
                      textRef.current?.focus();
                      textRef.current?.select();
                    });
                  }}
                />
              </div>
              <aside id="promo-properties" hidden={!inspectorOpen} className="promo-inspector" aria-label={msg("properties")}>
                <section className="promo-section">
                  <div className="promo-section-heading">
                    <h2>{msg("objects")}</h2>
                    <button
                      type="button"
                      aria-label={msg("multi")}
                      title={msg("multi")}
                      aria-pressed={multi}
                      onClick={() => setMulti(!multi)}
                    >
                      <Layers size={15} />
                    </button>
                  </div>
                  <div className="promo-inline-tools">
                    <select
                      aria-label={msg("insertElement")}
                      value=""
                      disabled={busy}
                      onChange={(e) => addElement(e.target.value as InsertElement)}
                    >
                      <option value="" disabled>
                        {msg("insertElement")}
                      </option>
                      <option value="text">{t("canvas.tool.text")}</option>
                      <option value="rectangle">{t("canvas.tool.rectangle")}</option>
                      <option value="image">{msg("image")}</option>
                      <option value="logo">{msg("logo")}</option>
                    </select>
                    {ids.length > 0 && (
                      <select
                        aria-label={msg("elementActions")}
                        value=""
                        disabled={busy || locked}
                        onChange={(e) => alterElements(e.target.value as EditElements)}
                      >
                        <option value="" disabled>
                          {msg("elementActions")}
                        </option>
                        <option value="forward">{t("canvas.bringForward")}</option>
                        <option value="backward">{t("canvas.sendBackward")}</option>
                        <option
                          value="duplicate"
                          disabled={promo.variants.some((v) => ids.includes(v.slotId))}
                        >
                          {t("canvas.duplicateSelection")}
                        </option>
                        <option
                          value="remove"
                          disabled={promo.variants.some((v) => ids.includes(v.slotId))}
                        >
                          {t("canvas.deleteSelection")}
                        </option>
                      </select>
                    )}
                  </div>
                  <div className="promo-object-list">
                    {content.layers
                      .filter((l) => l.visible)
                      .flatMap((l) => [...l.objects].reverse())
                      .filter((o) => promo.layout.roles[o.id])
                      .map((o) => {
                        const name = msg(promo.layout.roles[o.id]);
                        const caption = o.type === "text" ? o.text : "";
                        return (
                          <label key={o.id} className="promo-data-row">
                            <IconButton
                              icon={o.type === "text" ? Type : o.type === "image" ? Image : Shapes}
                              label={[name, caption].filter(Boolean).join(" ")}
                              aria-pressed={ids.includes(o.id)}
                              onClick={(event) => {
                                event.currentTarget.focus({ preventScroll: true });
                                select(o.id, event.shiftKey || event.metaKey || event.ctrlKey);
                              }}
                            />
                            <span>{name}</span>
                            <small>{caption}</small>
                            {locks.includes(o.id) && <LockKeyhole size={12} aria-hidden="true" />}
                          </label>
                        );
                      })}
                  </div>
                  {promo.layout.groups.length > 0 && (
                    <div className="promo-groups">
                      {promo.layout.groups.map((g) => (
                        <label key={g.id} className="promo-data-row">
                          <IconButton
                            icon={Group}
                            label={g.name}
                            aria-pressed={selectedGroup?.id === g.id}
                            onClick={(event) => {
                              event.currentTarget.focus({ preventScroll: true });
                              setIds(g.objectIds);
                              setPreview(null);
                            }}
                          />
                          <span>{g.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {selectedGroup && (
                    <IconButton
                      icon={Ungroup}
                      label={msg("ungroup")}
                      disabled={locked}
                      onClick={() => {
                        commit({
                          ...content,
                          promo: {
                            ...promo,
                            layout: {
                              ...promo.layout,
                              groups: promo.layout.groups.filter((g) => g.id !== selectedGroup.id),
                            },
                          },
                        });
                      }}
                    />
                  )}
                  {ids.length > 1 && !selectedGroup && (
                    <IconButton
                      icon={Group}
                      label={msg("makeGroup")}
                      onClick={() => {
                        try {
                          commit(groupSelection(content, ids, msg("group")));
                        } catch (e) {
                          showError(e);
                        }
                      }}
                    />
                  )}
                </section>
                <section className="promo-section">
                  <div className="promo-section-heading">
                    <h2>{selectedGroup?.name ?? msg("properties")}</h2>
                    {ids.length > 0 && (
                      <button
                        type="button"
                        onClick={() => commit(changeLock(content, ids, !allExplicitlyLocked))}
                        aria-label={msg(allExplicitlyLocked ? "unlock" : "lock")}
                        title={msg(allExplicitlyLocked ? "unlock" : "lock")}
                      >
                        {allExplicitlyLocked ? <LockKeyhole size={15} /> : <LockKeyholeOpen size={15} />}
                      </button>
                    )}
                  </div>
                  {!bounds ? (
                    <p className="promo-hint">{msg("pick")}</p>
                  ) : (
                    <>
                      <SelectionFields
                        content={content}
                        promo={promo}
                        version={version}
                        current={current}
                        ids={ids}
                        bounds={bounds}
                        setInvalidFields={setInvalidFields}
                        busy={busy}
                        locked={locked}
                        textRef={textRef}
                        choosePhoto={choosePhoto}
                        updateCrop={updateCrop}
                        change={change}
                      />
                      {containingGroup && (
                        <IconButton
                          icon={Group}
                          label={msg("selectionGroup")}
                          size={14} data-promo-select-group onClick={(e) => {
                          e.currentTarget.focus({ preventScroll: true });
                          setIds(containingGroup.objectIds);
                        }}
                        />
                      )}
                      <label className="promo-field promo-language-field">
                        {msg("editPrompt")}
                        <textarea
                          disabled={locked}
                          rows={2}
                          value={instruction}
                          onChange={(e) => {
                            setInstruction(e.target.value);
                            setPreview(null);
                          }}
                        />
                      </label>
                      {servicePicker}
                      {!preview ? (
                        <IconButton
                          icon={WandSparkles}
                          label={msg("preview")}
                          size={14}
                          disabled={busy || locked || !instruction.trim()}
                          onClick={previewChange}
                        />
                      ) : (
                        <div className="promo-patch">
                          <dl>
                            {preview.edits.flatMap((edit, i) =>
                              Object.entries(edit.patch).map(([k, value]) => (
                                <div key={i + k}>
                                  <dt>
                                    {preview.edits.length > 1 &&
                                      edit.ids
                                        .map((id) => msg(promo.layout.roles[id] ?? "shape"))
                                        .join(", ") + " · "}
                                    {msg(
                                      (
                                        {
                                          dx: "x",
                                          dy: "y",
                                          text: "edit",
                                          fontSize: "size",
                                          fill: "color",
                                        } as Record<string, string>
                                      )[k] ?? k,
                                    )}
                                  </dt>
                                  <dd>{String(value)}</dd>
                                </div>
                              )),
                            )}
                          </dl>
                          <IconButton
                            icon={Check}
                            label={msg("apply")}
                            size={14}
                            className="promo-primary"
                            onClick={() => {
                              try {
                                applyPreview(preview);
                              } catch (e) {
                                setPreview(null);
                                showError(e);
                              }
                            }}
                          />
                          <IconButton icon={X} label={msg("discard")} onClick={() => setPreview(null)} />
                        </div>
                      )}
                    </>
                  )}
                </section>
                {version && (
                  <section className="promo-section">
                    <IconButton
                      icon={CopyPlus}
                      label={t("canvas.saveCopy")}
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          session.duplicateDesign(
                            (doc?.name ?? msg("workspace")) + " – " + msg("copyName"),
                          ),
                        )
                      }
                    />
                    {promo.variants.length > 1 && (
                      <IconButton
                        icon={Trash2}
                        label={msg("removeView")}
                        onClick={() => {
                          const variants = promo.variants.filter((v) => v.id !== version.id);
                          commit({
                            ...content,
                            promo: { ...promo, variants, activeVariantId: variants[0].id },
                          });
                        }}
                      />
                    )}
                    <label className="promo-field">
                      {msg("viewName")}
                      <input
                        key={version.id + version.label}
                        maxLength={80}
                        defaultValue={version.label}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          const label = e.target.value.trim();
                          if (label && label !== version.label)
                            commit({
                              ...content,
                              promo: {
                                ...promo,
                                variants: promo.variants.map((v) =>
                                  v.id === version.id ? { ...v, label } : v,
                                ),
                              },
                            });
                          else e.currentTarget.value = version.label;
                        }}
                      />
                    </label>
                  </section>
                )}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}
