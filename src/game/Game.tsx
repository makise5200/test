import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { eliseModel, eliseCasualModel, eliseSwimsuitModel, bedroomModel, livingRoomModel, washroomModel, storeModel, cashierModel, outfitPajamas, outfitSwimsuit, outfitCasual } from "./assets";
import { addJiggleBones, stepJiggle } from "./jiggle";
import { FridgeScene, frameFridgeScene } from "./FridgeScene";
import { ClosetScene, frameClosetScene } from "./ClosetScene";
import {
  CLOSET,
  OUTFITS,
  type Closet,
  type OutfitId,
  canOpenCloset,
  chooseOutfit,
  closeCloset,
  createCloset,
  openCloset,
  stepCloset,
} from "./sim/closet";
import { ROOM_SCALE, type RoomId } from "./sim/collision";
import { DOOR_HOLD_SECONDS, canUseDoor, createDoorHold, doorAt, goThroughDoor, stepDoorHold, type DoorHold } from "./sim/door";
import { SPAWN, createPlayer, stepPlayer, type PlayerState } from "./sim/player";
import {
  CASHIER,
  FRIDGE,
  RAMEN,
  type DialogueLine,
  advanceDialogue,
  arriveIn,
  canChangeClothes,
  canCheckFridge,
  canGetFood,
  canPay,
  changeClothes,
  checkFridge,
  createStory,
  currentLine,
  getFood,
  payCashier,
  refuseCloset,
  refuseGoingOut,
  stepFridgeScene,
  type Story,
} from "./sim/story";

// Feel and framing
/** How a character model sits in its file, so every outfit stands 1.65 m tall on the floor, facing +Z. */
interface CharacterLook {
  url: string;
  scale: number;
  /** Raises the model so its feet are at y = 0. */
  lift: number;
  /** Turn that makes the model face +Z. */
  facing: number;
}
// 1 unit tall with feet at y = 0, facing +X.
const DEFAULT_LOOK: CharacterLook = { url: eliseModel.url, scale: 1.65, lift: 0, facing: -Math.PI / 2 };
// Every outfit is its own model; all three sit in their files the same way.
const OUTFIT_LOOKS: Record<OutfitId, CharacterLook> = {
  pajamas: DEFAULT_LOOK,
  casual: { ...DEFAULT_LOOK, url: eliseCasualModel.url },
  swimsuit: { ...DEFAULT_LOOK, url: eliseSwimsuitModel.url },
};
// The cashier's file is like hers: 1 unit tall, feet at y = 0, facing +X. He is turned to face -X, over the counter.
const CASHIER_HEIGHT = 1.75;
const CASHIER_FACING = Math.PI;
const MARK_COLOR = "#8fd8ff"; // the light blue floor mark at the ramen shelf
const WALK_AS_RUN_RATE = 1.8; // a model without a running clip plays its walk this much faster
const CAM_FOV = 58;
const CAM_DISTANCE = 2.9;
const CAM_MIN_DISTANCE = 1.2;
const CAM_MAX_DISTANCE = 5;
const ZOOM_SENSITIVITY = 0.0015;
const CAM_LOOK_HEIGHT = 1.1;
const CAM_FOLLOW = 8;
const LOOK_SENSITIVITY = 0.005;
const FADE = 0.25;
const TYPE_MS = 32; // one more letter of dialogue this often
const DOOR_DARK_MS = 140; // the screen is fully dark by now: swap the room behind it
const DOOR_FADE_MS = 220; // then it clears again
const CHANGE_DARK_MS = 200; // after the closet the screen stays black this long before it clears
const OUTFIT_PICTURES: Record<OutfitId, string> = {
  pajamas: outfitPajamas.url,
  swimsuit: outfitSwimsuit.url,
  casual: outfitCasual.url,
};
const ROOM_MODELS: Record<RoomId, string> = {
  bedroom: bedroomModel.url,
  living: livingRoomModel.url,
  washroom: washroomModel.url,
  store: storeModel.url,
};
// How far below 0 a room is drawn, so that its floor sits at y = 0.
const ROOM_DROP: Record<RoomId, number> = { bedroom: 0, living: 0, washroom: 0, store: 0.103 };
// The camera stays inside the walls and under the ceiling.
const CAM_BOUNDS: Record<RoomId, { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number }> = {
  bedroom: {
    minX: -2.1 * ROOM_SCALE,
    maxX: 2.15 * ROOM_SCALE,
    minZ: -1.75 * ROOM_SCALE,
    maxZ: 1.75 * ROOM_SCALE,
    minY: 0.35,
    maxY: 2.45 * ROOM_SCALE,
  },
  living: {
    minX: -2.35 * ROOM_SCALE,
    maxX: 2.35 * ROOM_SCALE,
    minZ: -4.8 * ROOM_SCALE,
    maxZ: 4.2 * ROOM_SCALE,
    minY: 0.35,
    maxY: 2.45 * ROOM_SCALE,
  },
  washroom: {
    minX: -1.45 * ROOM_SCALE,
    maxX: 1.5 * ROOM_SCALE,
    minZ: -1.2 * ROOM_SCALE,
    maxZ: 1.25 * ROOM_SCALE,
    minY: 0.35,
    maxY: 2.15 * ROOM_SCALE,
  },
  store: {
    minX: -4.55 * ROOM_SCALE,
    maxX: 5.5 * ROOM_SCALE,
    minZ: -3.5 * ROOM_SCALE,
    maxZ: 3.7 * ROOM_SCALE,
    minY: 0.35,
    maxY: 3.1 * ROOM_SCALE,
  },
};
// The shadow-casting ceiling light of each room, and a second soft light (the kitchen end).
const ROOM_LIGHTS: Record<RoomId, { key: [number, number, number]; fill: [number, number, number]; fillIntensity: number; keyIntensity: number }> = {
  bedroom: { key: [0, 2.5, -0.24], fill: [0, 2.3, 0], fillIntensity: 0, keyIntensity: 22 },
  living: { key: [0, 2.5, 1.1], fill: [-0.19, 2.3, -3.4], fillIntensity: 9, keyIntensity: 22 },
  washroom: { key: [0, 2.2, 0], fill: [0, 2.1, 0], fillIntensity: 0, keyIntensity: 22 },
  // A bigger, taller room: the light hangs higher and has further to reach.
  store: { key: [0.5, 3.2, 0], fill: [3.5, 2.8, 2], fillIntensity: 14, keyIntensity: 60 },
};

interface GameState {
  player: PlayerState;
  keys: Set<string>;
  camYaw: number;
  camPitch: number;
  camDist: number;
  nearDoor: boolean;
  /** True while she stands at the fridge and the quest asks for it. */
  nearFridge: boolean;
  /** Dialogue and quest progress. */
  story: Story;
  /** True while she stands at the closed closet and nobody is talking. */
  nearCloset: boolean;
  /** True while she stands at the ramen shelf, or at the counter with her food. */
  nearRamen: boolean;
  nearCashier: boolean;
  /** The closet clips and the outfit she picked. */
  closet: Closet;
  /** The bedroom's closed closet, hidden while the clips show their own. */
  wardrobe: THREE.Object3D | null;
  /** How far the hold-E bar has filled. */
  doorHold: DoorHold;
  travelling: boolean;
  /** Set when she changes room: the camera jumps to its new place instead of gliding. */
  snapCamera: boolean;
  /** The living room's closed fridge, hidden while the clip shows its own. */
  fridge: THREE.Object3D | null;
  loaded: { bedroom: boolean; living: boolean; washroom: boolean; store: boolean; player: boolean; cashier: boolean; fridgeScene: boolean; closetScene: boolean };
}

useGLTF.preload(eliseModel.url);
useGLTF.preload(eliseCasualModel.url);
useGLTF.preload(eliseSwimsuitModel.url);
useGLTF.preload(bedroomModel.url);
useGLTF.preload(livingRoomModel.url);
useGLTF.preload(washroomModel.url);
useGLTF.preload(storeModel.url);
useGLTF.preload(cashierModel.url);

function Room({ game, room, visible }: { game: GameState; room: RoomId; visible: boolean }) {
  const { scene } = useGLTF(ROOM_MODELS[room]);
  useLayoutEffect(() => {
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.receiveShadow = true;
      if (o.name.endsWith("Refrigerator")) game.fridge = o;
      if (room === "bedroom" && o.name === "Wardrobe") game.wardrobe = o;
    });
    game.loaded[room] = true;
  }, [scene, game, room]);
  return <primitive object={scene} scale={ROOM_SCALE} position-y={-ROOM_DROP[room]} visible={visible} />;
}

function Cashier({ game, visible }: { game: GameState; visible: boolean }) {
  const { scene, animations } = useGLTF(cashierModel.url);
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  useLayoutEffect(() => {
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false; // skinned bounds do not follow the animation
      }
    });
    const idle = animations[0];
    if (idle) mixer.clipAction(idle).play();
    game.loaded.cashier = true;
    return () => {
      mixer.stopAllAction();
    };
  }, [scene, animations, mixer, game]);
  useFrame((_, delta) => {
    if (visible) mixer.update(Math.min(delta, 0.05));
  });
  return (
    <group position={[CASHIER.stand.x, 0, CASHIER.stand.z]} rotation-y={CASHIER_FACING} visible={visible}>
      <primitive object={scene} scale={CASHIER_HEIGHT} />
    </group>
  );
}

/** The light blue mark on the floor at the ramen shelf, gone once she has taken the ramen. */
function RamenMark({ visible }: { visible: boolean }) {
  const { minX, maxX, minZ, maxZ } = RAMEN.mark;
  return (
    <mesh position={[(minX + maxX) / 2, 0.006, (minZ + maxZ) / 2]} rotation-x={-Math.PI / 2} visible={visible}>
      <planeGeometry args={[maxX - minX, maxZ - minZ]} />
      <meshBasicMaterial color={MARK_COLOR} transparent opacity={0.85} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

function Player({ game, outfit }: { game: GameState; outfit: OutfitId }) {
  const look = OUTFIT_LOOKS[outfit];
  const { scene, animations } = useGLTF(look.url);
  const group = useRef<THREE.Group>(null);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const world = useThree((s) => s.scene);

  // Own copy of the model with its own mixer, so the clips bind to these bones.
  const rig = useMemo(() => {
    const model = cloneSkinned(scene);
    const jiggle = addJiggleBones(model);
    const mixer = new THREE.AnimationMixer(model);
    const find = (re: RegExp) => animations.find((c) => re.test(c.name));
    const walkClip = find(/sway/i) ?? find(/walk/i);
    const idleClip = find(/^idle$/i) ?? find(/idle/i); // not "Swim idle"
    const runClip = find(/jog/i) ?? find(/run/i) ?? find(/sprint/i) ?? walkClip;
    return {
      model,
      mixer,
      jiggle,
      walk: walkClip ? mixer.clipAction(walkClip) : null,
      run: runClip ? mixer.clipAction(runClip) : null,
      idle: idleClip ? mixer.clipAction(idleClip) : null,
    };
  }, [scene, animations]);
  const current = useRef<THREE.AnimationAction | null>(null);

  useLayoutEffect(() => {
    rig.model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.frustumCulled = false; // skinned bounds do not follow the animation
      }
    });
    current.current = null;
    // Build this outfit's shaders now, while the closet clip covers her, not on her first step.
    gl.compile(rig.model, camera, world);
    game.loaded.player = true;
    if (import.meta.env.DEV) {
      Object.assign(window, { __game: { state: game, model: rig.model, mixer: rig.mixer, jiggle: rig.jiggle } });
    }
    return () => {
      rig.mixer.stopAllAction();
    };
  }, [rig, game, gl, camera, world]);

  useFrame((_, rawDelta) => {
    const g = group.current;
    if (!g) return;
    g.visible = game.story.fridgeScene === null && game.closet.phase === "closed"; // the clips have their own Elise
    const p = game.player;
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.yaw + look.facing;

    const want = p.sprinting ? rig.run : p.moving ? rig.walk : rig.idle;
    if (want && want !== current.current) {
      current.current?.fadeOut(FADE);
      want.reset().setEffectiveWeight(1).fadeIn(FADE).play();
      current.current = want;
    }
    if (want) want.timeScale = p.sprinting && rig.run === rig.walk ? WALK_AS_RUN_RATE : 1;
    const dt = Math.min(rawDelta, 0.05);
    rig.mixer.update(dt);
    stepJiggle(rig.jiggle, g, dt);
  });

  return (
    <group ref={group}>
      <primitive object={rig.model} scale={look.scale} position-y={look.lift} />
    </group>
  );
}

const CAM_TARGET = new THREE.Vector3();
const CAM_WANT = new THREE.Vector3();
const DOOR_AT = new THREE.Vector3();

/** The one stepper: input, then the player, then the camera. */
function Stepper({
  game,
  onReady,
  coords,
  doorIcon,
  doorFill,
  onDoorOpen,
  onFridgeOpen,
  onClosetOpen,
  onClosetFade,
}: {
  game: GameState;
  onReady: () => void;
  coords: React.RefObject<HTMLDivElement | null>;
  doorIcon: React.RefObject<HTMLDivElement | null>;
  doorFill: React.RefObject<HTMLDivElement | null>;
  onDoorOpen: () => void;
  /** The fridge clip has frozen and she starts to talk. */
  onFridgeOpen: () => void;
  /** The closet doors are open: show the outfits. */
  onClosetOpen: () => void;
  /** True when the closet doors have shut and the screen should go black; false when it may clear. */
  onClosetFade: (dark: boolean) => void;
}) {
  const closetPhase = useRef(game.closet.phase);
  const inScene = useRef(false);
  const shown = useRef("");
  const frames = useRef(0);
  const fillShown = useRef(-1);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const k = game.keys;
    if (stepFridgeScene(game.story, Math.min(rawDelta, 0.25))) onFridgeOpen();
    if (stepCloset(game.closet, Math.min(rawDelta, 0.25))) onClosetOpen();
    if (game.closet.phase !== closetPhase.current) {
      if (game.closet.phase === "fading") onClosetFade(true);
      else if (closetPhase.current === "fading") onClosetFade(false);
      closetPhase.current = game.closet.phase;
    }
    const fridgeScene = game.story.fridgeScene !== null;
    const closetScene = game.closet.phase !== "closed";
    const scene = fridgeScene || closetScene;
    if (game.fridge) game.fridge.visible = !fridgeScene;
    if (game.wardrobe) game.wardrobe.visible = !closetScene;
    // She stands still while a door opens, while she is talking and during the fridge clip.
    const locked = game.travelling || game.story.line !== null || scene;
    const input = locked ? { fwd: 0, strafe: 0, sprint: false } : {
      fwd: (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0),
      strafe:
        (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0),
      sprint: k.has("ShiftLeft") || k.has("ShiftRight"),
    };
    stepPlayer(game.player, input, game.camYaw, dt);

    const p = game.player;
    const bounds = CAM_BOUNDS[p.room];
    const cp = Math.cos(game.camPitch);
    CAM_TARGET.set(p.x, CAM_LOOK_HEIGHT, p.z);
    CAM_WANT.set(
      p.x + Math.sin(game.camYaw) * cp * game.camDist,
      CAM_LOOK_HEIGHT + Math.sin(game.camPitch) * game.camDist,
      p.z + Math.cos(game.camYaw) * cp * game.camDist,
    );
    CAM_WANT.x = THREE.MathUtils.clamp(CAM_WANT.x, bounds.minX, bounds.maxX);
    CAM_WANT.y = THREE.MathUtils.clamp(CAM_WANT.y, bounds.minY, bounds.maxY);
    CAM_WANT.z = THREE.MathUtils.clamp(CAM_WANT.z, bounds.minZ, bounds.maxZ);
    const camera = state.camera as THREE.PerspectiveCamera;
    if (inScene.current && !scene) {
      camera.fov = CAM_FOV;
      camera.updateProjectionMatrix();
      game.snapCamera = true;
    }
    inScene.current = scene;
    if (game.snapCamera) {
      state.camera.position.copy(CAM_WANT);
      game.snapCamera = false;
    } else {
      state.camera.position.lerp(CAM_WANT, 1 - Math.exp(-CAM_FOLLOW * dt));
    }
    state.camera.lookAt(CAM_TARGET);
    if (fridgeScene) frameFridgeScene(camera);
    else if (closetScene) frameClosetScene(camera);

    const text = `X ${p.x.toFixed(2)}   Y 0.00   Z ${p.z.toFixed(2)}`;
    if (text !== shown.current && coords.current) {
      coords.current.textContent = text;
      shown.current = text;
    }

    const door = doorAt(p.room, p.x, p.z);
    const fridge = !door && canCheckFridge(game.story, p.room, p.x, p.z);
    const closet = !door && !fridge && !locked && canOpenCloset(game.closet, p.room, p.x, p.z);
    const ramen = !door && !locked && canGetFood(game.story, p.room, p.x, p.z);
    const cashier = !door && !locked && canPay(game.story, p.room, p.x, p.z);
    const target = door ? door.icon : fridge ? FRIDGE.icon : closet ? CLOSET.icon : ramen ? RAMEN.icon : cashier ? CASHIER.icon : null;
    const near = target !== null;
    const icon = doorIcon.current;
    if (icon) {
      if (icon.dataset["near"] !== String(near)) {
        icon.dataset["near"] = String(near);
        icon.style.opacity = near ? "1" : "0";
      }
      if (target) {
        // Pin the prompt to the door on screen.
        state.camera.updateMatrixWorld();
        DOOR_AT.set(target.x, target.y, target.z).project(state.camera);
        const sx = (DOOR_AT.x * 0.5 + 0.5) * state.size.width;
        const sy = (-DOOR_AT.y * 0.5 + 0.5) * state.size.height;
        icon.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
        icon.style.visibility = DOOR_AT.z < 1 ? "visible" : "hidden";
      }
    }
    game.nearDoor = door !== null;
    game.nearFridge = fridge;
    game.nearCloset = closet;
    game.nearRamen = ramen;
    game.nearCashier = cashier;

    // Only doors take time: hold E to fill the bar on the prompt, and the door opens when it is full.
    const pressing = k.has("KeyE") && !locked;
    if (stepDoorHold(game.doorHold, pressing, door !== null, Math.min(rawDelta, 0.25))) onDoorOpen();
    const fill = game.travelling ? 1 : game.doorHold.held / DOOR_HOLD_SECONDS;
    if (fill !== fillShown.current && doorFill.current) {
      doorFill.current.style.transform = `scaleY(${fill.toFixed(3)})`;
      fillShown.current = fill;
    }

    if (game.loaded.bedroom && game.loaded.living && game.loaded.washroom && game.loaded.store && game.loaded.player && game.loaded.cashier && game.loaded.fridgeScene && game.loaded.closetScene && frames.current < 3) {
      frames.current += 1;
      if (frames.current === 3) onReady();
    }
  });
  return null;
}

function RoomLights({ room }: { room: RoomId }) {
  const light = useRef<THREE.SpotLight>(null);
  const { key, fill, fillIntensity, keyIntensity } = ROOM_LIGHTS[room];
  const [kx, ky, kz] = key;
  useEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.set(kx * ROOM_SCALE, 0, kz * ROOM_SCALE);
    l.target.updateMatrixWorld();
  }, [kx, kz]);
  return (
    <>
      <spotLight
        ref={light}
        position={[kx * ROOM_SCALE, ky * ROOM_SCALE, kz * ROOM_SCALE]}
        angle={1.25}
        penumbra={0.7}
        intensity={keyIntensity}
        decay={1.6}
        color="#ffd9b0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      {/* Always mounted, so changing room never changes the number of lights (no shader rebuild). */}
      <pointLight
        position={[fill[0] * ROOM_SCALE, fill[1] * ROOM_SCALE, fill[2] * ROOM_SCALE]}
        intensity={fillIntensity}
        decay={1.6}
        color="#ffe0bd"
      />
    </>
  );
}

export function Game() {
  const wrap = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const game = useMemo<GameState>(
    () => ({
      player: createPlayer(),
      keys: new Set(),
      camYaw: SPAWN.camYaw,
      camPitch: 0.28,
      camDist: CAM_DISTANCE,
      nearDoor: false,
      nearFridge: false,
      story: createStory(),
      nearCloset: false,
      nearRamen: false,
      nearCashier: false,
      closet: createCloset(),
      wardrobe: null,
      doorHold: createDoorHold(),
      travelling: false,
      snapCamera: true,
      fridge: null,
      loaded: { bedroom: false, living: false, washroom: false, store: false, player: false, cashier: false, fridgeScene: false, closetScene: false },
    }),
    [],
  );

  useEffect(() => {
    const MOVE_KEYS = new Set([
      "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      "ShiftLeft", "ShiftRight", "KeyE",
    ]);
    const down = (e: KeyboardEvent) => {
      const confirm = e.code === "KeyE" || e.code === "Space" || e.code === "Enter";
      if (confirm && game.story.line !== null) {
        // E, Space or Enter moves the dialogue on.
        if (!e.repeat) nextLine();
        e.preventDefault();
        return;
      }
      if (game.closet.phase !== "closed") {
        // During the closet clips nothing answers; with the outfits showing, E, Enter or Escape closes it.
        if ((confirm || e.code === "Escape") && !e.repeat) finishCloset();
        e.preventDefault();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && game.nearCloset && !game.travelling) {
        const p = game.player;
        if (!canChangeClothes(game.story)) {
          // Too early: she has not opened the fridge yet.
          if (refuseCloset(game.story)) {
            game.keys.clear();
            setLine(currentLine(game.story));
          }
        } else if (openCloset(game.closet, p.room, p.x, p.z)) game.keys.clear();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && game.nearFridge && !game.travelling) {
        // Everything except a door answers on the press.
        const p = game.player;
        if (checkFridge(game.story, p.room, p.x, p.z)) {
          game.keys.clear();
          setQuests(game.story.quests.map((q) => ({ ...q })));
        }
        return;
      }
      if (e.code === "KeyE" && !e.repeat && (game.nearRamen || game.nearCashier) && !game.travelling) {
        const p = game.player;
        let talking = getFood(game.story, p.room, p.x, p.z);
        if (!talking && payCashier(game.story, p.room, p.x, p.z)) {
          p.yaw = Math.PI / 2; // she turns to the cashier
          talking = true;
        }
        if (talking) {
          game.keys.clear();
          setLine(currentLine(game.story));
          setQuests(game.story.quests.map((q) => ({ ...q })));
        }
        return;
      }
      if (!MOVE_KEYS.has(e.code)) return;
      if (e.code.startsWith("Arrow")) e.preventDefault();
      game.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => game.keys.delete(e.code);
    const clear = () => game.keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [game]);

  const [line, setLine] = useState(() => currentLine(game.story));
  const [quests, setQuests] = useState(() => game.story.quests.map((q) => ({ ...q })));
  // The line types itself out from left to right; `typed.n` letters of `typed.line` are showing.
  const [typed, setTyped] = useState<{ line: DialogueLine | null; n: number }>({ line: null, n: 0 });
  const typing = useRef<{ timer: ReturnType<typeof setInterval>; line: DialogueLine } | null>(null);
  const nextLine = () => {
    if (!game.loaded.player || game.story.line === null) return;
    const t = typing.current;
    if (t) {
      // Still typing: the first press shows the whole line, the next one moves on.
      clearInterval(t.timer);
      typing.current = null;
      setTyped({ line: t.line, n: t.line.text.length });
      return;
    }
    advanceDialogue(game.story);
    game.keys.clear();
    setLine(currentLine(game.story));
    setQuests(game.story.quests.map((q) => ({ ...q })));
  };

  useEffect(() => {
    if (!ready || !line) return;
    // Always typed, also on devices set to reduce motion: the user asked for it, and a press shows the whole line.
    let n = 0;
    const timer = setInterval(() => {
      n += 1;
      setTyped({ line, n });
      if (n >= line.text.length) {
        clearInterval(timer);
        typing.current = null;
      }
    }, TYPE_MS);
    typing.current = { timer, line };
    return () => {
      clearInterval(timer);
      typing.current = null;
    };
  }, [ready, line]);
  const shown = line && typed.line === line ? typed.n : 0;
  const ramenWaiting = quests.some((q) => q.id === "food" && !q.done);

  const [closetOpen, setClosetOpen] = useState(false);
  const [outfit, setOutfit] = useState<OutfitId>(game.closet.outfit);
  const pickOutfit = (id: OutfitId) => {
    if (!chooseOutfit(game.closet, id)) return;
    setOutfit(id);
    if (changeClothes(game.story, id)) setQuests(game.story.quests.map((q) => ({ ...q })));
  };
  // Done choosing: the outfits go away and she closes the doors.
  const finishCloset = () => {
    if (closeCloset(game.closet)) setClosetOpen(false);
  };
  const closetSceneLoaded = useCallback(() => {
    game.loaded.closetScene = true;
  }, [game]);

  const fridgeSceneLoaded = useCallback(() => {
    game.loaded.fridgeScene = true;
  }, [game]);

  const dragging = useRef(false);
  const coords = useRef<HTMLDivElement>(null);
  const doorIcon = useRef<HTMLDivElement>(null);
  const [travel, setTravel] = useState(false);
  const [room, setRoom] = useState<RoomId>(game.player.room);
  const doorFill = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // After the closing clip the screen fades to black; she is back in her new outfit when it clears.
  const [changing, setChanging] = useState(false);
  const closetFade = (dark: boolean) => {
    if (dark) setChanging(true);
    else timers.current.push(setTimeout(() => setChanging(false), CHANGE_DARK_MS));
  };

  // The bar is full: the screen dips dark, she steps into the next room behind it, and it clears.
  const openDoor = () => {
    if (game.travelling) return;
    const p = game.player;
    const at = doorAt(p.room, p.x, p.z);
    if (at && !canUseDoor(at, game.closet.outfit)) {
      // Not dressed for this door: she says so and stays.
      if (refuseGoingOut(game.story)) {
        game.keys.clear();
        setLine(currentLine(game.story));
      }
      return;
    }
    game.travelling = true;
    setTravel(true);
    timers.current.push(
      setTimeout(() => {
        const door = goThroughDoor(game.player);
        if (door) {
          game.camYaw = door.to.camYaw;
          game.snapCamera = true;
          setRoom(game.player.room);
          if (arriveIn(game.story, game.player.room)) setQuests(game.story.quests.map((q) => ({ ...q })));
        }
      }, DOOR_DARK_MS),
      setTimeout(() => {
        game.travelling = false;
        setTravel(false);
      }, DOOR_FADE_MS),
    );
  };

  // Mouse wheel and trackpad pinch zoom the camera in and out.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (game.story.fridgeScene !== null || game.closet.phase !== "closed") return; // the clips have a fixed camera
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      game.camDist = THREE.MathUtils.clamp(
        game.camDist * Math.exp(dy * ZOOM_SENSITIVITY),
        CAM_MIN_DISTANCE,
        CAM_MAX_DISTANCE,
      );
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [game]);

  return (
    <div
      ref={wrap}
      className="fixed inset-0 cursor-grab touch-none select-none bg-background active:cursor-grabbing"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onPointerMove={(e) => {
        if (!dragging.current || game.story.fridgeScene !== null || game.closet.phase !== "closed") return;
        game.camYaw -= e.movementX * LOOK_SENSITIVITY;
        game.camPitch = THREE.MathUtils.clamp(
          game.camPitch + e.movementY * LOOK_SENSITIVITY,
          -0.1,
          1.1,
        );
      }}
    >
      <Canvas shadows dpr={[1, 1.75]} camera={{ fov: CAM_FOV, near: 0.1, far: 40 }}>
        <color attach="background" args={["#120d0b"]} />
        <Environment resolution={128} environmentIntensity={0.55}>
          <Lightformer intensity={2.2} color="#ffe2c2" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
          <Lightformer intensity={1.2} color="#ffc9a3" position={[-7, 2, 0]} rotation-y={Math.PI / 2} scale={[14, 5, 1]} />
          <Lightformer intensity={0.9} color="#b9c6e8" position={[7, 2, 0]} rotation-y={-Math.PI / 2} scale={[14, 5, 1]} />
          <Lightformer intensity={0.8} color="#f3d6c4" position={[0, 2, 8]} rotation-y={Math.PI} scale={[14, 5, 1]} />
        </Environment>
        <RoomLights room={room} />
        <Stepper
          game={game}
          coords={coords}
          doorIcon={doorIcon}
          doorFill={doorFill}
          onDoorOpen={openDoor}
          onFridgeOpen={() => setLine(currentLine(game.story))}
          onClosetOpen={() => setClosetOpen(true)}
          onClosetFade={closetFade}
          onReady={() => {
            if (wrap.current) wrap.current.dataset["sceneReady"] = "1";
            setReady(true);
          }}
        />
        <Suspense fallback={null}>
          <Room game={game} room="bedroom" visible={room === "bedroom" || !ready} />
        </Suspense>
        <Suspense fallback={null}>
          <Room game={game} room="living" visible={room === "living" || !ready} />
        </Suspense>
        <Suspense fallback={null}>
          <Room game={game} room="washroom" visible={room === "washroom" || !ready} />
        </Suspense>
        <Suspense fallback={null}>
          <Room game={game} room="store" visible={room === "store" || !ready} />
        </Suspense>
        <Suspense fallback={null}>
          <Cashier game={game} visible={room === "store" || !ready} />
        </Suspense>
        <RamenMark visible={(room === "store" && ramenWaiting) || !ready} />
        <Suspense fallback={null}>
          <Player game={game} outfit={outfit} />
        </Suspense>
        <Suspense fallback={null}>
          <FridgeScene story={game.story} warmUp={!ready} onLoaded={fridgeSceneLoaded} />
        </Suspense>
        <Suspense fallback={null}>
          <ClosetScene closet={game.closet} warmUp={!ready} onLoaded={closetSceneLoaded} />
        </Suspense>
        <EffectComposer>
          <N8AO aoRadius={0.6} intensity={2.5} halfRes />
          <Bloom mipmapBlur luminanceThreshold={1} intensity={0.5} />
          <Vignette darkness={0.55} offset={0.25} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      </Canvas>

      <div
        ref={coords}
        data-testid="coords"
        className="pointer-events-none absolute left-4 top-4 z-10 rounded-md bg-background/70 px-3 py-1.5 font-mono text-xs whitespace-pre text-foreground backdrop-blur-sm"
      >
        X 0.00   Y 0.00   Z 0.00
      </div>
      {!ready && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-background text-sm text-muted-foreground">
          Loading the rooms…
        </div>
      )}
      <div
        ref={doorIcon}
        data-testid="door-prompt"
        data-near="false"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute left-0 top-0 z-10 flex size-10 items-center justify-center rounded-lg border-2 border-dialogue-accent overflow-hidden bg-dialogue-soft text-lg font-bold text-dialogue-ink shadow-lg transition-opacity duration-200"
      >
        <div
          ref={doorFill}
          data-testid="door-fill"
          style={{ transform: "scaleY(0)" }}
          className="absolute inset-0 origin-bottom bg-dialogue-accent"
        />
        <span className="relative">E</span>
      </div>
      <div
        data-testid="door-fade"
        data-on={travel ? "1" : "0"}
        data-room={room}
        data-changing={changing ? "1" : "0"}
        className={`pointer-events-none absolute inset-0 z-20 transition-opacity ${changing ? "bg-black duration-300" : "bg-foreground duration-100"} ${travel || changing ? "opacity-100" : "opacity-0"}`}
      />
      {ready && line && (
        <button
          type="button"
          data-testid="dialogue"
          data-typing={shown < line.text.length ? "1" : "0"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={nextLine}
          className="absolute bottom-20 left-1/2 z-10 w-[min(42rem,calc(100%-2rem))] -translate-x-1/2 cursor-pointer rounded-3xl border-[3px] border-dialogue-accent bg-dialogue px-6 pt-5 pb-4 text-left font-soft text-dialogue-accent shadow-xl"
        >
          <span className="absolute -top-4 left-5 rounded-full border-[3px] border-dialogue-accent bg-dialogue px-4 py-0.5 text-sm font-bold">
            {line.speaker}
          </span>
          <span className="block text-lg leading-snug font-semibold" aria-label={line.text}>
            <span aria-hidden data-testid="dialogue-shown">{line.text.slice(0, shown)}</span>
            {/* The rest keeps its place, unseen, so the words never jump as they appear. */}
            <span aria-hidden className="opacity-0">{line.text.slice(shown)}</span>
          </span>
          <span
            className={`mt-1 block text-right text-xs font-bold ${shown < line.text.length ? "opacity-0" : "opacity-70"}`}
          >
            E ▸
          </span>
        </button>
      )}
      {closetOpen && (
        <div
          data-testid="outfits"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-6 left-1/2 z-10 w-[min(34rem,calc(100%-2rem))] -translate-x-1/2 cursor-default rounded-3xl border-[3px] border-dialogue-accent bg-dialogue px-4 pt-5 pb-4 font-soft text-dialogue-accent shadow-xl"
        >
          <span className="absolute -top-4 left-5 rounded-full border-[3px] border-dialogue-accent bg-dialogue px-4 py-0.5 text-sm font-bold">
            Outfits
          </span>
          <div className="grid grid-cols-3 gap-3">
            {OUTFITS.map((o) => {
              const picked = o.id === outfit;
              return (
                <button
                  key={o.id}
                  type="button"
                  data-testid={`outfit-${o.id}`}
                  aria-pressed={picked}
                  onClick={() => pickOutfit(o.id)}
                  className={`flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border-[3px] text-center transition-colors ${picked ? "border-dialogue-accent bg-dialogue-soft" : "border-dialogue-soft bg-dialogue hover:border-dialogue-accent/60"}`}
                >
                  {/* One of the pictures has a black backdrop, so all three sit on black. */}
                  <span className="block w-full" style={{ background: "#000" }}>
                    <img
                      src={OUTFIT_PICTURES[o.id]}
                      alt=""
                      draggable={false}
                      className="mx-auto h-36 w-full object-contain sm:h-48"
                    />
                  </span>
                  <span className="px-1.5 pt-1.5 text-sm leading-tight font-bold">{o.name}</span>
                  <span className={`pb-1.5 text-[0.65rem] font-bold tracking-widest uppercase ${picked ? "opacity-70" : "opacity-0"}`}>
                    Picked
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              data-testid="outfits-done"
              onClick={finishCloset}
              className="cursor-pointer rounded-full border-[3px] border-dialogue-accent bg-dialogue-accent px-5 py-1 text-sm font-bold text-dialogue"
            >
              Done · E
            </button>
          </div>
        </div>
      )}
      {quests.length > 0 && (
        <div
          data-testid="quest"
          data-done={quests.every((q) => q.done) ? "1" : "0"}
          className="pointer-events-none absolute top-4 right-4 z-10 max-w-[60%] rounded-2xl border-[3px] border-dialogue-accent bg-dialogue px-4 py-2.5 font-soft text-dialogue-accent shadow-lg"
        >
          <div className="text-[0.65rem] font-bold tracking-widest uppercase opacity-70">
            {quests.length > 1 ? "Quests" : "Quest"}
          </div>
          {quests.map((q) => (
            <div
              key={q.id}
              data-testid={`quest-${q.id}`}
              data-done={q.done ? "1" : "0"}
              className="flex items-center gap-2 text-base font-bold"
            >
              <span
                className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 border-dialogue-accent text-[0.6rem] leading-none ${q.done ? "bg-dialogue-accent text-dialogue" : ""}`}
              >
                {q.done ? "✓" : ""}
              </span>
              <span className={q.done ? "line-through opacity-60" : ""}>{q.title}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
