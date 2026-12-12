import { IconButton } from "../common/IconButton";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  Ban,
  SlidersHorizontal,
  ChevronDown,
  Focus,
  RotateCcw,
  Scan,
  Paintbrush,
  Circle,
  Eraser,
  Frame,
  Hand,
  ImagePlus,
  Maximize2,
  Minus,
  MoreHorizontal,
  MousePointer2,
  MoveUpRight,
  Plus,
  Redo2,
  Slash,
  Square,
  Type,
  Undo2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CanvasTool } from "../../types";
import type { CanvasOrderDirection } from "../../lib/canvas/ordering";
import CanvasActionMenu, { type CanvasActionProps } from "./CanvasActionMenu";
interface CanvasToolbarProps extends CanvasActionProps {
  activeTool: CanvasTool;
  strokeColor: string;
  strokeSize: number;
  canUndo: boolean;
  canRedo: boolean;
  selectedObjectCount: number;
  zoomPercent: number;
  canPaste: boolean;
  onToolChange: (tool: CanvasTool) => void;
  onColorChange: (color: string) => void;
  onSizeChange: (size: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onImportImage: () => void;
  onDeleteSelection: () => void;
  onCopySelection: () => void;
  onPasteSelection: () => void;
  onReorderSelection: (direction: CanvasOrderDirection) => void;
  onFitFrame: () => void;
  onFitSelection: () => void;
  onFitAll?: () => void;
  onResetZoom?: () => void;
  onEditFrame?: () => void;
  frameEditing?: boolean;
  fillColor?: string;
  objectOpacity?: number;
  fontSize?: number;
  onFillColorChange?: (color: string) => void;
  onOpacityChange?: (opacity: number) => void;
  onFontSizeChange?: (fontSize: number) => void;
}

const TOOL_BUTTON_CLASS =
  "focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent text-muted transition-colors duration-[var(--motion-feedback)] hover:bg-subtle hover:text-foreground disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted disabled:opacity-45";
export default function CanvasToolbar(props: CanvasToolbarProps) {
  const { t } = useTranslation();
  type Palette = "actions" | "properties" | "zoom";
  const [palette, setPalette] = useState<Palette | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const openPalette = (next: Palette, trigger: HTMLButtonElement) => {
    opener.current = trigger;
    setPalette((current) => current === next ? null : next);
  };
  useEffect(() => {
    if (!palette || palette === "actions") return;
    popupRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    function dismiss(event: Event) {
      const target = event.target;
      if (target instanceof Node && !popupRef.current?.contains(target) && !opener.current?.contains(target)) {
        setPalette(null);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setPalette(null);
      opener.current?.focus();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape, true);
    };
  }, [palette]);
  const tools: Array<[CanvasTool, typeof MousePointer2, string]> = [
    ["select", MousePointer2, "V"],
    ["pan", Hand, "H / Space"],
    ["rectangle", Square, "R"],
    ["ellipse", Circle, "O"],
    ["line", Slash, "L"],
    ["arrow", MoveUpRight, "A"],
    ["brush", Paintbrush, "P"],
    ["eraser", Eraser, "E"],
    ["text", Type, "T"],
  ];
  const button = (
    label: string,
    action: (() => void) | undefined,
    Icon: typeof MousePointer2,
    disabled = false,
  ) => (
    <button
      type="button"
      key={label}
      aria-label={t(label)}
      title={t(label)}
      onClick={action}
      disabled={disabled || !action}
      className={TOOL_BUTTON_CLASS}
    >
      <Icon size={16} strokeWidth={1.7} />
    </button>
  );
  return (
    <div className="pointer-events-none absolute inset-0">
      {palette === "properties" && (
        <div ref={popupRef} id="canvas-brush-properties" role="group" aria-label={t("canvas.properties")} className="pointer-events-auto absolute bottom-14 left-[68px] z-30 flex max-h-[calc(100%-64px)] w-56 max-w-[calc(100%-88px)] flex-col items-stretch gap-3 overflow-y-auto rounded-lg border border-border bg-surface px-3 py-3 shadow-float">
          <label className="flex items-center gap-2 text-xs text-muted">
            {t("canvas.strokeWidth")}
            <input
              aria-label={t("canvas.strokeWidth")}
              type="range"
              min="1"
              max="32"
              value={props.strokeSize}
              onChange={(e) => props.onSizeChange(Number(e.target.value))}
              className="w-20 accent-primary"
            />
            <span className="w-6 tabular-nums">{props.strokeSize}</span>
          </label>
          {props.onFillColorChange && (
            <label className="flex items-center gap-2 text-xs text-muted">
              {t("canvas.fill")}
              <input
                aria-label={t("canvas.fill")}
                type="color"
                value={
                  props.fillColor === "transparent"
                    ? "#ffffff"
                    : (props.fillColor ?? "#ffffff")
                }
                onChange={(e) => props.onFillColorChange?.(e.target.value)}
                className="h-6 w-6 border-0 bg-transparent"
              />
              <IconButton
                icon={Ban}
                label={t("canvas.noFill")}
                onClick={() => props.onFillColorChange?.("transparent")}
                className="text-xs hover:text-primary"
              />
            </label>
          )}
          {props.onOpacityChange && (
            <label className="flex items-center gap-2 text-xs text-muted">
              {t("canvas.opacity")}
              <input
                aria-label={t("canvas.opacity")}
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={props.objectOpacity ?? 1}
                onChange={(e) =>
                  props.onOpacityChange?.(Number(e.target.value))
                }
                className="w-20 accent-primary"
              />
            </label>
          )}
          {props.onFontSizeChange && (
            <label className="flex items-center gap-2 text-xs text-muted">
              {t("canvas.fontSize")}
              <input
                aria-label={t("canvas.fontSize")}
                type="number"
                min="8"
                max="300"
                value={props.fontSize ?? 24}
                onChange={(e) =>
                  props.onFontSizeChange?.(Number(e.target.value))
                }
                className="w-14 rounded border border-border-subtle bg-surface px-1 py-1"
              />
            </label>
          )}
        </div>
      )}
      <div role="toolbar" aria-orientation="vertical" aria-label={t("studio.canvas.drawingTools", { defaultValue: "Drawing tools" })} className="canvas-tool-rail">
        <div className="flex flex-col items-center gap-0.5">
          {tools.map(([tool, Icon, shortcut]) => (
            <Fragment key={tool}>
            {tool === "rectangle" ? <span role="separator" className="my-1 h-px w-6 bg-border-subtle" /> : null}
            <button
              type="button"
              key={tool}
              aria-label={t(`canvas.tool.${tool}`)}
              title={`${t(`canvas.tool.${tool}`)} (${shortcut})`}
              aria-pressed={!props.frameEditing && props.activeTool === tool}
              onClick={() => props.onToolChange(tool)}
              className={`${TOOL_BUTTON_CLASS} aria-pressed:bg-primary aria-pressed:text-primary-foreground`}
            >
              <Icon size={17} strokeWidth={1.7} />
            </button>
            </Fragment>
          ))}
          <span role="separator" className="my-1 h-px w-6 bg-border-subtle" />
          {props.onEditFrame && (
            <button
              type="button"
              aria-label={t("canvas.editFrame")}
              title={t("canvas.editFrame")}
              aria-pressed={props.frameEditing}
              onClick={props.onEditFrame}
              className={`${TOOL_BUTTON_CLASS} aria-pressed:bg-primary aria-pressed:text-primary-foreground`}
            >
              <Frame size={17} />
            </button>
          )}
        </div>
      </div>
      <div role="group" aria-label={t("canvas.actions")} className="canvas-tool-options">
        {button("canvas.importImage", props.onImportImage, ImagePlus)}
        <span className="mx-1 h-4 w-px shrink-0 bg-border-subtle" />
        <input
          aria-label={t("canvas.strokeColor")}
          title={t("canvas.strokeColor")}
          type="color"
          value={props.strokeColor}
          onChange={(e) => props.onColorChange(e.target.value)}
          className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-2"
        />
        <span className="text-xs tabular-nums text-muted">{props.strokeSize}px</span>
        <IconButton
          icon={SlidersHorizontal}
          label={t("canvas.properties")}
          aria-controls="canvas-brush-properties"
          aria-expanded={palette === "properties"}
          onClick={(event) => openPalette("properties", event.currentTarget)}
          className={`${TOOL_BUTTON_CLASS} text-xs tabular-nums`}
        />
        <button
          type="button"
          aria-label={t("canvas.actions")}
          title={t("canvas.actions")}
          aria-haspopup="menu"
          aria-expanded={palette === "actions"}
          onClick={(event) => openPalette("actions", event.currentTarget)}
          className={TOOL_BUTTON_CLASS}
        ><MoreHorizontal size={16} /></button>
      </div>
      {palette === "actions" && (
        <CanvasActionMenu
          {...props}
          hasSelection={props.selectedObjectCount > 0}
          selectionCount={props.selectedObjectCount}
          trigger={opener.current}
          onClose={() => setPalette(null)}
          style={{ bottom: 56, left: 68, pointerEvents: "auto" }}
        />
      )}
      <div role="toolbar" aria-label={t("studio.canvas.viewControls", { defaultValue: "History and view" })} className="canvas-viewbar">
        {button("canvas.tool.undo", props.onUndo, Undo2, !props.canUndo)}
        {button("canvas.tool.redo", props.onRedo, Redo2, !props.canRedo)}
        <span className="mx-1 h-4 w-px bg-border-subtle" />
        {button("canvas.tool.zoomOut", props.onZoomOut, Minus)}
        <div className="relative flex items-center">
          <span className="tabular-nums text-xs text-muted">{props.zoomPercent}%</span>
          <IconButton
            icon={ChevronDown}
            label={t("canvas.zoomOptions")}
            aria-haspopup="menu"
            aria-expanded={palette === "zoom"}
            onClick={(event) => openPalette("zoom", event.currentTarget)}
            className="focus-ring inline-flex h-9 w-8 items-center justify-center rounded-lg px-1 text-xs tabular-nums text-muted"
          />
          {palette === "zoom" && (
            <div
              ref={popupRef}
              role="menu"
              aria-label={t("canvas.zoomOptions")}
              onKeyDown={(event) => {
                const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
                const index = items.indexOf(document.activeElement as HTMLButtonElement);
                if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                event.preventDefault();
                event.stopPropagation();
                items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
              }}
              className="absolute bottom-11 left-1/2 z-40 grid w-max grid-cols-1 gap-1 -translate-x-1/2 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-float"
            >
              {([
                ["canvas.fitFrame", Maximize2, props.onFitFrame],
                ["canvas.fitSelection", Focus, props.selectedObjectCount ? props.onFitSelection : undefined],
                ["canvas.fitAll", Scan, props.onFitAll],
                ["canvas.resetZoom", RotateCcw, props.onResetZoom],
              ] as const).map(
                ([label, Icon, action]) =>
                  action && (
                    <IconButton
                      icon={Icon}
                      showLabel
                      label={t(label)}
                      key={label}
                      role="menuitem"
                      onClick={() => {
                        action();
                        setPalette(null);
                        opener.current?.focus();
                      }}
                      className="min-h-9 justify-start px-3 hover:bg-subtle"
                    />
                  ),
              )}
            </div>
          )}
        </div>
        {button("canvas.tool.zoomIn", props.onZoomIn, Plus)}
        <span className="mx-1 h-4 w-px bg-border-subtle" />
        <IconButton
          showLabel
          icon={Scan}
          label={t("canvas.fitFrame")}
          size={15}
          onClick={props.onFitFrame}
          className="focus-ring inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-2 text-xs font-medium text-foreground transition-colors duration-[var(--motion-feedback)] hover:bg-subtle"
        />
        <span className="mx-2 hidden shrink-0 whitespace-nowrap text-xs text-muted min-[1440px]:inline">
          {t("canvas.selectionCount", { count: props.selectedObjectCount })}
        </span>
      </div>
    </div>
  );
}
