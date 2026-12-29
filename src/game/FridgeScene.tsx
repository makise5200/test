import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { eliseModel, fridgeSceneModel } from "./assets";
import { ROOM_SCALE } from "./sim/collision";
import type { Story } from "./sim/story";

useGLTF.preload(fridgeSceneModel.url);

// The camera of the user's reference picture, solved from the room's corners and furniture in it.
const CAMERA_AT = new THREE.Vector3(0.808, 1.706, 4.03).multiplyScalar(ROOM_SCALE);
const CAMERA_LOOK = new THREE.Vector3(-0.103, 1.456, -0.88).multiplyScalar(ROOM_SCALE);
const CAMERA_FOV = 35;
const PICTURE_ASPECT = 808 / 502;

/** Frame the shot. A screen narrower than the picture sees more floor and ceiling, never less of the sides. */
export function frameFridgeScene(camera: THREE.PerspectiveCamera): void {
  camera.position.copy(CAMERA_AT);
  camera.lookAt(CAMERA_LOOK);
  const half = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(half * Math.max(1, PICTURE_ASPECT / camera.aspect)));
  if (Math.abs(camera.fov - fov) > 1e-4) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

/** The clip "Elise opens the fridge": its own Elise and open fridge, in the living room's coordinates. */
export function FridgeScene({
  story,
  warmUp,
  onLoaded,
}: {
  story: Story;
  /** Drawn while the game loads, so its first showing does not stall. */
  warmUp: boolean;
  onLoaded: () => void;
}) {
  const { scene, animations } = useGLTF(fridgeSceneModel.url);
  const elise = useGLTF(eliseModel.url);
  const group = useRef<THREE.Group>(null);

  const mixer = useMemo(() => {
    const m = new THREE.AnimationMixer(scene);
    const clip = animations[0];
    if (clip) {
      const action = m.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
    }
    m.setTime(0);
    return m;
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
        if (skin) mesh.material = skin;
        mesh.castShadow = true;
        mesh.receiveShadow = false; // like the playable model
        mesh.frustumCulled = false;
      }
    });
    onLoaded();
  }, [scene, elise, onLoaded]);

  useFrame(() => {
    const t = story.fridgeScene;
    if (group.current) group.current.visible = warmUp || t !== null;
    if (t !== null) mixer.setTime(t);
  });

  return (
    <group ref={group} scale={ROOM_SCALE}>
      <primitive object={scene} />
    </group>
  );
}
