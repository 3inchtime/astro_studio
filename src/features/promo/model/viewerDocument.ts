import { draftFromGlb } from "./modelAssets";
import { confirmDraft, createSubject, type CameraRecipe, type ModelDraft, type PromoSubject } from "./types";

export function attachModel(subject: PromoSubject | undefined, file: Parameters<typeof draftFromGlb>[0]) {
  const empty = createSubject();
  return confirmDraft({
    ...empty,
    revisions: subject?.revisions ?? [],
    cameras: subject?.cameras ?? [],
    draft: draftFromGlb(file),
  });
}

export function chooseView(subject: PromoSubject, cameraId?: string) {
  const camera = subject.cameras.find(c => c.id === cameraId);
  const revision = camera && subject.revisions.find(r => r.id === camera.modelRevision);
  return { camera, draft: revision?.draft ?? subject.draft };
}

export function frameModel(subject: PromoSubject, draft: ModelDraft, camera: CameraRecipe) {
  const matchingRevision = subject.revisions.slice().reverse().find(r =>
    r.draft === draft || JSON.stringify(r.draft) === JSON.stringify(draft));
  const confirmed = matchingRevision ? subject : confirmDraft({ ...subject, draft });
  const modelRevision = matchingRevision?.id ?? confirmed.activeRevision!;
  return { ...confirmed, cameras: [...confirmed.cameras, { ...camera, modelRevision }] };
}
