import { fireEvent, render, screen } from "@testing-library/react";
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
