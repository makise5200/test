import { describe, expect, it } from "vitest";
import { circleBlocked } from "@/game/sim/collision";
import { PLAYER_RADIUS, createPlayer, stepPlayer } from "@/game/sim/player";
import {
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
} from "@/game/sim/story";

describe("opening dialogue", () => {
  it("shows Elise's two lines in order when the game starts", () => {
    const s = createStory();
    expect(currentLine(s)).toEqual({ speaker: "Elise", text: "Ughh, another day.. just great.." });
    advanceDialogue(s);
    expect(currentLine(s)).toEqual({
      speaker: "Elise",
      text: "Guess I should see what we have for breakfast",
    });
  });

  it("adds the quest \"Check the fridge\" once the dialogue is over, not before", () => {
    const s = createStory();
    expect(s.quests).toEqual([]);
    advanceDialogue(s);
    expect(s.quests).toEqual([]);
    advanceDialogue(s);
    expect(currentLine(s)).toBeNull();
    expect(s.quests).toEqual([{ id: "fridge", title: "Check the fridge", done: false }]);
  });
});

describe("checking the fridge", () => {
  const atFridge = { room: "living" as const, x: 1.95, z: -3.7 };

  it("finishes the quest at once, with a single press", () => {
    const s = createStory();
    advanceDialogue(s);
    advanceDialogue(s);
    expect(checkFridge(s, atFridge.room, atFridge.x, atFridge.z)).toBe(true);
    expect(s.quests).toEqual([{ id: "fridge", title: "Check the fridge", done: true }]);
    // once she has talked about it, the fridge no longer answers
    stepFridgeScene(s, 3.4);
    while (currentLine(s)) advanceDialogue(s);
    expect(canCheckFridge(s, atFridge.room, atFridge.x, atFridge.z)).toBe(false);
  });

  it("plays the clip, freezes at 3.4 s until the text is finished, then hands back control", () => {
    const s = createStory();
    advanceDialogue(s);
    advanceDialogue(s);
    expect(s.fridgeScene).toBeNull();
    checkFridge(s, atFridge.room, atFridge.x, atFridge.z);
    expect(stepFridgeScene(s, 3.3)).toBe(false);
    expect(s.fridgeScene).toBeCloseTo(3.3);
    expect(currentLine(s)).toBeNull();
    // the text starts once, as the clip freezes, and the clip never runs past 3.4 s
    expect(stepFridgeScene(s, 0.25)).toBe(true);
    expect(stepFridgeScene(s, 10)).toBe(false);
    expect(s.fridgeScene).toBe(3.4);
    while (currentLine(s)) {
      expect(s.fridgeScene).toBe(3.4);
      advanceDialogue(s);
    }
    expect(s.fridgeScene).toBeNull();
  });

  it("says her two lines, then adds \"Change your clothes\" and \"Get to the store\"", () => {
    const s = createStory();
    advanceDialogue(s);
    advanceDialogue(s);
    checkFridge(s, atFridge.room, atFridge.x, atFridge.z);
    stepFridgeScene(s, 3.4);
    expect(currentLine(s)).toEqual({ speaker: "Elise", text: "Hmm, there's barely anything in here" });
    advanceDialogue(s);
    expect(currentLine(s)).toEqual({ speaker: "Elise", text: "Guess I should visit the grocery store" });
    // the new quests wait for the end of the text
    expect(s.quests.map((q) => q.title)).toEqual(["Check the fridge"]);
    advanceDialogue(s);
    expect(currentLine(s)).toBeNull();
    expect(s.quests).toEqual([
      { id: "clothes", title: "Change your clothes", done: false },
      { id: "store", title: "Get to the store", done: false },
    ]);
  });

  it("finishes \"Change your clothes\" when she picks something other than her pajamas", () => {
    const s = createStory();
    // nothing to finish before the quest exists
    expect(changeClothes(s, "casual")).toBe(false);
    advanceDialogue(s);
    advanceDialogue(s);
    checkFridge(s, atFridge.room, atFridge.x, atFridge.z);
    stepFridgeScene(s, 3.4);
    while (currentLine(s)) advanceDialogue(s);
    expect(changeClothes(s, "pajamas")).toBe(false);
    expect(changeClothes(s, "casual")).toBe(true);
    expect(s.quests).toEqual([
      { id: "clothes", title: "Change your clothes", done: true },
      { id: "store", title: "Get to the store", done: false },
    ]);
  });

  it("does nothing before the quest exists, away from the fridge, or in the bedroom", () => {
    const early = createStory();
    expect(checkFridge(early, atFridge.room, atFridge.x, atFridge.z)).toBe(false);
    const s = createStory();
    advanceDialogue(s);
    advanceDialogue(s);
    expect(checkFridge(s, "living", 0, 0)).toBe(false);
    expect(checkFridge(s, "bedroom", atFridge.x, atFridge.z)).toBe(false);
    expect(s.quests[0]?.done).toBe(false);
  });

  it("can be reached: the floor in front of the fridge is free and the fridge is solid", () => {
    expect(circleBlocked(atFridge.x, atFridge.z, PLAYER_RADIUS, "living")).toBe(false);
    expect(circleBlocked(1.95, -4.4, PLAYER_RADIUS, "living")).toBe(true);
  });
});

describe("changing clothes waits for the fridge", () => {
  const afterIntro = () => {
    const s = createStory();
    while (s.line !== null) advanceDialogue(s);
    return s;
  };

  it("refuses the closet before the fridge is opened, with her line", () => {
    const s = afterIntro();
    expect(canChangeClothes(s)).toBe(false);
    expect(refuseCloset(s)).toBe(true);
    expect(currentLine(s)?.text).toBe("Now is not the time for changing clothes!");
    advanceDialogue(s);
    expect(s.line).toBeNull();
    // the fridge quest is still the one on screen
    expect(s.quests.map((q) => q.id)).toEqual(["fridge"]);
  });

  it("lets her change once the fridge is opened", () => {
    const s = afterIntro();
    expect(checkFridge(s, "living", 2, -3.6)).toBe(true);
    expect(canChangeClothes(s)).toBe(true);
    expect(refuseCloset(s)).toBe(false);
    expect(s.line).toBeNull();
  });
});

describe("getting to the store", () => {
  it("says her line at the front door when she is not dressed for it", () => {
    const s = createStory();
    while (s.line !== null) advanceDialogue(s);
    expect(refuseGoingOut(s)).toBe(true);
    expect(currentLine(s)).toEqual({ speaker: "Elise", text: "I can't go out wearing this" });
    advanceDialogue(s);
    expect(s.line).toBeNull();
    expect(s.quests.map((q) => q.id)).toEqual(["fridge"]);
  });

  it("swaps \"Get to the store\" for the two store quests when she arrives, and nowhere else", () => {
    const s = createStory();
    while (s.line !== null) advanceDialogue(s);
    checkFridge(s, "living", 2, -3.6);
    stepFridgeScene(s, 3.4);
    while (currentLine(s)) advanceDialogue(s);
    expect(arriveIn(s, "bedroom")).toBe(false);
    expect(arriveIn(s, "store")).toBe(true);
    expect(s.quests).toEqual([
      { id: "food", title: "Get some food", done: false },
      { id: "pay", title: "Pay at the cash register", done: false },
    ]);
    // coming back later does not start them over
    expect(arriveIn(s, "store")).toBe(false);
  });
});

describe("shopping in the store", () => {
  const inStore = () => {
    const s = createStory();
    while (s.line !== null) advanceDialogue(s);
    checkFridge(s, "living", 2, -3.6);
    stepFridgeScene(s, 3.4);
    while (currentLine(s)) advanceDialogue(s);
    arriveIn(s, "store");
    return s;
  };
  /** Walk from a free spot with one direction held until something stops her. */
  const walkInto = (x: number, z: number, camYaw: number) => {
    const p = { ...createPlayer(), room: "store" as const, x, z };
    for (let i = 0; i < 200; i++) stepPlayer(p, { fwd: 1, strafe: 0 }, camYaw, 0.016);
    return p;
  };

  it("takes the ramen at the marked floor, with her line", () => {
    const s = inStore();
    expect(getFood(s, "store", 3.5, -2.5)).toBe(false);
    expect(getFood(s, "living", 3.5, -2.95)).toBe(false);
    expect(getFood(s, "store", 3.5, -2.95)).toBe(true);
    expect(currentLine(s)).toEqual({ speaker: "Elise", text: "Ah, guess I'll get some instant ramen" });
    expect(s.quests.find((q) => q.id === "food")?.done).toBe(true);
    advanceDialogue(s);
    expect(canGetFood(s, "store", 3.5, -2.95)).toBe(false);
  });

  it("talks to the cashier only with the food, then asks her to go home", () => {
    const s = inStore();
    expect(payCashier(s, "store", 2.65, 2.2)).toBe(false);
    getFood(s, "store", 3.5, -2.95);
    advanceDialogue(s);
    expect(payCashier(s, "store", 2.0, 2.2)).toBe(false);
    expect(payCashier(s, "store", 2.65, 2.2)).toBe(true);
    const said = [];
    while (currentLine(s)) {
      expect(s.quests.map((q) => q.id)).toEqual(["food", "pay"]);
      said.push(`${currentLine(s)?.speaker}: ${currentLine(s)?.text}`);
      advanceDialogue(s);
    }
    expect(said).toEqual([
      "Cashier: Oh Elise, instant ramen again?",
      "Elise: Yep, put it on his bill",
      "Cashier: Sure will",
    ]);
    expect(s.quests).toEqual([{ id: "home", title: "Go back home", done: false }]);
    expect(canPay(s, "store", 2.65, 2.2)).toBe(false);
    expect(arriveIn(s, "living")).toBe(true);
    expect(s.quests).toEqual([{ id: "home", title: "Go back home", done: true }]);
  });

  it("can be played on foot: walking up to the shelf and the counter lands in both spots", () => {
    const s = inStore();
    // W with the camera behind her on +Z walks toward -Z; with it on -X she walks toward +X.
    const shelf = walkInto(3.5, -2.4, 0);
    expect(canGetFood(s, "store", shelf.x, shelf.z)).toBe(true);
    getFood(s, "store", shelf.x, shelf.z);
    advanceDialogue(s);
    for (const z of [1.75, 2.2, 2.85]) {
      const counter = walkInto(2.2, z, -Math.PI / 2);
      expect(canPay(s, "store", counter.x, counter.z)).toBe(true);
    }
  });

  it("answers 0.25 further out than the spots first given", () => {
    const s = inStore();
    expect(canGetFood(s, "store", 3.5, -2.65)).toBe(true);
    getFood(s, "store", 3.5, -2.65);
    advanceDialogue(s);
    expect(canPay(s, "store", 2.37, 2.2)).toBe(true);
    expect(canPay(s, "store", 2.34, 2.2)).toBe(false);
  });

  it("does not let her walk through the cashier", () => {
    expect(circleBlocked(4.85, 2.21, PLAYER_RADIUS, "store")).toBe(true);
    expect(circleBlocked(5.3, 2.21, PLAYER_RADIUS, "store")).toBe(false);
  });
});
