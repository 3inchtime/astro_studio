import {
  createPart,
  type ModelPart,
  type Primitive,
  type Shape,
  type Vec3,
} from "./types";
import { operaHouseParts } from "./operaHouse";
import { finishes } from "./surfaceFinish";
import type { ModelStrings } from "./strings";
export function templateParts(type: Primitive, t?: ModelStrings): ModelPart[] {
  function make(
    key: keyof ModelStrings,
    dimensions: Vec3,
    position: Vec3,
    color: string,
    kind: Shape = "box",
  ) {
    return {
      ...createPart(kind, t?.[key] ?? key),
      dimensions,
      position,
      color,
    };
  }
  if(type==="operaHouse")return operaHouseParts();
  if(type==="applePark") return [{...make("applePark",[467000,18000,467000],[0,9000,0],"#567780","courtyard"),opacity:.75,roughness:.17,metalness:.14,courtyard:{plan:"circle",floors:4,wingDepth:55000}}];
  if (type === "louvrePyramid") return [{...make("louvrePyramid",[35000,21000,35000],[0,10500,0],finishes.clearGlass.color,"pyramid"), ...finishes.clearGlass}];
  if (type === "tubeChair") {
    // This template uses millimetres. Y is height, and positive Z faces forward.
    const steel = "#809098";
    const seat = make("seat", [520, 55, 470], [0, 432.5, 0], "#b98d65");
    const back = make("backrest", [490, 250, 40], [0, 690, -186], "#b98d65");
    const armrests = make(
      "armrests",
      [540, 1, 420],
      [0, 645, 0],
      steel,
      "tube",
    );
    armrests.tube = {
      diameter: 24,
      path: [
        [-0.5, 0, 0.5],
        [-0.5, 0, -0.5],
        [0.5, 0, -0.5],
        [0.5, 0, 0.5],
      ],
    };
    // Each side frame runs from the backrest under the seat, then around the
    // sled base to the rear armrest. Repetition keeps the pair symmetric.
    const frame = make(
      "tubeFrame",
      [1, 774, 420],
      [-239, 399, 0],
      steel,
      "tube",
    );
    frame.tube = {
      diameter: 24,
      path: [
        [0, 0.5, -0.5],
        [0, 0, -0.46],
        [0, 0, 0.5],
        [0, -0.5, 0.5],
        [0, -0.5, -0.5],
        [0, (645 - 399) / 774, -0.5],
      ],
    };
    frame.repeat = 2;
    frame.step = [478, 0, 0];
    return [seat, back, armrests, frame];
  }
  if (type === "chair") {
    const wood = "#af8763";
    const seat = make("seat", [0.59, 0.07, 0.52], [0, 0.46, 0], "#d9bf98");
    const back = make(
      "backrest",
      [0.54, 0.32, 0.045],
      [0, 0.72, -0.215],
      "#c4a07c",
    );
    back.rotation[0] = -9;
    const left = make(
      "frontLegs",
      [0.045, 0.435, 0.045],
      [-0.235, 0.2175, 0.2],
      wood,
    );
    left.repeat = 2;
    left.step = [0.47, 0, 0];
    const rear = make(
      "rearLegs",
      [0.045, 0.755, 0.045],
      [-0.235, 0.3775, -0.195],
      wood,
    );
    rear.repeat = 2;
    rear.step = [0.47, 0, 0];
    rear.rotation[0] = -4;
    return [seat, back, left, rear];
  }
  if (type === "building") {
    const main = make("volume", [8, 4.2, 4.8], [0, 2.1, 0], "#d9cdbb");
    const wing = make("wing", [3.4, 2.8, 3.5], [3.5, 1.4, 2.45], "#c6baaa");
    const canopy = make("canopy", [3.9, 0.16, 1.2], [3.5, 2, 4.55], "#aa9a87");
    const windows = make(
      "bays",
      [0.54, 2.8, 0.06],
      [-3.5, 2.2, 2.42],
      "#69777b",
    );
    windows.repeat = 6;
    windows.step = [0.92, 0, 0];
    return [main, wing, canopy, windows];
  }
  if (type === "bottle") {
    const bottle = make(
      "body",
      [0.62, 1, 0.62],
      [0, 0.5, 0],
      "#88a09a",
      "lathe",
    );
    const cap = make(
      "cap",
      [0.27, 0.18, 0.27],
      [0, 1.09, 0],
      "#aa9270",
      "cylinder",
    );
    return [bottle, cap];
  }
  return [createPart("box", t?.box ?? "01")];
}
