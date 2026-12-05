import { IconButton } from "../common/IconButton";
import {
  AlignHorizontalDistributeCenter, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart,
  AlignVerticalDistributeCenter, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
  BringToFront, ClipboardPaste, Copy, CopyPlus, Frame, SendToBack, SquareDashedMousePointer, Trash2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CanvasOrderDirection } from "../../lib/canvas/ordering";
import type { CanvasAlignment } from "../../lib/canvas/editor";
const actionIcons = {
  selectAll: SquareDashedMousePointer, copySelection: Copy, pasteSelection: ClipboardPaste,
  duplicateSelection: CopyPlus, bringToFront: BringToFront, sendToBack: SendToBack,
  frameFromSelection: Frame, deleteSelection: Trash2,
  "align.left": AlignHorizontalJustifyStart, "align.center": AlignHorizontalJustifyCenter,
  "align.right": AlignHorizontalJustifyEnd, "align.top": AlignVerticalJustifyStart,
  "align.middle": AlignVerticalJustifyCenter, "align.bottom": AlignVerticalJustifyEnd,
  "distribute.horizontal": AlignHorizontalDistributeCenter, "distribute.vertical": AlignVerticalDistributeCenter,
} satisfies Record<string, LucideIcon>;
type ActionKey = keyof typeof actionIcons;

export interface CanvasActionProps {
  onCopySelection?: () => void;
  onPasteSelection?: () => void;
  onDuplicateSelection?: () => void;
  onDeleteSelection?: () => void;
  onReorderSelection?: (direction: CanvasOrderDirection) => void;
  onFrameFromSelection?: () => void;
  onSelectAll?: () => void;
  onAlignSelection?: (alignment: CanvasAlignment) => void;
  onDistributeSelection?: (axis: "horizontal" | "vertical") => void;
  canPaste?: boolean;
}
export default function CanvasActionMenu(
  props: CanvasActionProps & {
    hasSelection: boolean;
    trigger?: HTMLButtonElement | null;
    selectionCount?: number;
    onClose: () => void;
    style?: React.CSSProperties;
  },
) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;
  useEffect(() => {
    ref.current
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus();
    function outside(event: MouseEvent) {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !props.trigger?.contains(target)) onCloseRef.current();
    }
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [props.trigger]);
  const entries: Array<[ActionKey, (() => void) | undefined, boolean]> = [
    ["selectAll", props.onSelectAll, true],
    ["copySelection", props.onCopySelection, props.hasSelection],
    ["pasteSelection", props.onPasteSelection, !!props.canPaste],
    ["duplicateSelection", props.onDuplicateSelection, props.hasSelection],
    [
      "bringToFront",
      props.onReorderSelection && (() => props.onReorderSelection?.("front")),
      props.hasSelection,
    ],
    [
      "sendToBack",
      props.onReorderSelection && (() => props.onReorderSelection?.("back")),
      props.hasSelection,
    ],
    ["frameFromSelection", props.onFrameFromSelection, props.hasSelection],
    ...(
      [
        "left",
        "center",
        "right",
        "top",
        "middle",
        "bottom",
      ] as CanvasAlignment[]
    ).map(
      (a) =>
        [
          `align.${a}`,
          props.onAlignSelection && (() => props.onAlignSelection?.(a)),
          (props.selectionCount ?? 0) > 1,
        ] as [ActionKey, (() => void) | undefined, boolean],
    ),
    ...(["horizontal", "vertical"] as const).map(
      (a) =>
        [
          `distribute.${a}`,
          props.onDistributeSelection &&
            (() => props.onDistributeSelection?.(a)),
          (props.selectionCount ?? 0) > 2,
        ] as [ActionKey, (() => void) | undefined, boolean],
    ),
    ["deleteSelection", props.onDeleteSelection, props.hasSelection],
  ];
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t("canvas.actions")}
      style={props.style}
      className="absolute z-50 grid w-max grid-cols-4 gap-1 max-h-[min(70vh,480px)] overflow-y-auto rounded-xl border border-border-subtle bg-surface p-1.5 shadow-float"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          props.onClose();
          props.trigger?.focus();
        }
        if (["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          const items = [
            ...(ref.current?.querySelectorAll<HTMLButtonElement>(
              "button:not(:disabled)",
            ) ?? []),
          ];
          const i = items.indexOf(document.activeElement as HTMLButtonElement);
          items[
            (i + (event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1) + items.length) %
              items.length
          ]?.focus();
        }
      }}
    >
      {entries
        .filter(([, action]) => action)
        .map(([label, action, enabled]) => (
          <IconButton
            icon={actionIcons[label]}
            label={t(`canvas.${label}`)}
            key={label}
            role="menuitem"
            disabled={!enabled}
            onClick={() => {
              action?.();
              props.onClose();
              props.trigger?.focus();
            }}
            className={`size-9 rounded-lg hover:bg-subtle disabled:opacity-35 ${label === "deleteSelection" ? "text-error" : "text-foreground"}`}
          />
        ))}
    </div>
  );
}
