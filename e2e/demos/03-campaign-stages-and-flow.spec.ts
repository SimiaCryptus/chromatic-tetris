import { test, expect } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoPressKey,
  demoSelect,
  getGameSnapshot,
  loadStagePlaying,
  showIntroSplash,
  showOutroSplash,
  tickGame,
  waitForGameReady,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Chromatic Tetris features a ten-stage campaign leading into an endless loop, and you can jump straight into any stage from the title screen or a shareable link.",
  stageSelect:
    "Choose Stage 4, Rising Tide, from the Start Stage picker. Your selection syncs directly into the page URL so any starting setup can be bookmarked or shared.",
  risingGarbage:
    "In Rising Tide, chromatic garbage rows climb from below on a steady pressure gauge. Clear multiple lines or Prism cells to push the rising threat back down.",
  apex:
    "By Stage 10, Chromatic Apex, every rule converges at once — fast cadence, cylindrical wrap walls, cascade gravity, and rising pressure across a five-palette biome.",
  pauseFlow:
    "Click Pause or press P at any moment to freeze the well, review your score and high score, and resume cleanly without losing your rhythm.",
  closing:
    "Whether you play straight through from First Light or practice Chromatic Apex directly, every stage brings a distinct spatial rhythm.",
} as const;

defineEpisode(
  test,
  {
    slug: "03-campaign-stages-and-flow",
    title: "Episode 3 — Campaign Stages, Rising Garbage & Pause",
    testTitle: "Episode 3: Stage selector, URL settings, Rising Tide garbage, Chromatic Apex, and pause flow",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 3",
      title: "Campaign Stages & Flow",
      subtitle: "Pick any starting stage, battle Rising Garbage, preview Chromatic Apex, and test Pause.",
      commands: ["Stage Picker", "Rising Garbage", "Chromatic Apex", "Pause & Resume"],
    });

    await page.goto(appUrl);
    await waitForGameReady(page);

    await narrator.say(page, NARRATION.intro);

    // Select Stage 4: Rising Tide on the title overlay and verify URL query sync
    await narrator.speakDuring(page, NARRATION.stageSelect, async () => {
      await demoSelect(page, page.locator("#select-start-stage"), "4", paced, 500);
      await expect(page.locator("#hud-level")).toContainText("Rising Tide");
      await expect(page.locator("#pill-threat")).toHaveText("RISING GARBAGE");
      expect(page.url()).toContain("stage=4");
    });
    await demo.capture(
      page,
      "stage-selector",
      "Start Stage picker set to Stage 4: Rising Tide with URL query persistence (?stage=4).",
    );

    // Launch Stage 4 and advance simulation so chromatic garbage rises from below
    await demoClick(page, page.locator("#btn-primary"), paced, 350);
    await page.keyboard.press("Space");
    await expect(page.locator("#game-overlay")).toBeHidden();

    await narrator.speakDuring(page, NARRATION.risingGarbage, async () => {
      // Push two realistic chromatic garbage rows onto the bottom and build pressure gauge
      await page.evaluate(() => {
        const g = (
          window as unknown as {
            __chromatic: {
              game: {
                board: { addGarbageRow: (gap: number, prism: boolean) => boolean };
                garbageTimer: number;
                garbageProgress: number;
                levelConfig: { risingGarbage: { interval: number } };
              };
            };
          }
        ).__chromatic.game;
        g.board.addGarbageRow(3, true);
        g.board.addGarbageRow(6, false);
        g.garbageTimer = g.levelConfig.risingGarbage.interval * 0.65;
        g.garbageProgress = 0.65;
      });
      await demoPressKey(page, "ArrowLeft", paced, 250);
      await demoPressKey(page, "Space", paced, 350);
      if (!paced) await tickGame(page, 18);
      else await page.waitForTimeout(700);
      const risingSnap = await getGameSnapshot(page);
      expect(risingSnap.levelNumber).toBe(4);
      expect(risingSnap.garbageProgress).toBeGreaterThan(0.5);
    });

    await demo.capture(
      page,
      "rising-tide-garbage",
      "Stage 4: Rising Tide showing chromatic garbage rows rising from the bottom and the active pressure gauge.",
    );

    // Jump to Stage 10: Chromatic Apex where Cascade Gravity, Wrap Walls, and Rising Garbage all combine
    await narrator.speakDuring(page, NARRATION.apex, async () => {
      await loadStagePlaying(page, 10);
      await expect(page.locator("#hud-level")).toContainText("Chromatic Apex");
      await expect(page.locator("#pill-gravity")).toHaveText("CASCADE GRAVITY");
      await expect(page.locator("#pill-walls")).toHaveText("WRAP WALLS");
      await expect(page.locator("#pill-threat")).toHaveText("RISING GARBAGE");
      await demoPressKey(page, "ArrowRight", paced, 240);
      await demoPressKey(page, "ArrowUp", paced, 240);
      await demoPressKey(page, "Space", paced, 320);
      if (!paced) await tickGame(page, 16);
      else await page.waitForTimeout(600);
    });
    await demo.capture(
      page,
      "chromatic-apex-all-rules",
      "Stage 10: Chromatic Apex combining Cascade Gravity, Wrap Walls, and Rising Garbage simultaneously.",
    );

    // Pause and resume flow
    await narrator.speakDuring(page, NARRATION.pauseFlow, async () => {
      await demoClick(page, page.locator("#btn-pause"), paced, 400);
      await expect(page.locator("#overlay-title")).toHaveText("Paused");
      await expect(page.locator("#btn-pause")).toHaveText("Resume");
      if (paced) await page.waitForTimeout(650);
    });
    await demo.capture(
      page,
      "paused-overlay",
      "Paused overlay displaying current Stage, Score, Lines, and High Score with Resume button.",
    );

    await demoClick(page, page.locator("#btn-primary"), paced, 350);
    await expect(page.locator("#game-overlay")).toBeHidden();
    await expect(page.locator("#btn-pause")).toHaveText("Pause");

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
