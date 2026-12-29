import { describe, expect, it } from "vitest";
import { circleBlocked } from "@/game/sim/collision";
import { PLAYER_RADIUS, SPRINT_SPEED, WALK_SPEED, createPlayer, stepPlayer } from "@/game/sim/player";

const DT = 1 / 60;

describe("player movement", () => {
  it("spawns on free floor right next to the bed", () => {
    const p = createPlayer();
    expect(circleBlocked(p.x, p.z, PLAYER_RADIUS)).toBe(false);
    // the bed's long side is the blocked strip just beside her
    expect(circleBlocked(p.x - 0.6, p.z, PLAYER_RADIUS)).toBe(true);
  });

  it("W walks away from the camera and D goes to screen right", () => {
    const open = { room: "bedroom" as const, x: 0.6, z: 1.6, yaw: 0, moving: false, sprinting: false }; // clear floor
    const p = { ...open };
    const start = { ...p };
    for (let i = 0; i < 60; i++) stepPlayer(p, { fwd: 1, strafe: 0 }, 0, DT);
    expect(p.z).toBeCloseTo(start.z - WALK_SPEED, 2);
    expect(p.x).toBeCloseTo(start.x, 5);
    const q = { ...open };
    for (let i = 0; i < 60; i++) stepPlayer(q, { fwd: 0, strafe: 1 }, 0, DT);
    expect(q.x).toBeGreaterThan(start.x + 1);
  });

  it("never walks through walls or furniture, in any direction", () => {
    for (let dir = 0; dir < 16; dir++) {
      const p = createPlayer();
      const camYaw = (dir / 16) * Math.PI * 2;
      for (let i = 0; i < 60 * 30; i++) {
        stepPlayer(p, { fwd: 1, strafe: 0 }, camYaw, DT);
        expect(circleBlocked(p.x, p.z, PLAYER_RADIUS)).toBe(false);
      }
      expect(Math.abs(p.x)).toBeLessThan(2.4);
      expect(Math.abs(p.z)).toBeLessThan(2);
    }
  });

  it("holding Shift sprints, faster than walking, and only while moving", () => {
    const p = { room: "bedroom" as const, x: 0.6, z: 1.8, yaw: 0, moving: false, sprinting: false };
    for (let i = 0; i < 30; i++) stepPlayer(p, { fwd: 1, strafe: 0, sprint: true }, 0, DT);
    expect(p.sprinting).toBe(true);
    expect(p.z).toBeCloseTo(1.8 - SPRINT_SPEED / 2, 2);
    expect(SPRINT_SPEED).toBeGreaterThan(WALK_SPEED);
    stepPlayer(p, { fwd: 0, strafe: 0, sprint: true }, 0, DT);
    expect(p.sprinting).toBe(false);
  });

  it("never sprints through walls or furniture", () => {
    for (let dir = 0; dir < 16; dir++) {
      const p = createPlayer();
      const camYaw = (dir / 16) * Math.PI * 2;
      for (let i = 0; i < 20 * 10; i++) {
        stepPlayer(p, { fwd: 1, strafe: 0, sprint: true }, camYaw, 0.05);
        expect(circleBlocked(p.x, p.z, PLAYER_RADIUS)).toBe(false);
      }
      expect(Math.abs(p.x)).toBeLessThan(2.4);
      expect(Math.abs(p.z)).toBeLessThan(2);
    }
  });

  it("stands still without input", () => {
    const p = createPlayer();
    stepPlayer(p, { fwd: 0, strafe: 0 }, 1, DT);
    expect(p.moving).toBe(false);
    expect(p).toMatchObject({ x: createPlayer().x, z: createPlayer().z });
  });
});
