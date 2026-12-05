import { lazy, Suspense, useRef, useState } from "react";
import {
  ArrowLeft,
  Box,
  Check,
  Download,
  Group,
  ImagePlus,
  Layers,
  LayoutTemplate,
  LockKeyhole,
  LockKeyholeOpen,
  Plus,
  Redo2,
  Undo2,
  WandSparkles,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import type { useCanvasDocumentSession } from "../canvas/useCanvasDocumentSession";
import type { useCanvasGeneration } from "../canvas/useCanvasGeneration";
import { hasTauriRuntime } from "../../lib/desktop";
import { generationErrorMessage } from "../../lib/generationMessages";
import { exportCanvasFrame } from "../../lib/canvas/export";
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
  validatePatch,
  withVariantAsset,
} from "./layout/layout";
import type { PromoCrop } from "./types";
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
}
type Tab = "layout" | "model" | "generate";

const layoutSchema = {
  width: "integer 64..8192",
  height: "integer 64..8192",
  objects: [
    {
      id: "unique slug",
      role: "exactly one hero plus title/detail/body/logo/shape",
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
  },
};

export default function PromoWorkspace({ session, generation, onClose }: Props) {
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
  const [tab, setTab] = useState<Tab>("layout");
  const [method, setMethod] = useState<"local" | "connected">("local");
  const [brief, setBrief] = useState("");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [multi, setMulti] = useState(false);
  const [preview, setPreview] = useState<{
    source: CanvasDocumentContent;
    ids: string[];
    patch: LayoutPatch;
  } | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const labels = {
    title: msg("emptyTitle"),
    detail: msg("detail"),
    body: msg("body"),
    hero: msg("hero"),
    group: msg("group"),
    version: msg("version") + " 1",
  };
  const doc = session.documents.find((d) => d.id === selectedDocumentId);
  const current = content.layers.flatMap((l) => l.objects).find((o) => ids.length === 1 && o.id === ids[0]);
  const bounds = getCombinedCanvasBounds(content, ids);
  const selectedGroup = promo?.layout.groups.find(
    (g) => g.objectIds.length === ids.length && g.objectIds.every((id) => ids.includes(id)),
  );
  const containingGroup = current
    ? promo?.layout.groups.find((g) => g.objectIds.includes(current.id))
    : undefined;
  const locks = promo?.layout.lockedIds ?? [];
  const locked = ids.some(
    (id) => locks.includes(id) || content.layers.some((l) => l.locked && l.objects.some((o) => o.id === id)),
  );
  const allExplicitlyLocked = ids.length > 0 && ids.every((id) => locks.includes(id));
  const unsupported = Boolean(promo && promo.schemaVersion !== 1);
  function showError(e: unknown) {
    const message = generationErrorMessage(e) ?? "saveError";
    if (message === "Save cancelled") return;
    setError(
      ["invalidLayout", "invalidPatch", "locked", "stale", "requiredHero", "saveError"].includes(message)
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
      extend || multi ? (prev.includes(id) ? prev.filter((other) => other !== id) : [...prev, id]) : [id],
    );
  }
  function selectTab(next: Tab) {
    setTab(next);
    setNotice("");
    setPreview(null);
    setError("");
  }
  function draft() {
    void run(async () => {
      const snapshot = historyPresentRef.current;
      const assets = existingLayoutAssets(snapshot);
      const data =
        method === "local"
          ? localBlueprint(brief, labels)
          : validateBlueprint(
              await proposePromo("layout", brief, {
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
      const next = attachLayout(snapshot, data, labels, assets);
      commit(next);
      setIds([next.promo!.variants[0].slotId]);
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
      const local = localChange(instruction);
      const supplied =
        local ??
        (
          await proposePromo<{ patch: unknown }>("patch", instruction, {
            responseSchema: patchSchema,
            language: i18n.language,
            targets: snapshot.layers
              .flatMap((l) => l.objects.filter((o) => ids.includes(o.id)))
              .map((o) => ({
                ...o,
                ...(o.type === "image" && { image_path: undefined }),
              })),
          })
        ).patch;
      const patch = validatePatch(supplied);
      applyPatch(snapshot, ids, patch);
      completeIfCurrent(snapshot);
      setPreview({ source: snapshot, ids: [...ids], patch });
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
  function exportPng() {
    if (!version || !selectedDocumentId) return;
    void run(async () => {
      const png = await exportCanvasFrame(content, { variantId: version.id });
      const name =
        [doc?.name ?? msg("workspace"), version.label]
          .join(" – ")
          .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
          .slice(0, 140) + ".png";
      if (hasTauriRuntime()) {
        const saved = await invoke<boolean>("export_promo_png", { pngBase64: png, suggestedName: name });
        if (!saved) return;
      } else {
        const link = document.createElement("a");
        link.href = png;
        link.download = name;
        document.body.append(link);
        link.click();
        link.remove();
      }
      setNotice(msg("exported"));
    });
  }
  return (
    <div
      className="promo-workspace"
      aria-label={msg("workspace")}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !(event.metaKey || event.ctrlKey) ||
          event.altKey ||
          unsupported
        )
          return;
        const target = event.target;
        if (
          target instanceof HTMLElement &&
          (target.isContentEditable || target.closest("input, textarea, select, [role=textbox]"))
        )
          return;
        const key = event.key.toLowerCase();
        if (key === "z" || key === "y") {
          event.preventDefault();
          if (key === "y" || event.shiftKey) {
            if (session.history.future.length) session.handleRedo();
          } else if (session.history.past.length) session.handleUndo();
        }
      }}
    >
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
          <h1>{msg("workspace")}</h1>
          <span>{doc?.name}</span>
        </div>
        <div className="promo-actions">
          <span className="promo-save" role="status">
            {session.saveStatusLabel}
          </span>
          {(session.hasSaveError || session.hasSaveConflict) && (
            <button
              type="button"
              onClick={() =>
                session.hasSaveConflict ? void session.handleSaveCopy() : session.handleRetrySave()
              }
            >
              {t(session.hasSaveConflict ? "canvas.saveCopy" : "canvas.retrySave")}
            </button>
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
          {promo && !unsupported && (
            <button
              type="button"
              className="promo-primary"
              disabled={busy}
              onClick={exportPng}
              aria-label={msg("export")}
              title={msg("export")}
            >
              <Download size={15} />
              <span>{msg("export")}</span>
            </button>
          )}
        </div>
      </header>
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
            <LayoutTemplate size={29} strokeWidth={1.35} />
            <h2>{msg("start")}</h2>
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
            <div className="promo-start-actions">
              <select
                aria-label={msg("layout")}
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
              >
                <option value="local">{msg("local")}</option>
                <option value="connected">{msg("connected")}</option>
              </select>
              <button type="submit" disabled={busy || !brief.trim()} className="promo-primary">
                <WandSparkles size={16} />
                {busy ? msg("busy") : msg("create")}
              </button>
            </div>
            {method === "local" && <p className="promo-hint">{msg("templateHint")}</p>}
            {error && (
              <p role="alert" className="promo-error">
                {error}
              </p>
            )}
          </form>
        </div>
      ) : (
        <>
          <nav className="promo-nav" aria-label={msg("workspace")}>
            <div className="promo-tabs">
              {(["layout", "model", "generate"] as const).map((key, i) => {
                const Icon = [LayoutTemplate, Box, ImagePlus][i];
                return (
                  <button key={key} type="button" aria-pressed={key === tab} onClick={() => selectTab(key)}>
                    <Icon size={16} />
                    {msg(key)}
                  </button>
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
          </nav>
          {(error || notice) && (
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
                <Production session={session} generation={generation} tab={tab} />
              </Suspense>
            </div>
          ) : (
            <div className="promo-edit-layout">
              <div className="promo-artboard">
                <div className="promo-stage-caption">
                  <span>{version?.label}</span>
                  <span>
                    {content.frame.width} × {content.frame.height}
                  </span>
                </div>
                <PromoHtmlPreview
                  content={content}
                  selection={ids}
                  onSelect={select}
                  onMove={(sel, dx, dy) => change(sel, { dx, dy })}
                  onEditText={(id) => {
                    setIds([id]);
                    requestAnimationFrame(() => {
                      textRef.current?.focus();
                      textRef.current?.select();
                    });
                  }}
                />
              </div>
              <aside className="promo-inspector" aria-label={msg("properties")}>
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
                  <div className="promo-object-list">
                    {content.layers
                      .filter((l) => l.visible)
                      .flatMap((l) => [...l.objects].reverse())
                      .filter((o) => promo.layout.roles[o.id])
                      .map((o) => (
                        <button
                          key={o.id}
                          aria-pressed={ids.includes(o.id)}
                          type="button"
                          onClick={(e) => select(o.id, e.shiftKey || e.metaKey || e.ctrlKey)}
                        >
                          <span>{msg(promo.layout.roles[o.id])}</span>
                          <small>{o.type === "text" ? o.text : ""}</small>
                          {locks.includes(o.id) && <LockKeyhole size={12} />}
                        </button>
                      ))}
                  </div>
                  {promo.layout.groups.length > 0 && (
                    <div className="promo-groups">
                      {promo.layout.groups.map((g) => (
                        <button
                          type="button"
                          key={g.id}
                          aria-pressed={selectedGroup?.id === g.id}
                          onClick={() => {
                            setIds(g.objectIds);
                            setPreview(null);
                          }}
                        >
                          <Group size={14} />
                          {g.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {ids.length > 1 && !selectedGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          commit(groupSelection(content, ids, msg("group")));
                        } catch (e) {
                          showError(e);
                        }
                      }}
                    >
                      {msg("makeGroup")}
                    </button>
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
                        busy={busy}
                        locked={locked}
                        textRef={textRef}
                        choosePhoto={choosePhoto}
                        updateCrop={updateCrop}
                        change={change}
                      />
                      {containingGroup && (
                        <button type="button" onClick={() => setIds(containingGroup.objectIds)}>
                          <Group size={14} />
                          {msg("selectionGroup")}
                        </button>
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
                      {!preview ? (
                        <button
                          type="button"
                          disabled={busy || locked || !instruction.trim()}
                          onClick={previewChange}
                        >
                          <WandSparkles size={14} />
                          {msg("preview")}
                        </button>
                      ) : (
                        <div className="promo-patch">
                          <dl>
                            {Object.entries(preview.patch).map(([k, value]) => (
                              <div key={k}>
                                <dt>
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
                            ))}
                          </dl>
                          <button
                            type="button"
                            className="promo-primary"
                            onClick={() => {
                              try {
                                completeIfCurrent(preview.source);
                                if (preview.ids.join() !== ids.join()) throw Error("stale");
                                commit(applyPatch(content, ids, preview.patch));
                                setInstruction("");
                              } catch (e) {
                                setPreview(null);
                                showError(e);
                              }
                            }}
                          >
                            <Check size={14} />
                            {msg("apply")}
                          </button>
                          <button type="button" onClick={() => setPreview(null)}>
                            {msg("discard")}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </section>
                {version && (
                  <section className="promo-section">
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
