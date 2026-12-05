import { invoke } from "@tauri-apps/api/core";
import { exit } from "@tauri-apps/plugin-process";
import { createRef } from "react";
import { Box3, Vector3 } from "three";
import { templateParts } from "../../src/features/promo/model/templates";
import { applyPartChange } from "../../src/features/promo/model/partChange";
import { exportModelBytes } from "../../src/features/promo/model/exportModel";
import { parseModelGlb } from "../../src/features/promo/model/modelAssets";
import { disposeObject } from "../../src/features/promo/model/buildScene";
import { createRoot } from "react-dom/client";
import fixture from "../../shared/fixtures/promo-document.v1.json";
import { createCanvasDocument, getCanvasDocument, saveCanvasDocument, saveCanvasExport } from "../../src/features/canvas/commands";
import { savePromoImage } from "../../src/features/promo/commands";
import PromoHtmlPreview from "../../src/features/promo/layout/PromoHtmlPreview";
import { SceneView, type SceneApi } from "../../src/features/promo/model/SceneView";
import { modelStrings } from "../../src/features/promo/model/strings";
import { confirmDraft, createSubject, type PromoModel } from "../../src/features/promo/model/types";
import { readablePromo } from "../../src/features/promo/validate";
import { exportCanvasFrame, loadImage } from "../../src/lib/canvas/export";
import { hasTauriRuntime } from "../../src/lib/desktop";
import type { CanvasDocumentContent, CanvasTextObject } from "../../src/types";
import "../../src/features/promo/PromoWorkspace.css";

const noop = () => {};
const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const root = createRoot(document.querySelector("#root")!);
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
async function report(result: Record<string, unknown>) {
  const response = await fetch("/report", { method: "POST", body: JSON.stringify(result) });
  check(response.ok, "Failed to report smoke result");
}

function poster(): CanvasDocumentContent {
  const content = structuredClone(fixture) as CanvasDocumentContent;
  content.frame = { x: 0, y: 0, width: 192, height: 224, aspect: "custom" };
  const [slot, title, date] = content.layers[0].objects;
  Object.assign(slot, { x: 16, y: 4, width: 160, height: 100 });
  Object.assign(title, { x: 6, y: 118, width: 180, height: 70, text: "HI\nHELLO",
    textAlign: "center", fontSize: 22, lineHeight: 1.5, color: "#ff0000", fontFamily: "sans-serif" });
  Object.assign(date, { x: 6, y: 200, width: 120, height: 24, fontSize: 16 });
  return content;
}

async function capture(model: PromoModel) {
  const ref = createRef<SceneApi>();
  await new Promise<void>((resolve, reject) => {
    root.render(<SceneView ref={ref} draft={model.draft} width={160} height={100}
      opacity={1} light="studio" fov={36} poseKey={0} marking={false}
      words={modelStrings("en")} onMove={noop} onSelect={noop} onMark={noop}
      onError={message => reject(new Error(message))}
      readyChange={ready => { if (ready) resolve(); }} />);
  });
  // Capture immediately when the public ready signal enables photography.
  return ref.current!.capture("Smoke camera", model.activeRevision!, model.cameras[0]);
}

function pixels(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
async function decode(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return pixels(image);
}
function alphaCounts(image: ImageData) {
  check(image.width === 160 && image.height === 100, "Capture resolution changed");
  let opaque = 0, clear = 0;
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] === 255) opaque++;
    if (image.data[i] === 0) clear++;
  }
  return { opaque, clear };
}

async function checkPreview(content: CanvasDocumentContent, documentId: string) {
  await new Promise<void>(resolve => root.render(
    <div style={{ display: "flex", width: 440, height: 320 }} ref={el => { if (el) resolve(); }}>
      <PromoHtmlPreview content={content} selection={[]} onSelect={noop} onMove={noop} onEditText={noop} />
    </div>));
  await nextFrame();
  await document.fonts.ready;
  const sheet = document.querySelector(".promo-sheet")!.getBoundingClientRect();
  const zoom = sheet.width / content.frame.width;
  const title = content.layers[0].objects.find(o => o.id === "title") as CanvasTextObject;
  const runs = [...document.querySelectorAll<HTMLElement>(".promo-text-run")]
    .filter(el => title.text.split("\n").includes(el.textContent || ""));
  check(runs.length === 2, "H5 preview did not render the two title lines");
  const png = await exportCanvasFrame(content, { transparent: true });
  const path = await saveCanvasExport(documentId, png);
  const raster = await pixels(await loadImage(path));
  check(raster.width === content.frame.width && raster.height === content.frame.height, "Poster resolution");
  // This variant uses a 1:1 hero slot. Its PNG pixels must survive the
  // native-file URL, H5 preview, canvas export and disk round trip.
  const hero = document.querySelector('[data-object-id="hero"]')?.closest(".promo-object")?.querySelector("img");
  check(hero, "H5 preview is missing the captured hero");
  await hero.decode();
  const source = pixels(await loadImage(content.promo!.variants[0].source!.path));
  check(hero.naturalWidth === source.width && hero.naturalHeight === source.height, "H5 hero dimensions");
  const slot = content.layers[0].objects.find(o => o.id === "hero")!;
  check("x" in slot, "Missing hero position");
  let error = 0;
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      const src = (y * source.width + x) * 4;
      const dst = ((slot.y + y) * raster.width + slot.x + x) * 4;
      for (let channel = 0; channel < 4; channel++) {
        error += Math.abs(source.data[src + channel] - raster.data[dst + channel]);
      }
    }
  }
  check(error / source.data.length < 1, "Exported hero differs from the native capture");
  const metrics = document.createElement("canvas").getContext("2d")!;
  const deltas = [];
  for (const run of runs) {
    const style = getComputedStyle(run);
    metrics.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
    const ink = metrics.measureText(run.textContent!);
    const baseline = document.createElement("i");
    baseline.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
    run.append(baseline);
    const y = (baseline.getBoundingClientRect().top - sheet.top) / zoom;
    baseline.remove();
    const box = run.getBoundingClientRect();
    const x = (box.left - sheet.left) / zoom;
    const middle = x + box.width / zoom / 2;
    check(Math.abs(middle - (title.x + title.width / 2)) < 2, "H5 title lost center alignment");
    const expected = [x - ink.actualBoundingBoxLeft, y - ink.actualBoundingBoxAscent,
      x + ink.actualBoundingBoxRight, y + ink.actualBoundingBoxDescent];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    // Scan the complete line band, independently of the expected horizontal position.
    for (let row = Math.floor((box.top - sheet.top) / zoom) - 3; row < (box.bottom - sheet.top) / zoom + 3; row++) {
      for (let col = 0; col < raster.width; col++) {
        const i = (row * raster.width + col) * 4;
        if (raster.data[i] > 210 && raster.data[i + 1] < 45 && raster.data[i + 3] > 127) {
          left = Math.min(left, col); right = Math.max(right, col + 1);
          top = Math.min(top, row); bottom = Math.max(bottom, row + 1);
        }
      }
    }
    const drift = Math.max(...[left, top, right, bottom].map((v, i) => Math.abs(v - expected[i])));
    check(drift <= 3, `H5/PNG glyph bounds drifted by ${drift}px for ${run.textContent}`);
    deltas.push(drift);
  }
  return deltas;
}

async function main() {
  const state: { modelId: string; documentId?: string } = await (await fetch("/state")).json();
  check(hasTauriRuntime(), "Desktop bridge missing");
  // This random registered ID exists only in this run's temporary library.
  // Verify the app actually opened that library before issuing any write.
  const asset = await invoke<{ id: string; file_path: string }>("resolve_promo_model", { id: state.modelId });
  check(asset.id === state.modelId, "Unexpected library");
  const doc = state.documentId ? await getCanvasDocument(state.documentId)
    : await createCanvasDocument(null, "Promo native smoke");
  const content = "content" in doc ? doc.content as CanvasDocumentContent : poster();
  check(readablePromo(content), "Invalid poster on load");
  const promo = content.promo!;
  if (!state.documentId) {
    let subject = createSubject();
    subject.draft.unit = "mm";
    subject.draft.parts = templateParts("tubeChair");
    subject = confirmDraft(subject);
    subject.draft.parts = subject.draft.parts.map(p => p.name === "armrests"
      ? applyPartChange(p, {field:"dimensions",axis:0,value:600}) : p);
    subject = confirmDraft(subject);
    subject.draft = createSubject().draft;
    subject.draft.parts = [];
    subject.draft.source = { modelAssetId: asset.id, path: asset.file_path, name: "Triangle" };
    promo.model = confirmDraft(subject);
  }
  const model = promo.model!;
  // The second pass reads these parametric revisions back from the native library.
  // Measure the portable mesh as well as the stored recipe after reopening.
  for (const [index, span] of [540, 600].entries()) {
    const rev = model.revisions[index];
    const arm = rev.draft.parts.find(p => p.name === "armrests");
    check(arm?.dimensions[0] === span && arm.tube?.diameter === 24, "Chair revision changed");
    const scene = await parseModelGlb(await exportModelBytes(rev));
    try {
      scene.updateMatrixWorld(true);
      const rail = scene.getObjectByName("armrests");
      check(rail, "Chair export lost its armrests");
      const size = new Box3().setFromObject(rail).getSize(new Vector3());
      check(Math.abs(size.x - (span + 24)) < 0.01 && Math.abs(size.y - 24) < 0.01,
        `Expected a ${span + 24} × 24 mm armrest, got ${size.x} × ${size.y}`);
    } finally {
      disposeObject(scene);
    }
  }
  const shot = await capture(model);
  const alpha = alphaCounts(await decode(shot.rgbaPng));
  check(alpha.clear > 500 && alpha.opaque > 100, `RGBA capture lacks background or subject: ${JSON.stringify({alpha, camera:shot.camera})}`);
  check(alphaCounts(await decode(shot.rgbPng)).opaque === 16000, "RGB capture has transparent pixels");
  const variant = promo.variants[0];
  if (!state.documentId) {
    model.cameras.push(shot.camera);
    variant.cameraRevision = shot.camera.id;
    variant.modelRevision = model.activeRevision;
    variant.source = await savePromoImage(doc.id, shot.rgbPng);
    variant.foreground = await savePromoImage(doc.id, shot.rgbaPng);
    check(readablePromo(content), "Invalid model/camera before native save");
    await saveCanvasDocument(doc.id, content, null, doc.revision);
  }
  check(variant.modelRevision === model.activeRevision && variant.cameraRevision === shot.camera.id,
    "Saved camera or model revision changed");
  const storedAlpha = alphaCounts(await pixels(await loadImage(variant.foreground!.path)));
  check(Math.abs(storedAlpha.opaque - alpha.opaque) <= 3 && Math.abs(storedAlpha.clear - alpha.clear) <= 3,
    "Saved foreground and current camera render differ");
  const textDrift = await checkPreview(content, doc.id);
  await report({ done: state.documentId ? "reopened" : "saved", documentId: doc.id,
    alpha, textDrift, chairSpansMm: [540, 600], chairGaugeMm: 24, webview: navigator.userAgent });
  await exit(0);
}
main().catch(error => report({ error: error instanceof Error ? error.message : JSON.stringify(error) }));
