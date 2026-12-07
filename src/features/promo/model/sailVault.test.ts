import { Mesh, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildGeometry, disposeObject } from "./buildScene";
import { templateParts } from "./templates";

it("seats both sides of every vault on the podium, including the projecting Bennelong terrace", () => {
  const parts = templateParts("operaHouse");
  const scene = buildGeometry(parts);
  try {
    const terrace = parts.find(p => p.name === "Podium terrace")!;
    const slab = scene.getObjectByName(terrace.id)!;
    const ray = new Raycaster(), down = new Vector3(0,-1,0), v = new Vector3();
    const shells = parts.filter(p=>p.kind==="sailVault");
    expect(shells).toHaveLength(12);
    for(const p of shells){
      const roof=scene.getObjectByName(p.id)!.getObjectByName("Ceramic shell") as Mesh;
      const attr=roof.geometry.getAttribute("position");
      expect(roof.geometry.getAttribute("color").count).toBe(attr.count);
      const bearings=new Set<string>();
      for(let i=0;i<attr.count;i++){
        v.fromBufferAttribute(attr,i).applyMatrix4(roof.matrixWorld);
        if(Math.abs(v.y-11400)>.01)continue;
        const key=v.x.toFixed(1)+","+v.z.toFixed(1);
        if(bearings.has(key))continue;
        bearings.add(key);
        ray.set(v.clone().addScaledVector(down,-10),down);
        expect(ray.intersectObject(slab)[0]?.distance,p.name).toBeCloseTo(10,1);
      }
      expect(bearings.size).toBeGreaterThanOrEqual(3);
    }
  } finally { disposeObject(scene); }
});
