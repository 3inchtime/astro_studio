import { describe, expect, it } from "vitest";
import { createPart, createSubject, type ModelDraft, type Vec3 } from "./types";
import { createContactInspector } from "./vehicleContacts";

function part(id: string, position: Vec3, dimensions: Vec3) {
  return { ...createPart("box", id), id, position, dimensions };
}
function car(): ModelDraft {
  const shell = part("body_shell", [0, 2, 0], [2, 2, 5]);
  const tires = part("rear_tire", [2, 0.5, 0], [1, 1, 1]);
  return {
    ...createSubject().draft,
    parts: [shell, { ...tires, repeat: 2, step: [-4, 0, 0] }],
  };
}

describe("vehicle contact inspection", () => {
  it("identifies split wheel arch trim penetrating the original tire plane on the grounded yellow car", () => {
    const draft = car();
    draft.parts.push(
      part("wheel_arch_front_right", [1.035, 0.34, 1.46], [0.028, 0.82, 0.82]),
    );
    const inspect = createContactInspector(draft);
    const initial = inspect(draft);
    expect(initial.filter((c) => c.kind === "tire-ground")).toHaveLength(2);
    const arch = initial.find((c) => c.partId === "wheel_arch_front_right")!;
    expect(arch.kind).toBe("ground-clearance");
    expect(arch.deviation).toBeCloseTo(-0.07);
    const lifted = structuredClone(draft);
    lifted.parts[2].position = arch.suggestedPosition!;
    lifted.parts[1].position[1] += 0.2;
    const next = inspect(lifted);
    expect(next.find((c) => c.id === arch.id)?.deviation).toBeCloseTo(0);
    expect(
      next.filter((c) => c.kind === "tire-ground").map((c) => c.deviation),
    ).toEqual([expect.closeTo(0.2), expect.closeTo(0.2)]);
    const newDefect = structuredClone(draft);
    newDefect.parts[0].position[1] = 0;
    expect(
      inspect(newDefect).find((c) => c.partId === "body_shell")?.deviation,
    ).toBeCloseTo(-1);
    expect(initial.find((c) => c.kind === "tire-ground")!.target[1]).toBe(0);
  });
  it("uses scaled Z-up geometry and inverse parent transforms for a local repair", () => {
    const draft = car();
    draft.upAxis = "Z";
    draft.scale = 1000;
    draft.unit = "mm";
    draft.heading = 37;
    draft.parts[0].position = [0, 0, 0.5];
    draft.parts[0].rotation = [90, 0, 0];
    draft.parts[1].position = [2, 0, 0.5];
    draft.parts.push({
      ...part("trim", [0, -0.3, 0], [1, 1, 1]),
      parentId: "body_shell",
    });
    const inspect = createContactInspector(draft);
    const check = inspect(draft).find((c) => c.partId === "trim")!;
    expect(check.deviation).toBeCloseTo(-300);
    expect(check.suggestedPosition![1]).toBeCloseTo(0);
    const fixed = structuredClone(draft);
    fixed.parts[2].position = check.suggestedPosition!;
    expect(
      inspect(fixed).find((c) => c.id === check.id)?.deviation,
    ).toBeCloseTo(0);
  });
  it("finds real triangle gaps inside overlapping bounds, follows mirror mounting chains and treats intersections as contact", () => {
    const draft = car();
    const shell = draft.parts[0];
    shell.kind = "extrude";
    shell.profile = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    draft.parts.push(
      part("left_mirror_stalk", [0.8, 2.8, 0], [0.2, 0.2, 0.2]),
      part("left_mirror_housing", [0.8, 2.95, 0], [0.2, 0.2, 0.2]),
      part("front_splitter", [0, 2, 0], [4, 0.05, 0.05]),
    );
    const checks = createContactInspector(draft)(draft);
    const stalk = checks.find((c) => c.partId === "left_mirror_stalk")!;
    expect(stalk.targetPartId).toBe("body_shell");
    expect(stalk.deviation).toBeCloseTo(1.4 / Math.sqrt(2));
    const housing = checks.find((c) => c.partId === "left_mirror_housing")!;
    expect(housing.targetPartId).toBe("left_mirror_stalk");
    expect(housing.deviation).toBeCloseTo(0);
    expect(
      checks.find((c) => c.partId === "front_splitter")?.deviation,
    ).toBeCloseTo(0);
  });
  it("skips imported and unrelated subjects, and excludes trim and spare tires as floor supports", () => {
    const draft = car();
    draft.parts[1].name = draft.parts[1].id = "spare_tire";
    draft.parts.push(
      part("wheel_arch", [0, 0, 0], [1, 1, 1]),
      part("steering_wheel", [0, 1, 0], [1, 1, 1]),
    );
    expect(createContactInspector(draft)(draft)).toEqual([]);
    const chair = car();
    chair.parts[0].name = chair.parts[0].id = "office_chair";
    expect(createContactInspector(chair)(chair)).toEqual([]);
    const imported = {
      ...car(),
      source: { modelAssetId: "abc", path: "f.glb", name: "Car" },
    };
    expect(createContactInspector(imported)(imported)).toEqual([]);
  });
  it("uses the supported tire cluster when half of the wheels float", () => {
    const draft = car();
    draft.parts.push({
      ...part("front_tire", [2, 0.8, 2], [1, 1, 1]),
      repeat: 2,
      step: [-4, 0, 0],
    });
    const checks = createContactInspector(draft)(draft);
    expect(
      checks
        .filter((c) => c.partId === "rear_tire")
        .every((c) => c.target[1] === 0),
    ).toBe(true);
    expect(
      checks.filter((c) => c.partId === "front_tire").map((c) => c.deviation),
    ).toEqual([expect.closeTo(0.3), expect.closeTo(0.3)]);
  });
  it("preserves established mirror links when seating a floating mount", () => {
    const draft = car();
    draft.parts.push(
      part("mirror_stalk", [1.5, 2, 0], [0.2, 0.2, 0.2]),
      part("mirror_housing", [1.65, 2, 0], [0.2, 0.2, 0.2]),
      {
        ...part("mirror_glass", [0.09, 0, 0], [0.04, 0.1, 0.1]),
        parentId: "mirror_housing",
      },
    );
    const inspect = createContactInspector(draft);
    const stalk = inspect(draft).find((c) => c.partId === "mirror_stalk")!;
    expect(stalk.relatedPositions?.map((p) => p.partId)).toEqual([
      "mirror_housing",
    ]);
    const fixed = structuredClone(draft);
    fixed.parts[2].position = stalk.suggestedPosition!;
    fixed.parts[3].position = stalk.relatedPositions![0].position;
    expect(
      inspect(fixed)
        .filter((c) => c.kind === "attachment")
        .map((c) => c.deviation),
    ).toEqual([expect.closeTo(0), expect.closeTo(0), expect.closeTo(0)]);
  });
  it("accepts a splitter joined through a bumper only when the bumper also reaches the shell", () => {
    const draft = car();
    draft.parts.push(
      part("front_lower_fascia", [0, 1.5, 2.55], [1, 0.5, 0.2]),
      part("front_splitter", [0, 1.5, 2.7], [1, 0.1, 0.2]),
    );
    const inspect = createContactInspector(draft);
    const supported = inspect(draft).find(
      (c) => c.partId === "front_splitter",
    )!;
    expect(supported.targetPartId).toBe("front_lower_fascia");
    expect(supported.deviation).toBe(0);
    const shifted = structuredClone(draft);
    shifted.parts[2].position[2] += 1;
    shifted.parts[3].position[2] += 1;
    expect(
      inspect(shifted).find((c) => c.id === supported.id)!.deviation,
    ).toBeCloseTo(1.1);
  });
  it("allows a mirror to mount on a door connected to the body", () => {
    const draft = car();
    draft.parts.push(
      part("left_door_panel", [1.05, 2, 0], [0.2, 1, 1]),
      part("left_mirror_mount", [1.2, 2, 0], [0.2, 0.1, 0.1]),
    );
    const inspect = createContactInspector(draft);
    const mount = inspect(draft).find((c) => c.partId === "left_mirror_mount")!;
    expect(mount.targetPartId).toBe("left_door_panel");
    expect(mount.deviation).toBe(0);
    const floating = structuredClone(draft);
    floating.parts[2].position[0] += 1;
    floating.parts[3].position[0] += 1;
    expect(
      inspect(floating).find((c) => c.id === mount.id)?.deviation,
    ).toBeCloseTo(1.1);
  });
});

it("measures explicitly declared joints between arbitrary named parts without a category rule", () => {
  const a = part("a", [0,0,0], [1,1,1]);
  const b = {...part("b", [2,0,0], [1,1,1]), connectsTo:["a"]};
  const draft = {...createSubject().draft, parts:[a,b]};
  const inspect = createContactInspector(draft);
  const [initial] = inspect(draft);
  expect(initial).toMatchObject({partId:"b",targetPartId:"a",kind:"attachment",deviation:1});
  const fixed = {...draft,parts:[a,{...b,position:[1,0,0] as Vec3}]};
  expect(inspect(fixed)[0]).toMatchObject({id:initial.id,tolerance:initial.tolerance,deviation:0});
});
