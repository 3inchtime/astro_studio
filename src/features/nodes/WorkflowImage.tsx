import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/desktop";
import { isNodeImageKey, resolveNodeImage } from "./browserImages";

export default function WorkflowImage({ path, alt }: { path: string; alt: string }) {
  const { t } = useTranslation();
  const [resolved, setResolved] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!isNodeImageKey(path)) return;
    let active = true;
    void resolveNodeImage(path).then(
      url => { if (active) setResolved(url); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [path]);
  const src = isNodeImageKey(path) ? resolved : toAssetUrl(path);
  if (failed) return <span className="workflow-image-fallback">{t("nodes.unableToLoad")}</span>;
  return src ? <img src={src} alt={alt} draggable={false} onError={() => setFailed(true)} /> : null;
}
