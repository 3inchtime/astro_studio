import type { ImageModel } from "../../types";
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
  fit: "cover" | "contain" | "fill";
  x: number;
  y: number;
}

export interface ProductionDraft {
  mode: PromoRenderMode;
  brief: string;
  reference?: PromoAsset;
  model?: ImageModel;
  providerProfileId?: string;
  output?: string;
  resolution?: string;
}

export interface PromoVariant {
  productionDraft?: ProductionDraft;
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
  brief?: string;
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
