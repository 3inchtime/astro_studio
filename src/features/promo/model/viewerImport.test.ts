import { BoxGeometry, Box3, Mesh, MeshStandardMaterial, Scene } from "three";
import { describe, expect, it } from "vitest";
import { parseThreeObject } from "./modelLoaders";

function file(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).buffer;
}

describe("self-contained Three.js scene imports", () => {
  it("restores geometry, material, name and transforms from Object3D.toJSON", async () => {
    const scene = new Scene();
    const mesh = new Mesh(new BoxGeometry(1, 2, 3), new MeshStandardMaterial({ color: "#ae5342" }));
    mesh.name = "product";
    mesh.position.set(3, 2, 1);
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    const result = await parseThreeObject(file(scene.toJSON()));
    const product = result.getObjectByName("product") as Mesh<BoxGeometry, MeshStandardMaterial>;
    expect(product.material.color.getHexString()).toBe("ae5342");
    expect(new Box3().setFromObject(product).min.toArray()).toEqual([2.5, 1, -0.5]);
  });

  it("rejects external textures before loading images and reports malformed files", async () => {
    const scene = new Scene().toJSON();
    await expect(parseThreeObject(file({ ...scene, images: [{ uuid: "image", url: "texture.png" }] }))).rejects.toThrow("externalAsset");
    await expect(parseThreeObject(file({ object: {} }))).rejects.toThrow("invalidScene");
  });
});

import { createSubject, validStoredModel } from "./types";
import { attachModel, chooseView, frameModel } from "./viewerDocument";
import { createCameraRecipe } from "./cameraRecipe";

it("restores the exact model revision attached to each saved camera", () => {
  const first = attachModel(undefined, { modelAssetId: "first", path: "/first.glb", name: "first.glb" });
  const camera = createCameraRecipe(new Box3().setFromObject(new Mesh(new BoxGeometry())), 1200, 1500);
  const captured = frameModel(first, first.draft, camera);
  const second = attachModel(captured, { modelAssetId: "second", path: "/second.json", name: "second.json" });
  const recovered = chooseView(second, camera.id);
  expect(validStoredModel(second)).toBe(true);
  expect(recovered.camera).toMatchObject({ width: 1200, height: 1500 });
  expect(recovered.draft.source?.modelAssetId).toBe("first");
  expect(chooseView(second).draft.source?.modelAssetId).toBe("second");
});

it("can capture an unconfirmed legacy draft without losing geometry or existing revisions", () => {
  const subject = createSubject();
  const camera = createCameraRecipe(new Box3().setFromObject(new Mesh(new BoxGeometry())), 1024, 1024);
  const captured = frameModel(subject, subject.draft, camera);
  expect(validStoredModel(captured)).toBe(true);
  expect(chooseView(captured, camera.id).draft).toEqual(subject.draft);
});

import { LANGUAGE_CODES } from "../../../lib/languages";
import { modelStrings } from "./strings";

it.each(LANGUAGE_CODES)("supplies model browsing, capture and failure messages in %s", language => {
  const words = modelStrings(language);
  expect(words.fileRequirements).toMatch(/256 Mi[Bo]/);
  expect(words.modelTooLarge).toMatch(/256 Mi[Bo]/);
  for (const key of ["uploadModel", "fixFrame", "updateFrame", "recallFrame", "browseHelp",
    "invalidScene", "invalidGlb", "modelTooLarge", "modelTransferError", "externalAsset", "missingModel", "webgl"] as const)
    expect(words[key]?.trim(), key).toBeTruthy();
});
