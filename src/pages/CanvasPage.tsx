import { designModeEnabled } from "../features/promo/designMode";
import { useInRouterContext, useLocation } from "react-router-dom";
import { CanvasNodeControls, CanvasNodeEntry, type CanvasNodeContext } from "../features/canvas/CanvasNodeControls";
import { readFrameTarget } from "../features/nodes/frameBridge";
import { IconButton } from "../components/common/IconButton";
import ConfirmDialog from "../components/common/ConfirmDialog";
import { DEFAULT_TEXT_STYLE, normalizeTextStyle } from "../lib/canvas/text";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { CopyPlus,Layers,Link2,LoaderCircle,RotateCw,SlidersHorizontal,Sparkles, FilePlus2, ScanLine, PanelsTopLeft, MousePointer2, PanelLeft, PanelRight, X } from "lucide-react";
import { useResizable } from "../hooks/useResizable";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { useTranslation } from "react-i18next";
import { importCanvasAsset, pickSourceImages, toAssetUrl } from "../lib/api";
import { useLayoutContext } from "../components/layout/AppLayout";
import CanvasAssetSidebar from "../components/canvas/CanvasAssetSidebar";
import CanvasGenerationPanel from "../components/canvas/CanvasGenerationPanel";
import CanvasPropertiesPanel from "../components/canvas/CanvasPropertiesPanel";
import { alignCanvasObjects, distributeCanvasObjects, scaleCanvasObjects, updateCanvasObjectStyle, type CanvasObjectStyle } from "../lib/canvas/editor";
import type { CanvasRect } from "../lib/canvas/bounds";
import CanvasLayersPanel from "../components/canvas/CanvasLayersPanel";
import CanvasStage from "../components/canvas/CanvasStage";
import CanvasToolbar from "../components/canvas/CanvasToolbar";
import { copyCanvasObjects, pasteCanvasObjects } from "../lib/canvas/clipboard";
import type { CanvasClipboard } from "../lib/canvas/clipboard";
import { getCombinedCanvasBounds } from "../lib/canvas/bounds";
import { cloneCanvasDocumentContent, createCanvasLayer, createImageObject, getActiveLayer, removeCanvasObjects, resetImageObjectAspect, updateImageObject } from "../lib/canvas/document";
import { exportCanvasFrame, readImageSize } from "../lib/canvas/export";
import { applyFramePreset, fitViewportToCanvasRect, zoomViewportAtScreenPoint } from "../lib/canvas/frame";
import CanvasFramePreset from "../components/canvas/CanvasFramePreset";
import { reorderCanvasObjects } from "../lib/canvas/ordering";
import type { CanvasOrderDirection } from "../lib/canvas/ordering";
import { getSelectableCanvasObjects, reconcileSelectedObjectIds } from "../lib/canvas/selection";
import { translateCanvasObjects } from "../lib/canvas/transforms";
import type { CanvasDocumentContent, CanvasMissingAsset, CanvasFrame, CanvasLayer, CanvasStrokeObject, CanvasObject, CanvasTool } from "../types";

import { useCanvasDocumentSession } from "../features/canvas/useCanvasDocumentSession";
import { useCanvasGeneration } from "../features/canvas/useCanvasGeneration";

import { projectPromoVariant } from "../features/promo/layout/layout";
import { reconcileCanvasEdit } from "../features/promo/layout/layoutEditing";

const PromoWorkspace = lazy(() => import("../features/promo/PromoWorkspace"));

const dockPanels = [
  { min: 180, default: 220, max: 340, direction: 1 as const },
  { min: 264, default: 300, max: 440, direction: -1 as const },
];

export default function CanvasPage() {
  const routed = useInRouterContext();
  return routed ? <RoutedCanvasPage/> : <CanvasEditor/>;
}

function RoutedCanvasPage() {
  const { search } = useLocation();
  const target = readFrameTarget(search);
  if (!target) return <CanvasEditor/>;
  const projectId = new URLSearchParams(search).get("project");
  return <CanvasNodeEntry key={JSON.stringify(target)} target={target} projectId={projectId}>
    {context => <CanvasEditor key={context.documentId} node={context}/>}
  </CanvasNodeEntry>;
}

function CanvasEditor({ node }: { node?: CanvasNodeContext }) {
  const { t } = useTranslation();
  const [compactPanel, setCompactPanel] = useState<
    "documents" | "inspector" | null
  >(null);
  const documentsToggleRef = useRef<HTMLButtonElement>(null);
  const inspectorToggleRef = useRef<HTMLButtonElement>(null);
  const [dockLayout, setDockLayout] = useState(() => ({
    documents: window.matchMedia("(min-width: 1200px)").matches,
    inspector: window.matchMedia("(min-width: 1200px)").matches,
  }));
  const [foldedDock, setFoldedDock] = useState({ documents: Boolean(node) || !window.matchMedia("(min-width: 1440px)").matches, inspector: false });
  const { widths, setPanelWidth, onHandleDown } = useResizable(dockPanels, "astro-canvas-dock-widths");
  function resizeHandle(index: number, panel: "documents" | "inspector") {
    if (!dockLayout[panel] || foldedDock[panel]) return null;
    const { min, max, direction } = dockPanels[index];
    return <div
      className="canvas-dock-handle"
      role="separator"
      aria-label={t(`studio.canvas.${panel}`)}
      aria-controls={`canvas-${panel}`}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={widths[index]}
      tabIndex={0}
      onPointerDown={onHandleDown(index)}
      onKeyDown={(event) => {
        const next = {
          ArrowLeft: widths[index] - 16 * direction,
          ArrowRight: widths[index] + 16 * direction,
          Home: min,
          End: max,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        setPanelWidth(index, next);
      }}
    />;
  }
  const refitAfterDockResize = useRef(false);
  function togglePanel(panel: "documents" | "inspector") {
    if (dockLayout[panel]) {
      refitAfterDockResize.current = true;
      setFoldedDock((current) => ({ ...current, [panel]: !current[panel] }));
    } else {
      setCompactPanel((current) => current === panel ? null : panel);
    }
  }
  const [compactInspector, setCompactInspector] = useState(() => localStorage.getItem("astro-compact-inspector") === "true");
  const [inspectorTab, setInspectorTab] = useState<"properties" | "layers" | "generation">("properties");
  const previousCompactPanel = useRef(compactPanel);
  const drawerOpen = Boolean(compactPanel && !dockLayout[compactPanel]);
  const documentsPanelRef = useDialogFocus({
    open: !dockLayout.documents && compactPanel === "documents",
    onClose: () => setCompactPanel(null),
  });
  const inspectorPanelRef = useDialogFocus({
    open: !dockLayout.inspector && compactPanel === "inspector",
    onClose: () => setCompactPanel(null),
  });
  useEffect(() => {
    const inspector = window.matchMedia("(min-width: 1200px)");
    const update = () => {
      const next = { documents: inspector.matches, inspector: inspector.matches };
      setDockLayout(next);
      setCompactPanel((current) => current && next[current] ? null : current);
    };
    inspector.addEventListener("change", update);
    return () => {
      inspector.removeEventListener("change", update);
    };
  }, []);
  useEffect(() => {
    const previous = previousCompactPanel.current;
    previousCompactPanel.current = compactPanel;
    if (previous && !compactPanel && !dockLayout[previous]) {
      (previous === "documents" ? documentsToggleRef : inspectorToggleRef).current?.focus();
    }
  }, [compactPanel, dockLayout]);
  const layout = useLayoutContext();
  const activeProjectId = node ? node.projectId : layout.activeProjectId;
  const [returnTabAvailable, setReturnTabAvailable] = useState(true);
  const [returnView] = useState(() => {
    const search = new URLSearchParams(window.location.search);
    const tab = search.get("promo");
    return (tab === "generate" || tab === "layout" || tab === "model") ? {id:search.get("document"),tab} as const : null;
  });
  const returnDocument = returnView?.id ?? null;
  const session = useCanvasDocumentSession(activeProjectId, node?.documentId ?? returnDocument);
  const {
    selectedDocumentId,
    loadedDocumentId,
    documents,
    history,
    content,
    activeLayerId,
    setActiveLayerId,
    selectedObjectIds,
    setSelectedObjectIds,
    isEditorReady,
    isDocumentReady,
    updateContent: updateSessionContent,
    persistDocument,
    mountedRef,
    loadedDocumentIdRef,
    historyPresentRef,
    loadRequestTokenRef,
    handleUndo,
    handleRedo,
    handleSaveCopy,
    handleCreateDocument,
    handleRetrySave,
    handleRetryLoad,
    handleSelectDocument,
    saveStatusLabel,
    hasSaveConflict,
    hasSaveError,
    hasLoadError,
    isTransitioning,
    missingAssets,
  } = session;
  const generation = useCanvasGeneration(session, activeProjectId);
  const {
    prompt,
    setPrompt,
    imageModel,
    partialPreview,
    generationParameters,
    setGenerationParameters,
    isGenerating,
    latestRequest,
    retryGeneration, confirmRetry, cancelRetry, showRetryReview,
    handleGenerate,
    isDesktopRuntime,
  } = generation;
  const [importError, setImportError] = useState<string | null>(null);
  const [fillColor, setFillColor] = useState("#c7d2fe");
  const [objectOpacity, setObjectOpacity] = useState(1);
  const [fontSize, setFontSize] = useState(32);
  const [textStyle, setTextStyle] = useState({ ...DEFAULT_TEXT_STYLE, rotation: 0 });
  const [frameEditing, setFrameEditing] = useState(false);
  const [activeTool, setActiveTool] = useState<CanvasTool>("brush");
  const [strokeColor, setStrokeColor] = useState("#1f2937");
  const [strokeSize, setStrokeSize] = useState(6);
  const [clipboard, setClipboard] = useState<CanvasClipboard | null>(null);
  const [stageSize, setStageSize] = useState({ width: 960, height: 640 });
  const [relinkingAsset, setRelinkingAsset] = useState<string | null>(null);


  const [workspaceChoice, setWorkspaceChoice] = useState<{ documentId: string; design: boolean } | null>(null);
  const [canvasEditError,setCanvasEditError] = useState("");
  const defaultDesignMode = content.promo?.schemaVersion === 1 ||
    Boolean(returnTabAvailable && returnView && (!returnDocument || selectedDocumentId === returnDocument));
  const designAvailable = designModeEnabled() && !node;
  const promoOpen = designAvailable && (workspaceChoice && workspaceChoice.documentId === selectedDocumentId
    ? workspaceChoice.design
    : defaultDesignMode);
  const readOnlyPromo = session.isReadOnlyPromo;
  const activeDocument = documents.find(entry => entry.id === selectedDocumentId);
  const previewPath = activeDocument?.preview_path;
  const [fitMode, setFitMode] = useState<{ id: string | null; active: boolean }>();
  const fitFrame = fitMode?.id === selectedDocumentId ? fitMode.active
    : content.viewport.x === 0 && content.viewport.y === 0 && content.viewport.scale === 1 &&
      content.layers.every(layer => !layer.objects.length);
  useEffect(() => {
    if (isEditorReady && selectedDocumentId && fitMode?.id !== selectedDocumentId) {
      setFitMode({ id: selectedDocumentId, active: fitFrame });
    }
  }, [isEditorReady, selectedDocumentId, fitMode, fitFrame]);
  const projected = useMemo(() => readOnlyPromo ? content : projectPromoVariant(content), [content, readOnlyPromo]);
  // Resizing a window should not dirty the document or append an undo entry.
  const visualContent = useMemo(() => fitFrame
    ? { ...projected, viewport: fitViewportToCanvasRect(projected.frame, stageSize) }
    : projected, [projected, fitFrame, stageSize]);
  function updateContent(...[next, options, documentId]: Parameters<typeof updateSessionContent>) {
    try {
      const safe = reconcileCanvasEdit(historyPresentRef.current, next);
      setCanvasEditError("");
      return updateSessionContent(safe, options, documentId);
    } catch (error) {
      setCanvasEditError(t(`promoLayout.${error instanceof Error ? error.message : "invalidPatch"}`));
      return false;
    }
  }
  const activeLayer = getActiveLayer(content, activeLayerId);
  const frame = content.frame;


  function updateSelection(candidateIds: string[]) {
    if (!isDocumentReady(selectedDocumentId)) {
      return;
    }
    setSelectedObjectIds(reconcileSelectedObjectIds(content, candidateIds));
  }

  function handleDeleteSelection() {
    if (!isDocumentReady(selectedDocumentId) || !selectedObjectIds.length) {
      return;
    }

    if (updateContent(removeCanvasObjects(content, selectedObjectIds))) {
      setSelectedObjectIds([]);
    }
  }

  function handleCopySelection() {
    if (!isDocumentReady(selectedDocumentId)) {
      return;
    }
    setClipboard(copyCanvasObjects(content, selectedObjectIds));
  }

  function handlePasteSelection() {
    if (!isDocumentReady(selectedDocumentId)) {
      return;
    }

    const result = pasteCanvasObjects(
      content,
      clipboard,
      activeLayer?.id ?? null,
    );
    if (!result.pastedObjectIds.length) {
      return;
    }

    if (updateContent(result.content)) {
      setSelectedObjectIds(result.pastedObjectIds);
    }
  }

  function handleMoveSelection(delta: { dx: number; dy: number }) {
    if (!isDocumentReady(selectedDocumentId) || !selectedObjectIds.length) {
      return;
    }

    updateContent(translateCanvasObjects(content, selectedObjectIds, delta));
  }

  function handleReorderSelection(direction: CanvasOrderDirection) {
    if (!isDocumentReady(selectedDocumentId) || !selectedObjectIds.length) {
      return;
    }

    updateContent(reorderCanvasObjects(content, selectedObjectIds, direction));
  }

  function handleFitFrame() {
    if (!isDocumentReady(selectedDocumentId)) {
      return;
    }
    handleViewportChange(fitViewportToCanvasRect(content.frame, stageSize), true);
  }

  function handleFitSelection() {
    if (!isDocumentReady(selectedDocumentId)) {
      return;
    }
    const bounds =
      getCombinedCanvasBounds(content, selectedObjectIds) ?? content.frame;
    handleViewportChange(fitViewportToCanvasRect(bounds, stageSize));
  }



  function handleViewportChange(viewport: CanvasDocumentContent["viewport"], active = false) {
    if (updateContent({ ...content, viewport }, { replace: true })) {
      setFitMode({ id: selectedDocumentId, active });
    }
  }

  function handleAddStroke(stroke: CanvasStrokeObject) {
    if (!activeLayer) {
      return;
    }

    updateContent({
      ...cloneCanvasDocumentContent(content),
      layers: content.layers.map((layer) =>
        layer.id === activeLayer.id
          ? { ...layer, objects: [...layer.objects, stroke] }
          : layer,
      ),
    });
  }

  function handleTransformImage(
    objectId: string,
    transform: {
      x: number;
      y: number;
      width: number;
      height: number;
      rotation?: number;
    },
  ) {
    updateContent(updateImageObject(content, objectId, transform));
  }

  function handleResetImageAspect(objectId: string) {
    updateContent(resetImageObjectAspect(content, objectId));
  }

  async function handleImportImage() {
    const documentId = selectedDocumentId;
    const layerId = activeLayer?.id;
    const token = loadRequestTokenRef.current;
    if (!isDocumentReady(documentId) || !layerId) return;
    setImportError(null);
    try {
      const paths = await pickSourceImages();
      const images = await Promise.all(
        paths.map(async (path) => {
          const asset = isDesktopRuntime ? await importCanvasAsset(path) : { id: undefined, file_path: path };
          return { path: asset.file_path, assetId: asset.id, size: await readImageSize(asset.file_path) };
        }),
      );
      if (
        !mountedRef.current ||
        !isDocumentReady(documentId) ||
        token !== loadRequestTokenRef.current ||
        !images.length
      )
        return;
      const latest = historyPresentRef.current;
      const layer = latest.layers.find((l) => l.id === layerId);
      if (!layer || !layer.visible || layer.locked) return;
      let x = latest.frame.x;
      const objects = images.map(({ path, assetId, size }) => {
        const width = Math.min(960, size.width),
          height = (size.height / size.width) * width;
        const object = createImageObject({
          image_path: path,
          asset_id: assetId,
          x,
          y: latest.frame.y,
          width,
          height,
          original_width: size.width,
          original_height: size.height,
        });
        x += width + 32;
        return object;
      });
      const next = {
        ...latest,
        layers: latest.layers.map((l) =>
          l.id === layerId ? { ...l, objects: [...l.objects, ...objects] } : l,
        ),
      };
      if (updateContent(next, undefined, documentId)) {
        setActiveTool("select");
        await persistDocument(documentId, next);
      }
    } catch {
      if (
        mountedRef.current &&
        isDocumentReady(documentId) &&
        token === loadRequestTokenRef.current
      )
        setImportError(t("canvas.importError"));
    }
  }

  async function handleRelinkAsset(missing: CanvasMissingAsset) {
    const documentId = loadedDocumentIdRef.current;
    const token = loadRequestTokenRef.current;
    if (!documentId || relinkingAsset) return;
    setRelinkingAsset(missing.object_id);
    setImportError(null);
    try {
      const paths = await pickSourceImages();
      if (!paths.length) return;
      const asset = await importCanvasAsset(paths[0]);
      const size = await readImageSize(asset.file_path);
      if (!mountedRef.current || !isDocumentReady(documentId) || token !== loadRequestTokenRef.current) return;
      const next = {
        ...historyPresentRef.current,
        layers: historyPresentRef.current.layers.map((layer) => ({
          ...layer,
          objects: layer.objects.map((object) => object.id === missing.object_id && object.type === "image"
            ? { ...object, asset_id: asset.id, image_path: asset.file_path, original_width: size.width, original_height: size.height }
            : object),
        })),
      };
      if (updateContent(next, undefined, documentId)) await persistDocument(documentId, next);
    } catch {
      if (mountedRef.current && token === loadRequestTokenRef.current) setImportError(t("canvas.relinkError"));
    } finally {
      if (mountedRef.current) setRelinkingAsset(null);
    }
  }

  function handleAddObject(object: CanvasObject) {
    const latest = historyPresentRef.current;
    const layer = getActiveLayer(latest, activeLayerId);
    if (!layer || layer.locked || !layer.visible) return;
    updateContent({
      ...latest,
      layers: latest.layers.map((l) =>
        l.id === layer.id ? { ...l, objects: [...l.objects, object] } : l,
      ),
    });
    setSelectedObjectIds([object.id]);
    if (object.type === "text") setActiveTool("select");
  }
  function handleUpdateText(
    id: string,
    text: string,
    width: number,
    height: number,
  ) {
    updateContent({
      ...content,
      layers: content.layers.map((l) =>
        l.locked || !l.visible
          ? l
          : {
              ...l,
              objects: l.objects.map((o) =>
                o.id === id && o.type === "text"
                  ? { ...o, text, width, height }
                  : o,
              ),
            },
      ),
    });
  }
  function handleStyle(style: CanvasObjectStyle) {
    if (selectedObjectIds.length)
      updateContent(updateCanvasObjectStyle(content, selectedObjectIds, style));
  }
  function handleSelectAll() {
    updateSelection(
      getSelectableCanvasObjects(content).map((e) => e.object.id),
    );
  }
  function handleDuplicateSelection() {
    const result = pasteCanvasObjects(
      content,
      copyCanvasObjects(content, selectedObjectIds),
      activeLayer?.id ?? null,
    );
    if (result.pastedObjectIds.length && updateContent(result.content))
      setSelectedObjectIds(result.pastedObjectIds);
  }
  function handleFrameFromSelection() {
    const bounds = getCombinedCanvasBounds(content, selectedObjectIds);
    if (bounds) handleFrameChange({ ...bounds, aspect: "custom" });
  }
  function handleFrameChange(nextFrame: CanvasFrame) {
    if (updateContent({ ...content, frame: nextFrame, viewport: visualContent.viewport })) {
      setFitMode({ id: selectedDocumentId, active: false });
    }
  }
  function fitNewFrame(next: CanvasFrame) {
    const viewport = fitViewportToCanvasRect(next, stageSize);
    if (!updateContent({ ...historyPresentRef.current, frame: next, viewport })) return false;
    setFitMode({ id: selectedDocumentId, active: true });
    return true;
  }
  function handleFrameAspectChange(aspect: string) {
    if (!isDocumentReady(selectedDocumentId) || readOnlyPromo) return;
    const next = applyFramePreset(frame, aspect);
    if (!fitNewFrame(next)) return;
    if (aspect === "custom") setFrameEditing(true);
    if (compactPanel === "inspector") setCompactPanel(null);
  }
  function handleTransformSelection(rect: CanvasRect) {
    updateContent(scaleCanvasObjects(content, selectedObjectIds, rect));
  }
  function closePanelAndFit() {
    setCompactPanel(null);
    handleFitFrame();
  }
  function handleFitAll(size = stageSize) {
    handleViewportChange(
      fitViewportToCanvasRect(
        getCombinedCanvasBounds(
          content,
          content.layers
            .filter((l) => l.visible)
            .flatMap((l) => l.objects.map((o) => o.id)),
        ) ?? content.frame,
        size,
      ),
    );
  }

  function handleAddLayer() {
    const layerNumber = content.layers.length + 1;
    const layer = createCanvasLayer({
      name: t("canvas.defaultLayerName", { number: layerNumber }),
    });
    const didUpdate = updateContent({
      ...cloneCanvasDocumentContent(content),
      layers: [layer, ...content.layers],
    });
    if (didUpdate) {
      setActiveLayerId(layer.id);
    }
  }

  function handleToggleLayerVisibility(layerId: string) {
    updateContent({
      ...cloneCanvasDocumentContent(content),
      layers: toggleLayer(content.layers, layerId, "visible"),
    });
  }

  function handleToggleLayerLock(layerId: string) {
    updateContent({
      ...cloneCanvasDocumentContent(content),
      layers: toggleLayer(content.layers, layerId, "locked"),
    });
  }


  function handleZoom(direction: "in" | "out") {
    const factor = direction === "in" ? 1.12 : 0.9;
    const { viewport } = visualContent;
    handleViewportChange(zoomViewportAtScreenPoint(viewport,
      { x: stageSize.width / 2, y: stageSize.height / 2 }, viewport.scale * factor));
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (drawerOpen || promoOpen || readOnlyPromo || event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      const hasCommandModifier = event.metaKey || event.ctrlKey;
      const canEdit = isDocumentReady(selectedDocumentId);

      if (hasCommandModifier) {
        if (key === "z") {
          event.preventDefault();
          if (!canEdit) return;
          if (event.shiftKey) {
            if (history.future.length) handleRedo();
          } else if (history.past.length) {
            handleUndo();
          }
          return;
        }

        if (key === "y") {
          event.preventDefault();
          if (!canEdit) return;
          if (history.future.length) handleRedo();
          return;
        }

        if (key === "a" || key === "d") {
          event.preventDefault();
          if (!canEdit) return;
          if (key === "a") handleSelectAll();
          else handleDuplicateSelection();
          return;
        }
        if (key === "0") {
          event.preventDefault();
          if (canEdit) handleViewportChange({ x: 0, y: 0, scale: 1 });
          return;
        }
        if (key === "c") {
          event.preventDefault();
          if (!canEdit) return;
          handleCopySelection();
          return;
        }

        if (key === "v") {
          event.preventDefault();
          if (!canEdit) return;
          handlePasteSelection();
          return;
        }

        return;
      }

      if (key === "delete" || key === "backspace") {
        event.preventDefault();
        if (!canEdit) return;
        handleDeleteSelection();
        return;
      }

      if (!canEdit) {
        return;
      }

      if (key === "escape") {
        event.preventDefault();
        setSelectedObjectIds([]);
        return;
      }

      if (["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        handleMoveSelection({
          dx: key === "arrowleft" ? -step : key === "arrowright" ? step : 0,
          dy: key === "arrowup" ? -step : key === "arrowdown" ? step : 0,
        });
        return;
      }
      if (key === "f") {
        event.preventDefault();
        if (event.shiftKey) handleFitSelection();
        else handleFitAll();
        return;
      }
      const shapeTools: Record<string, CanvasTool> = {
        r: "rectangle",
        o: "ellipse",
        l: "line",
        a: "arrow",
        t: "text",
      };
      if (shapeTools[key]) {
        event.preventDefault();
        setFrameEditing(false);
        setActiveTool(shapeTools[key]);
        if (shapeTools[key] === "text") setSelectedObjectIds([]);
        return;
      }
      const tool =
        key === "v"
          ? "select"
          : key === "b" || key === "p"
            ? "brush"
            : key === "e"
              ? "eraser"
              : key === "h"
                ? "pan"
                : null;
      if (tool) {
        event.preventDefault();
        setFrameEditing(false);
        setActiveTool(tool);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeLayer?.id,
    compactPanel,
    drawerOpen,
    clipboard,
    content,
    history.future.length,
    history.past.length,
    promoOpen,
    readOnlyPromo,
    loadedDocumentId,
    selectedDocumentId,
    selectedObjectIds,
  ]);

  if (!node && promoOpen && selectedDocumentId && isEditorReady && !readOnlyPromo) {
    return <Suspense fallback={<div role="status">{t("canvas.loading")}</div>}>
      <PromoWorkspace key={selectedDocumentId} initialTab={returnTabAvailable && selectedDocumentId === returnDocument ? returnView?.tab : "layout"} session={session} generation={generation} onClose={() => { setReturnTabAvailable(false); setWorkspaceChoice({ documentId: selectedDocumentId, design: false }); }} />
    </Suspense>;
  }
  return (
    <div className="canvas-studio flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background">
      <ConfirmDialog
        open={showRetryReview}
        title={t("generate.unknownRetryTitle")}
        description={t("generate.unknownRetryDescription")}
        confirmLabel={t("generate.confirmUnknownRetry")}
        cancelLabel={t("favorites.cancel")}
        onCancel={cancelRetry}
        onConfirm={confirmRetry}
      />
      {node && <CanvasNodeControls context={node} session={session} activeLayerId={activeLayerId}
        update={updateContent} restore={saved => {
          if (fitNewFrame(saved)) setFrameEditing(true);
        }}/>}
      <header className="canvas-document-bar">
        {!node && <button
          ref={documentsToggleRef}
          type="button"
          aria-label={t("studio.canvas.documents", { defaultValue: "Documents" })}
          title={t("studio.canvas.documents", { defaultValue: "Documents" })}
          aria-controls="canvas-documents"
          aria-expanded={dockLayout.documents ? !foldedDock.documents : compactPanel === "documents"}
          onClick={() => togglePanel("documents")}
          className="focus-ring inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-foreground"
        >
          <PanelLeft size={17} />
        </button>}
        <div className="canvas-document-identity flex min-w-0 flex-1 items-center gap-2">
          <ScanLine size={16} className="hidden shrink-0 text-muted sm:block" />
          <h1 className="canvas-document-name min-w-0 truncate" title={activeDocument?.name}>
            {activeDocument?.name ?? t("canvas.title")}
          </h1>
          {isEditorReady && !readOnlyPromo && <CanvasFramePreset
            aspect={frame.aspect} label={t("generate.aspectRatioLabel")} onChange={handleFrameAspectChange}
          />}
          {isEditorReady && <span className="hidden shrink-0 text-xs tabular-nums text-muted sm:inline">{Math.round(frame.width)} × {Math.round(frame.height)}</span>}
        </div>
        {selectedDocumentId && isEditorReady && !readOnlyPromo && <>
          <span role={hasSaveError ? "alert" : "status"} className={`text-xs ${hasSaveError ? "text-error" : "hidden text-muted sm:inline"}`}>
            {hasSaveConflict ? t("canvas.saveConflict") : saveStatusLabel}
          </span>
          {hasSaveError && <IconButton icon={hasSaveConflict ? CopyPlus : RotateCw} label={t(hasSaveConflict ? "canvas.saveCopy" : "canvas.retrySave")} className="focus-ring rounded-md border border-border px-2 py-1 text-xs font-semibold text-primary" onClick={hasSaveConflict ? () => void handleSaveCopy() : handleRetrySave} />}
          {designAvailable && <IconButton icon={PanelsTopLeft} label={t("promoLayout.workspace")} size={15} className="studio-control-primary focus-ring inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium" onClick={() => setWorkspaceChoice({ documentId: selectedDocumentId, design: true })} />}
        </>}
        <button
          ref={inspectorToggleRef}
          type="button"
          aria-label={t("studio.canvas.inspector", { defaultValue: "Inspector" })}
          title={t("studio.canvas.inspector", { defaultValue: "Inspector" })}
          aria-controls="canvas-inspector"
          aria-expanded={dockLayout.inspector ? !foldedDock.inspector : compactPanel === "inspector"}
          onClick={() => togglePanel("inspector")}
          className="focus-ring flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-foreground"
        >
          <PanelRight size={17} />
        </button>
      </header>
      {canvasEditError && <p role="alert" className="border-b border-border bg-surface px-4 py-2 text-xs text-error">{canvasEditError}</p>}
      <div
        aria-label={t("canvas.workspaceLabel")}
        data-documents-folded={dockLayout.documents && foldedDock.documents || undefined}
        data-inspector-folded={dockLayout.inspector && foldedDock.inspector || undefined}
        style={{ gridTemplateColumns: [
          !node && dockLayout.documents && !foldedDock.documents && `${widths[0]}px`,
          "minmax(0, 1fr)",
          dockLayout.inspector && !foldedDock.inspector && `${compactInspector && inspectorTab === "properties" ? 190 : widths[1]}px`,
        ].filter(Boolean).join(" ") }}
        className="canvas-layout relative grid min-h-0 min-w-0 flex-1 bg-background"
      >
        {drawerOpen ? (
          <button
            type="button"
            aria-label={t("studio.canvas.closePanel", {
              defaultValue: "Close panel",
            })}
            onClick={() => setCompactPanel(null)}
            className="absolute inset-0 z-30 bg-background/40"
          />
        ) : null}
        {!node && <div
          ref={documentsPanelRef}
          tabIndex={-1}
          role={
            !dockLayout.documents && compactPanel === "documents" ? "dialog" : undefined
          }
          aria-modal={
            !dockLayout.documents && compactPanel === "documents" ? true : undefined
          }
          aria-label={t("studio.canvas.documents", {
            defaultValue: "Documents",
          })}
          hidden={dockLayout.documents && foldedDock.documents}
          data-layout={dockLayout.documents ? "docked" : "drawer"}
          id="canvas-documents"
          className={`${compactPanel === "documents" ? "block" : "hidden"} absolute inset-y-0 left-0 z-40 w-[220px] max-w-full bg-surface shadow-float min-[1200px]:static min-[1200px]:block min-[1200px]:min-h-0 min-[1200px]:shadow-none`}
        >
          {resizeHandle(0, "documents")}
          {drawerOpen && compactPanel === "documents" && isEditorReady &&
            <button type="button" className="focus-ring px-4 py-2 text-xs" onClick={closePanelAndFit}>{t("canvas.fitFrame")}</button>}
          <CanvasAssetSidebar
            documents={documents}
            selectedDocumentId={selectedDocumentId}
            onSelectDocument={(id) => {
              handleSelectDocument(id);
              setCompactPanel(null);
            }}
            onCreateDocument={() => { void handleCreateDocument(); setCompactPanel(null); }}
            onClose={drawerOpen && compactPanel === "documents" ? () => setCompactPanel(null) : undefined}
          />
        </div>}
        <section className="canvas-stage-panel min-h-0 min-w-0 bg-canvas">
          {selectedDocumentId ? (
            readOnlyPromo ? (
              <div className="flex h-full min-h-0 flex-col items-center justify-center gap-4 p-4">
                <p role="status" className="text-body-sm text-muted">{t("promoLayout.unsupported")}</p>
                {previewPath && <img className="min-h-0 max-h-[85%] max-w-full object-contain" alt={t("promoLayout.workspace")} src={previewPath.startsWith("data:") ? previewPath : toAssetUrl(previewPath)} />}
              </div>
            ) : isEditorReady ? (
              <div className="canvas-editing-surface relative h-full min-h-0 overflow-hidden bg-canvas">
                <div className="canvas-live-stage">
                <CanvasStage
                  content={visualContent}
                  shortcutsDisabled={drawerOpen}
                  activeLayerId={activeLayerId}
                  activeTool={activeTool}
                  selectedObjectIds={selectedObjectIds}
                  strokeColor={strokeColor}
                  strokeSize={strokeSize}
                  fillColor={fillColor}
                  objectOpacity={objectOpacity}
                  fontSize={fontSize}
                  textStyle={textStyle}
                  onRotateText={(id, angle) => updateContent(updateCanvasObjectStyle(content, [id], { rotation: angle }))}
                  frameEditing={frameEditing}
                  onFrameChange={handleFrameChange}
                  onAddObject={handleAddObject}
                  onUpdateText={handleUpdateText}
                  onTransformSelection={handleTransformSelection}
                  onCopySelection={handleCopySelection}
                  onPasteSelection={handlePasteSelection}
                  onDuplicateSelection={handleDuplicateSelection}
                  onDeleteSelection={handleDeleteSelection}
                  onReorderSelection={handleReorderSelection}
                  onFrameFromSelection={handleFrameFromSelection}
                  onSelectAll={handleSelectAll}
                  canPaste={Boolean(clipboard?.entries.length)}
                  onViewportChange={handleViewportChange}
                  onAddStroke={handleAddStroke}
                  onTransformImage={handleTransformImage}
                  onResetImageAspect={handleResetImageAspect}
                  onSelectionChange={updateSelection}
                  onMoveSelection={handleMoveSelection}
                  onStageSizeChange={size => {
                    setStageSize(size);
                    if (refitAfterDockResize.current) {
                      refitAfterDockResize.current = false;
                      if (!fitFrame) handleFitAll(size);
                    }
                  }}
                  onExport={() => exportCanvasFrame(content)}
                />
                </div>
                {missingAssets.some((asset) => content.layers.some((layer) => layer.objects.some((object) => object.id === asset.object_id && object.type === "image" && object.image_path === asset.image_path))) && (
                  <div role="status" className="absolute bottom-20 right-5 z-30 max-h-[40%] w-72 max-w-[calc(100%-5rem)] overflow-y-auto rounded-xl border border-border bg-surface p-3 text-body-sm text-foreground">
                    <p className="mb-2 text-muted">{t("canvas.missingAssets")}</p>
                    {missingAssets.filter((asset) => content.layers.some((layer) => layer.objects.some((object) => object.id === asset.object_id && object.type === "image" && object.image_path === asset.image_path))).map((asset) => (
                      <div key={asset.object_id} className="flex min-w-0 items-center gap-2 py-1">
                        <span className="min-w-0 flex-1 truncate" title={asset.image_path}>{asset.image_path.split(/[\\/]/).pop()}</span>
                        <IconButton icon={relinkingAsset === asset.object_id ? LoaderCircle : Link2} label={`${t("canvas.relinkAsset")} ${asset.image_path.split(/[\\/]/).pop()}`} disabled={Boolean(relinkingAsset)} className="focus-ring shrink-0 rounded-lg border border-control-border px-3 py-2 disabled:opacity-50" onClick={() => void handleRelinkAsset(asset)} />
                      </div>
                    ))}
                    {importError && <p role="alert" className="mt-2 text-error">{importError}</p>}
                  </div>
                )}
                <div
                  data-testid="canvas-floating-toolbar"
                  className="pointer-events-none absolute inset-0 z-20"
                >
                  <CanvasToolbar
                    activeTool={activeTool}
                    strokeColor={strokeColor}
                    strokeSize={strokeSize}
                    canUndo={history.past.length > 0}
                    canRedo={history.future.length > 0}
                    selectedObjectCount={selectedObjectIds.length}
                    zoomPercent={Math.round(visualContent.viewport.scale * 100)}
                    canPaste={Boolean(clipboard?.entries.length)}
                    onToolChange={(tool) => {
                      setActiveTool(tool);
                      if (tool === "text") setSelectedObjectIds([]);
                      setFrameEditing(false);
                    }}
                    fillColor={fillColor}
                    objectOpacity={objectOpacity}
                    fontSize={fontSize}
                    frameEditing={frameEditing}
                    onFillColorChange={(value) => {
                      setFillColor(value);
                      handleStyle({ fill: value });
                    }}
                    onOpacityChange={(value) => {
                      setObjectOpacity(value);
                      handleStyle({ opacity: value });
                    }}
                    onFontSizeChange={(value) => {
                      setFontSize(value);
                      handleStyle({ fontSize: value });
                    }}
                    onFitAll={() => handleFitAll()}
                    onResetZoom={() =>
                      handleViewportChange({ x: 0, y: 0, scale: 1 })
                    }
                    onSelectAll={handleSelectAll}
                    onDuplicateSelection={handleDuplicateSelection}
                    onFrameFromSelection={handleFrameFromSelection}
                    onEditFrame={() => setFrameEditing((value) => !value)}
                    onAlignSelection={(alignment) =>
                      updateContent(
                        alignCanvasObjects(
                          content,
                          selectedObjectIds,
                          alignment,
                        ),
                      )
                    }
                    onDistributeSelection={(axis) =>
                      updateContent(
                        distributeCanvasObjects(
                          content,
                          selectedObjectIds,
                          axis,
                        ),
                      )
                    }
                    onColorChange={(value) => {
                      setStrokeColor(value);
                      handleStyle({ color: value });
                    }}
                    onSizeChange={(value) => {
                      setStrokeSize(value);
                      handleStyle({ size: value });
                    }}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    onZoomIn={() => handleZoom("in")}
                    onZoomOut={() => handleZoom("out")}
                    onImportImage={() => void handleImportImage()}
                    onDeleteSelection={handleDeleteSelection}
                    onCopySelection={handleCopySelection}
                    onPasteSelection={handlePasteSelection}
                    onReorderSelection={handleReorderSelection}
                    onFitFrame={handleFitFrame}
                    onFitSelection={handleFitSelection}
                  />
                </div>
              </div>
            ) : hasLoadError && !isTransitioning ? (
              <div className="flex h-full min-h-0 items-center justify-center border-x border-border-subtle px-6">
                <div
                  role="alert"
                  className="rounded-[14px] border border-border-subtle bg-surface/92 px-6 py-5 text-center shadow-card"
                >
                  <p className="text-body-sm font-medium text-foreground">
                    {t("canvas.loadError")}
                  </p>
                  <IconButton
                    icon={RotateCw}
                    label={t("canvas.retryLoad")}
                    className="studio-control-primary focus-ring mt-3 cursor-pointer rounded-[9px] px-3 py-2 text-xs font-semibold"
                    onClick={handleRetryLoad}
                  />
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-0 items-center justify-center border-x border-border-subtle px-6">
                <div
                  role="status"
                  className="text-body-sm font-medium text-muted"
                >
                  {t("canvas.loading")}
                </div>
              </div>
            )
          ) : (
            <div className="canvas-pasteboard flex h-full min-h-0 items-center justify-center px-6">
              <div
                data-testid="canvas-empty-state-card"
                className="canvas-empty-proof w-[min(360px,calc(100%-48px))] max-w-full"
              >
                <div className="canvas-empty-art" aria-hidden="true"><ScanLine size={38} strokeWidth={1.2} /></div>
                <h2 className="text-[24px] font-semibold tracking-tight text-foreground">
                  {t("canvas.emptyStateTitle")}
                </h2>
                <p className="mt-3 text-sm leading-6 text-muted">
                  {t("canvas.noDocumentSelected")}
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <IconButton showLabel
                    icon={FilePlus2}
                    label={t("canvas.newCanvas")}
                    size={15}
                    className="studio-control-primary focus-ring inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm"
                    onClick={() => void handleCreateDocument()}
                  />
                  {designAvailable && <IconButton showLabel
                    icon={PanelsTopLeft}
                    label={t("promoLayout.workspace")}
                    size={15}
                    className="focus-ring inline-flex items-center gap-2 rounded-md border border-control-border bg-surface px-3 py-2 text-sm hover:bg-subtle"
                    onClick={() => {
                      void handleCreateDocument().then((id) => {
                        if (id) setWorkspaceChoice({ documentId: id, design: true });
                      }).catch(() => {});
                    }}
                  />}
                </div>
              </div>
            </div>
          )}
        </section>

        <aside
          ref={inspectorPanelRef}
          tabIndex={-1}
          role={
            !dockLayout.inspector && compactPanel === "inspector" ? "dialog" : undefined
          }
          aria-modal={
            !dockLayout.inspector && compactPanel === "inspector" ? true : undefined
          }
          hidden={dockLayout.inspector && foldedDock.inspector}
          data-layout={dockLayout.inspector ? "docked" : "drawer"}
          id="canvas-inspector"
          data-compact={compactInspector && dockLayout.inspector && inspectorTab === "properties" || undefined}
          aria-label={t("canvas.inspectorLabel")}
          className={`${compactPanel === "inspector" ? "flex" : "hidden"} absolute inset-y-0 right-0 z-40 w-[300px] max-w-full min-h-0 flex-col border-l border-border-subtle bg-surface shadow-float min-[1200px]:static min-[1200px]:flex min-[1200px]:shadow-none`}
        >
          {(!compactInspector || inspectorTab !== "properties") && resizeHandle(1, "inspector")}
          <div className="flex min-h-12 shrink-0 items-center justify-between px-4 pt-2">
            <h2 className="text-sm font-semibold">{t("studio.canvas.inspector", { defaultValue: "Inspector" })}</h2>
            {dockLayout.inspector && inspectorTab === "properties" && <IconButton icon={PanelRight}
              label={t("canvas.compactInspector")} aria-pressed={compactInspector}
              className="rounded px-1 aria-pressed:bg-subtle"
              onClick={() => {
                refitAfterDockResize.current = true;
                localStorage.setItem("astro-compact-inspector", String(!compactInspector));
                setCompactInspector(!compactInspector);
              }} />}
            {drawerOpen && compactPanel === "inspector" && isEditorReady &&
              <button type="button" className="focus-ring px-2 py-2 text-xs" onClick={closePanelAndFit}>{t("canvas.fitFrame")}</button>}
            {drawerOpen && compactPanel === "inspector" && <IconButton icon={X} label={t("studio.canvas.closePanel")} size={16} className="focus-ring flex size-8 items-center justify-center rounded-md text-muted hover:bg-subtle" onClick={() => setCompactPanel(null)} />}
          </div>
          <div role="tablist" aria-label={t("studio.canvas.inspector", { defaultValue: "Inspector" })} className="canvas-inspector-actions">
            {(["properties", "layers", "generation"] as const).map((tab) => (
              <IconButton
                icon={tab === "properties" ? SlidersHorizontal : tab === "layers" ? Layers : Sparkles}
                label={t(tab === "properties" ? "canvas.properties" : tab === "layers" ? "canvas.layersTitle" : "canvas.generationTitle")}
                key={tab}
                role="tab"
                id={`canvas-tab-${tab}`}
                aria-controls={`canvas-panel-${tab}`}
                aria-selected={inspectorTab === tab}
                tabIndex={inspectorTab === tab ? 0 : -1}
                onClick={() => setInspectorTab(tab)}
                onKeyDown={(event) => {
                  const tabs = ["properties", "layers", "generation"] as const;
                  let next = tabs.indexOf(tab);
                  if (event.key === "ArrowRight") next = (next + 1) % tabs.length;
                  else if (event.key === "ArrowLeft") next = (next + tabs.length - 1) % tabs.length;
                  else if (event.key === "Home") next = 0;
                  else if (event.key === "End") next = tabs.length - 1;
                  else return;
                  event.preventDefault();
                  setInspectorTab(tabs[next]);
                  document.getElementById(`canvas-tab-${tabs[next]}`)?.focus();
                }}
                showLabel
                size={16}
                className="canvas-inspector-tab"
              />
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div id="canvas-panel-generation" role="tabpanel" aria-labelledby="canvas-tab-generation" hidden={inspectorTab !== "generation"}>
            <CanvasGenerationPanel
              prompt={prompt}
              imageModel={imageModel}
              parameters={generationParameters}
              onParametersChange={setGenerationParameters}
              frame={frame}
              disabled={
                !isEditorReady ||
                !prompt.trim() ||
                isGenerating ||
                !isDesktopRuntime
              }
              isGenerating={isGenerating}
              partialPreview={
                isGenerating &&
                partialPreview?.documentId === selectedDocumentId
                  ? partialPreview.url
                  : undefined
              }
              environmentHint={
                isDesktopRuntime
                  ? null
                  : t("canvas.generationUnavailableBrowser")
              }
              error={
                latestRequest?.status === "completed"
                  ? null
                  : (latestRequest?.error ?? null)
              }
              results={
                latestRequest?.status === "completed"
                  ? content.layers
                      .flatMap((l) => l.objects)
                      .filter(
                        (o) =>
                          o.type === "image" &&
                          latestRequest.image_ids.some(
                            (id) =>
                              o.id ===
                              `canvas-result:${latestRequest.request_id}:${id}`,
                          ),
                      )
                      .map((o) => (o.type === "image" ? o.image_path : ""))
                  : []
              }
              onRetry={() => void retryGeneration()}
              onFrameAspectChange={handleFrameAspectChange}
              onFrameFromSelection={
                selectedObjectIds.length ? handleFrameFromSelection : undefined
              }
              onPromptChange={setPrompt}
              onGenerate={() => void handleGenerate()}
            />

            </div>
            {importError ? (
              <p role="alert" className="text-sm text-error">
                {importError}
              </p>
            ) : null}
            <div id="canvas-panel-properties" role="tabpanel" aria-labelledby="canvas-tab-properties" hidden={inspectorTab !== "properties"}>
            {isEditorReady && activeTool === "brush" ? (
              <fieldset className="grid min-w-0 gap-3 p-3 text-xs">
                <legend>{t("canvas.tool.brush")}</legend>
                <label className="flex items-center justify-between gap-1">{t("canvas.strokeColor")}
                  <input type="color" value={strokeColor} onChange={e => setStrokeColor(e.target.value)} />
                </label>
                <label className="grid gap-2">{t("canvas.strokeWidth")} · {strokeSize} px
                  <input type="range" min={1} max={32} value={strokeSize} onChange={e => setStrokeSize(Number(e.target.value))} />
                </label>
              </fieldset>
            ) : isEditorReady && selectedObjectIds.length ? (
              <CanvasPropertiesPanel
                objects={getSelectableCanvasObjects(content)
                  .filter((e) => selectedObjectIds.includes(e.object.id))
                  .map((e) => e.object)}
                onChange={handleStyle}
              />
            ) : isEditorReady && activeTool === "text" ? (
              <CanvasPropertiesPanel
                objects={[{ type: "text", id: "new-text", text: "", x: 0, y: 0, width: 240, height: 40, ...textStyle, fontSize, color: strokeColor, opacity: objectOpacity }]}
                onChange={(style) => {
                  setTextStyle((current) => ({ ...normalizeTextStyle({ ...current, ...style }), rotation: style.rotation ?? current.rotation }));
                  if (style.fontSize !== undefined) setFontSize(style.fontSize);
                  if (style.color !== undefined) setStrokeColor(style.color);
                  if (style.opacity !== undefined) setObjectOpacity(style.opacity);
                }}
              />
            ) : (
              <div className="canvas-selection-summary">
                {isEditorReady && <dl className="canvas-frame-record">
                  <div><dt>{t("canvas.frameAspect")}</dt><dd>{Math.round(frame.width)} × {Math.round(frame.height)}</dd></div>
                  <div><dt>{t("canvas.layersTitle")}</dt><dd>{content.layers.length}</dd></div>
                </dl>}
                <div className="flex items-start gap-2 text-body-sm leading-6 text-muted">
                <MousePointer2 size={15} className="mt-1 shrink-0" aria-hidden="true" />
                {t("studio.canvas.selectObjectHint", { defaultValue: "Select an object to adjust its appearance." })}
                </div>
              </div>
            )}
            </div>
            <div id="canvas-panel-layers" role="tabpanel" aria-labelledby="canvas-tab-layers" hidden={inspectorTab !== "layers"}>
            {selectedDocumentId && isEditorReady ? (
              <CanvasLayersPanel
                layers={visualContent.layers}
                activeLayerId={activeLayerId}
                onSelectLayer={setActiveLayerId}
                onAddLayer={handleAddLayer}
                onToggleLayerVisibility={handleToggleLayerVisibility}
                onToggleLayerLock={handleToggleLayerLock}
              />
            ) : null}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function toggleLayer(
  layers: CanvasLayer[],
  layerId: string,
  field: "visible" | "locked",
) {
  return layers.map((layer) =>
    layer.id === layerId ? { ...layer, [field]: !layer[field] } : layer,
  );
}

export function getFrameSummary(frame: CanvasFrame) {
  return `${Math.round(frame.width)} x ${Math.round(frame.height)}`;
}
