import path from "node:path";
import type { Page } from "@playwright/test";
import {
  createDemoHarness,
  demoClick,
  demoClickCanvas,
  demoClickPoint,
  demoDragCanvas,
  demoHoverPoint,
  demoPressKey,
  demoSelect,
  demoSetRange,
  demoType,
  installDemoCursor,
  type EpisodeContext,
} from "@cognotik/e2e-demo-kit";

export {
  demoClick,
  demoClickCanvas,
  demoClickPoint,
  demoDragCanvas,
  demoHoverPoint,
  demoPressKey,
  demoSelect,
  demoSetRange,
  demoType,
  installDemoCursor,
  type EpisodeContext,
};

const E2E_ROOT = path.resolve(import.meta.dirname, "..");
const REPO_ROOT = path.resolve(E2E_ROOT, "..");

export const harness = createDemoHarness({
  projectName: "Chromatic Tetris",
  brandLabel: "Chromatic Tetris",
  repoRoot: REPO_ROOT,
  repoUrl: "https://games.cognotik.com/games/chromatic-tetris/",
  installCmd: "python3 -m http.server 8766",
  tokensCssPath: path.join(REPO_ROOT, "tokens.css"),
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  setupEpisode,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;

// --- Chromatic Tetris deterministic demo helpers ---

export interface BoardCellSpec {
  type: string;
  prism?: boolean;
}

export interface BoardRowSpec {
  /** Absolute grid row index (0..21; visible rows are 2..21, bottom row is 21). */
  row: number;
  cells: Array<string | BoardCellSpec | null>;
}

export interface TetrisSnapshot {
  phase: string;
  levelNumber: number;
  score: number;
  lines: number;
  combo: number;
  cascadeChain: number;
  holdType: string | null;
  activePiece: {
    type: string;
    rot: number;
    x: number;
    y: number;
    prismCellIndex: number;
  } | null;
  wrapWalls: boolean;
  gravityMode: string;
  garbageProgress: number;
  prismBannerTimer: number;
  clearingCount: number;
  themeLabel: string;
}

/**
 * Waits until the Chromatic Tetris canvas, game loop, and debug handle are live.
 */
export async function waitForGameReady(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
    const handle = (window as unknown as { __chromatic?: { game?: unknown } }).__chromatic;
    return Boolean(canvas && canvas.width > 0 && canvas.height > 0 && handle?.game);
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

/**
 * Advances the fixed-timestep game simulation cleanly (useful in fast mode
 * to settle line-clear flashes, cascades, and color transitions without long waits).
 */
export async function tickGame(page: Page, frames: number): Promise<void> {
  await page.evaluate((count) => {
    const g = (
      window as unknown as {
        __chromatic: { game: { update: (dt: number) => void } };
      }
    ).__chromatic.game;
    for (let i = 0; i < count; i++) {
      g.update(1 / 60);
    }
  }, frames);
}

/**
 * Loads a specific campaign stage directly into active gameplay.
 */
export async function loadStagePlaying(page: Page, stageNumber: number): Promise<void> {
  await page.evaluate((stage) => {
    const g = (
      window as unknown as {
        __chromatic: { game: { loadLevel: (n: number, phase?: string) => void } };
      }
    ).__chromatic.game;
    g.loadLevel(stage, "playing");
  }, stageNumber);
  await page.waitForFunction((stage) => {
    const overlay = document.getElementById("game-overlay");
    const g = (window as unknown as { __chromatic?: { game?: { levelNumber: number; phase: string } } })
      .__chromatic?.game;
    return Boolean(g && g.levelNumber === stage && g.phase === "playing" && overlay?.hidden);
  }, stageNumber);
}

/**
 * Deterministically populates specific rows on the 10x22 board grid
 * (visible rows are 2..21; bottom row is 21).
 */
export async function seedBoardRows(page: Page, rows: BoardRowSpec[], resetFirst = true): Promise<void> {
  await page.evaluate(
    ({ specs, shouldReset }) => {
      const g = (
        window as unknown as {
          __chromatic: {
            game: {
              board: {
                reset: () => void;
                grid: Array<Array<{ type: string; prism: boolean } | null>>;
              };
            };
          };
        }
      ).__chromatic.game;
      if (shouldReset) {
        g.board.reset();
      }
      for (const spec of specs) {
        if (spec.row < 0 || spec.row >= g.board.grid.length) continue;
        for (let c = 0; c < Math.min(10, spec.cells.length); c++) {
          const entry = spec.cells[c];
          if (!entry) {
            g.board.grid[spec.row][c] = null;
          } else if (typeof entry === "string") {
            g.board.grid[spec.row][c] = { type: entry, prism: false };
          } else {
            g.board.grid[spec.row][c] = {
              type: entry.type,
              prism: Boolean(entry.prism),
            };
          }
        }
      }
    },
    { specs: rows, shouldReset: resetFirst },
  );
}

/**
 * Deterministically sets the active falling piece so demos can showcase exact
 * rotations, holds, wrap-wall seams, cascade chains, and prism clears.
 */
export async function setActivePiece(
  page: Page,
  piece: { type: string; x: number; y: number; rot?: number; prismCellIndex?: number },
): Promise<void> {
  await page.evaluate((p) => {
    const g = (
      window as unknown as {
        __chromatic: {
          game: {
            activePiece: {
              type: string;
              rot: number;
              x: number;
              y: number;
              prismCellIndex: number;
            };
            fallAccum: number;
            lockTimer: number;
            holdUsed: boolean;
          };
        };
      }
    ).__chromatic.game;
    g.activePiece = {
      type: p.type,
      rot: p.rot ?? 0,
      x: p.x,
      y: p.y,
      prismCellIndex: p.prismCellIndex ?? -1,
    };
    g.fallAccum = 0;
    g.lockTimer = 0;
    g.holdUsed = false;
  }, piece);
}

/**
 * Returns a clean snapshot of current Chromatic Tetris game state for assertions.
 */
export async function getGameSnapshot(page: Page): Promise<TetrisSnapshot> {
  return page.evaluate(() => {
    const { game, colorGraph } = (
      window as unknown as {
        __chromatic: {
          game: {
            phase: string;
            levelNumber: number;
            score: number;
            lines: number;
            combo: number;
            cascadeChain: number;
            holdType: string | null;
            activePiece: {
              type: string;
              rot: number;
              x: number;
              y: number;
              prismCellIndex: number;
            } | null;
            levelConfig: { wrapWalls: boolean; gravityMode: string };
            garbageProgress: number;
            prismBannerTimer: number;
            clearingRows: number[];
          };
          colorGraph: { getStatusLabel: () => string };
        };
      }
    ).__chromatic;

    return {
      phase: game.phase,
      levelNumber: game.levelNumber,
      score: game.score,
      lines: game.lines,
      combo: game.combo,
      cascadeChain: game.cascadeChain,
      holdType: game.holdType,
      activePiece: game.activePiece ? { ...game.activePiece } : null,
      wrapWalls: game.levelConfig.wrapWalls,
      gravityMode: game.levelConfig.gravityMode,
      garbageProgress: game.garbageProgress,
      prismBannerTimer: game.prismBannerTimer,
      clearingCount: game.clearingRows.length,
      themeLabel: colorGraph.getStatusLabel(),
    };
  });
}

/**
 * Waits for any active line-clear animation to finish (advancing ticks in fast mode).
 */
export async function settleLineClear(page: Page, paced: boolean): Promise<void> {
  if (!paced) {
    await tickGame(page, 35);
  } else {
    await page.waitForTimeout(550);
  }
  await page.waitForFunction(() => {
    const g = (window as unknown as { __chromatic?: { game?: { clearingRows: number[] } } }).__chromatic?.game;
    return Boolean(g && g.clearingRows.length === 0);
  });
}
