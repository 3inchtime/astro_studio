import { Check, Orbit, ScanEye } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ACCENT_COLORS, accentIds } from "../../lib/themes";
import { setAccent, setHoverPreview, setReducedMotion, useInterfacePreferences } from "../../hooks/useInterfacePreferences";

export default function InterfaceControls() {
  const { t } = useTranslation();
  const prefs = useInterfacePreferences();
  return <>
    <fieldset className="orbit-accents">
      <legend>{t("interface.accent")}</legend>
      <div className="orbit-swatches">
        {accentIds.map(id => <label key={id} title={t(`interface.accent.${id}`)}>
          <input type="radio" name="studio-accent" value={id} checked={id === prefs.accent}
            aria-label={t(`interface.accent.${id}`)} onChange={() => setAccent(id)} />
          <span style={{ backgroundColor: ACCENT_COLORS[id] }}><Check size={16} aria-hidden="true" /></span>
        </label>)}
        <span className="orbit-accent-name">{t(`interface.accent.${prefs.accent}`)}</span>
      </div>
    </fieldset>
    <div className="orbit-preferences">
      <label><Orbit aria-hidden="true" />{t("interface.motion")}
        <input type="checkbox" role="switch" checked={prefs.reduceMotion} disabled={prefs.systemReduceMotion}
          onChange={event => setReducedMotion(event.target.checked)} />
      </label>
      <label><ScanEye aria-hidden="true" />{t("interface.hover")}
        <input type="checkbox" role="switch" checked={prefs.hoverPreview} onChange={event => setHoverPreview(event.target.checked)} />
      </label>
    </div>
  </>;
}
