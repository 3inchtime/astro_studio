import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import ModelStudio from "./ModelStudio";
import { pickReferenceImages } from "./modelAssets";
import {
  confirmDraft,
  createPart,
  createReference,
  createSubject,
  validStoredModel,
  type PromoSubject,
  type Vec2,
} from "./types";

const picker = vi.hoisted(() => vi.fn());
vi.mock("../../assets/commands", () => ({
  pickSourceImages: picker,
  pickNamedSourceImages: picker,
}));
const refine = vi.hoisted(() => vi.fn());
vi.mock("./referenceCameraEstimate", () => ({ resolvePhotoCamera: vi.fn() }));
const disposeRenderer = vi.hoisted(() => vi.fn());
vi.mock("./visualRefinement", () => ({ runVisualRefinement: refine }));
vi.mock("./refinementRenderer", () => ({
  createRefinementRenderer: () => ({ capture: vi.fn(), dispose: disposeRenderer }),
}));
const preparedReference = vi.hoisted(() => vi.fn());
const proposal = vi.hoisted(() => vi.fn());
vi.mock("./proposal", async (original) => ({
  ...(await original<typeof import("./proposal")>()),
  proposeParts: proposal,
  prepareModelReference: preparedReference,
}));
vi.mock("./SceneView", () => ({
  SceneView: ({
    readyChange,
    onMark,
    marking,
  }: {
    readyChange: (ready: boolean) => void;
    onMark: (point: Vec2) => void;
    marking: boolean;
  }) => {
    useEffect(() => readyChange(true), [readyChange]);
    return (
      marking && (
        <>
          <button onClick={() => onMark([0, 0])}>First point</button>
          <button onClick={() => onMark([20, 20])}>Second point</button>
        </>
      )
    );
  },
}));

it("uses the original file names, leaves ambiguous views unassigned, and requires confirmation before fitting", async () => {
  await i18n.changeLanguage("en");
  const names = [
    "top.png",
    "chair_FRONT-01.png",
    "右侧.png",
    "asset.png",
    "front-right.png",
  ];
  const image = globalThis.Image;
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 240;
      naturalHeight = 180;
      onload?: () => void;
      set src(_: string) {
        this.onload?.();
      }
    },
  );
  const pick = async (order: string[]) => {
    picker.mockResolvedValueOnce(
      order.map((name) => ({ name, path: "data:image/png;base64," + name })),
    );
    return pickReferenceImages();
  };
  try {
    const references = await pick(names);
    expect(references.map((r) => r.direction)).toEqual([
      "top",
      "front",
      "right",
      "unassigned",
      "unassigned",
    ]);
    const reversed = await pick([...names].reverse());
    expect(reversed.map((r) => r.direction)).toEqual(
      references.map((r) => r.direction).reverse(),
    );
    const initial = { ...createSubject(), references };
    expect(validStoredModel(initial)).toBe(true);
    function Studio() {
      const [subject, setSubject] = useState(initial);
      return (
        <ModelStudio
          documentId="one"
          subject={subject}
          width={200}
          height={200}
          onChange={setSubject}
          onCapture={() => {}}
        />
      );
    }
    render(<Studio />);
    fireEvent.click(screen.getByRole("button", { name: "Advanced editing" }));
    const fit = screen.getByRole("button", { name: "Build from silhouettes" });
    expect(fit).toBeDisabled();
    const confirm = screen.getByRole("button", {
      name: "Confirm view directions",
    });
    expect(confirm).toBeDisabled();
    for (const name of names)
      expect(screen.getByRole("button", { name })).toBeVisible();
    for (const name of ["asset.png", "front-right.png"]) {
      fireEvent.change(
        screen.getByRole("combobox", { name: "View · " + name }),
        { target: { value: "rear" } },
      );
    }
    fireEvent.click(confirm);
    expect(fit).toBeEnabled();
    fireEvent.change(screen.getByRole("combobox", { name: "View · top.png" }), {
      target: { value: "left" },
    });
    expect(fit).toBeDisabled();
  } finally {
    vi.stubGlobal("Image", image);
  }
});

it("round-trips model instructions in the document and isolates them from another document", async () => {
  await i18n.changeLanguage("en");
  const docs = new Map<string, PromoSubject>();
  const changes = vi.fn();
  function mount(id: string) {
    return render(
      <ModelStudio
        key={id}
        documentId={id}
        subject={docs.get(id)}
        width={200}
        height={200}
        onChange={(next, options) => {
          docs.set(id, next);
          changes(options);
        }}
        onCapture={() => {}}
      />,
    );
  }
  const text = "Keep the backrest curve";
  function instructions() {
    return screen.getByRole("textbox", { name: "Describe the model" });
  }
  const first = mount("one");
  const entry = instructions();
  fireEvent.focus(entry);
  fireEvent.change(entry, { target: { value: "Keep" } });
  fireEvent.change(entry, { target: { value: text } });
  expect(changes.mock.calls.map(([options]) => !!options?.replace)).toEqual([
    false,
    true,
  ]);
  fireEvent.blur(entry);
  fireEvent.focus(entry);
  fireEvent.change(entry, { target: { value: text + "." } });
  expect(changes.mock.lastCall?.[0]?.replace).toBeFalsy();
  first.unmount();
  const second = mount("two");
  expect(instructions()).toHaveValue("");
  second.unmount();
  mount("one");
  expect(instructions()).toHaveValue(text + ".");
  expect(validStoredModel(JSON.parse(JSON.stringify(docs.get("one"))))).toBe(
    true,
  );
});

function measuredSubject() {
  const subject = createSubject();
  const front = createReference(
    "front",
    { assetId: "front", path: "front.png" },
    100,
    100,
  );
  const right = createReference(
    "right",
    { assetId: "right", path: "right.png" },
    100,
    100,
  );
  front.ruler = { a: [0, 0], b: [5, 0], length: 10 };
  subject.references = [front, right];
  const part = createPart("box", "Seat");
  part.evidence = { kind: "observed", viewId: front.id };
  part.axisEvidence = {
    x: part.evidence,
    y: { kind: "observed", viewId: right.id },
    z: { kind: "user" },
  };
  part.parameterEvidence = {
    dimensions: part.evidence,
    rotation: { kind: "user" },
  };
  subject.draft.parts = [part];
  subject.draft.unit = "mm";
  return subject;
}
function mountSubject(initial: PromoSubject, changed = vi.fn()) {
  function Studio() {
    const [subject, setSubject] = useState(initial);
    return (
      <ModelStudio
        documentId="one"
        subject={subject}
        width={200}
        height={200}
        onChange={(next) => {
          setSubject(next);
          changed(next);
        }}
        onCapture={() => {}}
      />
    );
  }
  render(<Studio />);
  fireEvent.click(screen.getByRole("button", { name: "Advanced editing" }));
  return changed;
}
it("preserves geometry, other views, manual evidence and revisions when a measured view changes direction", async () => {
  await i18n.changeLanguage("en");
  const initial = confirmDraft(measuredSubject());
  const changed = mountSubject(initial);
  fireEvent.change(screen.getByRole("combobox", { name: "View · front.png" }), {
    target: { value: "rear" },
  });
  const next: PromoSubject = changed.mock.lastCall![0];
  const part = next.draft.parts[0];
  expect(part.evidence.kind).toBe("inferred");
  expect(part.axisEvidence?.x?.kind).toBe("inferred");
  expect(part.parameterEvidence.dimensions?.kind).toBe("inferred");
  expect(part.axisEvidence?.y).toEqual(initial.draft.parts[0].axisEvidence?.y);
  expect(part.axisEvidence?.z?.kind).toBe("user");
  expect(part.parameterEvidence.rotation?.kind).toBe("user");
  expect(part.dimensions).toEqual(initial.draft.parts[0].dimensions);
  expect(next.revisions).toEqual(initial.revisions);
});
it("requires applying or discarding the current fit and AI part previews before confirming", async () => {
  await i18n.changeLanguage("en");
  mountSubject(measuredSubject());
  const confirm = screen.getByRole("button", { name: "Confirm model" });
  fireEvent.click(
    screen.getByRole("button", { name: "Fit part to two corners" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "First point" }));
  fireEvent.click(screen.getByRole("button", { name: "Second point" }));
  expect(confirm).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Discard preview" }));
  expect(confirm).toBeEnabled();
  fireEvent.click(
    screen.getByLabelText("Model instructions", { selector: "summary" }),
  );
  proposal.mockResolvedValueOnce([createPart("box", "New seat")]);
  fireEvent.click(
    screen.getByRole("button", { name: "Read drawings with AI" }),
  );
  await screen.findByRole("checkbox", { name: /New seat/ });
  expect(confirm).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Discard preview" }));
  expect(confirm).toBeEnabled();
});

it("applies the LLM draft directly from an angled car photo and retains it after a failed revision", async () => {
  await i18n.changeLanguage("en");
  const initial = createSubject();
  initial.features = ["Yellow sports car"];
  initial.references = [createReference("unassigned", { assetId: "car", path: "car.png", name: "car.png" }, 832, 760)];
  const body = createPart("extrude", "Wedge body");
  body.profile = [[0, 0], [1, 0], [0.7, 1]];
  const roof = { ...body, dimensions: [1, .8, 1] };
  proposal.mockImplementationOnce(async (...args) => {
    args[6]?.(undefined, "/prepared/car.png");
    return [body];
  });
  preparedReference.mockResolvedValueOnce("/prepared/car.png");
  refine.mockImplementationOnce(async ({ subject }) => ({
    draft: { ...subject.draft, parts: [roof] }, rounds: 1, accepted: 1, stop: "matched",
  })).mockRejectedValueOnce(new Error("service offline"));
  const changed = vi.fn();
  function Studio() {
    const [subject, setSubject] = useState(initial);
    return <ModelStudio documentId="car-doc" subject={subject} width={500} height={350}
      onChange={next => { setSubject(next); changed(next); }} onCapture={() => {}} />;
  }
  render(<Studio />);
  const brief = screen.getByRole("textbox", { name: "Describe the model" });
  expect(brief).toHaveValue("Yellow sports car");
  expect(screen.queryByRole("combobox", { name: /Starting geometry/ })).toBeNull();
  const generate = screen.getByRole("button", { name: "Generate model" });
  fireEvent.click(generate);
  await screen.findByRole("button", { name: "Confirm model" });
  expect(proposal).toHaveBeenLastCalledWith(initial, "car-doc", "Yellow sports car", true, "description", expect.any(Function), expect.any(Function), expect.any(AbortSignal));
  expect(refine).toHaveBeenCalledWith(expect.objectContaining({ referencePaths: ["/prepared/car.png"] }));
  expect(disposeRenderer).toHaveBeenCalledOnce();
  expect(changed.mock.lastCall?.[0].draft.parts).toEqual([roof]);
  fireEvent.change(brief, { target: { value: "Make the hood lower" } });
  fireEvent.click(generate);
  expect(await screen.findByRole("alert")).toHaveTextContent("service offline");
  expect(changed.mock.lastCall?.[0].draft.parts).toEqual([roof]);
  expect(brief).toHaveValue("Make the hood lower");
});

it("keeps the latest visually accepted draft when the user ends an in-flight review", async () => {
  await i18n.changeLanguage("en");
  const subject = createSubject();
  subject.references = [createReference("unassigned", {assetId: "car", path: "car.png"}, 832, 760)];
  const first = createPart("box", "Body");
  proposal.mockImplementationOnce(async (...args) => {
    args[6](undefined, "/prepared/car.png");
    return [first];
  });
  refine.mockImplementationOnce(async ({ subject: proposed, signal, onProgress }) => {
    const best = { ...proposed.draft, parts: [{ ...first, color: "#ffcc00" }] };
    onProgress({ stage: "kept", round: 1, draft: best });
    await new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), {once:true}));
  });
  const changed = vi.fn();
  render(<ModelStudio documentId="car" subject={subject} width={500} height={350}
    onChange={changed} onCapture={() => {}} />);
  fireEvent.click(screen.getByRole("button", {name:"Generate model"}));
  fireEvent.click(await screen.findByRole("button", {name:"Finish with current draft"}));
  await screen.findByText(/Visual review stopped/);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed.mock.calls[0][0].draft.parts[0].color).toBe("#ffcc00");
});


it("reviews a saved draft with its photo without replacing the geometry or adding an undo entry on rollback", async () => {
  await i18n.changeLanguage("en");
  const subject = createSubject();
  subject.draft.parts[0].name = "Body shell";
  subject.references = [createReference("unassigned", { assetId: "car", path: "car.png" }, 832, 760)];
  const changed = vi.fn();
  preparedReference.mockResolvedValueOnce("/prepared/existing.png");
  refine.mockResolvedValueOnce({draft: subject.draft, accepted: 0, stop: "rollback", unresolvedContacts: 3});
  render(<ModelStudio documentId="doc" subject={subject} width={400} height={300} onChange={changed} onCapture={() => {}} />);
  const callsBefore = proposal.mock.calls.length;
  fireEvent.click(screen.getByRole("button", {name: "Review current model"}));
  await screen.findByText(/Contacts outside tolerance: 3/);
  expect(proposal.mock.calls.length).toBe(callsBefore);
  expect(refine).toHaveBeenCalledWith(expect.objectContaining({subject: expect.objectContaining({draft: subject.draft}), referencePaths: ["/prepared/existing.png"]}));
  expect(changed).not.toHaveBeenCalled();
});
