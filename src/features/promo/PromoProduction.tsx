import { isConfiguredImageProfile } from "../../lib/useConfiguredImageModels";
import { useVariantEditor } from "./useVariantEditor";
import { IconButton } from "../../components/common/IconButton";
import { lazy, Suspense, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Camera,
  Check,
  CheckCheck,
  CopyPlus,
  ImagePlus,
  Images,
  Layers2,
  LoaderCircle,
  RotateCw,
  Scan,
  ScanEye,
  ChevronsLeftRight,
  Settings,
  Sparkles,
  Square,
  WandSparkles,
  X,
} from "lucide-react";
import type { useCanvasDocumentSession } from "../canvas/useCanvasDocumentSession";
import { useInRouterContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getModelProviderProfiles } from "../settings/commands";
import { DesignSettingsLink } from "./DesignSettingsLink";
import {
  IMAGE_MODEL_CATALOG,
  isImageModelRetired,
  findImageModel,
  DEFAULT_IMAGE_MODEL,
  canSaveImageGeometry,
  getImageModelCatalogEntry,
} from "../../lib/modelCatalog";
import type { useCanvasGeneration } from "../canvas/useCanvasGeneration";
import type {
  CanvasGenerationRequest,
  ImageModel,
  ImageSize,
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
  targetGenerationSize,
  reuseCandidate,
} from "./generation";
import { MaskEditor } from "./MaskEditor";
import { useProductionCopy } from "./productionCopy";
import type {
  ProductionDraft,
  PromoCandidate,
  PromoTarget,
  PromoVariant,
} from "./types";
import "./production.css";

function providerSettingsHref(
  documentId: string,
  model: ImageModel,
  profile?: string,
) {
  const returnTo =
    "/canvas?" +
    new URLSearchParams({ document: documentId, promo: "generate" });
  const query = new URLSearchParams({ tab: "model", model, returnTo });
  if (profile) query.set("provider", profile);
  return "/settings?" + query;
}

const ModelDocumentEditor = lazy(() => import("./model/ModelDocumentEditor"));

interface Props {
  session: ReturnType<typeof useCanvasDocumentSession>;
  generation: ReturnType<typeof useCanvasGeneration>;
  tab: "model" | "generate";
  onOpenCamera: () => void;
  onCapturedSource?: () => void;
}

export function PromoProduction(props: Props) {
  const { content, loadedDocumentId } = props.session;
  const variant = content.promo?.variants.find(
    (v) => v.id === content.promo?.activeVariantId,
  );
  if (!loadedDocumentId || !variant) return null;
  if (props.tab === "model") return (
    <Suspense fallback={<div aria-busy="true" />}>
      <ModelDocumentEditor key={JSON.stringify([loadedDocumentId, variant.id])} session={props.session} documentId={loadedDocumentId}
        variant={variant} onCapturedSource={props.onCapturedSource} />
    </Suspense>
  );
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
  onOpenCamera,
}: Props & { documentId: string; variant: PromoVariant }) {
  const { t } = useTranslation();
  const c = useProductionCopy();
  const { content } = session;
  const { current, patchedVariant, applyVariant } = useVariantEditor(session, documentId, variant, c);
  const draft: ProductionDraft = variant.productionDraft ?? {
    mode: "concept",
    brief: "",
  };
  const { mode, brief, reference } = draft;
  function changeDraft(patch: Partial<ProductionDraft>) {
    const doc = current();
    const active = doc.promo!.variants.find((v) => v.id === variant.id)!;
    const next: ProductionDraft = {
      mode: "concept",
      brief: "",
      model: requestedModel,
      providerProfileId: profileId,
      ...active.productionDraft,
      ...patch,
    };
    session.updateContent(
      {
        ...doc,
        promo: {
          ...doc.promo!,
          variants: doc.promo!.variants.map((v) =>
            v.id === variant.id ? { ...v, productionDraft: next } : v,
          ),
        },
      },
      { replace: true },
      documentId,
    );
  }
  const inRouter = useInRouterContext();
  const requestedModel = draft.model ?? generation.imageModel;
  const selectedModel = findImageModel(requestedModel);
  const catalog =
    selectedModel ?? getImageModelCatalogEntry(DEFAULT_IMAGE_MODEL);
  const profiles = useQuery({
    queryKey: ["settings", "provider-profiles", catalog.id],
    queryFn: () => getModelProviderProfiles(catalog.id),
    enabled:
      generation.isDesktopRuntime && tab === "generate" && !!selectedModel,
    retry: false,
  });
  const profileId =
    draft.providerProfileId ?? profiles.data?.active_provider_id;
  const profile = profiles.data?.profiles.find((p) => p.id === profileId);
  const configured = !!selectedModel && isConfiguredImageProfile(selectedModel.id, profile, true);
  const refSupported = (catalog.maxReferenceImages ?? 16) >= 2;
  const caps = catalog.parameterCapabilities;
  const settingsHref = providerSettingsHref(documentId, catalog.id, profileId);
  const [retrySetup, setRetrySetup] = useState<{ id: string; href: string }>();
  const [allVersions, setAllVersions] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [maskOpen, setMaskOpen] = useState(false);
  const [compare, setCompare] = useState<string>();
  const [reveal, setReveal] = useState(50);
  const compareButton = useRef<HTMLButtonElement | null>(null);
  const slot = findSlot(content, variant.slotId);
  const automatic = targetGenerationSize(caps, slot ?? content.frame);
  const selectedResolution = draft.resolution ?? catalog.parameterDefaults.resolution;
  const selectedRatio = draft.output ?? automatic.aspectRatio;
  const geometryCompatible = canSaveImageGeometry(catalog, selectedRatio, selectedResolution);
  const allowedResolutions = caps.resolutions?.filter(
    (tier) => canSaveImageGeometry(catalog, selectedRatio, tier),
  );
  const outputValue = draft.output ?? automatic.aspectRatio ?? automatic.size;
  const outputReadable = outputValue?.match(/^\d+x\d+$/i)
    ? outputValue.replace(/x/i, " × ") + " px"
    : outputValue;
  const choices = caps.aspectRatios?.length
    ? caps.aspectRatios.filter((ratio) => canSaveImageGeometry(catalog, ratio, selectedResolution))
    : caps.sizes.filter((s) => s !== "auto");
  const hasOther = content.generation_requests?.some(
    (r) => r.promoTarget && r.promoTarget.variantId !== variant.id,
  );
  const pending = generation.isPromoGenerating({
    variantId: variant.id,
    slotId: variant.slotId,
  });
  const requests = (content.generation_requests ?? [])
    .filter(
      (r) =>
        r.promoTarget &&
        (allVersions ||
          r.promoTarget.variantId === variant.id ||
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

  async function chooseSourcePhoto() {
    const photo = await pickPromoImage();
    if (!photo) return;
    const doc = current();
    if (doc.promo!.variants.find((v) => v.id === variant.id)?.source)
      throw new Error(c.mismatch);
    applyVariant(doc, { source: photo });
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

  async function retry(request: CanvasGenerationRequest) {
    const model = request.parameters?.model;
    if (model) {
      const saved = await getModelProviderProfiles(model).catch(
        () => undefined,
      );
      const id =
        request.parameters?.providerProfileId ?? saved?.active_provider_id;
      if (!saved?.profiles.find((p) => p.id === id)?.api_key_configured) {
        setRetrySetup({
          id: request.request_id,
          href: providerSettingsHref(documentId, model, id),
        });
        return;
      }
    }
    setRetrySetup(undefined);
    await generation.retryGeneration(request.request_id);
  }

  function snapshot() {
    const target = makeTarget(current(), variant, mode);
    return reference ? { ...target, styleReference: reference } : target;
  }

  async function importCandidate() {
    const original = snapshot();
    const image = await pickPromoImage();
    if (!image) return;
    const target = await preparePromoInputs(documentId, original);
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

  async function renderCandidate(
    target: PromoTarget,
    candidate: PromoCandidate,
  ) {
    if (target.mode !== "preserve" || !target.foreground)
      return candidate.image;
    const prepared = await preparePromoInputs(documentId, target);
    return savePromoImage(
      documentId,
      await composeSubject(prepared.inputForeground!, candidate.image),
    );
  }

  async function reuse(target: PromoTarget, candidate: PromoCandidate) {
    current();
    const image = await renderCandidate(target, candidate);
    current();
    const id = crypto.randomUUID();
    await session.commitReviewedEdit(documentId, (doc) => {
      const next = reuseCandidate(
        doc,
        variant,
        candidate,
        image,
        id,
        c.version + " " + ((doc.promo?.variants.length ?? 0) + 1),
      );
      if (next === doc) throw new Error(c.mismatch);
      return next;
    });
  }

  async function adopt(target: PromoTarget, candidate: PromoCandidate) {
    const original = current().promo!.variants.find(
      (v) => v.id === target.variantId,
    );
    if (targetStatus(current(), target) !== "current")
      throw new Error(c.mismatch);
    const image = await renderCandidate(target, candidate);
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

  const ready = !!source && !!slot && !staleModel && !locked && (mode === "concept" || !!variant.foreground);
  return (
    <section className="production-panel">
      <div className="production-results">
        {source && (
          <figure className="production-source-proof">
            <h2 className="sr-only">{c.source}</h2>
            <figcaption>
              <span className="production-source-label">{c.source}</span>
              <span>{variant.label}</span>
              <span>{source.width} × {source.height}</span>
            </figcaption>
            <img src={toAssetUrl(source.path)} alt={c.source} />
          </figure>
        )}
        {!source && (
          <div className="production-source-picker">
            <h2>{c.source}</h2>
            <p>{locked ? c.locked : c.needSource}</p>
            <div className="production-actions">
              <IconButton showLabel icon={ImagePlus} label={c.choosePhoto} size={15} disabled={busy || locked} onClick={() => void run(chooseSourcePhoto)} />
              <IconButton showLabel icon={Camera} label={c.openCamera} size={15} disabled={busy || locked} onClick={onOpenCamera} />
            </div>
          </div>
        )}
        <div className="production-list-head">
          <h2>{c.candidates}</h2>
          {hasOther && (
            <label>
              <input
                type="checkbox"
                checked={allVersions}
                onChange={(e) => setAllVersions(e.target.checked)}
              />{" "}
              {c.allVersions}
            </label>
          )}
        </div>
        {!requests.length && <div className="production-empty"><Layers2 size={32} strokeWidth={1.35} aria-hidden="true" /><p>{c.empty}</p></div>}
        {requests.map((req) => {
          const target = req.promoTarget!;
          const job = generation.activeJobs[req.request_id];
          const status = targetStatus(content, target);
          const here =
            target.variantId === variant.id && target.slotId === variant.slotId;
          const origin = content.promo?.variants.find(
            (v) => v.id === target.variantId,
          )?.label;
          const camera = content.promo?.model?.cameras.find(
            (cam) => cam.id === target.cameraRevision,
          )?.name;
          const features = content.promo?.model?.revisions.find(
            (r) => r.id === target.modelRevision,
          )?.features;
          return (
            <div className="production-request" key={req.request_id}>
              <div className="production-status">
                <strong>{req.prompt}</strong>
                <small>
                  {[
                    origin ?? c.missing,
                    camera,
                    req.parameters?.model &&
                      (findImageModel(req.parameters.model)?.label ??
                        req.parameters.model),
                    req.parameters?.aspectRatio ?? req.parameters?.size,
                    req.parameters?.resolution,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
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
                    <IconButton
                      icon={Square}
                      label={c.cancelGeneration}
                      disabled={job.cancelRequested}
                      onClick={() => {
                        void generation
                          .cancelPromoRequest(req.request_id)
                          .catch((e) =>
                            setError(generationErrorMessage(e) ?? c.saveError),
                          );
                      }}
                    />
                  )}
                </div>
              )}
              {req.error && <p role="alert">{req.error}</p>}
              {["failed", "cancelled"].includes(req.status) &&
                generation.isDesktopRuntime && (
                  <IconButton
                    icon={RotateCw}
                    label={c.retry}
                    disabled={
                      !here || pending || status !== "current" || locked
                    }
                    onClick={() => void run(() => retry(req))}
                  />
                )}
              {retrySetup?.id === req.request_id && (
                <div className="production-setup" role="status">
                  <p>{c.setupHint}</p>
                  {inRouter ? (
                    <DesignSettingsLink
                      href={retrySetup.href}
                      label={c.configure}
                      run={run}
                    />
                  ) : (
                    <a href={retrySetup.href} title={c.configure} aria-label={c.configure}><Settings size={17} aria-hidden="true" /></a>
                  )}
                </div>
              )}
              {generation.showRetryReview &&
                generation.retryReviewRequestId === req.request_id && (
                  <div role="alert">
                    {c.warning}
                    <IconButton icon={RotateCw} label={c.retry} onClick={generation.confirmRetry} />
                    <IconButton icon={X} label={c.cancel} onClick={generation.cancelRetry} />
                  </div>
                )}
              {req.promoCandidates?.map((candidate) => {
                const key = req.request_id + "/" + candidate.imageId;
                const showSource = compare === key;
                const rawCrop = {
                  objectFit: target.crop?.fit ?? ("cover" as const),
                  objectPosition:
                    (target.crop?.x ?? 0.5) * 100 +
                    "% " +
                    (target.crop?.y ?? 0.5) * 100 +
                    "%",
                };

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
                      <img src={toAssetUrl(candidate.image.path)} alt={c.result} />
                      {target.mode === "preserve" && target.foreground && (
                        <img
                          className="production-foreground"
                          src={toAssetUrl((target.inputForeground ?? target.foreground).path)}
                          style={target.inputForeground ? undefined : rawCrop}
                          alt={c.foreground}
                        />
                      )}
                      {showSource && <>
                        <div className="production-input-reveal" style={{ clipPath: `inset(0 ${100 - reveal}% 0 0)` }}>
                          <img
                            src={toAssetUrl((target.inputImage ?? target.source).path)}
                            alt={c.original}
                            style={target.inputImage ? undefined : rawCrop}
                          />
                        </div>
                        <span className="production-divider" style={{ left: `${reveal}%` }} aria-hidden="true">
                          <ChevronsLeftRight size={20} />
                        </span>
                        <input
                          className="production-compare-range"
                          type="range"
                          autoFocus
                          onKeyDown={event => {
                            if (event.key !== "Escape") return;
                            event.stopPropagation();
                            setCompare(undefined);
                            compareButton.current?.focus();
                          }}
                          aria-label={c.review}
                          aria-valuetext={`${c.original} ${reveal}%, ${c.result} ${100 - reveal}%`}
                          min={0}
                          max={100}
                          value={reveal}
                          onChange={event => setReveal(Number(event.target.value))}
                        />
                      </>}
                    </div>
                    {showSource && <div className="production-compare-key"><span>{c.original}</span><span>{c.result}</span></div>}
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
                      <IconButton
                        icon={ScanEye}
                        label={c.review}
                        aria-pressed={showSource}
                        onClick={event => {
                          compareButton.current = event.currentTarget;
                          setReveal(50);
                          setCompare(showSource ? undefined : key);
                        }}
                      />
                      <IconButton
                        icon={applied ? CheckCheck : Check}
                        label={applied ? c.accepted : c.adopt}
                        disabled={
                          !here ||
                          applied ||
                          locked ||
                          busy ||
                          status !== "current"
                        }
                        onClick={() => void run(() => adopt(target, candidate))}
                      />
                      <IconButton
                        icon={CopyPlus}
                        label={c.reuse}
                        disabled={locked || busy || !slot}
                        onClick={() => void run(() => reuse(target, candidate))}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="production-input">
        <h2>{t("canvas.generationTitle")}</h2>
        <div className="production-configuration-scroll">
        {source && variant.accepted && (
          <IconButton
            icon={Camera}
            label={c.capture}
            className="production-reset"
            disabled={locked}
            onClick={() =>
              applyVariant(current(), {
                accepted: undefined,
                acceptedRequestId: undefined,
                acceptedImageId: undefined,
              })
            }
          />
        )}
        {staleModel && (
          <div className="production-source-picker">
            <p role="status">{c.latestModel}</p>
            <div className="production-actions">
              <IconButton showLabel icon={Camera} label={c.openCamera} size={15} disabled={locked || busy} onClick={onOpenCamera} />
            </div>
          </div>
        )}
        <div
          className="production-actions production-mode"
          role="group"
          aria-label={c.generate}
        >
          <IconButton
            icon={WandSparkles}
            label={c.concept}
            size={15}
            aria-pressed={mode === "concept"}
            onClick={() => changeDraft({ mode: "concept" })}
          />
          <IconButton
            icon={Layers2}
            label={c.preserve}
            size={15}
            aria-pressed={mode === "preserve"}
            onClick={() => changeDraft({ mode: "preserve" })}
          />
          {source && mode === "preserve" && (
            <IconButton icon={Scan} label={c.mask} size={15} disabled={locked} onClick={() => setMaskOpen(!maskOpen)} />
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
              current();
              await session.commitReviewedEdit(documentId, (doc) => {
                const active = doc.promo?.variants.find(
                  (v) => v.id === variant.id,
                );
                if (
                  doc.promo?.activeVariantId !== variant.id ||
                  active?.source?.id !== source.id ||
                  active.foreground?.id !== variant.foreground?.id
                )
                  throw new Error(c.mismatch);
                return patchedVariant(doc, { foreground });
              });
              setMaskOpen(false);
            }}
          />
        )}
        <label className="production-brief">
          {c.prompt}
          <textarea
            value={brief}
            onChange={(e) => changeDraft({ brief: e.target.value })}
            rows={3}
          />
        </label>
        <div className="production-options">
          <label>
            {c.model}
            <select
              value={requestedModel}
              onChange={(e) =>
                changeDraft({
                  model: e.target.value as ImageModel,
                  providerProfileId: undefined,
                  output: undefined,
                  resolution: undefined,
                })
              }
            >
              {!selectedModel && (
                <option disabled value={requestedModel}>
                  {requestedModel} · {c.unavailable}
                </option>
              )}
              {IMAGE_MODEL_CATALOG.filter((m) => m.supportsEdit && !isImageModelRetired(m)).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {generation.isDesktopRuntime && !!profiles.data?.profiles.length && (
            <label>
              {c.provider}
              <select
                value={profileId}
                onChange={(e) =>
                  changeDraft({ providerProfileId: e.target.value })
                }
              >
                {profileId && !profile && (
                  <option disabled value={profileId}>
                    {c.unavailable}
                  </option>
                )}
                {profiles.data.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="production-output-caption">{c.output}{outputReadable && <small id="production-output-readable" className="production-output-readable">{outputReadable}</small>}</span>
            <select
              aria-label={c.output}
              value={draft.output ?? ""}
              aria-describedby={outputReadable ? "production-output-readable" : undefined}
              onChange={(e) =>
                changeDraft({ output: e.target.value || undefined })
              }
            >
              <option value="" disabled={!canSaveImageGeometry(catalog, automatic.aspectRatio, selectedResolution)}>{c.auto}</option>
              {draft.output && !choices.some(choice => choice === draft.output) && (
                <option value={draft.output} disabled>{draft.output}</option>
              )}
              {choices.map((choice) => (
                <option key={choice} value={choice}>
                  {choice}
                </option>
              ))}
            </select>
          </label>
          {!!caps.resolutions?.length && (
            <label>
              {c.resolution}
              <select
                value={
                  draft.resolution ??
                  catalog.parameterDefaults.resolution ??
                  caps.resolutions[0]
                }
                onChange={(e) => changeDraft({ resolution: e.target.value })}
              >
                {selectedResolution && !allowedResolutions?.includes(selectedResolution) && (
                  <option value={selectedResolution} disabled>{selectedResolution}</option>
                )}
                {allowedResolutions?.map((choice) => (
                  <option key={choice} value={choice}>
                    {choice}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!geometryCompatible && <p role="status">{t("generate.localSaveGeometryLimit")}</p>}
        {generation.isDesktopRuntime && !profiles.isPending && !configured && (
          <div className="production-setup">
            <p>{profiles.isError ? c.providerError : c.setupHint}</p>
            {inRouter ? (
              <DesignSettingsLink
                href={settingsHref}
                label={c.configure}
                run={run}
              />
            ) : (
              <a href={settingsHref} title={c.configure} aria-label={c.configure}><Settings size={17} aria-hidden="true" /></a>
            )}
          </div>
        )}
        {reference && !refSupported && (
          <small role="status">{c.refLimit}</small>
        )}
        {!generation.isDesktopRuntime && <small>{c.missingProvider}</small>}
        {locked && <small>{c.locked}</small>}
        {error && <p role="alert">{error}</p>}
        </div>
        <div className="production-actions production-submit-footer">
          <IconButton
            icon={Images}
            label={c.refImage}
            disabled={!source || busy || !refSupported}
            onClick={() =>
              void run(async () => {
                const asset = await pickPromoImage();
                if (asset) {
                  const active = current().promo!.variants.find(
                    (v) => v.id === variant.id,
                  );
                  if (active?.productionDraft?.reference?.id !== reference?.id)
                    throw new Error(c.mismatch);
                  changeDraft({ reference: asset });
                }
              })
            }
          />
          {reference && (
            <button
              className="production-thumb"
              onClick={() => changeDraft({ reference: undefined })}
              aria-label={c.remove} title={c.remove}
            ><img src={toAssetUrl(reference.path)} alt="" /><X size={14} aria-hidden="true" /></button>
          )}
          <IconButton
            icon={ImagePlus}
            label={c.local}
            size={15}
            disabled={!ready || busy}
            onClick={() => void run(importCandidate)}
          />
          <IconButton showLabel
            icon={pending ? LoaderCircle : Sparkles}
            label={pending ? c.processing : c.generate}
            className="production-primary"
            disabled={
              !generation.isDesktopRuntime ||
              !configured ||
              (!!reference && !refSupported) ||
              !ready ||
              !brief.trim() ||
              !geometryCompatible ||
              busy ||
              pending
            }
            onClick={() =>
              void generation
                .handlePromoGenerate(brief, snapshot(), {
                  model: catalog.id,
                  providerProfileId: profileId,
                  ...(draft.output &&
                    (caps.aspectRatios?.length
                      ? { aspectRatio: draft.output }
                      : { size: draft.output as ImageSize })),
                  ...(caps.resolutions?.length && {
                    resolution:
                      draft.resolution ??
                      catalog.parameterDefaults.resolution ??
                      caps.resolutions[0],
                  }),
                })
                .catch((e) =>
                  setError(generationErrorMessage(e) ?? c.saveError),
                )
            }
          />
        </div>
      </div>
    </section>
  );
}
