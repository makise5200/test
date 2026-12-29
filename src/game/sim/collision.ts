// Walkable maps of the rooms, each baked from its room model: a cell is blocked
// when the model has geometry between ankle and head height above it, or when it
// cannot be reached from the spawn point (scripts/bake_room_grid.py).
import bedroomGrid from "./roomGrid.json";
import livingGrid from "./livingRoomGrid.json";
import washroomGrid from "./washroomGrid.json";
import storeGrid from "./storeGrid.json";
import { CASHIER } from "./story";

export type RoomId = "bedroom" | "living" | "washroom" | "store";

const GRIDS = { bedroom: bedroomGrid, living: livingGrid, washroom: washroomGrid, store: storeGrid } satisfies Record<RoomId, typeof bedroomGrid>;

/** Size of the drawn rooms relative to the model files; the grids are baked at 1. */
export const ROOM_SCALE = 1;
export const CELL = bedroomGrid.cell * ROOM_SCALE;

export function isBlocked(x: number, z: number, room: RoomId = "bedroom"): boolean {
  const grid = GRIDS[room];
  const cx = Math.floor((x / ROOM_SCALE - grid.minX) / grid.cell);
  const cz = Math.floor((z / ROOM_SCALE - grid.minZ) / grid.cell);
  if (cx < 0 || cz < 0 || cx >= grid.w || cz >= grid.h) return true;
  return grid.rows[cz]?.charCodeAt(cx) === 49; // "1"
}

/** People standing in a room: not part of the room model, so not in its grid. */
const PEOPLE: Partial<Record<RoomId, { x: number; z: number; radius: number }[]>> = {
  // The cashier behind the checkout counter.
  store: [{ x: CASHIER.stand.x, z: CASHIER.stand.z, radius: 0.22 }],
};

/** True when a circle of the given radius touches any blocked cell of the room, or a person in it. */
export function circleBlocked(x: number, z: number, radius: number, room: RoomId = "bedroom"): boolean {
  if (PEOPLE[room]?.some((o) => Math.hypot(x - o.x, z - o.z) < radius + o.radius)) return true;
  const reach = radius + CELL * 0.5;
  for (let dz = -radius; dz <= radius + 1e-6; dz += CELL) {
    for (let dx = -radius; dx <= radius + 1e-6; dx += CELL) {
      if (dx * dx + dz * dz > reach * reach) continue;
      if (isBlocked(x + dx, z + dz, room)) return true;
    }
  }
  return false;
}
