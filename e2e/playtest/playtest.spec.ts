import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_CALIBRATION_TIERS,
  DemoNarrator,
  DemoReport,
  DemoTimeline,
  SKILL_PROFILES,
  buildPlaytestConfigUrl,
  createSeededRng,
  createStagnationWatchdog,
  getDifficultyMeta,
  installDemoCursor,
  startStaticServer,
  summarizePlaytestTrials,
  writePlaytestArtifacts,
  type PlaytestConfigSnapshot,
  type PlaytestLiveMetrics,
  type PlaytestTrialRecord,
  type SkillProfileName,
  type TrialOutcome,
} from "@cognotik/e2e-demo-kit";
import {
  DEMO_ROOT,
  harness,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness.ts";

const PLAYTEST_DIR = path.join(DEMO_ROOT, "playtest");
const TRIALS_PER_TIER = Math.max(
  1,
  Number.parseInt(process.env.PLAYTEST_TRIALS ?? "3", 10) || 3,
);
const TIERS = (process.env.PLAYTEST_TIERS ?? DEFAULT_CALIBRATION_TIERS.join(","))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MAX_TRIAL_MS = Math.max(
  6_000,
  Number.parseInt(process.env.PLAYTEST_MAX_TRIAL_MS ?? "14000", 10) || 14_000,
);

const NARRATION = {
  intro:
    "Welcome to the Chromatic Tetris difficulty calibration report. A fair Playwright bot stacks falling tetrominoes using real keyboard inputs, evaluating only the visible board and preview queue with human reaction timing.",
  grade3:
    "At Grade 3, gentle gravity, generous lock delay, and a bright ghost piece give beginners room to align clean clears.",
  normal:
    "At Grade 10 Normal, standard drop cadence, 15 lock resets, and four preview pieces establish the classic arcade rhythm.",
  insane:
    "At Insane difficulty, high fall speed, zero ghost piece, a single next preview, and faster garbage punish any stacking mistake.",
  outro:
    "All trial statistics, difficulty curves, and clickable configuration links are captured in the companion HTML report.",
} as const;

const SHAPES: Record<string, Array<Array<[number, number]>>> = {
  I: [
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[2, 0], [2, 1], [2, 2], [2, 3]],
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[1, 0], [1, 1], [1, 2], [1, 3]],
  ],
  O: [
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
  ],
  T: [
    [[1, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [1, 2]],
    [[1, 0], [0, 1], [1, 1], [1, 2]],
  ],
  S: [
    [[1, 0], [2, 0], [0, 1], [1, 1]],
    [[1, 0], [1, 1], [2, 1], [2, 2]],
    [[1, 1], [2, 1], [0, 2], [1, 2]],
    [[0, 0], [0, 1], [1, 1], [1, 2]],
  ],
  Z: [
    [[0, 0], [1, 0], [1, 1], [2, 1]],
    [[2, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [1, 2], [2, 2]],
    [[1, 0], [0, 1], [1, 1], [0, 2]],
  ],
  J: [
    [[0, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [2, 2]],
    [[1, 0], [1, 1], [0, 2], [1, 2]],
  ],
  L: [
    [[2, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [1, 2], [2, 2]],
    [[0, 1], [1, 1], [2, 1], [0, 2]],
    [[0, 0], [1, 0], [1, 1], [1, 2]],
  ],
};

interface TetrisVisibleState {
  cols: number;
  rows: number;
  grid: number[][];
  activePiece: { type: string; rot: number; x: number; y: number } | null;
  holdType: string | null;
  nextQueue: string[];
  wrapWalls: boolean;
  phaseRaw: string;
}

interface PlacementPlan {
  rot: number;
  x: number;
  score: number;
}

function canPlace(
  grid: number[][],
  cells: Array<[number, number]>,
  px: number,
  py: number,
): boolean {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 10;
  for (const [cx, cy] of cells) {
    const x = px + cx;
    const y = py + cy;
    if (x < 0 || x >= cols || y >= rows) return false;
    if (y >= 0 && grid[y][x] !== 0) return false;
  }
  return true;
}

function evaluateBoard(grid: number[][]): number {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 10;
  let cleared = 0;
  const kept: number[][] = [];
  for (let r = 0; r < rows; r += 1) {
    if (grid[r].every((c) => c !== 0)) {
      cleared += 1;
    } else {
      kept.push(grid[r]);
    }
  }
  while (kept.length < rows) kept.unshift(new Array(cols).fill(0));

  const heights = new Array(cols).fill(0);
  let holes = 0;
  for (let c = 0; c < cols; c += 1) {
    let seenBlock = false;
    for (let r = 0; r < rows; r += 1) {
      if (kept[r][c] !== 0) {
        if (!seenBlock) {
          heights[c] = rows - r;
          seenBlock = true;
        }
      } else if (seenBlock) {
        holes += 1;
      }
    }
  }
  const aggHeight = heights.reduce((a, b) => a + b, 0);
  let bumpiness = 0;
  for (let c = 0; c < cols - 1; c += 1) {
    bumpiness += Math.abs(heights[c] - heights[c + 1]);
  }
  return cleared * 7.6 - aggHeight * 0.51 - holes * 3.6 - bumpiness * 0.18;
}

function choosePlacement(
  visible: TetrisVisibleState,
  mistakeRate: number,
  rng: () => number,
): PlacementPlan | null {
  const ap = visible.activePiece;
  if (!ap) return null;
  const rots = SHAPES[ap.type];
  if (!rots) return null;

  const plans: PlacementPlan[] = [];
  const rotCount = ap.type === "O" ? 1 : 4;

  for (let rot = 0; rot < rotCount; rot += 1) {
    const cells = rots[rot];
    for (let x = -2; x < visible.cols + 2; x += 1) {
      if (!canPlace(visible.grid, cells, x, -1)) continue;
      let y = -1;
      while (canPlace(visible.grid, cells, x, y + 1)) {
        y += 1;
      }
      const copy = visible.grid.map((row) => row.slice());
      let valid = true;
      for (const [cx, cy] of cells) {
        const gy = y + cy;
        const gx = x + cx;
        if (gy < 0 || gy >= copy.length || gx < 0 || gx >= visible.cols) {
          valid = false;
          break;
        }
        copy[gy][gx] = 1;
      }
      if (!valid) continue;
      plans.push({ rot, x, score: evaluateBoard(copy) + (rng() - 0.5) * 0.25 });
    }
  }

  if (plans.length === 0) return null;
  plans.sort((a, b) => b.score - a.score);

  if (plans.length > 2 && rng() < mistakeRate) {
    const idx = Math.min(plans.length - 1, 1 + Math.floor(rng() * Math.min(4, plans.length - 1)));
    return plans[idx];
  }
  return plans[0];
}

async function runTetrisTrial(
  page: Page,
  appUrl: string,
  difficultyId: string,
  seed: string,
  skill: SkillProfileName,
  options?: { maxMs?: number; captureMid?: (label: string) => Promise<void> },
): Promise<PlaytestTrialRecord> {
  const profile = SKILL_PROFILES[skill];
  const rng = createSeededRng(`${difficultyId}:${seed}:${skill}`);
  const maxMs = options?.maxMs ?? MAX_TRIAL_MS;
  const queryUrl = buildPlaytestConfigUrl(appUrl, {
    difficultyId,
    seed,
    extraParams: { autostart: 1 },
  });

  await page.goto(queryUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean((window as any).__cognotikPlaytest));

  // If title overlay is still visible, click primary start button
  const startVisible = await page.locator("#btn-primary").isVisible().catch(() => false);
  if (startVisible) {
    await page.locator("#btn-primary").click().catch(() => {});
  }
  await page.waitForTimeout(160);

  const watchdog = createStagnationWatchdog({
    maxStagnantMs: 5_500,
    maxTotalMs: maxMs,
  });

  let outcome: TrialOutcome = "timeout";
  let capturedMid = false;
  let piecesDropped = 0;

  while (true) {
    const snap = await page.evaluate(() => {
      const pt = (window as any).__cognotikPlaytest;
      if (!pt) return null;
      return {
        phase: pt.getPhase() as string,
        metrics: pt.getMetrics() as PlaytestLiveMetrics,
        visible: pt.getVisibleState() as TetrisVisibleState,
      };
    });
    if (!snap) break;

    if (snap.phase === "won") {
      outcome = "won";
      break;
    }
    if (snap.phase === "lost") {
      outcome = "lost";
      break;
    }

    if (snap.visible.phaseRaw === "levelIntro") {
      await page.keyboard.press("Space");
      await page.waitForTimeout(100);
      continue;
    }

    if (snap.visible.activePiece) {
      const ap = snap.visible.activePiece;
      const plan = choosePlacement(snap.visible, profile.mistakeRate, rng);
      if (plan) {
        const rotSteps = (plan.rot - ap.rot + 4) % 4;
        for (let i = 0; i < rotSteps; i += 1) {
          await page.keyboard.press("ArrowUp");
          await page.waitForTimeout(25);
        }
        const dx = plan.x - ap.x;
        const moveKey = dx < 0 ? "ArrowLeft" : "ArrowRight";
        for (let i = 0; i < Math.abs(dx); i += 1) {
          await page.keyboard.press(moveKey);
          await page.waitForTimeout(22);
        }
        await page.waitForTimeout(Math.max(40, Math.round(profile.reactionMs * 0.35)));
        await page.keyboard.press("Space");
        piecesDropped += 1;
        await page.waitForTimeout(90);
      } else {
        await page.keyboard.press("Space");
        piecesDropped += 1;
        await page.waitForTimeout(90);
      }
    } else {
      await page.waitForTimeout(80);
    }

    if (!capturedMid && options?.captureMid && watchdog.elapsedMs() >= Math.min(3_000, maxMs * 0.45)) {
      capturedMid = true;
      await options.captureMid(`${difficultyId} (${seed})`);
    }

    const fp = `${snap.metrics.score}:${piecesDropped}:${snap.metrics.custom?.lines ?? 0}`;
    const status = watchdog.tick(fp);
    if (status !== "ok") {
      outcome = status;
      break;
    }
  }

  const finalSnap = await page.evaluate(() => {
    const pt = (window as any).__cognotikPlaytest;
    return {
      cfg: pt.getConfig() as PlaytestConfigSnapshot,
      metrics: pt.getMetrics() as PlaytestLiveMetrics,
    };
  });

  return {
    gameId: "chromatic-tetris",
    difficultyId,
    difficultyRank: getDifficultyMeta(difficultyId).rank,
    levelOrMode: finalSnap.cfg.levelOrMode ?? "S1",
    seed,
    skillProfile: skill,
    outcome,
    score: finalSnap.metrics.score,
    elapsedMs: Math.max(finalSnap.metrics.elapsedMs, watchdog.elapsedMs()),
    moves: Math.max(finalSnap.metrics.moves ?? 0, piecesDropped),
    progress: finalSnap.metrics.progress ?? 0,
    mistakes: finalSnap.metrics.mistakes ?? 0,
    configUrl: buildPlaytestConfigUrl("../../index.html", {
      difficultyId,
      seed,
    }),
    params: finalSnap.cfg.params,
    custom: finalSnap.metrics.custom,
    timestamp: new Date().toISOString(),
  };
}

test.describe("Chromatic Tetris — Fair Playtest & Difficulty Calibration", () => {
  test("runs multi-seed difficulty benchmark and builds narrated HTML analysis report", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const server = await (harness.config.startServer
      ? harness.config.startServer()
      : startStaticServer({
          rootDir: harness.config.repoRoot,
          ...(harness.config.server ?? {}),
        }));

    const timeline = new DemoTimeline({
      slug: "playtest",
      title: "Chromatic Tetris — Difficulty Playtest & Calibration",
    });
    const report = new DemoReport({
      demoDir: PLAYTEST_DIR,
      demoRoot: DEMO_ROOT,
      slug: "playtest",
      title: "Chromatic Tetris — Difficulty Playtest & Calibration Report",
      projectName: "Chromatic Tetris",
      tokensCssPath: harness.config.tokensCssPath,
      timeline,
    });
    const narrator = new DemoNarrator({
      demoDir: PLAYTEST_DIR,
      ...(harness.config.narrator ?? {}),
    });

    report.init();
    await installDemoCursor(page);
    await narrator.prerender(Object.values(NARRATION));
    narrator.start();

    const trials: PlaytestTrialRecord[] = [];

    try {
      await showIntroSplash(page, narrator, {
        badge: "Playtest Analysis",
        title: "Chromatic Tetris",
        subtitle: "Fair Simulated Player · Empirical Difficulty Calibration",
        commands: ["playtest:bench", "playtest:report"],
      });

      report.startSection("Empirical Benchmark Sweep");
      report.logNarration(NARRATION.intro);

      const showcaseTiers = new Set(["grade-3", "grade-10", "insane"]);
      for (const tier of TIERS) {
        for (let i = 0; i < TRIALS_PER_TIER; i += 1) {
          const seed = `cal-${String(i + 1).padStart(2, "0")}`;
          const isShowcase = i === 0 && showcaseTiers.has(tier);
          const rec = await runTetrisTrial(page, server.url, tier, seed, "average", {
            captureMid: isShowcase
              ? async (label) => {
                  await report.capture(
                    page,
                    `mid-${tier}`,
                    `Live fair-bot stacking at ${label}.`,
                  );
                }
              : undefined,
          });
          trials.push(rec);
        }
      }
      report.endSection("passed");

      report.startSection("Difficulty Contrast Showcase");
      for (const [tier, line] of [
        ["grade-3", NARRATION.grade3],
        ["grade-10", NARRATION.normal],
        ["insane", NARRATION.insane],
      ] as const) {
        report.logNarration(line);
        await narrator.speakDuring(page, line, async () => {
          await runTetrisTrial(page, server.url, tier, "showcase-01", "average", {
            maxMs: narrator.enabled ? 6_500 : 2_500,
          });
        });
        await report.capture(
          page,
          `showcase-${tier}`,
          `End-of-clip state at ${getDifficultyMeta(tier).label}.`,
        );
      }
      report.endSection("passed");

      const summary = summarizePlaytestTrials(trials, {
        gameId: "chromatic-tetris",
        gameTitle: "Chromatic Tetris",
        archetype: "Puzzle & Math · Falling-Block Arcade",
        scoringMode: "endless-score",
        notes: [
          `Fair keyboard-driven tetromino bot (average profile: ${Math.round(SKILL_PROFILES.average.mistakeRate * 100)}% suboptimal-placement rate, visible board only).`,
          `Tested ${TRIALS_PER_TIER} seeded trials across ${TIERS.length} difficulty tiers.`,
        ],
      });
      writePlaytestArtifacts(PLAYTEST_DIR, trials, summary);
      report.attachPlaytestSummary(summary);

      report.startSection("Calibration Summary");
      report.logNarration(NARRATION.outro);
      await narrator.say(page, NARRATION.outro);
      await showOutroSplash(page, narrator);
      report.endSection("passed");

      expect(trials.length).toBeGreaterThan(0);
    } finally {
      const video = page.video();
      await page.close().catch(() => {});
      const rawVideoPath = video ? await video.path().catch(() => undefined) : undefined;
      if (narrator.enabled && rawVideoPath) {
        const composed = narrator.composeVideo(rawVideoPath);
        if (composed) {
          report.setVideo(composed);
        }
      }
      report.write();
      await server.stop();
    }
  });
});
