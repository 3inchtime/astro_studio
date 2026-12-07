import { abortError, cancellable } from "./modelAbort";
import { createContactInspector, type ContactCheck } from "./vehicleContacts";
import {
  contactChange,
  contactPanels,
  contactReport,
  failedContacts,
} from "./contactReview";
import i18n from "../../../i18n";
import { proposePromo } from "../commands";
import {
  createPart,
  isModelingTool,
  fixedDimension,
  fixedEvidence,
  validateParts,
  type ModelDraft,
  type ModelPart,
  type PromoSubject,
} from "./types";

interface ValidationFeedback {
  targets: Array<{
    partId?: string;
    field?: string;
    axis?: number;
    sectionId?: string;
  }>;
  constraint: string;
}

export interface RefinementProgress {
  round: number;
  stage: "critique" | "compare" | "kept" | "rollback";
  draft?: ModelDraft;
  detail?: string;
  validationFeedback?: ValidationFeedback;
}
export interface VisualRefinementOptions {
  documentId: string;
  subject: PromoSubject;
  instruction: string;
  editing?: boolean;
  referencePaths: string[];
  /** Render each draft from the same camera, at the same resolution and light. */
  capture: (draft: ModelDraft) => Promise<string>;
  captureContacts?: (
    draft: ModelDraft,
    checks: ContactCheck[],
  ) => Promise<string>;
  signal: AbortSignal;
  onProgress?: (progress: RefinementProgress) => void;
}
export interface VisualRefinementResult {
  draft: ModelDraft;
  rounds: number;
  accepted: number;
  stop: "matched" | "rollback" | "limit" | "error" | "unresolved";
  unresolvedContacts?: number;
  detail?: string;
}

interface Edit {
  partId: string;
  field:
    | "dimensions"
    | "position"
    | "rotation"
    | "step"
    | "repeat"
    | "color"
    | "opacity"
    | "roughness"
    | "metalness"
    | "profile"
    | "holes"
    | "surface"
    | "tubePath"
    | "diameter"
    | "sectionProfile"
    | "sectionZ"
    | "addPart"
    | "removePart"
    | "seatContact";
  axis?: 0 | 1 | 2;
  sectionId?: string;
  value: unknown;
}
const axisNames = ["x", "y", "z"] as const;
const vectorFields = ["dimensions", "position", "rotation", "step"] as const;

function isVectorField(
  field: Edit["field"],
): field is (typeof vectorFields)[number] {
  return vectorFields.some((name) => name === field);
}

/** Normalize a complete vector and an axis edit to the same locked leaf. */
function expandVector(edit: Edit): Edit[] {
  if (!edit || !isVectorField(edit.field) || edit.axis !== undefined)
    return [edit];
  const values = edit.value;
  if (
    !Array.isArray(values) ||
    values.length !== 3 ||
    !values.every(Number.isFinite)
  )
    throw new InvalidPatch(
      "invalidSize",
      [edit],
      "Supply a finite XYZ tuple or one absolute number with a 0, 1 or 2 axis.",
    );
  return ([0, 1, 2] as const).map((axis) => ({
    ...edit,
    axis,
    value: values[axis],
  }));
}

function briefReason(reason: unknown) {
  if (typeof reason !== "string" || !reason.trim() || reason.length > 1600)
    throw new Error("invalidPart");
  return reason.trim();
}

const loftRangeHint =
  "Loft section X, Y and Z are normalized local coordinates in [-0.5, 0.5]. To widen or raise the whole body use the corresponding dimensions axis in draft units.";

class InvalidPatch extends Error {
  readonly feedback: ValidationFeedback;
  constructor(code: string, edits: Edit[], constraint: string) {
    super(code);
    const label = (value: unknown) =>
      typeof value === "string" ? value.slice(0, 150) : undefined;
    this.feedback = {
      targets: edits.map((edit) => ({
        partId: label(edit?.partId),
        field: label(edit?.field),
        axis: typeof edit?.axis === "number" ? edit.axis : undefined,
        sectionId: label(edit?.sectionId),
      })),
      constraint,
    };
  }
}

function patchError(error: unknown, edits: Edit[]) {
  if (error instanceof InvalidPatch) return error;
  const code = error instanceof Error ? error.message : "invalidPart";
  let hint =
    "Use a declared field for the named existing part, with one absolute value per target and the required type.";
  if (code === "fixedParameter")
    hint =
      "This field or axis is locked by a measurement or a user edit. Preserve its current value.";
  else if (code === "invalidSize")
    hint =
      "Supply a finite scalar and axis or a finite XYZ vector. Dimensions must be positive.";
  else if (code === "complexity")
    hint =
      "Reduce the number of instances or geometry elements to fit the assembly complexity limits.";
  else if (
    edits.some(
      (edit) => edit?.field === "sectionZ" || edit?.field === "sectionProfile",
    )
  )
    hint =
      "Use an existing station ID. Retain strictly increasing Z, original ring counts and corresponding vertices in counterclockwise order. Rings and strips between stations must not cross. " +
      loftRangeHint;
  return new InvalidPatch(code, edits, hint);
}

/** Provider JSON is untrusted. Only the named leaf may change. The complete assembly
 * is validated atomically after applying the set, including interacting edits. */
function applyEdit(part: ModelPart, edit: Edit) {
  const { field, axis, value, sectionId } = edit;
  if (field === "addPart" || field === "removePart" || field === "seatContact")
    throw new Error("invalidPart");
  const vector = isVectorField(field);
  const sectionField = field === "sectionProfile" || field === "sectionZ";
  if (
    (vector ? ![0, 1, 2].includes(axis as number) : axis !== undefined) ||
    (sectionField ? typeof sectionId !== "string" : sectionId !== undefined)
  )
    throw new Error("invalidPart");
  if (vector && part[field][axis!] === value) return false;
  const evidenceKey = sectionField ? "loft" : field;
  const fixed =
    field === "dimensions"
      ? fixedDimension(part, axis!)
      : fixedEvidence(part.parameterEvidence[evidenceKey]);
  if (fixed) throw new Error("fixedParameter");

  switch (field) {
    case "dimensions":
    case "position":
    case "rotation":
    case "step":
      if (typeof value !== "number") throw new Error("invalidSize");
      part[field][axis!] = value;
      break;
    case "repeat":
    case "opacity":
    case "roughness":
    case "metalness":
      if (typeof value !== "number") throw new Error("invalidSize");
      if (part[field] === value) return false;
      part[field] = value;
      break;
    case "color":
      if (typeof value !== "string") throw new Error("invalidPart");
      if (part.color.toLowerCase() === value.toLowerCase()) return false;
      part.color = value;
      break;
    case "surface":
      if (part.kind !== "surface") throw new Error("invalidPart");
      if (JSON.stringify(value) === JSON.stringify(part.surface)) return false;
      part.surface = structuredClone(value) as ModelPart["surface"];
      break;
    case "profile":
      if (!["extrude", "lathe"].includes(part.kind) || !Array.isArray(value))
        throw new Error("invalidPart");
      if (JSON.stringify(part.profile) === JSON.stringify(value)) return false;
      part.profile = value;
      break;
    case "holes":
      if (part.kind !== "extrude" || !Array.isArray(value))
        throw new Error("invalidPart");
      if (JSON.stringify(part.holes ?? []) === JSON.stringify(value))
        return false;
      part.holes = value;
      break;
    case "tubePath":
    case "diameter":
      if (part.kind !== "tube" || !part.tube) throw new Error("invalidPart");
      if (field === "diameter") {
        if (typeof value !== "number") throw new Error("invalidSize");
        if (part.tube.diameter === value) return false;
        part.tube.diameter = value;
      } else {
        if (!Array.isArray(value)) throw new Error("invalidPart");
        if (JSON.stringify(part.tube.path) === JSON.stringify(value))
          return false;
        part.tube.path = value;
      }
      break;
    case "sectionProfile":
    case "sectionZ": {
      const station = part.loft?.sections.find((s) => s.id === sectionId);
      if (part.kind !== "loft" || !station) throw new Error("invalidPart");
      if (field === "sectionZ") {
        if (
          typeof value !== "number" ||
          !Number.isFinite(value) ||
          Math.abs(value) > 0.5
        )
          throw new InvalidPatch("invalidPart", [edit], loftRangeHint);
        if (station.z === value) return false;
        station.z = value;
      } else {
        if (!Array.isArray(value) || value.length !== station.profile.length)
          throw new InvalidPatch(
            "invalidPart",
            [edit],
            "Keep the existing " +
              station.profile.length +
              " corresponding XY vertices in this ring, with no repeated closing vertex.",
          );
        if (
          value.some(
            (point) =>
              !Array.isArray(point) ||
              point.length !== 2 ||
              point.some((n) => !Number.isFinite(n) || Math.abs(n) > 0.5),
          )
        )
          throw new InvalidPatch("invalidPart", [edit], loftRangeHint);
        if (JSON.stringify(station.profile) === JSON.stringify(value))
          return false;
        station.profile = value;
      }
      break;
    }
    default:
      throw new Error("invalidPart");
  }
  if (field === "dimensions")
    part.axisEvidence = {
      ...part.axisEvidence,
      [axisNames[axis!]]: { kind: "inferred" },
    };
  else part.parameterEvidence[evidenceKey] = { kind: "inferred" };
  return true;
}

/** Use only the current inspector's measured translation, including independent children
 * of an assembly. The ordinary edit path still enforces locks and validates the whole draft. */
function resolveSeat(edit: Edit, checks: ContactCheck[]): Edit[] {
  if (edit?.field !== "seatContact") return [edit];
  const check = checks.find(
    (c) => c.id === edit.value && c.partId === edit.partId,
  );
  if (
    !check?.suggestedPosition ||
    edit.axis !== undefined ||
    edit.sectionId !== undefined
  )
    throw new InvalidPatch(
      "invalidPart",
      [edit],
      "seatContact needs a current check ID with suggestedPosition on the named part, without axis or sectionId.",
    );
  return [
    { partId: check.partId, position: check.suggestedPosition },
    ...(check.relatedPositions ?? []),
  ].map(({ partId, position }) => ({
    partId,
    field: "position",
    value: position,
  }));
}

function applyEdits(
  draft: ModelDraft,
  edits: Edit[],
  refs: PromoSubject["references"],
  checks: ContactCheck[],
) {
  if (!Array.isArray(edits) || edits.length > 12)
    throw new InvalidPatch(
      "invalidPart",
      [],
      "Return an edits array containing up to 12 targeted edits.",
    );
  const parts = draft.parts.slice();
  const seen = new Set<string>();
  let changed = false;
  for (const edit of edits
    .flatMap((edit) => resolveSeat(edit, checks))
    .flatMap(expandVector)) {
    const i = parts.findIndex((p) => p.id === edit?.partId);
    if (edit?.field === "addPart" || edit?.field === "removePart") {
      if (
        !edit.partId ||
        edit.axis !== undefined ||
        edit.sectionId !== undefined ||
        seen.has(edit.partId)
      )
        throw new InvalidPatch(
          "invalidPart",
          [edit],
          "Use a single structural operation for each ID.",
        );
      seen.add(edit.partId);
      if (edit.field === "addPart") {
        const p = edit.value as Partial<ModelPart> | null;
        if (
          i >= 0 ||
          draft.parts.some((old) => old.id === edit.partId) ||
          !p ||
          !p.kind ||
          !isModelingTool(p.kind) ||
          !p.dimensions ||
          !p.position
        )
          throw new InvalidPatch(
            "invalidPart",
            [edit],
            "Supply a new stable ID, a generic kind, dimensions and position.",
          );
        parts.push({
          ...createPart(p.kind, edit.partId),
          ...p,
          id: edit.partId,
          evidence: { kind: "inferred" },
          parameterEvidence: {},
          axisEvidence: {},
        });
      } else {
        const previous = parts[i];
        if (
          !previous ||
          edit.value !== null ||
          previous.id === draft.sculpture?.partId
        )
          throw new InvalidPatch(
            "invalidPart",
            [edit],
            "Remove an existing editable part with value null.",
          );
        if (
          fixedEvidence(previous.evidence) ||
          Object.values(previous.parameterEvidence).some(fixedEvidence) ||
          Object.values(previous.axisEvidence ?? {}).some(fixedEvidence)
        )
          throw new InvalidPatch(
            "fixedParameter",
            [edit],
            "Preserve parts containing user-set or measured geometry.",
          );
        parts.splice(i, 1);
      }
      changed = true;
      continue;
    }
    if (i < 0)
      throw new InvalidPatch(
        "invalidPart",
        [edit],
        "Use an existing part ID from the incumbent draft.",
      );
    const key = JSON.stringify([
      edit.partId,
      edit.field,
      edit.axis,
      edit.sectionId,
    ]);
    if (seen.has(key))
      throw new InvalidPatch(
        "invalidPart",
        [edit],
        "Supply only one value for this target in an edit set.",
      );
    seen.add(key);
    parts[i] = structuredClone(parts[i]);
    try {
      if (applyEdit(parts[i], edit)) changed = true;
    } catch (error) {
      throw patchError(error, [edit]);
    }
  }
  try {
    if (!parts.length) throw new Error("invalidPart");
    validateParts(parts, refs);
  } catch (error) {
    throw patchError(error, edits);
  }
  return changed ? { ...draft, parts } : undefined;
}

const critiqueInstruction =
  "Inspect the reference images and current model render against the brief. Prioritize the largest visible discrepancy in silhouette, proportions, feature locations, openings, connections or material. " +
  "Account for viewpoint and lighting differences. Avoid editing geometry based on occlusion, scene background or an uncertain camera angle. " +
  "Describe the discrepancy concisely in the requested language and return only the smallest set of absolute parameter edits addressing it, up to 12. Use existing IDs for corrections. For a visibly missing component use addPart with a new ID and a complete generic part. To remove a spurious component use removePart with its ID and null value. " +
  "Dimensions are local XYZ before rotation, angles are in degrees. For lofts prefer altering the profile or depth of a relevant station. Keep its ring vertex count, winding and correspondence. " +
  loftRangeHint +
  " Keep each station's original corresponding point count and starting corner; use a counterclockwise ring from +Z without repeating its first point. For changed proportions check attachments and visible contact points. " +
  "If validationFeedback is present, the previous patch was discarded. Reassess the same incumbent and satisfy the cited constraint. " +
  "Keep measured and user-set fields. Return an empty edits array if no supported correction is possible.";

const compareInstruction =
  "Independently judge the supplied renders against the reference and the brief. The renders use the same fixed camera, lighting and framing. " +
  "Compare the candidate with the incumbent, then with the initial render. Judge visible silhouette, proportions, feature placement, materials and contacts as a whole. " +
  "Only choose better when the visible improvement is clear and no important feature regressed. Ignore minor shading or background changes. " +
  "Return same for indistinguishable results and uncertain for ambiguous evidence. Give a short reason in the requested language.";

const verdicts = ["better", "same", "worse", "uncertain"];
export async function runVisualRefinement(
  options: VisualRefinementOptions,
): Promise<VisualRefinementResult> {
  const { subject, instruction, referencePaths, signal, onProgress } = options;
  let draft = subject.draft;
  let rounds = 0;
  let accepted = 0;
  let currentChecks: ContactCheck[] = [];
  const result = (stop: VisualRefinementResult["stop"], detail?: string) => ({
    draft,
    rounds,
    accepted,
    stop,
    detail,
    ...(currentChecks.length > 0 && {
      unresolvedContacts: failedContacts(currentChecks).length,
    }),
  });
  const check = () => {
    if (signal.aborted) throw abortError();
  };
  const capture = (model: ModelDraft) =>
    cancellable(signal, () => options.capture(model));
  try {
    check();
    if (draft.source || !draft.parts.length || referencePaths.length > 5)
      throw new Error("invalidPart");
    const inspect = createContactInspector(draft);
    currentChecks = inspect(draft);
    const initialChecks = currentChecks;
    const initial = await capture(draft);
    let incumbent = initial;
    const context = {
      language: i18n.resolvedLanguage || i18n.language,
      brief: instruction,
      ...(options.editing && {
        editScope:
          "The current brief is a user modification to the incumbent. Implement the requested delta even when it deliberately departs from the reference photo. Preserve unrelated geometry, colors and IDs. Judge improvement by whether the specified change is visible and the rest is preserved.",
      }),
      ...(referencePaths.length === 0 && {
        reviewBasis:
          "Text-only brief. Each render is a contact sheet of the same three fixed views. Judge recognizable structure, proportions, materials and contact against the requested description.",
      }),
      features: subject.features,
      referenceImages: referencePaths.map((_, index) => index + 1),
    };
    // Anchor relative user edits to the draft the user actually saw.
    const acceptedEditBatches: Edit[][] = [];
    let lastJudgment: string | undefined;
    let validationFeedback: InvalidPatch["feedback"] | undefined;
    const rejected = new Set<string>();
    while (rounds < 3) {
      check();
      const round = ++rounds;
      onProgress?.({ round, stage: "critique" });
      const failures = failedContacts(currentChecks);
      const panels = contactPanels(failures);
      const report = contactReport(currentChecks, panels, draft.unit);
      const captureLocal = (model: ModelDraft) =>
        panels.length && options.captureContacts
          ? cancellable(signal, () => options.captureContacts!(model, panels))
          : Promise.resolve(undefined);
      const local = await captureLocal(draft);
      const critique = await cancellable(signal, () =>
        proposePromo<{ reason: string; edits: Edit[] }>(
          "model",
          critiqueInstruction +
            (failures.length
              ? " First resolve the measured out-of-tolerance contacts. Inspect the named close-up panels and use their numeric distances. Fix symmetric cases together. Where suggestedPosition is supplied you may use field seatContact with the check ID as value. It moves the named part and any listed relatedPositions together. Avoid duplicate edits to related parts. Check ground and attachment simultaneously. Preserve visible shape and plausible assembly."
              : ""),
          {
            ...context,
            task: "critique_model_render",
            ...(options.editing &&
              acceptedEditBatches.length > 0 && {
                acceptedEditBatches,
                previousJudgment: lastJudgment,
                editBaseline: subject.draft.parts.filter((p) =>
                  acceptedEditBatches.some((batch) =>
                    batch.some((edit) => edit.partId === p.id),
                  ),
                ),
                instructionBasis:
                  "Relative changes are measured from the original editBaseline, never from the most recent candidate. Return no edits when the requested change is already satisfied.",
              }),
            currentRender: referencePaths.length + 1,
            draft,
            ...(currentChecks.length > 0 && { contacts: report }),
            ...(local && { currentContactRender: referencePaths.length + 2 }),
            ...(validationFeedback && { validationFeedback }),
            responseSchema: {
              reason: "concise visible evidence",
              edits: [
                {
                  partId: "existing part ID",
                  field:
                    "dimensions|position|rotation|step|repeat|addPart|removePart|diameter|tubePath|surface|profile|holes|color|opacity|roughness|metalness|sectionProfile|sectionZ" +
                    (failures.length ? "|seatContact" : ""),
                  axis: "dimensions, position, rotation, step: 0, 1, or 2 for a scalar change. Omit for a full XYZ tuple or any other field",
                  sectionId:
                    "only for sectionProfile or sectionZ: existing loft station ID",
                  value:
                    "For vector fields use a single absolute number with axis, or [x,y,z] with axis omitted; preserve locked components. Otherwise use the absolute field value in its original units.",
                },
              ],
            },
          },
          referencePaths,
          undefined,
          local ? [incumbent, local] : [incumbent],
        ),
      );
      check();
      const reason = briefReason(critique?.reason);
      const retry = async (error: InvalidPatch) => {
        const signature = !Array.isArray(critique.edits)
          ? "non-array edits"
          : critique.edits
              .map((edit) =>
                JSON.stringify([
                  edit?.partId,
                  edit?.field,
                  edit?.axis,
                  edit?.sectionId,
                  edit?.value,
                ]),
              )
              .sort()
              .join("\n");
        onProgress?.({
          round,
          stage: "rollback",
          detail: error.message,
          validationFeedback: error.feedback,
        });
        if (round === 3 || rejected.has(signature))
          return result("error", error.message);
        rejected.add(signature);
        validationFeedback = error.feedback;
        await cancellable(
          signal,
          () => new Promise<void>((resolve) => setTimeout(resolve, 300)),
        );
      };
      let candidate: ModelDraft | undefined;
      try {
        candidate = applyEdits(
          draft,
          critique.edits,
          subject.references,
          currentChecks,
        );
      } catch (error) {
        if (!(error instanceof InvalidPatch)) throw error;
        const stopped = await retry(error);
        if (stopped) return stopped;
        continue;
      }
      if (!candidate)
        return result(failures.length ? "unresolved" : "matched", reason);
      onProgress?.({ round, stage: "compare", detail: reason });
      const candidatePng = await capture(candidate);
      const candidateLocal = await captureLocal(candidate);
      check();
      const candidateChecks = inspect(candidate);
      const currentChange = contactChange(currentChecks, candidateChecks);
      const initialChange = contactChange(initialChecks, candidateChecks);
      const regressed = [
        ...new Map(
          [...currentChange.regressions, ...initialChange.regressions].map(
            (c) => [c.id, c],
          ),
        ).values(),
      ];
      if (regressed.length) {
        const evidence = regressed
          .slice(0, 8)
          .map(
            (c) =>
              c.id +
              " (" +
              c.partId +
              ") deviation " +
              c.deviation.toPrecision(4) +
              ", tolerance " +
              c.tolerance.toPrecision(3),
          );
        const stopped = await retry(
          new InvalidPatch(
            "contactRegression",
            critique.edits,
            "Candidate discarded. These measured contacts worsened or disappeared: " +
              evidence.join("; ") +
              ". Repair from the incumbent and preserve all other contacts.",
          ),
        );
        if (stopped) return stopped;
        continue;
      }
      const measurableGain = currentChange.improved && initialChange.improved;
      if (
        !measurableGain &&
        (candidatePng === incumbent || candidatePng === initial)
      ) {
        onProgress?.({ round, stage: "rollback" });
        return result("rollback");
      }
      const renderPngs = accepted
        ? [initial, incumbent, candidatePng]
        : [initial, candidatePng];
      const imageCount = referencePaths.length + renderPngs.length;
      const contactFrames =
        local && candidateLocal && imageCount + 2 <= 8
          ? [local, candidateLocal]
          : [];
      const judgment = await cancellable(signal, () =>
        proposePromo<{
          requestedChangeComplete?: boolean;
          versusIncumbent: string;
          versusInitial: string;
          reason: string;
        }>(
          "model",
          compareInstruction +
            (contactFrames.length
              ? " Inspect the paired contact detail sheets panel by panel. Check for detached mirror pieces, displaced wheels or trim. Use same if appearance is preserved; the application checks measured improvement separately."
              : ""),
          {
            ...context,
            task: "compare_model_renders",
            initialRender: referencePaths.length + 1,
            incumbentRender: imageCount - 1,
            candidateRender: imageCount,
            ...(options.editing && {
              requestedEdits: critique.edits,
              originalValues: subject.draft.parts.filter((p) =>
                critique.edits.some((edit) => edit.partId === p.id),
              ),
            }),
            ...(currentChecks.length > 0 && {
              incumbentContacts: report,
              candidateContacts: contactReport(
                candidateChecks,
                panels,
                draft.unit,
              ),
            }),
            ...(contactFrames.length > 0 && {
              incumbentContactRender: imageCount + 1,
              candidateContactRender: imageCount + 2,
            }),
            responseSchema: {
              ...(options.editing && {
                requestedChangeComplete:
                  "boolean. Does the candidate fully satisfy the requested delta from the original, preserving unrelated features?",
              }),
              versusIncumbent: verdicts.join("|"),
              versusInitial: verdicts.join("|"),
              reason: "visible evidence",
            },
          },
          referencePaths,
          undefined,
          [...renderPngs, ...contactFrames],
        ),
      );
      check();
      const detail = briefReason(judgment?.reason);
      if (
        ![judgment.versusIncumbent, judgment.versusInitial].every((v) =>
          verdicts.includes(v),
        )
      )
        throw new Error("invalidPart");
      const sufficient = (v: string) =>
        v === "better" || (measurableGain && v === "same");
      if (
        !sufficient(judgment.versusIncumbent) ||
        !sufficient(judgment.versusInitial)
      ) {
        if (
          !options.editing &&
          judgment.versusIncumbent === "same" &&
          judgment.versusInitial === "same" &&
          round < 3
        ) {
          const stopped = await retry(
            new InvalidPatch(
              "noVisibleChange",
              critique.edits,
              "The candidate was discarded because the proposed changes did not visibly address the discrepancy. From the incumbent, try a different geometry operation or target if the issue persists. Judge reported: " +
                (detail ?? ""),
            ),
          );
          if (stopped) return stopped;
          continue;
        }
        onProgress?.({ round, stage: "rollback", detail });
        return result("rollback", detail);
      }
      currentChecks = candidateChecks;
      draft = candidate;
      incumbent = candidatePng;
      rejected.clear();
      validationFeedback = undefined;
      accepted++;
      onProgress?.({ round, stage: "kept", detail, draft });
      check();
      lastJudgment = detail;
      if (options.editing) {
        if (judgment.requestedChangeComplete === true)
          return result("matched", detail);
        acceptedEditBatches.push(critique.edits);
      }
      if (failures.length && !failedContacts(currentChecks).length)
        return result("matched", detail);
    }
    return result("limit", lastJudgment);
  } catch (error) {
    check();
    return result(
      "error",
      error instanceof Error ? error.message : "invalidPart",
    );
  }
}
