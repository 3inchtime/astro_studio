import { Reorder, useDragControls } from "framer-motion";
import { GripVertical } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

type Module = "model" | "output";
const storageKey = "astro-generation-first-parameter-module";

function ParameterModule({ id, children, label, first, move }: {
  id: Module;
  children: ReactNode;
  label: string;
  first: boolean;
  move: (focus?: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation();
  const controls = useDragControls();
  const dragging = useRef(false);
  const action = t(first ? "generationDesign.moveDown" : "generationDesign.moveUp", { name: label });

  return (
    <Reorder.Item value={id} dragListener={false} dragControls={controls}
      className="proof-parameter-module" layout="position"
      transition={{ duration: 0.14 }} onDragStart={() => { dragging.current = true; }}>
      <button type="button" className="proof-module-grip focus-ring" aria-label={action} title={action}
        aria-keyshortcuts={first ? "ArrowDown" : "ArrowUp"}
        onPointerDown={(event) => {
          dragging.current = false;
          controls.start(event);
        }}
        onClick={(event) => {
          if (!dragging.current || event.detail === 0) move(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          if ((event.key === "ArrowDown") === first) move(event.currentTarget);
        }}>
        <GripVertical size={15} aria-hidden />
      </button>
      {children}
    </Reorder.Item>
  );
}

export default function ParameterModules({ model, output }: { model: ReactNode; output: ReactNode }) {
  const { t } = useTranslation();
  const [first, setFirst] = useState<Module>(() => {
    try { return localStorage.getItem(storageKey) === "output" ? "output" : "model"; }
    catch { return "model"; }
  });
  const focusAfterMove = useRef<HTMLButtonElement | undefined>(undefined);
  useLayoutEffect(() => {
    focusAfterMove.current?.focus();
    focusAfterMove.current = undefined;
  }, [first]);
  const order: Module[] = first === "model" ? ["model", "output"] : ["output", "model"];
  function changeFirst(id: Module) {
    setFirst(id);
    try { localStorage.setItem(storageKey, id); } catch { /* Keep the session order. */ }
  }
  return (
    <Reorder.Group axis="y" values={order} onReorder={next => changeFirst(next[0])} className="proof-parameter-modules">
      {order.map(id => (
        <ParameterModule key={id} id={id} first={id === first}
          label={t(id === "model" ? "generate.modelLabel" : "studio.parameters.output")}
          move={handle => {
            focusAfterMove.current = handle;
            changeFirst(order[1]);
          }}>
          {id === "model" ? model : output}
        </ParameterModule>
      ))}
    </Reorder.Group>
  );
}
