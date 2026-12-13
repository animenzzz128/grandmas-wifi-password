import { describe, expect, it } from "vitest";
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { mergeParts } from "../src/scene/mergeParts.ts";

/** A little model: a body with two same-material parts, a moving head with two parts, and a glass part. */
function model() {
  const wool = new MeshStandardMaterial({ name: "knit" });
  const skin = new MeshStandardMaterial({ name: "skin" });
  const glass = new MeshStandardMaterial({ name: "glass", transparent: true });
  const root = new Group();
  const a = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), wool);
  a.position.set(1, 0, 0);
  const b = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), wool);
  b.position.set(-1, 0, 0);
  b.scale.set(-1, 1, 1); // mirrored
  const head = new Group();
  head.name = "Head";
  head.position.set(0, 2, 0);
  const nose = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), skin);
  nose.position.set(0, 0, 0.3);
  const chin = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), skin);
  chin.position.set(0, -0.3, 0.2);
  const lens = new Mesh(new BoxGeometry(0.1, 0.1, 0.01), glass);
  const lens2 = new Mesh(new BoxGeometry(0.1, 0.1, 0.01), glass);
  head.add(nose, chin, lens, lens2);
  root.add(a, b, head);
  return { root, head };
}

const worldBox = (o: Group) => {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o);
};
const meshCount = (o: Group) => {
  let n = 0;
  o.traverse((c) => void ((c as Mesh).isMesh && n++));
  return n;
};

describe("mergeParts (12-13, fewer draw calls on phones)", () => {
  it("merges parts per anchor and material, leaving skipped ones alone", () => {
    const { root, head } = model();
    const before = worldBox(root);
    const removed = mergeParts(root, { anchors: [head], skip: (_, m) => (m as { transparent?: boolean }).transparent === true });
    expect(removed).toBe(2); // 2 knit → 1 on the body, 2 skin → 1 on the head; the 2 lenses stay
    expect(meshCount(root)).toBe(4);
    expect(worldBox(root).min.distanceTo(before.min)).toBeLessThan(1e-6);
    expect(worldBox(root).max.distanceTo(before.max)).toBeLessThan(1e-6);
  });

  it("keeps a moving part's pieces on it, so they still move with it", () => {
    const { root, head } = model();
    mergeParts(root, { anchors: [head] });
    const skin = head.children.find((c) => (c as Mesh).isMesh && ((c as Mesh).material as MeshStandardMaterial).name === "skin")!;
    expect(skin).toBeDefined();
    const before = new Box3().setFromObject(skin).getCenter(new Vector3());
    head.position.y += 1;
    root.updateMatrixWorld(true);
    expect(new Box3().setFromObject(skin).getCenter(new Vector3()).y).toBeCloseTo(before.y + 1, 6);
  });

  it("keeps a mirrored part facing outward (winding flipped back)", () => {
    const { root, head } = model();
    mergeParts(root, { anchors: [head] });
    const knit = root.children.find((c) => (c as Mesh).isMesh && ((c as Mesh).material as MeshStandardMaterial).name === "knit") as Mesh;
    const pos = knit.geometry.getAttribute("position");
    const idx = knit.geometry.index!;
    // every triangle's normal points away from its box's centre (x = ±1)
    for (let t = 0; t < idx.count; t += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, idx.getX(t + k)));
      const n = q!.clone().sub(p!).cross(r!.clone().sub(p!));
      const c = p!.clone().add(q!).add(r!).divideScalar(3);
      const centre = new Vector3(Math.sign(c.x), 0, 0);
      expect(n.dot(c.sub(centre))).toBeGreaterThan(0);
    }
  });
});
