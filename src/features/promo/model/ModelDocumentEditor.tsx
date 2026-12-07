import { useEffect, type ReactNode } from "react";
import type { useCanvasDocumentSession } from "../../canvas/useCanvasDocumentSession";
import { useVariantEditor } from "../useVariantEditor";
import { useProductionCopy } from "../productionCopy";
import { savePromoImage } from "../commands";
import { findSlot } from "../generation";
import type { PromoVariant } from "../types";
import type { CapturedView } from "./types";
import ModelStudio from "./ModelStudio";

interface Props {
  session: ReturnType<typeof useCanvasDocumentSession>;
  documentId: string;
  variant: PromoVariant;
  servicePicker?: ReactNode;
  onCapturedSource?: () => void;
}

export default function ModelDocumentEditor({ session, documentId, variant, servicePicker, onCapturedSource }: Props) {
  useEffect(() => {
    try { localStorage.setItem("astro-modeling-document", documentId); } catch { /* The editor still works without local storage. */ }
  }, [documentId]);
  const c = useProductionCopy();
  const { current, applyVariant } = useVariantEditor(session, documentId, variant, c);
  const { content } = session;
  const slot = findSlot(content, variant.slotId);
  async function capture(shot: CapturedView) {
    const before = current();
    const previous = before.promo!.variants.find((v) => v.id === variant.id);
    const originalSlot = findSlot(before, variant.slotId);
    const [rgb, foreground] = await Promise.all([
      savePromoImage(documentId, shot.rgbPng),
      savePromoImage(documentId, shot.rgbaPng),
    ]);
    const doc = current();
    const active = doc.promo!.variants.find((v) => v.id === variant.id);
    if (
      !active ||
      active.source?.id !== previous?.source?.id ||
      active.cameraRevision !== previous?.cameraRevision ||
      active.foreground?.id !== previous?.foreground?.id ||
      doc.promo!.model?.activeRevision !==
        before.promo!.model?.activeRevision ||
      findSlot(doc, variant.slotId)?.width !== originalSlot?.width ||
      findSlot(doc, variant.slotId)?.height !== originalSlot?.height
    )
      throw new Error(c.mismatch);
    applyVariant(doc, {
      source: rgb,
      foreground,
      cameraRevision: shot.camera.id,
      modelRevision: shot.modelRevision,
    });
    onCapturedSource?.();
  }

  return (
    <ModelStudio
      documentId={documentId}
      subject={content.promo?.model}
      width={Math.max(1, Math.round(slot?.width ?? content.frame.width))}
      height={Math.max(1, Math.round(slot?.height ?? content.frame.height))}
      onChange={(next, options) => {
        const doc = current();
        session.updateContent(
          { ...doc, promo: { ...doc.promo!, model: next } },
          options,
          documentId,
        );
      }}
      onCapture={capture}
      startInCamera={!!onCapturedSource}
      servicePicker={servicePicker}
    />
  );
}
