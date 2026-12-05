import { lazy, Suspense, useState } from "react";
import { ImagePlus, Layers2, Scan, WandSparkles } from "lucide-react";
import type { useCanvasDocumentSession } from "../canvas/useCanvasDocumentSession";
import type { useCanvasGeneration } from "../canvas/useCanvasGeneration";
import type {
  CanvasDocumentContent,
  CanvasGenerationRequest,
} from "../../types";
import { toAssetUrl } from "../../lib/desktop";
import { generationErrorMessage } from "../../lib/generationMessages";
import { composeSubject } from "./composite";
import { pickPromoImage, savePromoImage, preparePromoInputs } from "./commands";
import {
  adoptCandidate,
  findSlot,
  makeTarget,
  targetStatus,
} from "./generation";
import { MaskEditor } from "./MaskEditor";
import type { CapturedView } from "./model/types";
import { useProductionCopy } from "./productionCopy";
import type {
  PromoAsset,
  PromoCandidate,
  PromoRenderMode,
  PromoTarget,
  PromoVariant,
} from "./types";
import "./production.css";

const ModelStudio = lazy(() => import("./model/ModelStudio"));

interface Props {
  session: ReturnType<typeof useCanvasDocumentSession>;
  generation: ReturnType<typeof useCanvasGeneration>;
  tab: "model" | "generate";
}

export function PromoProduction(props: Props) {
  const { content, loadedDocumentId } = props.session;
  const variant = content.promo?.variants.find(
    (v) => v.id === content.promo?.activeVariantId,
  );
  if (!loadedDocumentId || !variant) return null;
  return (
    <ProductionPanel
      key={JSON.stringify([loadedDocumentId, variant.id, props.tab])}
      {...props}
      documentId={loadedDocumentId}
      variant={variant}
    />
  );
}

function ProductionPanel({
  session,
  generation,
  tab,
  documentId,
  variant,
}: Props & { documentId: string; variant: PromoVariant }) {
  const c = useProductionCopy();
  const { content, historyPresentRef } = session;
  const [mode, setMode] = useState<PromoRenderMode>("concept");
  const [brief, setBrief] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [maskOpen, setMaskOpen] = useState(false);
  const [reference, setReference] = useState<PromoAsset>();
  const [compare, setCompare] = useState<string>();
  const slot = findSlot(content, variant.slotId);
  const requests = (content.generation_requests ?? [])
    .filter(
      (r) =>
        r.promoTarget &&
        (r.promoTarget.variantId === variant.id ||
          targetStatus(content, r.promoTarget) === "missing"),
    )
    .slice()
    .reverse();
  const locked =
    content.promo!.layout.lockedIds.includes(variant.slotId) ||
    content.layers.some(
      (l) => l.locked && l.objects.some((o) => o.id === variant.slotId),
    );
  const source = variant.source;
  const staleModel =
    variant.modelRevision &&
    content.promo?.model?.activeRevision &&
    variant.modelRevision !== content.promo.model.activeRevision;

  function current() {
    const doc = historyPresentRef.current;
    if (
      !session.isDocumentReady(documentId) ||
      doc.promo?.activeVariantId !== variant.id
    )
      throw new Error(c.mismatch);
    return doc;
  }

  function applyVariant(
    doc: CanvasDocumentContent,
    patch: Partial<PromoVariant>,
  ) {
    const promo = doc.promo!;
    if (
      promo.layout.lockedIds.includes(variant.slotId) ||
      doc.layers.some(
        (l) => l.locked && l.objects.some((o) => o.id === variant.slotId),
      )
    )
      throw new Error(c.locked);
    session.updateContent(
      {
        ...doc,
        promo: {
          ...promo,
          variants: promo.variants.map((v) =>
            v.id === variant.id ? { ...v, ...patch } : v,
          ),
        },
      },
      undefined,
      documentId,
    );
  }

  async function capture(shot: CapturedView) {
    const previous = current().promo!.variants.find((v) => v.id === variant.id);
    const [rgb, foreground] = await Promise.all([
      savePromoImage(documentId, shot.rgbPng),
      savePromoImage(documentId, shot.rgbaPng),
    ]);
    const doc = current();
    const active = doc.promo!.variants.find((v) => v.id === variant.id);
    if (
      !active ||
      active.source?.id !== previous?.source?.id ||
      active.cameraRevision !== previous?.cameraRevision
    )
      throw new Error(c.mismatch);
    applyVariant(doc, {
      source: rgb,
      foreground,
      cameraRevision: shot.camera.id,
      modelRevision: shot.modelRevision,
    });
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : typeof e === "string"
            ? e
            : c.saveError,
      );
    } finally {
      setBusy(false);
    }
  }

  function snapshot() {
    const target = makeTarget(current(), variant, mode);
    return reference ? { ...target, styleReference: reference } : target;
  }

  async function importCandidate() {
    const target = await preparePromoInputs(documentId, snapshot());
    const image = await pickPromoImage();
    if (!image) return;
    const doc = current();
    const requestId = crypto.randomUUID();
    const req: CanvasGenerationRequest = {
      request_id: requestId,
      frame: { ...doc.frame },
      prompt: brief.trim() || c.offline,
      project_id:
        session.documents.find((d) => d.id === documentId)?.project_id ?? null,
      created_at: new Date().toISOString(),
      status: "completed",
      locallyImported: true,
      image_ids: [image.id],
      promoTarget: target,
      promoCandidates: [{ requestId, imageId: image.id, image }],
    };
    session.updateContent(
      {
        ...doc,
        generation_requests: [...(doc.generation_requests ?? []), req],
      },
      { replace: true },
      documentId,
    );
  }

  async function adopt(target: PromoTarget, candidate: PromoCandidate) {
    const original = current().promo!.variants.find(
      (v) => v.id === target.variantId,
    );
    if (targetStatus(current(), target) !== "current")
      throw new Error(c.mismatch);
    const image =
      target.mode === "preserve" && target.foreground
        ? await savePromoImage(
            documentId,
            await composeSubject(
              target.inputForeground ?? target.foreground,
              candidate.image,
            ),
          )
        : candidate.image;
    current();
    await session.commitReviewedEdit(documentId, (doc) => {
      const active = doc.promo?.variants.find((v) => v.id === target.variantId);
      const request = doc.generation_requests?.find(
        (r) => r.request_id === candidate.requestId,
      );
      if (
        active?.acceptedRequestId === candidate.requestId &&
        active.acceptedImageId === candidate.imageId
      )
        return doc;
      if (
        !active ||
        doc.promo?.activeVariantId !== target.variantId ||
        active.accepted?.id !== original?.accepted?.id ||
        active.acceptedRequestId !== original?.acceptedRequestId ||
        active.acceptedImageId !== original?.acceptedImageId ||
        !request?.promoCandidates?.some(
          (item) =>
            item.imageId === candidate.imageId &&
            item.image.id === candidate.image.id,
        )
      ) {
        throw new Error(c.mismatch);
      }
      const next = adoptCandidate(
        doc,
        target,
        image,
        candidate.requestId,
        candidate.imageId,
      );
      if (next === doc)
        throw new Error(
          targetStatus(doc, target) === "current" ? c.locked : c.mismatch,
        );
      return next;
    });
  }

  if (tab === "model")
    return (
      <Suspense fallback={<p role="status">{c.processing}</p>}>
        <ModelStudio
          documentId={documentId}
          subject={content.promo?.model}
          width={Math.max(1, Math.round(slot?.width ?? content.frame.width))}
          height={Math.max(1, Math.round(slot?.height ?? content.frame.height))}
          onChange={(next) => {
            const doc = current();
            session.updateContent(
              { ...doc, promo: { ...doc.promo!, model: next } },
              undefined,
              documentId,
            );
          }}
          onCapture={capture}
        />
      </Suspense>
    );

  const ready =
    !!source &&
    !!slot &&
    !locked &&
    (mode === "concept" || !!variant.foreground);
  return (
    <section className="production-panel">
      <div className="production-input">
        <h3>{c.source}</h3>
        {source && (
          <figure>
            <img src={toAssetUrl(source.path)} alt={c.source} />
            <figcaption>
              {variant.label} · {source.width} × {source.height}
            </figcaption>
          </figure>
        )}
        {!source && <p>{c.needSource}</p>}
        {source && variant.accepted && (
          <button
            className="production-reset"
            disabled={locked}
            onClick={() =>
              applyVariant(current(), {
                accepted: undefined,
                acceptedRequestId: undefined,
                acceptedImageId: undefined,
              })
            }
          >
            {c.capture}
          </button>
        )}
        {staleModel && <p role="status">{c.latestModel}</p>}
        <div
          className="production-actions"
          role="group"
          aria-label={c.generate}
        >
          <button
            aria-pressed={mode === "concept"}
            onClick={() => setMode("concept")}
          >
            <WandSparkles size={15} />
            {c.concept}
          </button>
          <button
            aria-pressed={mode === "preserve"}
            onClick={() => setMode("preserve")}
          >
            <Layers2 size={15} />
            {c.preserve}
          </button>
          {source && mode === "preserve" && (
            <button disabled={locked} onClick={() => setMaskOpen(!maskOpen)}>
              <Scan size={15} />
              {c.mask}
            </button>
          )}
        </div>
        {mode === "preserve" && source && !variant.foreground && (
          <p>{c.needForeground}</p>
        )}
        {maskOpen && mode === "preserve" && source && (
          <MaskEditor
            key={source.id}
            source={source}
            foreground={variant.foreground}
            copy={c}
            onClose={() => setMaskOpen(false)}
            onSave={async (png) => {
              const foreground = await savePromoImage(documentId, png);
              const doc = current();
              if (
                doc.promo!.variants.find((v) => v.id === variant.id)?.source
                  ?.id !== source.id
              )
                throw new Error(c.mismatch);
              applyVariant(doc, { foreground });
              setMaskOpen(false);
            }}
          />
        )}
        <label className="production-brief">
          {c.prompt}
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            rows={3}
          />
        </label>
        <div className="production-actions">
          <button
            disabled={!source || busy}
            onClick={() =>
              void run(async () => {
                const asset = await pickPromoImage();
                if (asset) setReference(asset);
              })
            }
          >
            {c.refImage}
          </button>
          {reference && (
            <button
              className="production-thumb"
              onClick={() => setReference(undefined)}
              aria-label={c.remove}
            >
              <img src={toAssetUrl(reference.path)} alt="" /> ×
            </button>
          )}
          <button
            disabled={!ready || busy}
            onClick={() => void run(importCandidate)}
          >
            <ImagePlus size={15} />
            {c.local}
          </button>
          <button
            className="production-primary"
            disabled={
              !generation.isDesktopRuntime ||
              !ready ||
              !brief.trim() ||
              busy ||
              generation.isGenerating
            }
            onClick={() =>
              void run(() => generation.handlePromoGenerate(brief, snapshot()))
            }
          >
            {generation.isGenerating ? c.processing : c.generate}
          </button>
        </div>
        {!generation.isDesktopRuntime && <small>{c.missingProvider}</small>}
        {locked && <small>{c.locked}</small>}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="production-results">
        <h3>{c.candidates}</h3>
        {!requests.length && <p>{c.empty}</p>}
        {requests.map((req) => {
          const target = req.promoTarget!;
          const job = generation.activeJobs[req.request_id];
          const status = targetStatus(content, target);
          const features = content.promo?.model?.revisions.find(
            (r) => r.id === target.modelRevision,
          )?.features;
          return (
            <div className="production-request" key={req.request_id}>
              <div className="production-status">
                <strong>{req.prompt}</strong>
                {req.locallyImported && req.prompt !== c.offline && (
                  <small>{c.offline}</small>
                )}
                {status !== "current" && (
                  <small>{status === "missing" ? c.missing : c.changed}</small>
                )}
              </div>
              {req.status === "pending" && (
                <div className="production-actions">
                  <p role="status">
                    {job?.cancelRequested
                      ? c.cancelling
                      : job?.status === "queued"
                        ? c.queued
                        : c.processing}
                  </p>
                  {job && generation.isDesktopRuntime && (
                    <button
                      disabled={job.cancelRequested}
                      onClick={() => {
                        void generation
                          .cancelPromoRequest(req.request_id)
                          .catch((e) =>
                            setError(generationErrorMessage(e) ?? c.saveError),
                          );
                      }}
                    >
                      {c.cancelGeneration}
                    </button>
                  )}
                </div>
              )}
              {req.error && <p role="alert">{req.error}</p>}
              {["failed", "cancelled"].includes(req.status) &&
                generation.isDesktopRuntime && (
                  <button
                    disabled={
                      generation.isGenerating || status !== "current" || locked
                    }
                    onClick={() =>
                      void generation.retryGeneration(req.request_id)
                    }
                  >
                    {c.retry}
                  </button>
                )}
              {generation.showRetryReview &&
                generation.retryReviewRequestId === req.request_id && (
                  <div role="alert">
                    {c.warning}
                    <button onClick={generation.confirmRetry}>{c.retry}</button>
                    <button onClick={generation.cancelRetry}>{c.cancel}</button>
                  </div>
                )}
              {req.promoCandidates?.map((candidate) => {
                const key = req.request_id + "/" + candidate.imageId;
                const showSource = compare === key;
                const applied =
                  variant.acceptedRequestId === req.request_id &&
                  variant.acceptedImageId === candidate.imageId;
                return (
                  <div className="production-candidate" key={key}>
                    <div
                      className="production-compare"
                      style={{
                        aspectRatio: `${target.width}/${target.height}`,
                        width: Math.min(
                          560,
                          (380 * target.width) / target.height,
                        ),
                      }}
                    >
                      <img
                        src={toAssetUrl(
                          showSource
                            ? (target.inputImage ?? target.source).path
                            : candidate.image.path,
                        )}
                        alt={showSource ? c.original : c.result}
                      />
                      {!showSource &&
                        target.mode === "preserve" &&
                        target.foreground && (
                          <img
                            className="production-foreground"
                            src={toAssetUrl(
                              (target.inputForeground ?? target.foreground)
                                .path,
                            )}
                            alt={c.foreground}
                          />
                        )}
                    </div>
                    {features && features.length > 0 && (
                      <fieldset className="production-features">
                        <legend>{c.features}</legend>
                        {features.map((feature, index) => (
                          <label key={index}>
                            <input type="checkbox" />
                            {feature}
                          </label>
                        ))}
                      </fieldset>
                    )}
                    <div className="production-actions">
                      <button
                        aria-pressed={showSource}
                        onClick={() => setCompare(showSource ? undefined : key)}
                      >
                        {c.review}
                      </button>
                      <button
                        disabled={
                          applied || locked || busy || status !== "current"
                        }
                        onClick={() => void run(() => adopt(target, candidate))}
                      >
                        {applied ? c.accepted : c.adopt}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
