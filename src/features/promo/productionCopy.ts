import { useTranslation } from "react-i18next";
import en from "../../locales/promoProduction.en.json";

export type ProductionCopy = typeof en;

export function useProductionCopy(): ProductionCopy {
  const { t } = useTranslation();
  return Object.fromEntries(Object.keys(en).map(key => [key, t(`promoProduction.${key}`)])) as ProductionCopy;
}
