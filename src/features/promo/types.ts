import type { PromoLayout } from "./layout/types";
import type { PromoModel } from "./model/types";

/** The ID is durable across a library move. Native reads resolve its local path. */
export interface PromoAsset {
  id: string;
  path: string;
  width: number;
  height: number;
}

export interface PromoCrop {
  fit: "cover" | "contain";
  x: number;
  y: number;
}

export interface PromoVariant {
  crop?: PromoCrop;
  id: string;
  label: string;
  slotId: string;
  source?: PromoAsset;
  foreground?: PromoAsset;
  modelRevision?: string;
  cameraRevision?: string;
  accepted?: PromoAsset;
  acceptedRequestId?: string;
  acceptedImageId?: string;
}

export interface PromoDocument {
  schemaVersion: 1;
  layout: PromoLayout;
  model?: PromoModel;
  variants: PromoVariant[];
  activeVariantId: string;
}

export type PromoRenderMode = "concept" | "preserve";

export interface PromoTarget {
  crop?: PromoCrop;
  variantId: string;
  slotId: string;
  modelRevision?: string;
  cameraRevision?: string;
  width: number;
  height: number;
  source: PromoAsset;
  foreground?: PromoAsset;
  mode: PromoRenderMode;
  styleReference?: PromoAsset;
  inputImage?: PromoAsset;
  inputForeground?: PromoAsset;
}

export interface PromoCandidate {
  requestId: string;
  imageId: string;
  image: PromoAsset;
}
