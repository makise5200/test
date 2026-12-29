import { describe, expect, it } from "vitest";
import { circleBlocked } from "@/game/sim/collision";
import { PLAYER_RADIUS } from "@/game/sim/player";
import {
  CLOSET_CLIP_SECONDS,
  CLOSET_FADE_SECONDS,
  OUTFITS,
  canOpenCloset,
  chooseOutfit,
  closeCloset,
  createCloset,
  openCloset,
  stepCloset,
} from "@/game/sim/closet";

const DT = 1 / 60;
const run = (c: ReturnType<typeof createCloset>, seconds: number) => {
  let opened = 0;
  for (let i = 0; i < Math.round(seconds / DT); i++) if (stepCloset(c, DT)) opened++;
  return opened;
};

describe("the bedroom closet", () => {
  it("answers on the bedroom floor from 1.37, -0.95 to 2.09, -1.08", () => {
    const c = createCloset();
    expect(canOpenCloset(c, "bedroom", 1.37, -0.95)).toBe(true);
    expect(canOpenCloset(c, "bedroom", 2.09, -1.08)).toBe(true);
    expect(canOpenCloset(c, "bedroom", 1.36, -1.0)).toBe(false);
    expect(canOpenCloset(c, "bedroom", 2.1, -1.0)).toBe(false);
    expect(canOpenCloset(c, "bedroom", 1.7, -0.69)).toBe(false);
    expect(canOpenCloset(c, "living", 1.7, -1.0)).toBe(false);
    expect(circleBlocked(1.7, -1.0, PLAYER_RADIUS)).toBe(false);
  });

  it("plays the opening clip, then shows the outfits", () => {
    const c = createCloset();
    expect(openCloset(c, "bedroom", 0, 0)).toBe(false);
    expect(openCloset(c, "bedroom", 1.7, -1.0)).toBe(true);
    expect(c.phase).toBe("opening");
    expect(run(c, CLOSET_CLIP_SECONDS - 0.5)).toBe(0);
    expect(run(c, 1)).toBe(1);
    expect(c.phase).toBe("open");
    // it cannot be opened again while it is open
    expect(openCloset(c, "bedroom", 1.7, -1.0)).toBe(false);
  });

  it("offers three outfits and remembers the one picked, only while open", () => {
    expect(OUTFITS.map((o) => o.name)).toEqual(["Lilac pajamas", "Striped swimsuit", "White tee & jeans"]);
    const c = createCloset();
    expect(c.outfit).toBe("pajamas");
    expect(chooseOutfit(c, "casual")).toBe(false);
    openCloset(c, "bedroom", 1.7, -1.0);
    run(c, CLOSET_CLIP_SECONDS + 0.1);
    expect(chooseOutfit(c, "casual")).toBe(true);
    expect(c.outfit).toBe("casual");
  });

  it("closes with the closing clip and goes back to normal play", () => {
    const c = createCloset();
    expect(closeCloset(c)).toBe(false);
    openCloset(c, "bedroom", 1.7, -1.0);
    run(c, CLOSET_CLIP_SECONDS + 0.1);
    expect(closeCloset(c)).toBe(true);
    expect(c.phase).toBe("closing");
    expect(run(c, CLOSET_CLIP_SECONDS + 0.1)).toBe(0);
    // after the closing clip the screen fades to black, and only then is she back
    expect(c.phase).toBe("fading");
    expect(canOpenCloset(c, "bedroom", 1.7, -1.0)).toBe(false);
    expect(run(c, CLOSET_FADE_SECONDS - 0.2)).toBe(0);
    expect(c.phase).toBe("fading");
    run(c, 0.3);
    expect(c.phase).toBe("closed");
    expect(canOpenCloset(c, "bedroom", 1.7, -1.0)).toBe(true);
  });
});
