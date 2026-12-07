import { describe, expect, it } from "vitest";
import { createCanvasDocumentContent } from "../../lib/canvas/document";
import { placeFrameInputs } from "./nodeFrame";

const input = (id: string, path: string) => ({ id, path, width: 300, height: 200 });

describe("canvas node inputs", () => {
  it("places all sources inside the current frame in their connected order", () => {
    const doc = createCanvasDocumentContent();
    doc.frame = { x: -40, y: 10, width: 320, height: 100, aspect: "custom" };
    const next = placeFrameInputs(doc, doc.layers[0].id, "canvas-node", [input("b", "b.png"), input("a", "a.png")]);
    const [first, last] = next.layers[0].objects;
    if (first.type !== "image" || last.type !== "image") throw Error("expected images");
    expect(first.image_path).toBe("b.png");
    expect(last.image_path).toBe("a.png");
    expect(first.x).toBe(-40);
    expect(last.x).toBeGreaterThan(first.x);
    expect(last.x + last.width).toBeLessThanOrEqual(280);
    expect(last.y + last.height).toBeLessThanOrEqual(110);
  });

  it("updates a previously placed source without duplicating or moving a user's layer object", () => {
    const doc = createCanvasDocumentContent();
    const id = doc.layers[0].id;
    const next = placeFrameInputs(doc, id, "n", [input("a", "first.png")]);
    const object = next.layers[0].objects[0];
    if (object.type !== "image") throw Error("expected image");
    object.x = 399;
    object.rotation = 30;
    const revised = placeFrameInputs(next, id, "n", [input("a", "second.png")]);
    expect(revised.layers[0].objects).toEqual([{ ...object, image_path: "second.png" }]);
    expect(placeFrameInputs(revised, id, "n", [input("a", "second.png")])).toBe(revised);
  });
});
