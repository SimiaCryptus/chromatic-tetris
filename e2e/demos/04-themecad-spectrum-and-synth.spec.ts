import { test, expect } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoPressKey,
  demoSelect,
  loadStagePlaying,
  showIntroSplash,
  showOutroSplash,
  tickGame,
  waitForGameReady,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Every surface in Chromatic Tetris is driven by ThemeCAD perceptual OKLab color palettes and a zero-asset Tartlet procedural synthesizer.",
  spectrumPicker:
    "Open the Spectrum menu in the top bar to browse all eleven constraint-solved palettes. Toggle Lock Theme if you want to hold a favorite look steady instead of drifting live.",
  daylightTheme:
    "Switching to Quest Log shifts the entire well, tetrominoes, and HUD into a crisp daylight polarity while preserving full contrast on every piece.",
  synthDrawer:
    "Click Synth to reveal the live Tartlet Adaptive Soundtrack drawer. You can watch the D-minor synthesis parameters respond in real time to your active piece and stack height.",
  muteAndDocs:
    "Use Sound or press M to mute audio at any time, or open Docs to explore the interactive ThemeCAD and Tartlet architecture guide with live theme previews.",
  closing:
    "Zero audio files, zero hand-tuned hex tables — everything runs client-side in your browser. Ready to play Chromatic Tetris?",
} as const;

defineEpisode(
  test,
  {
    slug: "04-themecad-spectrum-and-synth",
    title: "Episode 4 — ThemeCAD Spectrums & Tartlet Synth",
    testTitle: "Episode 4: ThemeCAD Spectrum picker, Lock Theme, live Tartlet Synth drawer, mute, and Docs",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 4",
      title: "ThemeCAD & Tartlet Synth",
      subtitle: "Cycle OKLab palettes, lock themes, inspect the live Tartlet soundtrack, and browse Docs.",
      commands: ["Spectrum Picker", "Lock Theme", "Tartlet Synth", "Architecture Docs"],
    });

    await page.goto(appUrl);
    await waitForGameReady(page);
    await loadStagePlaying(page, 1);

    // Drop a couple of pieces so the playfield has vivid tetromino colors to showcase theme shifts
    await demoPressKey(page, "ArrowLeft", paced, 180);
    await demoPressKey(page, "Space", paced, 200);
    await demoPressKey(page, "ArrowRight", paced, 180);
    await demoPressKey(page, "Space", paced, 200);
    if (!paced) await tickGame(page, 12);

    await narrator.say(page, NARRATION.intro);

    // Open Spectrum dropdown and showcase palette list + Lock Theme toggle
    const spectrumSummary = page.locator("details.theme-dropdown > summary");
    await narrator.speakDuring(page, NARRATION.spectrumPicker, async () => {
      await demoClick(page, spectrumSummary, paced, 400);
      await expect(page.locator("#theme-list .theme-option")).toHaveCount(11);
      await demoClick(page, page.locator("#toggle-lock-theme"), paced, 380);
      await expect(page.locator("#toggle-lock-theme")).toBeChecked();
      expect(page.url()).toContain("lockTheme=1");
      if (paced) await page.waitForTimeout(450);
    });
    await demo.capture(
      page,
      "spectrum-picker-open",
      "Spectrum dropdown showing all 11 ThemeCAD OKLab palettes and Lock Theme toggle enabled.",
    );

    // Switch to Quest Log (light polarity) and close dropdown so the full well shines
    await narrator.speakDuring(page, NARRATION.daylightTheme, async () => {
      await demoClick(page, page.locator('.theme-option[data-theme-id="questLog"]'), paced, 420);
      if (!paced) await tickGame(page, 40);
      else await page.waitForTimeout(750);
      await demoClick(page, spectrumSummary, paced, 320);
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "questLog");
    await demo.capture(
      page,
      "daylight-questlog-theme",
      "Chromatic Tetris transformed into the high-contrast daylight Quest Log ThemeCAD palette.",
    );

    // Switch back to Solstice dark theme and open the live Tartlet Synth drawer
    await demoClick(page, spectrumSummary, paced, 260);
    await demoClick(page, page.locator('.theme-option[data-theme-id="solstice"]'), paced, 320);
    await demoClick(page, spectrumSummary, paced, 240);
    if (!paced) await tickGame(page, 30);

    await narrator.speakDuring(page, NARRATION.synthDrawer, async () => {
      await demoClick(page, page.locator("#btn-audio-drawer"), paced, 450);
      await expect(page.locator("#audio-drawer")).toBeVisible();
      await page.waitForFunction(() => {
        const p = document.getElementById("soundtrack-player") as (HTMLElement & { source?: string }) | null;
        return Boolean(p && p.source && p.source.includes("setcpm"));
      });
      if (paced) await page.waitForTimeout(1400);
    });
    await demo.capture(
      page,
      "tartlet-synth-drawer",
      "Live Tartlet Adaptive Soundtrack drawer beneath the active Chromatic Tetris well.",
    );

    // Toggle Sound mute and visit the interactive Architecture Docs page
    await narrator.speakDuring(page, NARRATION.muteAndDocs, async () => {
      await demoClick(page, page.locator("#btn-mute"), paced, 350);
      await expect(page.locator("#btn-mute")).toHaveText("Sound: Off");
      await demoClick(page, page.locator("#btn-mute"), paced, 350);
      await expect(page.locator("#btn-mute")).toHaveText("Sound: On");
      await demoClick(page, page.locator("#link-docs"), paced, 450);
      await expect(page.locator("h1")).toContainText("ThemeCAD & Tartlet");
      await demoSelect(page, page.locator("#doc-theme-select"), "hydroZone", paced, 450);
      if (paced) await page.waitForTimeout(550);
    });
    await demo.capture(
      page,
      "architecture-docs",
      "Interactive ThemeCAD & Tartlet architecture documentation page previewed in Hydro Zone.",
    );

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
