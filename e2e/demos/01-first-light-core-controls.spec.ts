import { test, expect } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoPressKey,
  getGameSnapshot,
  seedBoardRows,
  setActivePiece,
  settleLineClear,
  showIntroSplash,
  showOutroSplash,
  tickGame,
  waitForGameReady,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Welcome to Chromatic Tetris, a guideline Tetris remix where every drop and line clear reshapes a live perceptual color spectrum and adaptive synth soundtrack.",
  start:
    "Click Play Campaign to launch Stage 1, First Light — a classic ten-by-twenty well with smooth OKLab spectrum drift and a Next 4 piece preview.",
  controls:
    "Use the arrow keys to steer, rotate with official wall kicks, soft drop for bonus points, and press C to stash a piece in the Hold slot.",
  lineClear:
    "Align a piece over the open gap and press Space for a crisp hard drop. Clearing a line bursts into chromatic particles, updates your score, and nudges the palette forward.",
  closing:
    "With responsive guideline controls, ghost landing previews, and live color telemetry, First Light sets the foundation for the ten-stage campaign.",
} as const;

defineEpisode(
  test,
  {
    slug: "01-first-light-core-controls",
    title: "Episode 1 — First Light & Core Controls",
    testTitle: "Episode 1: Title screen, Stage 1 launch, movement, rotation, hold, and line clear",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 1",
      title: "First Light & Core Controls",
      subtitle: "Explore the title screen, launch Stage 1, master movement, rotation, Hold, and line clears.",
      commands: ["Play Campaign", "Rotate & Hold", "Soft & Hard Drop", "Line Clear"],
    });

    await page.goto(appUrl);
    await waitForGameReady(page);
    await expect(page.locator("#overlay-title")).toHaveText("Chromatic Tetris");
    await expect(page.locator("#game-canvas")).toBeVisible();

    await narrator.say(page, NARRATION.intro);
    await demo.capture(page, "title-screen", "Title overlay with Start Stage selector, live canvas well, and top HUD.");

    await narrator.speakDuring(page, NARRATION.start, async () => {
      await demoClick(page, page.locator("#btn-primary"), paced, 450);
      await expect(page.locator("#overlay-title")).toContainText("Stage 1: First Light");
      await expect(page.locator("#hud-level")).toContainText("First Light");
    });
    await demo.capture(page, "stage-1-intro", "Stage 1: First Light intro card showing active gravity, wall, and threat rules.");

    // Dismiss stage intro and demonstrate core controls: move, rotate, soft drop, hold
    await page.keyboard.press("Space");
    await expect(page.locator("#game-overlay")).toBeHidden();

    await narrator.speakDuring(page, NARRATION.controls, async () => {
      await setActivePiece(page, { type: "T", x: 4, y: 3, rot: 0 });
      await demoPressKey(page, "ArrowLeft", paced, 260);
      await demoPressKey(page, "ArrowUp", paced, 260);
      await demoPressKey(page, "ArrowRight", paced, 260);
      await demoPressKey(page, "ArrowDown", paced, 260);
      await demoPressKey(page, "ArrowDown", paced, 260);
      await demoPressKey(page, "c", paced, 380);
      if (!paced) await tickGame(page, 10);
      else await page.waitForTimeout(450);
    });

    const afterHold = await getGameSnapshot(page);
    expect(afterHold.holdType).toBe("T");
    expect(afterHold.score).toBeGreaterThan(0);
    await demo.capture(
      page,
      "hold-and-controls",
      "Active Stage 1 playfield with T-piece in the Hold slot, Next 4 queue, and ghost landing preview.",
    );

    // Set up a crisp single-line clear with a realistic partial stack and drop an I-piece via keyboard
    await seedBoardRows(page, [
      { row: 20, cells: ["J", null, "L", "S", null, "T", null, null, null, null] },
      { row: 21, cells: ["J", "J", "L", "S", "Z", "T", null, null, null, null] },
    ]);
    await setActivePiece(page, { type: "I", x: 3, y: 4, rot: 0 });
    if (!paced) await tickGame(page, 4);

    await narrator.speakDuring(page, NARRATION.lineClear, async () => {
      await demoPressKey(page, "ArrowRight", paced, 220);
      await demoPressKey(page, "ArrowRight", paced, 220);
      await demoPressKey(page, "ArrowRight", paced, 220);
      await demoPressKey(page, "Space", paced, 400);
      await settleLineClear(page, paced);
      if (paced) await page.waitForTimeout(450);
    });

    const afterClear = await getGameSnapshot(page);
    expect(afterClear.lines).toBeGreaterThanOrEqual(1);
    expect(afterClear.score).toBeGreaterThan(afterHold.score);
    await expect(page.locator("#hud-lines")).toHaveText(String(afterClear.lines));
    await demo.capture(
      page,
      "line-clear-scoring",
      "Post-clear Stage 1 board with updated Score, Lines counter, and shifted OKLab spectrum.",
    );

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
