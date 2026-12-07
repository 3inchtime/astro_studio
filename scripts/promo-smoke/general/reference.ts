import {
  createCanvasDocument,
  getCanvasDocument,
  saveCanvasDocument,
} from "../../../src/features/canvas/commands";
import { savePromoImage } from "../../../src/features/promo/commands";
import { generateModelDraft } from "../../../src/features/promo/model/generateModelDraft";
import {
  createReference,
  createSubject,
  confirmDraft,
} from "../../../src/features/promo/model/types";
import { createProgramRenderer } from "../../../src/features/promo/model/refinementRenderer";
import { exportModelBytes } from "../../../src/features/promo/model/exportModel";
import {
  parseReferenceCamera,
  type ReferenceCameraEstimate,
} from "../../../src/features/promo/model/referenceCamera";

interface RecordedCall {
  instruction: string;
  context: { task: string };
  imagePaths?: string[];
  renderPngs?: string[];
}
type Reply = Record<string, unknown>;
declare global {
  interface Window {
    recordModelCall: (
      args: RecordedCall,
      send: () => Promise<Reply>,
    ) => Promise<Reply>;
  }
}
async function archive(name: string, value: unknown) {
  const response = await fetch("/report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, value }),
  });
  if (!response.ok) throw Error("Archive failed for " + name);
}
const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });

let callIndex = 0;
let camera: ReferenceCameraEstimate | undefined;
window.recordModelCall = async (args, send) => {
  const prefix = "call-" + String(++callIndex).padStart(2, "0");
  const { task } = args.context;
  const renders = args.renderPngs ?? [];
  await archive(prefix + "-input", {
    task,
    instruction: args.instruction,
    context: args.context,
    referenceCount: args.imagePaths?.length ?? 0,
    renderCount: renders.length,
    started: new Date().toISOString(),
  });
  for (const [i, png] of renders.entries())
    await archive(prefix + "-render-" + i, png);
  const result = await send();
  await archive(prefix + "-output", {
    task,
    result,
    received: new Date().toISOString(),
  });
  camera ??= parseReferenceCamera(result.camera ?? result.referenceCamera);
  return result;
};

async function main() {
  const { instruction, baseline } = await (await fetch("/state")).json();
  if (!instruction) throw Error("Pass --instruction and --photo to the runner");
  await archive("brief", { instruction });
  const doc = await createCanvasDocument(
    null,
    "Single reference benchmark",
    true,
  );
  const img = new Image();
  img.src = "/reference";
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas 2D is unavailable");
  ctx.drawImage(img, 0, 0);
  const asset = await savePromoImage(doc.id, canvas.toDataURL("image/png"));
  let subject = createSubject();
  const view = createReference(
    "unassigned",
    { assetId: asset.id, path: asset.path },
    asset.width,
    asset.height,
  );
  subject.references.push(view);
  if (baseline) {
    const previous = await (await fetch("/baseline")).json();
    const draft = previous.draft ?? previous;
    if (typeof draft.program !== "string" || !draft.program.trim())
      throw Error("Expected a saved program draft");
    subject = confirmDraft({ ...subject, draft });
    await archive("baseline-draft", subject.draft);
  }
  let pending = Promise.resolve();
  const save = (name: string, value: unknown) => {
    pending = pending.then(() => archive(name, value));
  };
  let drafts = 0;
  let confirmed = subject;
  const progress: unknown[] = [];
  const result = await generateModelDraft({
    documentId: doc.id,
    subject,
    instruction,
    fresh: !baseline,
    signal: new AbortController().signal,
    onOutput() {},
    onDraft(draft) {
      save("draft-" + ++drafts, structuredClone(draft));
      confirmed = confirmDraft({ ...confirmed, draft });
    },
    onProgress(item) {
      const { draft, ...stage } = item;
      progress.push(stage);
      save("progress", [...progress]);
    },
  });
  await pending;
  await archive("result", result);
  if (!result.draft.program)
    throw Error("Model did not return a procedural program");
  const current = await getCanvasDocument(doc.id);
  if (!current.content.promo)
    throw Error("New modeling document is missing its workspace");
  await saveCanvasDocument(
    doc.id,
    {
      ...current.content,
      promo: { ...current.content.promo, model: confirmed },
    },
    null,
    current.revision,
  );
  const reopened = await getCanvasDocument(doc.id);
  const saved = reopened.content.promo?.model;
  if (!saved) throw Error("Stored model was missing on reopen");
  const revision = saved.revisions.at(-1);
  if (!revision) throw Error("Stored model did not contain a revision");
  const exact =
    revision.draft.program === result.draft.program &&
    saved.draft.program === result.draft.program &&
    saved.activeRevision === revision.id;
  await archive("reopened", {
    exact,
    savedVersions: saved.revisions.length,
    revision: reopened.revision,
  });
  if (!exact) throw Error("Procedural source changed on reopen");
  if (baseline)
    await archive("edit-status", {
      sourceChanged: saved.draft.program !== subject.draft.program,
    });
  const bytes = await exportModelBytes(revision);
  await archive(
    "model-glb",
    await asDataUrl(new Blob([bytes], { type: "model/gltf-binary" })),
  );
  if (camera) {
    await archive("reference-camera", camera);
    const renderer = await createProgramRenderer(revision.draft, view, camera);
    try {
      await archive("reference-view", await renderer.capture(revision.draft));
    } finally {
      renderer.dispose();
    }
  }
  const renderer = await createProgramRenderer(revision.draft);
  try {
    await archive("turntable", await renderer.capture(revision.draft));
  } finally {
    renderer.dispose();
  }
  await archive("complete", {
    drafts,
    providerCalls: callIndex,
    registered: !!camera,
  });
}

main().catch((error) =>
  archive("error", { error: String(error), stack: error?.stack }),
);
