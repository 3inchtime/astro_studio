import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PartInspector from "./PartInspector";
import { modelStrings } from "./strings";
import { createPart, createSubject } from "./types";

it("edits a tube's normalized path separately from its diameter and rejects a malformed point", () => {
  const rail = createPart("tube", "Armrests");
  const draft = {
    ...createSubject().draft,
    parts: [rail],
    unit: "mm" as const,
  };
  const words = {
    ...modelStrings("en"),
    diameter: "Tube diameter",
    tubePath: "Tube path",
  };
  const onParts = vi.fn(),
    onError = vi.fn();
  render(
    <PartInspector
      draft={draft}
      parts={[rail]}
      active={rail.id}
      setActive={() => {}}
      words={words}
      onParts={onParts}
      onError={onError}
    />,
  );
  const diameter = screen.getByLabelText(/Tube diameter/);
  fireEvent.change(diameter, { target: { value: "32" } });
  fireEvent.blur(diameter);
  expect(onParts).toHaveBeenLastCalledWith([
    expect.objectContaining({
      tube: { ...rail.tube, diameter: 32 },
      parameterEvidence: { diameter: { kind: "user" } },
    }),
  ]);
  const path = screen.getByLabelText("Tube path");
  fireEvent.change(path, { target: { value: "0,0,0\n0.5,0,0" } });
  fireEvent.blur(path);
  expect(onParts).toHaveBeenLastCalledWith([
    expect.objectContaining({
      tube: {
        diameter: rail.tube!.diameter,
        path: [
          [0, 0, 0],
          [0.5, 0, 0],
        ],
      },
      parameterEvidence: { tubePath: { kind: "user" } },
    }),
  ]);
  fireEvent.change(path, { target: { value: "0,,0\n0.5,0,0" } });
  fireEvent.blur(path);
  expect(onParts).toHaveBeenCalledTimes(2);
  expect(onError).toHaveBeenCalledWith("invalidPart");
});

it("edits and locks through-holes on a profiled panel", () => {
  const panel = createPart("extrude", "Back panel");
  const onParts = vi.fn(),
    onError = vi.fn();
  render(
    <PartInspector
      draft={{ ...createSubject().draft, parts: [panel] }}
      parts={[panel]}
      active={panel.id}
      setActive={() => {}}
      words={modelStrings("en")}
      onParts={onParts}
      onError={onError}
    />,
  );
  const field = screen.getByLabelText(/Through-holes/i);
  fireEvent.change(field, { target: { value: "0.4,0.4,0.05,0.07" } });
  fireEvent.blur(field);
  expect(onParts).toHaveBeenLastCalledWith([
    expect.objectContaining({
      holes: [[0.4, 0.4, 0.05, 0.07]],
      parameterEvidence: { holes: { kind: "user" } },
    }),
  ]);
  fireEvent.change(field, { target: { value: "0.4,,0.05,0.07" } });
  fireEvent.blur(field);
  expect(onError).toHaveBeenCalledWith("invalidPart");
});

it("adds an interpolated loft section while preserving the IDs and locks its geometry", () => {
  const part = createPart("loft", "Bottle grip");
  const onParts = vi.fn();
  render(
    <PartInspector
      draft={{ ...createSubject().draft, parts: [part] }}
      parts={[part]}
      active={part.id}
      setActive={() => {}}
      words={modelStrings("en")}
      onParts={onParts}
      onError={vi.fn()}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Add section", hidden: true }),
  );
  const updated = onParts.mock.calls[0][0][0];
  expect(updated.loft.sections.map((s: { id: string }) => s.id)).toEqual([
    part.loft!.sections[0].id,
    expect.any(String),
    part.loft!.sections[1].id,
  ]);
  expect(updated.loft.sections[1].z).toBe(0);
  expect(updated.parameterEvidence.loft.kind).toBe("user");
});

it("restores the editable contour value after rejecting a collapsed edge", () => {
  const part = createPart("loft", "Shade"),
    onError = vi.fn(),
    onParts = vi.fn();
  render(
    <PartInspector
      draft={{ ...createSubject().draft, parts: [part] }}
      parts={[part]}
      active={part.id}
      setActive={() => {}}
      words={modelStrings("en")}
      onParts={onParts}
      onError={onError}
    />,
  );
  const editor = screen.getByRole("group", { name: "Loft", hidden: true });
  const x = within(editor).getByLabelText("X");
  fireEvent.change(x, { target: { value: "0.5" } });
  fireEvent.blur(x);
  expect(onError).toHaveBeenCalledWith("invalidPart");
  expect(onParts).not.toHaveBeenCalled();
  expect(x).toHaveValue(-0.5);
});
