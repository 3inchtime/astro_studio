import { it, expect } from "vitest";
import { simplePartChange, applyPartChange } from "./partChange";
import { createPart } from "./types";
it("applies only an explicitly selected geometric parameter and preserves provenance", () => {
  const p = createPart("box", "雨棚");
  const patched = applyPartChange(
    p,
    simplePartChange("向左移动 0.5 m", p, "mm")!,
  );
  expect(patched.position).toEqual([-500, 0.5, 0]);
  expect(p.position[0]).toBe(0);
  expect(patched.parameterEvidence.position?.kind).toBe("user");
  expect(simplePartChange("宽度增加 20%", p, "relative")).toEqual({
    field: "dimensions",
    axis: 0,
    value: 1.2,
  });
  expect(() => simplePartChange("向左移动 0.5 m", p, "relative")).toThrow();
  expect(() =>
    applyPartChange(p, { field: "id", value: 1 } as never),
  ).toThrow();
});
