import { test, expect } from "@playwright/test";
import {
  defineEpisode,
  demoPressKey,
  getGameSnapshot,
  loadStagePlaying,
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
    "Beyond classic Tetris, Chromatic Tetris layers in spatial remix rules across its campaign: cylindrical wrap walls, cascade chain gravity, and shimmering Prism cells.",
  wrapWalls:
    "In Stage 2, Cylindrical Horizon, the left and right edges open into glowing wrap portals. Slide a piece past one wall and it emerges seamlessly on the opposite side.",
  cascade:
    "Stage 3 introduces Cascade Gravity. When a line clears, unsupported blocks above drop into the gaps below, triggering automatic chain clears and multiplying your score.",
  prism:
    "Watch for shimmering, hue-cycling Prism cells embedded in falling pieces and rows. Clearing a line with a Prism cell triggers a bold chromatic leap and rotates the lead synth voice.",
  closing:
    "Combine wrap-around placements, cascade chains, and Prism clears to master the deeper stages of the campaign.",
} as const;

defineEpisode(
  test,
  {
    slug: "02-signature-mechanics",
    title: "Episode 2 — Wrap Walls, Cascade Gravity & Prism Cells",
    testTitle: "Episode 2: Cylindrical wrap walls, cascade chain gravity, and prism cell clears",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 2",
      title: "Signature Mechanics",
      subtitle: "Slide across cylindrical wrap walls, ignite cascade chain clears, and trigger Prism leaps.",
      commands: ["Wrap Walls", "Cascade Gravity", "Chain Clear", "Prism Cell"],
    });

    await page.goto(appUrl);
    await waitForGameReady(page);
    await loadStagePlaying(page, 2);
    await expect(page.locator("#pill-walls")).toHaveText("WRAP WALLS");

    await narrator.say(page, NARRATION.intro);

    // 1. Cylindrical Wrap Walls: slide an I-piece across the left portal seam so it straddles cols 8, 9, 0, 1
    await seedBoardRows(page, [
      { row: 20, cells: [null, null, "J", "L", "S", "Z", "T", null, null, null] },
      { row: 21, cells: [null, null, "J", "L", "S", "Z", "T", "O", null, null] },
    ]);
    await setActivePiece(page, { type: "I", x: 1, y: 6, rot: 0 });
    if (!paced) await tickGame(page, 4);

    let wrapSnap: Awaited<ReturnType<typeof getGameSnapshot>> | undefined;
    await narrator.speakDuring(page, NARRATION.wrapWalls, async () => {
      await demoPressKey(page, "ArrowLeft", paced, 300);
      await demoPressKey(page, "ArrowLeft", paced, 300);
      await demoPressKey(page, "ArrowLeft", paced, 300);
      wrapSnap = await getGameSnapshot(page);
      if (paced) await page.waitForTimeout(450);
    });

    expect(wrapSnap?.wrapWalls).toBe(true);
    expect(wrapSnap?.activePiece?.x).toBe(8);
    await demo.capture(
      page,
      "wrap-walls-seam",
      "Stage 2: Cylindrical Horizon with WRAP WALLS active and an I-piece straddling the left/right seam.",
    );

    // Hard drop the wrapped piece to complete the wrap demonstration
    await demoPressKey(page, "Space", paced, 250);
    if (!paced) await tickGame(page, 8);

    // 2. Cascade Chain Gravity (Stage 3):
    // Row 21 needs col 9; Row 20 has cols 0..7 filled (col 8 & 9 empty); Row 19 has col 8 filled.
    // Dropping a vertical I-piece in col 9 clears Row 21, then col 8 drops into Row 21 to trigger CASCADE x1!
    await loadStagePlaying(page, 3);
    await expect(page.locator("#pill-gravity")).toHaveText("CASCADE GRAVITY");
    await seedBoardRows(page, [
      { row: 19, cells: [null, null, null, null, null, null, null, null, "O", null] },
      { row: 20, cells: ["T", "S", "Z", "L", "J", "O", "T", "S", null, null] },
      { row: 21, cells: ["J", "L", "S", "Z", "T", "O", "J", "L", "S", null] },
    ]);
    await setActivePiece(page, { type: "I", x: 7, y: 4, rot: 1 });
    if (!paced) await tickGame(page, 6);

    await narrator.speakDuring(page, NARRATION.cascade, async () => {
      await demoPressKey(page, "Space", paced, 350);
      // Settle first clear (row 21) -> triggers cascade drop -> settles chain clear (row 21 again)
      await settleLineClear(page, paced);
      await settleLineClear(page, paced);
      if (paced) await page.waitForTimeout(450);
    });

    const cascadeSnap = await getGameSnapshot(page);
    expect(cascadeSnap.gravityMode).toBe("cascade");
    expect(cascadeSnap.lines).toBeGreaterThanOrEqual(2);
    expect(cascadeSnap.cascadeChain).toBeGreaterThanOrEqual(1);
    await demo.capture(
      page,
      "cascade-chain-clear",
      "Stage 3: Chromatic Cascade after clearing a row and triggering an automatic cascade chain clear.",
    );

    // 3. Prism Cell clear: seed a row containing shimmering Prism cells and drop a Prism I-piece
    await seedBoardRows(page, [
      { row: 20, cells: ["J", null, null, "S", { type: "T", prism: true }, null, null, null, null, null] },
      {
        row: 21,
        cells: [
          "J",
          { type: "T", prism: true },
          "L",
          "S",
          { type: "Z", prism: true },
          "O",
          null,
          null,
          null,
          null,
        ],
      },
    ]);
    await setActivePiece(page, { type: "I", x: 6, y: 5, rot: 0, prismCellIndex: 2 });
    if (!paced) await tickGame(page, 6);

    let prismSnap: Awaited<ReturnType<typeof getGameSnapshot>> | undefined;
    await narrator.speakDuring(page, NARRATION.prism, async () => {
      await demoPressKey(page, "Space", paced, 350);
      if (!paced) await tickGame(page, 8);
      else await page.waitForTimeout(280);
      prismSnap = await getGameSnapshot(page);
    });

    expect(prismSnap?.prismBannerTimer).toBeGreaterThan(0);
    await demo.capture(
      page,
      "prism-cell-clear",
      "Prism cell line clear triggering a chromatic leap across the OKLab spectrum and synth voice rotation.",
    );
    await settleLineClear(page, paced);

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
