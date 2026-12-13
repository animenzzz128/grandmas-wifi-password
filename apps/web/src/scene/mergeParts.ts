/**
 * Fewer draw calls for phones (12-13, phone review round 0: 218 draw calls). A model built from many small parts
 * (Grandma is ~150 meshes; the TV, the phone and the router 20–35 each) draws each part separately. Parts that move
 * together and share a material can be one mesh: this merges them, per anchor (a node that moves or is looked up on
 * its own, like Grandma's head or an eyelid) and per material, in the anchor's own space, so animation still works.
 */
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, type Material, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** The attributes merged meshes keep (procedural materials need no more; a few label textures need uv). */
function portable(g: BufferGeometry, m: Matrix4): BufferGeometry {
  const out = new BufferGeometry();
  out.setAttribute("position", g.getAttribute("position").clone());
  const n = g.getAttribute("normal");
  if (n) out.setAttribute("normal", n.clone());
  const uv = g.getAttribute("uv");
  if (uv) out.setAttribute("uv", uv.clone());
  if (g.index) out.setIndex(g.index.clone());
  else out.setIndex(new BufferAttribute(Uint32Array.from({ length: g.getAttribute("position").count }, (_, i) => i), 1));
  out.applyMatrix4(m);
  if (!n) out.computeVertexNormals();
  // A mirrored part turns inside out once its matrix is baked in: flip the winding back.
  if (m.determinant() < 0) {
    const idx = out.index!.array as Uint16Array | Uint32Array;
    const flipped = idx.slice();
    for (let i = 0; i < flipped.length; i += 3) [flipped[i + 1], flipped[i + 2]] = [flipped[i + 2]!, flipped[i + 1]!];
    out.setIndex(new BufferAttribute(flipped, 1));
  }
  return out;
}

export interface MergeOptions {
  /** Nodes whose parts stay theirs (they move, or code finds them by name). Meshes go to their nearest anchor. */
  anchors: Iterable<Object3D>;
  /** Meshes to leave alone (transparent, textured per object, painted later…). */
  skip?: (mesh: Mesh, material: Material) => boolean;
}

/** Merges `root`'s meshes per (nearest anchor, material). Returns how many meshes were removed. */
export function mergeParts(root: Object3D, opts: MergeOptions): number {
  const anchors = new Set<Object3D>([root, ...opts.anchors]);
  root.updateMatrixWorld(true);
  const groups = new Map<string, { anchor: Object3D; material: Material; meshes: Mesh[] }>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible || Array.isArray(mesh.material)) return;
    const material = mesh.material as Material;
    if (opts.skip?.(mesh, material)) return;
    if (mesh.children.length || anchors.has(mesh)) return; // something hangs off it, or it moves itself: keep it
    let anchor: Object3D | null = mesh.parent;
    while (anchor && !anchors.has(anchor)) anchor = anchor.parent;
    if (!anchor) return;
    const g = mesh.geometry;
    const key = `${anchor.uuid}|${material.uuid}|${g.getAttribute("uv") ? "uv" : ""}|${g.getAttribute("normal") ? "n" : ""}`;
    const entry = groups.get(key) ?? { anchor, material, meshes: [] };
    entry.meshes.push(mesh);
    groups.set(key, entry);
  });
  let removed = 0;
  for (const { anchor, material, meshes } of groups.values()) {
    if (meshes.length < 2) continue;
    const toAnchor = new Matrix4().copy(anchor.matrixWorld).invert();
    const geo = mergeGeometries(meshes.map((m) => portable(m.geometry, new Matrix4().multiplyMatrices(toAnchor, m.matrixWorld))), false);
    if (!geo) continue;
    const merged = new Mesh(geo, material);
    merged.name = `merged:${material.name || "part"}`;
    merged.castShadow = meshes.some((m) => m.castShadow);
    merged.receiveShadow = meshes.some((m) => m.receiveShadow);
    anchor.add(merged);
    for (const m of meshes) m.removeFromParent();
    removed += meshes.length - 1;
  }
  return removed;
}
