import { useEffect, useRef, useState } from "react";
import { generationErrorMessage } from "../../lib/generationMessages";
import { image26ValidationError } from "../../lib/image26Options";
import { normalizeAdvancedOptions } from "../../lib/generationRequests";
import { canSaveImageGeometry, DEFAULT_IMAGE_MODEL, getImageModelCatalogEntry } from "../../lib/modelCatalog";
import { useTranslation } from "react-i18next";
import { cancelGenerationJob, editImage, getImageModel, getCanvasGenerationStatus, hasTauriRuntime, onGenerationPartial, saveCanvasExport } from "../../lib/api";
import { completeCanvasGeneration, failCanvasGeneration } from "../../lib/canvas/generation";
import { useCanvasGenerationRecovery } from "../../lib/canvas/useCanvasGenerationRecovery";
import { cloneCanvasDocumentContent } from "../../lib/canvas/document";
import { exportCanvasFrame } from "../../lib/canvas/export";
import type { CanvasDocumentContent, CanvasGenerationRequest, ImageModel, ImageModelCatalogEntry, GenerationParams } from "../../types";

import type { PromoTarget } from "../promo/types";
import { promoProviderPrompt, targetGenerationSize, targetStatus } from "../promo/generation";
import { preparePromoInputs } from "../promo/commands";
import type { useCanvasDocumentSession } from "./useCanvasDocumentSession";

function basicCanvasParameters(
  model: ImageModelCatalogEntry,
  prompt: string,
  saved?: GenerationParams,
): GenerationParams {
  const params: GenerationParams = { prompt, model: model.id };
  if (!saved) return params;
  // Earlier canvas versions persisted this editor preset even though they
  // submitted only the prompt and model for basic providers.
  if (
    saved.prompt === "" && saved.size === "auto" && saved.quality === "auto" && saved.outputFormat === "png" &&
    Object.keys(saved).every(key => ["model", "prompt", "size", "quality", "outputFormat"].includes(key))
  ) {
    return params;
  }
  const caps = model.parameterCapabilities;
  if (saved.size && (model.protocol === "openai-images" || caps.sizes.includes(saved.size))) {
    params.size = saved.size;
  }
  if (saved.quality && caps.qualities.includes(saved.quality)) params.quality = saved.quality;
  if (saved.background && caps.backgrounds.includes(saved.background)) params.background = saved.background;
  if (saved.outputFormat && caps.outputFormats.includes(saved.outputFormat)) params.outputFormat = saved.outputFormat;
  if (model.protocol === "openai-images" && ["jpeg", "webp"].includes(params.outputFormat ?? "") &&
    saved.outputCompression !== undefined) {
    params.outputCompression = saved.outputCompression;
  }
  if (saved.moderation && (model.protocol === "openai-images" || caps.moderationLevels.includes(saved.moderation))) {
    params.moderation = saved.moderation;
  }
  // The backend accepts some historical counts and aspect ratios beyond the
  // current picker presets. Leave their exact validation to the registry.
  if (saved.imageCount !== undefined && (caps.imageCounts.length > 1 || caps.imageCounts.includes(saved.imageCount))) {
    params.imageCount = saved.imageCount;
  }
  if (saved.aspectRatio && caps.aspectRatios?.length) params.aspectRatio = saved.aspectRatio;
  if (saved.resolution && caps.resolutions?.includes(saved.resolution)) params.resolution = saved.resolution;
  return params;
}

export type PromoGenerationOptions = Pick<GenerationParams, "model" | "providerProfileId" | "size" | "aspectRatio" | "resolution">;

function pendingFor(content: CanvasDocumentContent, target?: Pick<PromoTarget, "slotId" | "variantId">) {
  return content.generation_requests?.some(r => r.status === "pending" &&
    (!target || !r.promoTarget ||
      (r.promoTarget.slotId === target.slotId && r.promoTarget.variantId === target.variantId))) ?? false;
}

export function useCanvasGeneration(session: ReturnType<typeof useCanvasDocumentSession>, activeProjectId: string | null) {
  const { t } = useTranslation();
  const {
    selectedDocumentId,
    loadedDocumentId,
    documents,
    content,
    isEditorReady,
    isDocumentReady,
    updateContent,
    persistDocument,
    mountedRef,
    loadedDocumentIdRef,
    historyPresentRef,
  } = session;
  const [prompt, setPrompt] = useState("");
  const [imageModel, setImageModel] = useState<ImageModel>(
    DEFAULT_IMAGE_MODEL,
  );
  const [partialPreview, setPartialPreview] = useState<{
    documentId: string;
    url: string;
  } | null>(null);
  const [generationParameters, setGenerationParameters] =
    useState<GenerationParams>({
      prompt: "",
      size: "auto",
      outputFormat: "png",
      quality: "auto",
    });
  const [submittingDocumentId, setSubmittingDocumentId] = useState<
    string | null
  >(null);
  const [retryReview, setRetryReview] = useState<{ documentId: string; requestId: string } | null>(null);
  useEffect(() => setRetryReview(null), [selectedDocumentId]);
  type ActiveJob = { status: "queued" | "running"; cancelRequested: boolean };
  const [activeJobs, setActiveJobs] = useState<Record<string, ActiveJob>>({});
  useEffect(() => setActiveJobs({}), [loadedDocumentId]);
  function noteActiveJob(
    requestId: string,
    status: ActiveJob["status"],
    cancelRequested: boolean,
  ) {
    setActiveJobs((jobs) => {
      const existing = jobs[requestId];
      const next: ActiveJob = {
        status: existing?.status === "running" ? "running" : status,
        cancelRequested: cancelRequested || !!existing?.cancelRequested,
      };
      if (
        existing?.status === next.status &&
        existing.cancelRequested === next.cancelRequested
      )
        return jobs;
      return { ...jobs, [requestId]: next };
    });
  }

  const liveRequestsRef = useRef(new Set<string>());
  const retryingRef = useRef(new Set<string>());

  const isDesktopRuntime = hasTauriRuntime();

  useEffect(() => {
    getImageModel()
      .then((model) => setImageModel(model))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setGenerationParameters((current) =>
      current.advancedOptions?.markupPath || current.advancedOptions?.maskPath
        ? {
            ...current,
            advancedOptions: {
              ...current.advancedOptions,
              markupPath: undefined,
              maskPath: undefined,
            },
          }
        : current,
    );
  }, [selectedDocumentId, content.frame, content.layers]);
  useEffect(() => {
    if (!isDesktopRuntime) return;
    let disposed = false;
    const subscription = onGenerationPartial((event) => {
      if (
        disposed ||
        !event.client_request_id ||
        (event.document_id && event.document_id !== loadedDocumentIdRef.current)
      )
        return;
      const documentId = loadedDocumentIdRef.current;
      if (
        !isDocumentReady(documentId) ||
        !historyPresentRef.current.generation_requests?.some(
          (r) =>
            r.request_id === event.client_request_id && r.status === "pending",
        )
      )
        return;
      if (!["png", "jpeg", "webp"].includes(event.output_format ?? "png"))
        return;
      setPartialPreview({
        documentId,
        url: `data:image/${event.output_format ?? "png"};base64,${event.b64_json}`,
      });
    }).catch(() => undefined);
    return () => {
      disposed = true;
      void subscription.then(unlisten => unlisten?.());
    };
  }, [isDesktopRuntime]);

  const requests = isEditorReady ? content.generation_requests ?? [] : [];
  const isGenerating =
    Boolean(
      submittingDocumentId && submittingDocumentId === loadedDocumentId,
    ) ||
    requests.some(r => r.status === "pending");
  const latestRequest = requests[requests.length - 1];

  useCanvasGenerationRecovery({
    documentId: loadedDocumentId,
    enabled: isEditorReady && isDesktopRuntime,
    getContent: () => historyPresentRef.current,
    isCurrent: isDocumentReady,
    liveRequests: liveRequestsRef.current,
    apply: applyGenerationContent,
    onActiveJob: noteActiveJob,
  });

  function applyGenerationContent(
    documentId: string,
    next: CanvasDocumentContent,
  ) {
    if (!mountedRef.current || !isDocumentReady(documentId)) return;
    if (updateContent(next, undefined, documentId))
      void persistDocument(documentId, next).catch(() => {});
  }

  function retryableRequest(documentId: string, requestId: string) {
    if (!isDocumentReady(documentId)) return;
    const doc = historyPresentRef.current;
    const requests = doc.generation_requests ?? [];
    const req = requests.find((entry) => entry.request_id === requestId);
    if (!req || (req.status !== "failed" && req.status !== "cancelled")) return;
    const target = req.promoTarget;
    if (!target) return requests[requests.length - 1] === req ? req : undefined;
    if (
      doc.promo?.activeVariantId !== target.variantId ||
      targetStatus(doc, target) !== "current"
    )
      return;
    if (
      doc.promo.layout.lockedIds.includes(target.slotId) ||
      doc.layers.some(
        (layer) =>
          layer.locked && layer.objects.some((o) => o.id === target.slotId),
      )
    )
      return;
    return req;
  }

  async function retryGeneration(requestId = latestRequest?.request_id, unknownConfirmed = false) {
    if (!requestId || retryingRef.current.has(requestId)) return;
    retryingRef.current.add(requestId);
    try { await retrySavedRequest(requestId, unknownConfirmed); }
    finally { retryingRef.current.delete(requestId); }
  }

  async function retrySavedRequest(requestId: string, unknownConfirmed: boolean) {
    const documentId = selectedDocumentId;
    if (!documentId || !requestId) return;
    const request = retryableRequest(documentId, requestId);
    if (!request || pendingFor(historyPresentRef.current, request.promoTarget)) return;
    let unknown = request.error_code === "provider_outcome_unknown";
    try {
      const saved = await getCanvasGenerationStatus(
        documentId,
        request.request_id,
      );
      if (!retryableRequest(documentId, request.request_id)) return;
      if (saved?.status === "completed" || saved?.status === "succeeded") {
        applyGenerationContent(
          documentId,
          completeCanvasGeneration(
            historyPresentRef.current,
            request.request_id,
            saved.generation_id ?? request.generation_id ?? "",
            saved.images,
            true,
          ),
        );
        return;
      }
      if (
        saved &&
        !["failed", "cancelled", "interrupted"].includes(saved.status)
      )
        return;
      unknown ||= saved?.error_code === "provider_outcome_unknown";
    } catch {
      unknown = true;
    }
    if (!retryableRequest(documentId, request.request_id)) return;
    if (unknown && !unknownConfirmed) {
      setRetryReview({ documentId, requestId: request.request_id });
      return;
    }
    await handleGenerate(request);
  }

  async function cancelPromoRequest(requestId: string) {
    const documentId = selectedDocumentId;
    if (!isDocumentReady(documentId)) return;
    const pending = () =>
      isDocumentReady(documentId) &&
      historyPresentRef.current.generation_requests?.some(
        (r) =>
          r.request_id === requestId && r.promoTarget && r.status === "pending",
      );
    if (!pending()) return;
    const saved = await getCanvasGenerationStatus(documentId, requestId);
    if (
      !pending() ||
      !saved?.job_id ||
      saved.cancel_requested ||
      !["queued", "running"].includes(saved.status)
    )
      return;
    // Only the scoped native lookup can supply a cancellable job, including after restart.
    const result = await cancelGenerationJob(saved.job_id);
    if (
      !pending() ||
      result.id !== saved.job_id ||
      result.client_request_id !== requestId ||
      result.source_ref.document_id !== documentId ||
      result.generation_id !== saved.generation_id
    )
      return;
    if (result.status === "cancelled") {
      applyGenerationContent(
        documentId,
        failCanvasGeneration(
          historyPresentRef.current,
          requestId,
          t("generate.cancelledTask"),
          "cancelled",
          result.generation_id,
          result.error_code ?? undefined,
        ),
      );
    } else if (result.status === "running" || result.status === "queued") {
      noteActiveJob(requestId, result.status, !!result.cancel_requested_at);
    }
  }

  function confirmRetry() {
    setRetryReview(null);
    if (retryReview && retryableRequest(retryReview.documentId, retryReview.requestId)) {
      void retryGeneration(retryReview.requestId, true);
    }
  }

  async function handleGenerate(retry?: CanvasGenerationRequest, submission?: { prompt: string; target: PromoTarget; options?: PromoGenerationOptions }) {
    const documentId = selectedDocumentId;
    const submittedPrompt = (submission?.prompt ?? retry?.prompt ?? prompt).trim();
    const target = submission?.target ?? retry?.promoTarget;
    if (
      !isDocumentReady(documentId) ||
      !submittedPrompt ||
      pendingFor(historyPresentRef.current, target) ||
      !isDesktopRuntime
    )
      return;
    if (target && (targetStatus(historyPresentRef.current, target) !== "current" ||
      historyPresentRef.current.promo?.activeVariantId !== target.variantId ||
      historyPresentRef.current.promo?.layout.lockedIds.includes(target.slotId) ||
      historyPresentRef.current.layers.some(l => l.locked && l.objects.some(o => o.id === target.slotId)))) return;
    const retrySourcePath = retry?.source_image_path;
    const savedParameters = retry?.parameters;
    const model = savedParameters?.model ?? submission?.options?.model ?? imageModel;
    const catalog = getImageModelCatalogEntry(model);
    const defaults = catalog.advancedOptions
      ? savedParameters ?? { ...generationParameters, model }
      : basicCanvasParameters(catalog, submittedPrompt, savedParameters);
    const parameters: GenerationParams = target
      ? savedParameters ?? {
          prompt: promoProviderPrompt(historyPresentRef.current, target, submittedPrompt), model, ...targetGenerationSize(catalog.parameterCapabilities, target),
          ...submission?.options, outputFormat: "png",
        }
      : defaults;
    const snapshot = cloneCanvasDocumentContent(historyPresentRef.current);
    if (!target && !retry && catalog.parameterCapabilities.aspectRatios?.includes(snapshot.frame.aspect) &&
        canSaveImageGeometry(catalog, snapshot.frame.aspect, parameters.resolution)) {
      parameters.aspectRatio = snapshot.frame.aspect;
    }
    const requestId = crypto.randomUUID();
    const projectId = retry?.project_id ??
      documents.find((d) => d.id === documentId)?.project_id ?? activeProjectId;
    const request = {
      ...(target && { promoTarget: target }),
      request_id: requestId,
      parameters,
      project_id: projectId,
      frame: {
        ...(retrySourcePath && retry
          ? retry.frame
          : snapshot.frame),
      },
      source_image_path: retrySourcePath,
      prompt: submittedPrompt,
      status: "pending" as const,
      image_ids: [],
      created_at: new Date().toISOString(),
    };
    setPartialPreview(null);
    liveRequestsRef.current.add(requestId);
    setSubmittingDocumentId(documentId);
    const pending = {
      ...historyPresentRef.current,
      generation_requests: [
        ...(historyPresentRef.current.generation_requests ?? []),
        request,
      ],
    };
    updateContent(pending, { replace: true }, documentId);
    let submissionStarted = false;
    try {
      if (target?.styleReference && (catalog.maxReferenceImages ?? 16) < 2) throw new Error(t("nodes.errors.tooManyImages"));
      if (target && !catalog.supportsEdit) throw new Error(t("nodes.errors.unsupportedImages"));
      const invalid = image26ValidationError({
        model,
        format: parameters.outputFormat ?? "png",
        size: parameters.size ?? "auto",
        count: parameters.imageCount ?? 1,
        background: parameters.background ?? "auto",
        editing: true,
        options: parameters.advancedOptions ?? {},
        compression: parameters.outputCompression,
      });
      if (invalid) throw new Error(t(`generate.advanced.${invalid}`));
      await persistDocument(documentId, pending);
      if (!mountedRef.current || !isDocumentReady(documentId)) return;
      const prepared = target ? await preparePromoInputs(documentId, target) : undefined;
      if (!mountedRef.current || !isDocumentReady(documentId)) return;
      let exportedPath = retrySourcePath ?? prepared?.inputImage?.path;
      if (!exportedPath) {
        const pngBase64 = await exportCanvasFrame(snapshot);
        if (!mountedRef.current || !isDocumentReady(documentId)) return;
        exportedPath = await saveCanvasExport(documentId, pngBase64);
        if (!mountedRef.current || !isDocumentReady(documentId)) return;
      }
      const withSource = {
        ...historyPresentRef.current,
        generation_requests: historyPresentRef.current.generation_requests?.map(
          (r) =>
            r.request_id === requestId
              ? { ...r, source_image_path: exportedPath, ...(prepared && {promoTarget: prepared}) }
              : r,
        ),
      };
      updateContent(withSource, { replace: true }, documentId);
      await persistDocument(documentId, withSource);
      if (!mountedRef.current || !isDocumentReady(documentId)) return;
      if (!historyPresentRef.current.generation_requests?.some(r => r.request_id === requestId && r.status === "pending")) return;
      submissionStarted = true;
      const result = await editImage({
        ...parameters,
        ...(catalog.advancedOptions && {
          advancedOptions: normalizeAdvancedOptions(
            parameters.advancedOptions ?? {},
            parameters.outputFormat ?? "png",
            true,
          ),
          outputCompression: ["jpeg", "webp"].includes(parameters.outputFormat ?? "")
            ? parameters.outputCompression
            : undefined,
        }),
        prompt: target ? parameters.prompt || submittedPrompt : submittedPrompt,
        clientRequestId: requestId,
        documentId,
        model,
        sourceImagePaths: target?.styleReference ? [exportedPath, target.styleReference.path] : [exportedPath],
        projectId,
      });
      if (mountedRef.current && isDocumentReady(documentId))
        applyGenerationContent(
          documentId,
          completeCanvasGeneration(
            historyPresentRef.current,
            requestId,
            result.generation_id,
            result.images,
          ),
        );
    } catch (error) {
      if (!mountedRef.current || !isDocumentReady(documentId)) return;
      if (!submissionStarted) {
        applyGenerationContent(
          documentId,
          failCanvasGeneration(
            historyPresentRef.current,
            requestId,
            generationErrorMessage(error) ?? t("generate.generationFailed"),
          ),
        );
      } else {
        // A rejected IPC reply does not prove the durable job failed. Preserve
        // the request identity until its status lookup confirms a terminal state.
        let status = null;
        try {
          status = await getCanvasGenerationStatus(documentId, requestId);
        } catch {
          /* recovery will retry the lookup */
        }
        if (!mountedRef.current || !isDocumentReady(documentId)) return;
        const current = historyPresentRef.current;
        if (status?.status === "completed" || status?.status === "succeeded") {
          applyGenerationContent(
            documentId,
            completeCanvasGeneration(
              current,
              requestId,
              status.generation_id ?? "",
              status.images,
              true,
            ),
          );
        } else if (
          status &&
          ["failed", "cancelled", "interrupted"].includes(status.status)
        ) {
          applyGenerationContent(
            documentId,
            failCanvasGeneration(
              current,
              requestId,
              status.error ?? generationErrorMessage(error) ?? t("generate.generationFailed"),
              status.status === "cancelled" ? "cancelled" : "failed",
              status.generation_id ?? undefined,
              status.error_code ?? undefined,
            ),
          );
        } else if (
          current.generation_requests?.some(
            (r) => r.request_id === requestId && r.status === "pending",
          )
        ) {
          applyGenerationContent(documentId, {
            ...current,
            generation_requests: current.generation_requests.map((r) =>
              r.request_id === requestId
                ? {
                    ...r,
                    error: generationErrorMessage(error) ?? t("generate.generationFailed"),
                    ...(status?.generation_id
                      ? { generation_id: status.generation_id }
                      : {}),
                  }
                : r,
            ),
          });
        }
      }
    } finally {
      liveRequestsRef.current.delete(requestId);
      if (mountedRef.current)
        setSubmittingDocumentId((current) =>
          current === documentId ? null : current,
        );
    }
  }

  return {
    prompt,
    setPrompt,
    imageModel,
    partialPreview,
    generationParameters,
    setGenerationParameters,
    isGenerating,
    latestRequest,
    retryGeneration, confirmRetry, cancelPromoRequest, activeJobs,
    retryReviewRequestId: retryReview?.requestId,
    cancelRetry: () => setRetryReview(null),
    showRetryReview: !!retryReview && retryReview.documentId === selectedDocumentId && !!retryableRequest(retryReview.documentId, retryReview.requestId),
    handleGenerate,
    isPromoGenerating: (target: Pick<PromoTarget, "slotId" | "variantId">) => pendingFor(content, target),
    handlePromoGenerate: (prompt: string, target: PromoTarget, options?: PromoGenerationOptions) => handleGenerate(undefined, { prompt, target, options }),
    isDesktopRuntime,
  };
}
