import { useEffect, useRef } from "react";
import type { useCanvasDocumentSession } from "../canvas/useCanvasDocumentSession";
import type { CanvasDocumentContent } from "../../types";
import type { PromoVariant } from "./types";
import type { ProductionCopy } from "./productionCopy";

export function useVariantEditor(session: ReturnType<typeof useCanvasDocumentSession>, documentId: string, variant: PromoVariant, c: ProductionCopy) {
  const { historyPresentRef } = session;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function current() {
    const doc = historyPresentRef.current;
    if (
      !mounted.current || !session.isDocumentReady(documentId) ||
      doc.promo?.activeVariantId !== variant.id
    )
      throw new Error(c.mismatch);
    return doc;
  }

  function patchedVariant(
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
    return {
      ...doc,
      promo: {
        ...promo,
        variants: promo.variants.map((v) =>
          v.id === variant.id ? { ...v, ...patch } : v,
        ),
      },
    };
  }
  function applyVariant(
    doc: CanvasDocumentContent,
    patch: Partial<PromoVariant>,
  ) {
    if (!session.updateContent(patchedVariant(doc, patch), undefined, documentId))
      throw new Error(c.mismatch);
  }

  return { current, patchedVariant, applyVariant };
}
