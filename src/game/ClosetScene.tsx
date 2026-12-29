import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { eliseModel, closetSceneModel } from "./assets";
import { ROOM_SCALE } from "./sim/collision";
import { CLOSET_CLIP_SECONDS, type Closet } from "./sim/closet";

useGLTF.preload(closetSceneModel.url);

// Over her shoulder from the middle of the bedroom, the whole closet in view.
const CAMERA_AT = new THREE.Vector3(0.45, 1.6, 0.95).multiplyScalar(ROOM_SCALE);
const CAMERA_LOOK = new THREE.Vector3(1.6, 1.05, -1.6).multiplyScalar(ROOM_SCALE);
const CAMERA_FOV = 42;
const FRAMED_ASPECT = 4 / 3;

/** Frame the shot. A narrow screen sees more floor and ceiling, never less of the closet's sides. */
export function frameClosetScene(camera: THREE.PerspectiveCamera): void {
  camera.position.copy(CAMERA_AT);
  camera.lookAt(CAMERA_LOOK);
  const half = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(half * Math.max(1, FRAMED_ASPECT / camera.aspect)));
  if (Math.abs(camera.fov - fov) > 1e-4) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

/** The clips of Elise opening and closing the closet: their own Elise and closet, in the bedroom's coordinates. */
export function ClosetScene({
  closet,
  warmUp,
  onLoaded,
}: {
  closet: Closet;
  /** Drawn while the game loads, so its first showing does not stall. */
  warmUp: boolean;
  onLoaded: () => void;
}) {
  const { scene, animations } = useGLTF(closetSceneModel.url);
  const elise = useGLTF(eliseModel.url);
  const group = useRef<THREE.Group>(null);

  // One mixer per clip: only the one being shown is ever advanced.
  const mixers = useMemo(() => {
    const make = (re: RegExp) => {
      const m = new THREE.AnimationMixer(scene);
      const clip = animations.find((c) => re.test(c.name));
      if (clip) {
        const action = m.clipAction(clip);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
      }
      return m;
    };
    const open = make(/open/i);
    const close = make(/close/i);
    open.setTime(0);
    return { open, close };
  }, [scene, animations]);

  useLayoutEffect(() => {
    // It is the same character mesh, so it wears the playable model's textures instead of a second copy.
    let skin: THREE.Material | THREE.Material[] | null = null;
    elise.scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin ??= (o as THREE.SkinnedMesh).material;
    });
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.receiveShadow = true;
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        mesh.frustumCulled = false; // skinned bounds do not follow the animation
        mesh.castShadow = true;
        if (o.name === "Elise") {
          if (skin) mesh.material = skin;
          mesh.receiveShadow = false; // like the playable model
        }
      }
    });
    onLoaded();
  }, [scene, elise, onLoaded]);

  useFrame(() => {
    const showing = closet.phase !== "closed";
    if (group.current) group.current.visible = warmUp || showing;
    if (!showing) return;
    // Just short of the end: the last frame holds while she chooses.
    const t = Math.min(closet.t, CLOSET_CLIP_SECONDS - 0.01);
    // The doors stay shut while the screen goes black.
    if (closet.phase === "fading") mixers.close.setTime(CLOSET_CLIP_SECONDS - 0.01);
    else if (closet.phase === "closing") mixers.close.setTime(t);
    else mixers.open.setTime(closet.phase === "open" ? CLOSET_CLIP_SECONDS - 0.01 : t);
  });

  return (
    <group ref={group} scale={ROOM_SCALE}>
      <primitive object={scene} />
    </group>
  );
}
