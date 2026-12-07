import { Mesh, Vector3, type Camera, type Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRefinementRenderer } from "./refinementRenderer";
import { createPart, createReference, createSubject, type Vec3 } from "./types";

const io = vi.hoisted(() => ({
  setSize: vi.fn(),
  render: vi.fn<(scene: Scene, camera: Camera) => void>(),
  drawImage: vi.fn(),
  fillText: vi.fn(),
  fillRect: vi.fn(),
}));

vi.mock("three", async (actual) => ({
  ...(await actual<typeof import("three")>()),
  WebGLRenderer: class {
    domElement = document.createElement("canvas");
    render = io.render;
    setSize = io.setSize;
    setClearColor() {}
    getContext() {
      return { isContextLost: () => false };
    }
    dispose() {}
    forceContextLoss() {}
  },
  PMREMGenerator: class {
    fromScene() {
      return { dispose() {}, texture: {} };
    }
    dispose() {}
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        drawImage: io.drawImage,
        fillRect: io.fillRect,
        fillText: io.fillText,
      }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(
    function (this: HTMLCanvasElement, type) {
      return `${type}/${this.width}x${this.height}`;
    },
  );
});
afterEach(() => vi.restoreAllMocks());

function setup() {
  const draft = createSubject().draft;
  const wheel = draft.parts[0];
  Object.assign(wheel, {
    id: "wheel",
    repeat: 2,
    step: [2, 0, 0],
    position: [4, 8, 0],
  });
  const body = createPart("box", "chassis");
  Object.assign(body, { id: "body", position: [6, 9.5, 0] });
  draft.parts.push(body);
  const reference = createReference(
    "unassigned",
    { assetId: "r", path: "r.png" },
    512,
    400,
  );
  const renderer = createRefinementRenderer(draft, reference);
  const check = {
    id: "wheel[1]/ground",
    partId: "wheel",
    instance: 1,
    kind: "tire-ground" as const,
    deviation: 0.5,
    tolerance: 0.015,
    point: [6, 7.5, 0] as Vec3,
    target: [6, 7, 0] as Vec3,
  };
  return { draft, renderer, check };
}

it("renders labeled contact rows from two angles, isolating the indicated instances", async () => {
  const { draft, renderer, check } = setup();
  const connector = {
    ...check,
    kind: "attachment" as const,
    id: "body/wheel",
    partId: "body",
    instance: 0,
    targetPartId: "wheel",
    targetInstance: 1,
    point: [6, 9, 0] as Vec3,
    target: [6, 8.5, 0] as Vec3,
  };
  const visible: string[][] = [];
  const cameras: Camera[] = [];
  io.render.mockImplementation((scene, camera) => {
    const parts: string[] = [];
    scene.traverseVisible((object) => {
      if (object instanceof Mesh && object.userData.partId) {
        parts.push(
          object.userData.partId +
            "@" +
            object.getWorldPosition(new Vector3()).toArray(),
        );
      }
    });
    visible.push(parts.sort());
    cameras.push(camera.clone());
  });
  try {
    expect(await renderer.captureContacts(draft, [check, connector])).toBe(
      "image/png/768x440",
    );
    expect(io.drawImage).toHaveBeenCalledTimes(4);
    expect(visible).toEqual([
      ["wheel@6,8,0"],
      ["wheel@6,8,0"],
      ["body@6,9.5,0", "wheel@6,8,0"],
      ["body@6,9.5,0", "wheel@6,8,0"],
    ]);
    expect(io.fillText.mock.calls.map(([s]) => s).join(" ")).toMatch(
      /wheel.*tire-ground.*body.*attachment/,
    );
    expect(cameras[0].position.equals(cameras[1].position)).toBe(false);
    for (const [index, camera] of cameras.entries()) {
      const anchor = index < 2 ? check : connector;
      for (const point of [anchor.point, anchor.target]) {
        const ndc = new Vector3(...point).project(camera);
        expect(
          Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)),
        ).toBeLessThan(1);
      }
    }
    const gap = new Vector3(...connector.point).sub(
      new Vector3(...connector.target),
    );
    expect(cameras[2].getWorldDirection(new Vector3()).dot(gap)).toBeCloseTo(
      0,
      8,
    );
    const candidate = structuredClone(draft);
    candidate.parts[0].position[1] -= 0.5;
    await renderer.captureContacts(candidate, [check, connector]);
    expect(visible[4]).toEqual(["wheel@6,7.5,0"]);
    expect(
      cameras
        .slice(4)
        .map((c) => [c.matrixWorld.elements, c.projectionMatrix.elements]),
    ).toEqual(
      cameras
        .slice(0, 4)
        .map((c) => [c.matrixWorld.elements, c.projectionMatrix.elements]),
    );
    expect(io.setSize).toHaveBeenLastCalledWith(512, 400, false);
  } finally {
    renderer.dispose();
  }
});

it("restores the global capture after a local render failure", async () => {
  const { draft, renderer, check } = setup();
  io.render.mockImplementationOnce(() => {
    throw new Error("capture interrupted");
  });
  try {
    await expect(renderer.captureContacts(draft, [check])).rejects.toThrow(
      "capture interrupted",
    );
    expect(io.setSize).toHaveBeenLastCalledWith(512, 400, false);
    io.render.mockImplementation((scene) => {
      const visible: string[] = [];
      scene.traverseVisible((o) => {
        if (o.userData.partId) visible.push(o.userData.partId);
      });
      expect(visible.sort()).toEqual(["body", "wheel", "wheel"]);
    });
    await renderer.capture(draft);
  } finally {
    renderer.dispose();
  }
});

it("uses the initial photo registration for the full view of each revision", async () => {
  const { draft, renderer } = setup();
  const wheelHeights: number[] = [];
  io.render.mockImplementation((scene) => {
    const wheelGroup = scene.getObjectByName("wheel")!;
    wheelHeights.push(wheelGroup.getWorldPosition(new Vector3()).y);
  });
  try {
    await renderer.capture(draft);
    const moved = structuredClone(draft);
    moved.parts[0].position[1] -= 0.25;
    await renderer.capture(moved);
    expect(wheelHeights).toEqual([0.5, 0.25]);
  } finally {
    renderer.dispose();
  }
});

it("uses the same three cameras to compare text-only candidates", async () => {
  const draft = createSubject().draft;
  const renderer = createRefinementRenderer(draft);
  try {
    expect(await renderer.capture(draft)).toBe("image/png/1152x384");
    const cameras = io.render.mock.calls.map(([,camera])=>camera);
    expect(new Set(cameras.map(camera=>camera.position.toArray().join(","))).size).toBe(3);
    const changed=structuredClone(draft);
    changed.parts[0].dimensions[1] *= 2;
    await renderer.capture(changed);
    expect(io.render.mock.calls.slice(3).every(([,camera],i)=>camera===cameras[i])).toBe(true);
    expect(io.drawImage).toHaveBeenCalledTimes(6);
  } finally { renderer.dispose(); }
});
