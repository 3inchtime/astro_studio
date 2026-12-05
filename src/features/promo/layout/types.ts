import type { CanvasTextStyle } from "../../../types";

export const promoRoles = ["hero", "title", "detail", "body", "logo", "shape", "image"] as const;
export type PromoRole = (typeof promoRoles)[number];
export interface PromoGroup {
  id: string;
  name: string;
  objectIds: string[];
}
export interface PromoLayout {
  roles: Record<string, PromoRole>;
  groups: PromoGroup[];
  lockedIds: string[];
}
export interface LayoutLabels {
  title: string;
  detail: string;
  body: string;
  hero: string;
  group: string;
  version: string;
}
export interface BlueprintObject {
  id: string;
  role: PromoRole;
  type: "text" | "rectangle" | "image";
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  fontSize?: number;
  color?: string;
  fill?: string;
  assetId?: string;
}
export interface LayoutBlueprint {
  width: number;
  height: number;
  objects: BlueprintObject[];
  groups: PromoGroup[];
}
export interface LayoutPatch extends Partial<CanvasTextStyle> {
  wrapText?: boolean;
  rotation?: number;
  opacity?: number;
  dx?: number;
  dy?: number;
  text?: string;
  fontSize?: number;
  color?: string;
  fill?: string;
  width?: number;
  height?: number;
}
