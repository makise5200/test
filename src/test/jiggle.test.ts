import { describe, expect, it } from "vitest";
import { JIGGLE_MAX_OFFSET, createSpring, stepSpring } from "@/game/sim/jiggle";

const DT = 1 / 60;

describe("jiggle spring", () => {
  it("rests exactly on a still body", () => {
    const s = createSpring();
    for (let i = 0; i < 120; i++) stepSpring(s, 1, 2, 3, DT);
    expect(Math.hypot(s.ox, s.oy, s.oz)).toBe(0);
  });

  it("leaves no lag while the body moves at a steady speed", () => {
    const s = createSpring();
    stepSpring(s, 0, 1, 0, DT);
    for (let i = 1; i <= 600; i++) stepSpring(s, i * DT * 1.15, 1, 0, DT);
    expect(Math.hypot(s.ox, s.oy, s.oz)).toBeLessThan(0.001);
  });

  it("bounces past its rest point after a sudden stop, then settles", () => {
    const s = createSpring();
    stepSpring(s, 0, 1, 0, DT);
    let y = 1;
    for (let i = 0; i < 30; i++) stepSpring(s, 0, (y -= 0.5 * DT), 0, DT); // body drops
    let min = 0;
    let max = 0;
    for (let i = 0; i < 90; i++) {
      stepSpring(s, 0, y, 0, DT); // body stops
      min = Math.min(min, s.oy);
      max = Math.max(max, s.oy);
    }
    expect(min).toBeLessThan(-0.003); // keeps going down
    expect(max).toBeGreaterThan(0.001); // swings back above
    for (let i = 0; i < 600; i++) stepSpring(s, 0, y, 0, DT);
    expect(Math.abs(s.oy)).toBeLessThan(0.0005);
  });

  it("never stretches further than the limit, even on a teleport", () => {
    const s = createSpring();
    stepSpring(s, 0, 0, 0, DT);
    stepSpring(s, 5, 0, 0, DT);
    expect(Math.hypot(s.ox, s.oy, s.oz)).toBeLessThanOrEqual(JIGGLE_MAX_OFFSET + 1e-9);
  });
});
