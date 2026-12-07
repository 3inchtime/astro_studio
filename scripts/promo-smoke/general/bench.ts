import { invoke } from "@tauri-apps/api/core";
import { savePromoImage } from "../../../src/features/promo/commands";
import { generateModelDraft } from "../../../src/features/promo/model/generateModelDraft";
import {
  confirmDraft,
  createReference,
  createSubject,
  restoreModelRevision,
  validateParts,
} from "../../../src/features/promo/model/types";
import { createProgramRenderer, createRefinementRenderer } from "../../../src/features/promo/model/refinementRenderer";
import { exportModelBytes } from "../../../src/features/promo/model/exportModel";
import cases from "./cases.json";

async function report(name, value) {
  const res = await fetch("/report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, value }),
  });
  if (!res.ok) throw Error("Could not archive " + name);
}
async function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
async function runCase(test, resume) {
  const { id } = test;
  let stage = "setup";
  let modelOutput = "";
  try {
    const doc = await invoke("create_canvas_document", {
      name: "Harness benchmark " + id,
      modeling: true,
    });
    let subject = createSubject();
    if (test.image) {
      const res = await fetch("/inputs/" + test.image);
      if (!res.ok) throw Error("Missing input");
      const asset = await savePromoImage(
        doc.id,
        await dataUrl(await res.blob()),
      );
      subject.references.push(
        createReference(
          "unassigned",
          { assetId: asset.id, path: asset.path },
          asset.width,
          asset.height,
        ),
      );
    }
    let original;
    for (const [index, brief] of [test.brief, test.edit].entries()) {
      stage = index ? "edit" : "initial";
      const prefix = id + "-" + stage;
      const progress = [];
      let pending = Promise.resolve();
      const save = (name, value) => {
        pending = pending.then(() => report(name, value));
      };
      await report(prefix + "-start", {
        brief,
        started: new Date().toISOString(),
      });
      let versions = 0;
      const archived = resume && !index ? await (await fetch("/archive/"+id)).json() : undefined;
      if (archived && archived.brief !== brief) throw Error("Archived brief differs");
      if (archived?.referenceIds) subject.references.forEach((ref,i)=>{ref.id=archived.referenceIds[i];});
      const result = archived ?? await generateModelDraft({
        documentId: doc.id,
        subject,
        instruction: brief,
        fresh: !index,
        signal: new AbortController().signal,
        onOutput: (delta) => {
          modelOutput = (modelOutput + delta).slice(-65536);
        },
        onDraft: (draft) => save(prefix + "-draft-" + ++versions, draft),
        onProgress: ({ round, stage, detail }) => {
          progress.push({ round, stage, detail });
          save(prefix + "-progress", [...progress]);
        },
      });
      await pending;
      validateParts(result.draft.parts, subject.references);
      subject = confirmDraft({ ...subject, draft: result.draft });
      const rev = subject.revisions.at(-1);
      await report(prefix + "-report", {
        brief,
        draft: rev.draft,
        review: result.review,
        progress:archived?.progress ?? progress,
        referenceIds:subject.references.map(ref=>ref.id),
      });
      const renderer = rev.draft.program
        ? await createProgramRenderer(rev.draft)
        : createRefinementRenderer(rev.draft);
      try {
        await report(prefix + "-views", await renderer.capture(rev.draft));
      } finally {
        renderer.dispose();
      }
      const bytes = await exportModelBytes(rev);
      await report(
        prefix + "-glb",
        await dataUrl(new Blob([bytes], { type: "model/gltf-binary" })),
      );
      if (!index) original = JSON.stringify(subject.draft);
    }
    const restored = restoreModelRevision(subject, subject.revisions[0]);
    await report(id + "-rollback", {
      exact: original === JSON.stringify(restored.draft),
      versions: restored.revisions.length,
    });
  } catch (error) {
    await report(id + "-failure", { stage, error: String(error), modelOutput });
  }
}
async function main() {
  const { only, resume } = await (await fetch("/state")).json();
  const queue = cases.filter((test) => !only?.length || only.includes(test.id));
  const selected = queue.map((test) => test.id);
  const worker = async () => {
    while (queue.length) await runCase(queue.shift(), resume);
  };
  await Promise.all(Array.from({ length: 3 }, worker));
  await report("complete", { cases: selected });
}
main().catch((error) => report("error", { message: String(error) }));
