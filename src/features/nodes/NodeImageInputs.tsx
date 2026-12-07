import { ArrowDown, ArrowUp, ImagePlus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../../components/common/IconButton";
import WorkflowImage from "./WorkflowImage";
import { isNodeImageKey } from "./browserImages";
import type { CardNode } from "./WorkflowCard";

export default function NodeImageInputs({ data }: { data: CardNode["data"] }) {
  const { t } = useTranslation();
  const { node, imageInputs: inputs, busy } = data;
  function move(id: string, destination: number) {
    const order = inputs.map(input => input.id);
    const index = order.indexOf(id);
    if (index < 0 || destination < 0 || destination >= order.length || index === destination || busy) return;
    order.splice(destination, 0, ...order.splice(index, 1));
    data.update(node.id, { inputOrder: order });
  }
  return <div className="workflow-image-inputs">
    {inputs.length > 0 && <ol className="nowheel" aria-label={t("nodes.inputs")}>
      {inputs.map((input, index) => <li key={input.id}
        draggable={!busy}
        onDragStart={event => event.dataTransfer.setData("application/x-astro-input", JSON.stringify([node.id, input.id]))}
        onDragOver={event => { if (event.dataTransfer.types.includes("application/x-astro-input")) event.preventDefault(); }}
        onDrop={event => {
          const payload = event.dataTransfer.getData("application/x-astro-input");
          if (!payload) return;
          event.preventDefault();
          try {
            const [owner, id] = JSON.parse(payload);
            if (owner === node.id) move(id, index);
          } catch { return; }
        }}>
        <span>{index + 1}</span>
        {input.path ? <button type="button" className="workflow-input-thumb" onClick={() => data.preview(input.path)}
          aria-label={t("nodes.showInput", { n: index + 1 })}><WorkflowImage key={input.path} path={input.path} alt="" /></button>
          : <span className="workflow-input-thumb" title={t("nodes.errors.missingImage")}>—</span>}
        <span className="workflow-input-name" title={input.path.startsWith("data:") ? undefined : input.path}>
          {input.id.startsWith("node:") ? t("nodes.connectedImage") : (isNodeImageKey(input.path) || input.path.startsWith("data:")) ? t("nodes.types.reference") : input.path.split(/[\\/]/).pop()}</span>
        <IconButton icon={ArrowUp} size={13} label={t("nodes.moveUp", { n: index + 1 })} disabled={busy || index === 0} onClick={() => move(input.id, index - 1)} />
        <IconButton icon={ArrowDown} size={13} label={t("nodes.moveDown", { n: index + 1 })} disabled={busy || index === inputs.length - 1} onClick={() => move(input.id, index + 1)} />
        <IconButton icon={X} size={13} label={t("nodes.removeInput", { n: index + 1 })} disabled={busy} onClick={() => data.removeInput(node, input.id)} />
      </li>)}
    </ol>}
    <button className="workflow-secondary" type="button" disabled={busy} onClick={() => data.pick(node.id)}>
      <ImagePlus size={15} aria-hidden />{t("nodes.addImages")}
    </button>
  </div>;
}
