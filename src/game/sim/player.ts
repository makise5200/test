import { circleBlocked, type RoomId } from "./collision";

// Feel constants
export const WALK_SPEED = 1.15; // m/s, matched to the "Walk swaying" stride
export const SPRINT_SPEED = 3.2; // m/s while Shift is held
export const TURN_RATE = 9; // how fast the character turns to her heading
export const PLAYER_RADIUS = 0.2;
// Beside the bed, facing the room; the camera starts out in the room.
export const SPAWN = { x: 0.4, z: -0.5, yaw: 0.6, camYaw: 1.0 };

export interface PlayerState {
  /** The room she is in; x and z are in that room's own coordinates. */
  room: RoomId;
  x: number;
  z: number;
  /** Heading in radians; 0 faces +Z, forward = (sin yaw, cos yaw). */
  yaw: number;
  moving: boolean;
  /** True while she moves with sprint held. */
  sprinting: boolean;
}

/** Merged input axes, each -1..1. fwd: W/S, strafe: D/A. sprint: Shift held. */
export interface MoveInput {
  fwd: number;
  strafe: number;
  sprint?: boolean;
}

export function createPlayer(): PlayerState {
  return { room: "bedroom", x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw, moving: false, sprinting: false };
}

/**
 * Advance the player. camYaw is the orbit angle of the camera around the
 * player (0 = camera sits on +Z looking toward -Z), so W walks away from it.
 */
export function stepPlayer(p: PlayerState, input: MoveInput, camYaw: number, dt: number): void {
  const fx = -Math.sin(camYaw);
  const fz = -Math.cos(camYaw);
  const rx = Math.cos(camYaw);
  const rz = -Math.sin(camYaw);
  let mx = fx * input.fwd + rx * input.strafe;
  let mz = fz * input.fwd + rz * input.strafe;
  const len = Math.hypot(mx, mz);
  p.moving = len > 0.01;
  p.sprinting = p.moving && input.sprint === true;
  if (!p.moving) return;
  mx /= len;
  mz /= len;

  // Turn toward the heading by the shortest way round.
  const target = Math.atan2(mx, mz);
  let diff = target - p.yaw;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  p.yaw += diff * (1 - Math.exp(-TURN_RATE * dt));

  // One axis at a time, so she slides along walls and furniture.
  const step = (p.sprinting ? SPRINT_SPEED : WALK_SPEED) * Math.min(len, 1) * dt;
  const nx = p.x + mx * step;
  if (!circleBlocked(nx, p.z, PLAYER_RADIUS, p.room)) p.x = nx;
  const nz = p.z + mz * step;
  if (!circleBlocked(p.x, nz, PLAYER_RADIUS, p.room)) p.z = nz;
}
