import { expect, it } from "vitest";
import { Box3, Mesh } from "three";
import { evaluateThreeProgram } from "./threeProgramVm";
import { readProgramMeshes } from "./threeProgramMeshes";
import { compileThreeProgram } from "./threeProgram";

it("executes a factory in the guest and imports named, transformed meshes", async () => {
  const data = await evaluateThreeProgram(`
    const group = new THREE.Group();
    group.position.x = 4;
    for (let i = 0; i < 2; i++) {
      const part = new THREE.Mesh(new THREE.BoxGeometry(2,2,2),
        new THREE.MeshStandardMaterial({ color: 0xff0000, metalness: 0.6 }));
      part.name = "segment-" + i;
      part.position.y = i * 2;
      group.add(part);
    }
    return group;`);
  const group = readProgramMeshes(data);
  expect(group.children.map(p => p.name)).toEqual(["segment-0", "segment-1"]);
  expect((group.children[0] as Mesh).material).toMatchObject({metalness: 0.6});
  const box = new Box3().setFromObject(group);
  expect(box.min.toArray()).toEqual([3, -1, -1]);
  expect(box.max.toArray()).toEqual([5, 3, 1]);
});

it("provides no browser, native bridge, or network globals", async () => {
  await expect(evaluateThreeProgram(`
    if ([typeof fetch, typeof window, typeof document, typeof process,
        typeof __TAURI_INTERNALS__, typeof XMLHttpRequest].some(x => x !== "undefined")) throw Error("host exposed");
    throw Error("guest only");`)).rejects.toThrow("guest only");
});

it("interrupts an unbounded guest loop", async () => {
  await expect(evaluateThreeProgram("while (true) {}", 500)).rejects.toThrow(/time|interrupt/i);
});

it("honors an already aborted compile", async () => {
  await expect(compileThreeProgram("", AbortSignal.abort())).rejects.toMatchObject({name: "AbortError"});
});

it("replays procedural randomness identically when a revision reopens", async () => {
  const code = `
    const mesh = new THREE.Mesh(new THREE.BoxGeometry());
    mesh.position.set(Math.random(), Math.random(), Math.random());
    return new THREE.Group().add(mesh);`;
  expect(await evaluateThreeProgram(code)).toEqual(await evaluateThreeProgram(code));
});

it("checks geometry limits after serialization", async () => {
  const data = await evaluateThreeProgram(`
    const mesh = new THREE.Mesh(new THREE.BoxGeometry());
    mesh.geometry.getAttribute("position").setX(0, NaN);
    return new THREE.Group().add(mesh);`);
  expect(() => readProgramMeshes(data)).toThrow(/numeric attribute/);
});
