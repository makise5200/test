import type { OutfitId } from "./closet";
import type { RoomId } from "./collision";

// Every zone here reaches 0.25 further out from its door than the doorway itself needs, so the
// prompt shows as she walks up.
export interface Door {
  /** The floor in front of the door where the "E" prompt appears. */
  zone: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Where the prompt floats: on the door, at about chest height. */
  icon: { x: number; y: number; z: number };
  /** Where the door leads: the room, where she stands there, and how she and the camera face. */
  to: { room: RoomId; x: number; z: number; yaw: number; camYaw: number };
  /** The outfit she must be wearing to go through; any outfit when left out. */
  wearing?: OutfitId;
}

// The bedroom door and the living room's interior door are the two sides of one door,
// and so are the bedroom's green door and the washroom's.
export const DOORS: Record<RoomId, Door[]> = {
  bedroom: [
    {
      zone: { minX: 1.35, maxX: 2.4, minZ: 0.95, maxZ: 1.85 },
      icon: { x: 2.37, y: 1.2, z: 1.39 },
      to: { room: "living", x: 1.9, z: -0.62, yaw: -Math.PI / 2, camYaw: 0.5 },
    },
    {
      // The green door.
      zone: { minX: -1.51, maxX: -0.72, minZ: 1.27, maxZ: 1.75 },
      icon: { x: -1.15, y: 1.2, z: 1.97 },
      to: { room: "washroom", x: -0.08, z: 1.0, yaw: Math.PI, camYaw: -2.6 },
    },
  ],
  living: [
    {
      zone: { minX: 1.35, maxX: 2.4, minZ: -1.1, maxZ: -0.15 },
      icon: { x: 2.5, y: 1.2, z: -0.62 },
      to: { room: "bedroom", x: 2.0, z: 1.39, yaw: -Math.PI / 2, camYaw: -2.6 },
    },
    {
      // The front door: it leads out to the store, so she has to be dressed for it.
      zone: { minX: -1.3, maxX: -0.48, minZ: 3.57, maxZ: 4.15 },
      icon: { x: -0.89, y: 1.2, z: 4.38 },
      to: { room: "store", x: -3.6, z: 3.34, yaw: Math.PI / 2, camYaw: -Math.PI / 2 },
      wearing: "casual",
    },
  ],
  store: [
    {
      // The glazed exit door.
      zone: { minX: -4.6, maxX: -3.15, minZ: 2.85, maxZ: 3.8 },
      icon: { x: -4.75, y: 1.2, z: 3.34 },
      to: { room: "living", x: -0.89, z: 3.95, yaw: Math.PI, camYaw: 2.8 },
    },
  ],
  washroom: [
    {
      zone: { minX: -0.5, maxX: 0.35, minZ: 0.5, maxZ: 1.3 },
      icon: { x: -0.08, y: 1.2, z: 1.39 },
      to: { room: "bedroom", x: -1.15, z: 1.6, yaw: Math.PI, camYaw: 2.4 },
    },
  ],
};

/** The door she is standing at, or null. */
export function doorAt(room: RoomId, x: number, z: number): Door | null {
  for (const door of DOORS[room]) {
    const { minX, maxX, minZ, maxZ } = door.zone;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) return door;
  }
  return null;
}

export function inDoorZone(x: number, z: number, room: RoomId = "bedroom"): boolean {
  return doorAt(room, x, z) !== null;
}

/** True when the outfit she is wearing lets her use this door. */
export function canUseDoor(door: Door, outfit: OutfitId): boolean {
  return door.wearing === undefined || door.wearing === outfit;
}

/**
 * Step through the door she is standing at: she arrives in the room it leads to.
 * Returns the door used, or null when she is not at one (nothing changes).
 */
export function goThroughDoor(p: { room: RoomId; x: number; z: number; yaw: number }): Door | null {
  const door = doorAt(p.room, p.x, p.z);
  if (!door) return null;
  p.room = door.to.room;
  p.x = door.to.x;
  p.z = door.to.z;
  p.yaw = door.to.yaw;
  return door;
}

/** How long E must be held at a door before she goes through. */
export const DOOR_HOLD_SECONDS = 0.7;

export interface DoorHold {
  /** Seconds E has been held at the door so far. */
  held: number;
  /** True once a hold has opened a door; E must be let go before the next one starts. */
  spent: boolean;
}

export function createDoorHold(): DoorHold {
  return { held: 0, spent: false };
}

/**
 * Advance the hold. Returns true on the step the bar fills up. Letting go of E,
 * or stepping away from the door, empties the bar.
 */
export function stepDoorHold(h: DoorHold, pressing: boolean, atDoor: boolean, dt: number): boolean {
  if (!pressing) {
    h.held = 0;
    h.spent = false;
    return false;
  }
  if (!atDoor || h.spent) {
    h.held = 0;
    return false;
  }
  h.held += dt;
  if (h.held < DOOR_HOLD_SECONDS) return false;
  h.held = 0;
  h.spent = true;
  return true;
}
