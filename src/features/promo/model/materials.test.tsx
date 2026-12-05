import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Mesh, MeshStandardMaterial } from "three";
import { expect, it } from "vitest";
import PartInspector from "./PartInspector";
import { disposeObject } from "./buildScene";
import { exportModelBytes } from "./exportModel";
import { checkEmbeddedGlb } from "./glb";
import { parseModelGlb } from "./modelAssets";
import { acceptProposedParts } from "./proposal";
import { modelStrings } from "./strings";
import {
  confirmDraft,
  createSubject,
  validateParts,
  type ModelPart,
} from "./types";

it.each([
  [-0.001, "roughness"],
  [1.01, "metalness"],
  [NaN, "roughness"],
  [null, "metalness"],
  ["0.8", "metalness"],
])("rejects material factor %s for %s", (value, field) => {
  const part = createSubject().draft.parts[0];
  Object.assign(part, { [field as string]: value });
  expect(() => validateParts([part])).toThrow("invalidPart");
});
it.each([
  [undefined, undefined, 0.66, 0.08, false],
  [0.27, 0.91, 0.27, 0.91, true],
  [0, 0, 0, 0, false],
] as const)(
  "round-trips roughness %s and metalness %s through GLB",
  async (
    roughness,
    metalness,
    expectedRoughness,
    expectedMetalness,
    studio,
  ) => {
    const subject = createSubject();
    Object.assign(subject.draft.parts[0], { roughness, metalness });
    const bytes = await exportModelBytes(confirmDraft(subject).revisions[0]);
    expect(checkEmbeddedGlb(bytes)?.studioEnvironment).toBe(studio);
    const restored = await parseModelGlb(bytes);
    try {
      const mesh = restored.getObjectByProperty("isMesh", true) as Mesh;
      const material = mesh.material as MeshStandardMaterial;
      expect(material.roughness).toBeCloseTo(expectedRoughness);
      expect(material.metalness).toBeCloseTo(expectedMetalness);
    } finally {
      disposeObject(restored);
    }
  },
);
it("keeps manually edited finish factors and color when accepting new geometry", () => {
  const subject = createSubject(),
    words = modelStrings("en");
  let edited: ModelPart = subject.draft.parts[0];
  function Test() {
    const [part, setPart] = useState(edited);
    return (
      <PartInspector
        draft={{ ...subject.draft, parts: [part] }}
        parts={[part]}
        active={part.id}
        words={words}
        setActive={() => {}}
        onParts={([p]) => {
          edited = p;
          setPart(p);
        }}
        onError={() => {}}
      />
    );
  }
  render(<Test />);
  fireEvent.click(screen.getByLabelText(words.details, { selector: "summary" }));
  for (const [name, value] of [
    ["Roughness", 0.18],
    ["Metalness", 0.92],
  ] as const) {
    const input = screen.getByRole("spinbutton", { name });
    fireEvent.change(input, { target: { value: String(value) } });
    fireEvent.blur(input);
  }
  fireEvent.change(screen.getByLabelText(words.material), {
    target: { value: "#a16623" },
  });
  expect(edited.parameterEvidence).toMatchObject({
    color: { kind: "user" },
    roughness: { kind: "user" },
    metalness: { kind: "user" },
  });
  subject.draft.parts = [edited];
  const suggested = {
    ...edited,
    color: "#ff0000",
    roughness: 1,
    metalness: 0,
    parameterEvidence: {},
  };
  const merged = acceptProposedParts(subject, [suggested], false).parts[0];
  expect(merged).toMatchObject({
    color: "#a16623",
    roughness: 0.18,
    metalness: 0.92,
  });
});
