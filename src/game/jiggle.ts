import * as THREE from "three";
import { createSpring, stepSpring, type Spring } from "./sim/jiggle";

// Where the soft regions are, in the model's rest pose as drawn
// (1 unit tall, feet at y = 0, facing +X, arms along Z). The stored vertex
// positions are compressed and must not be used directly: the real positions
// only exist after skinning, so regions are matched against skinned positions.
const REGIONS: { center: [number, number, number] }[] = [
  { center: [0.066, 0.728, 0.04] },
  { center: [0.066, 0.728, -0.04] },
];
const REGION_RADIUS = 0.062;
const REGION_CORE = 0.3; // inside this share of the radius the mesh follows fully
const FRONT_START = 0.02; // nothing behind this depth moves: the ribcage stays put
const FRONT_FULL = 0.05;
const ANCHOR_BONE = /Spine2$/;

export interface JiggleBone {
  bone: THREE.Bone;
  parent: THREE.Object3D;
  rest: THREE.Vector3;
  spring: Spring;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The rig has no bones for soft tissue, so add one per region under the upper
 * spine and hand each a soft share of the nearby skin. At rest the new bones
 * move exactly with the spine, so the animation is unchanged.
 */
export function addJiggleBones(model: THREE.Object3D): JiggleBone[] {
  let mesh: THREE.SkinnedMesh | null = null;
  model.traverse((o) => {
    if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
  });
  const skinned = mesh as THREE.SkinnedMesh | null;
  if (!skinned) return [];
  const old = skinned.skeleton;
  const parentIndex = old.bones.findIndex((b) => ANCHOR_BONE.test(b.name));
  const parent = old.bones[parentIndex];
  const parentInverse = old.boneInverses[parentIndex];
  if (!parent || !parentInverse) return [];

  // Rest pose of every bone in model space, and the matrix that takes a stored
  // vertex to its rest position through that bone.
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const restWorld = old.bones.map((b) => new THREE.Matrix4().multiplyMatrices(toModel, b.matrixWorld));
  const skinMatrix = restWorld.map((m, i) =>
    new THREE.Matrix4().multiplyMatrices(m, old.boneInverses[i] ?? new THREE.Matrix4()),
  );
  const parentRest = restWorld[parentIndex];
  if (!parentRest) return [];
  const parentRestInverse = parentRest.clone().invert();

  const bones = [...old.bones];
  const inverses = old.boneInverses.map((m) => m.clone());
  const firstNew = bones.length;
  const out: JiggleBone[] = [];
  const bind = new THREE.Matrix4();
  for (const [i, region] of REGIONS.entries()) {
    const bone = new THREE.Bone();
    bone.name = `jiggle_${i}`;
    bind.makeTranslation(...region.center);
    // Sits at the region's centre as a child of the spine. Its inverse bind matrix
    // is chosen so that, left at rest, it skins exactly like the spine bone does.
    const local = new THREE.Matrix4().multiplyMatrices(parentRestInverse, bind);
    local.decompose(bone.position, bone.quaternion, bone.scale);
    parent.add(bone);
    bones.push(bone);
    inverses.push(new THREE.Matrix4().multiplyMatrices(local.clone().invert(), parentInverse));
    out.push({ bone, parent, rest: bone.position.clone(), spring: createSpring() });
  }

  // The geometry is shared with the cached model: edit copies of the skin data.
  const geometry = skinned.geometry.clone();
  const pos = geometry.getAttribute("position");
  const oldIndex = geometry.getAttribute("skinIndex");
  const oldWeight = geometry.getAttribute("skinWeight");
  const count = pos.count;
  const index = new Uint16Array(count * 4);
  const weight = new Float32Array(count * 4);
  const p = new THREE.Vector3();
  const raw = new THREE.Vector3();
  const part = new THREE.Vector3();
  const w = [0, 0, 0, 0];
  const j = [0, 0, 0, 0];
  for (let v = 0; v < count; v++) {
    for (let k = 0; k < 4; k++) {
      j[k] = oldIndex.getComponent(v, k);
      w[k] = oldWeight.getComponent(v, k);
    }
    raw.fromBufferAttribute(pos, v).applyMatrix4(skinned.bindMatrix);
    p.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const m = skinMatrix[j[k] ?? 0];
      const wk = w[k] ?? 0;
      if (m && wk > 0) p.addScaledVector(part.copy(raw).applyMatrix4(m), wk);
    }
    let share = 0;
    let which = 0;
    for (const [i, region] of REGIONS.entries()) {
      const d = Math.hypot(p.x - region.center[0], p.y - region.center[1], p.z - region.center[2]);
      const s = (1 - smooth(REGION_RADIUS * REGION_CORE, REGION_RADIUS, d)) * smooth(FRONT_START, FRONT_FULL, p.x);
      if (s > share) {
        share = s;
        which = i;
      }
    }
    if (share > 0.001) {
      // Give the weakest of the four influences to the new bone.
      let weakest = 0;
      for (let k = 1; k < 4; k++) if ((w[k] ?? 0) < (w[weakest] ?? 0)) weakest = k;
      w[weakest] = 0;
      const rest = (w[0] ?? 0) + (w[1] ?? 0) + (w[2] ?? 0) + (w[3] ?? 0) || 1;
      for (let k = 0; k < 4; k++) w[k] = ((w[k] ?? 0) / rest) * (1 - share);
      w[weakest] = share;
      j[weakest] = firstNew + which;
    }
    for (let k = 0; k < 4; k++) {
      index[v * 4 + k] = j[k] ?? 0;
      weight[v * 4 + k] = w[k] ?? 0;
    }
  }
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
  skinned.geometry = geometry;
  skinned.bind(new THREE.Skeleton(bones, inverses), skinned.bindMatrix);
  return out;
}

const ANCHOR = new THREE.Vector3();
const OFFSET = new THREE.Vector3();
const INVERSE = new THREE.Matrix4();
const INVERSE3 = new THREE.Matrix3();

/** Call after the animation and the character's transform are set for this frame. */
export function stepJiggle(bones: JiggleBone[], root: THREE.Object3D, dt: number): void {
  if (bones.length === 0) return;
  for (const b of bones) b.bone.position.copy(b.rest);
  root.updateMatrixWorld(true);
  for (const b of bones) {
    ANCHOR.copy(b.rest).applyMatrix4(b.parent.matrixWorld);
    stepSpring(b.spring, ANCHOR.x, ANCHOR.y, ANCHOR.z, dt);
    INVERSE3.setFromMatrix4(INVERSE.copy(b.parent.matrixWorld).invert());
    OFFSET.set(b.spring.ox, b.spring.oy, b.spring.oz).applyMatrix3(INVERSE3);
    b.bone.position.copy(b.rest).add(OFFSET);
  }
}
