import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseOklchToOklab, lerpOklab, lerpOklch, oklabToCss } from '../src/color/oklab.js';
import {
  COLS,
  TOTAL_ROWS,
  BUFFER_ROWS,
  PIECE_TYPES,
  getCells,
  getWallKicks,
  wrapCol,
  SevenBag,
} from '../src/game/tetrominoes.js';
import { Board } from '../src/game/board.js';
import {
  LEVELS,
  getLevelConfig,
  getClassicLevelConfig,
  getGravityLabel,
  getWallsLabel,
  getThreatLabel,
} from '../src/game/levels.js';
import { DIFFICULTY_LEVELS, normalizeDifficulty } from '../src/difficultySync.js';
import { getDifficultyConfig } from '../src/game/difficultyConfig.js';

describe('OKLab color math', () => {
  it('parses, interpolates, and formats OKLab colors', () => {
    const c1 = parseOklchToOklab('oklch(65% 0.14 30)');
    const c2 = parseOklchToOklab('oklch(85% 0.14 150)');
    assert.ok(Math.abs(lerpOklab(c1, c2, 0.5).L - 0.75) < 1e-6);
    assert.ok(Math.hypot(lerpOklch(c1, c2, 0.5).a, lerpOklch(c1, c2, 0.5).b) > 0.13);
    assert.match(oklabToCss(c1, 0.75), /^oklab\(65\.00% .* \/ 0\.750\)$/);
  });
});

describe('Tetrominoes & SevenBag', () => {
  it('handles rotations, SRS wall kicks, and column wrapping', () => {
    assert.equal(PIECE_TYPES.length, 7);
    assert.deepEqual(getCells('T', -1), getCells('T', 3));
    assert.deepEqual(getWallKicks('O', 0, 1), [[0, 0]]);
    assert.equal(getWallKicks('I', 0, 1).length, 5);
    assert.equal(getWallKicks('T', 0, 1).length, 5);

    assert.equal(wrapCol(-1), COLS - 1);
    assert.equal(wrapCol(COLS), 0);
  });

  it('deals all 7 unique tetrominoes per bag', () => {
    const bag = new SevenBag();
    const preview = bag.peek(7);
    assert.equal(preview.length, 7);
    assert.equal(new Set(preview).size, 7);

    const drawn = Array.from({ length: 7 }, () => bag.next());
    assert.deepEqual(drawn, preview);

    bag.reset();
    assert.equal(bag.peek(4).length, 4);
  });
});

describe('Board mechanics', () => {
  it('checks placement with solid vs. wrap walls', () => {
    const board = new Board();
    assert.equal(board.isEmpty(), true);
    assert.equal(board.canPlace('I', 0, 3, 5, false), true);
    assert.equal(board.canPlace('I', 0, -1, 5, false), false);
    assert.equal(board.canPlace('I', 0, -1, 5, true), true);
  });

  it('locks pieces, detects full rows & prism cells, and clears rows', () => {
    const board = new Board();
    const bottom = TOTAL_ROWS - 1;
    for (let c = 0; c < COLS; c++) {
      board.grid[bottom][c] = { type: 'I', prism: c === 4 };
    }
    const full = board.findFullRows();
    assert.deepEqual(full, [bottom]);
    assert.equal(board.countPrismInRows(full), 1);

    board.removeRows(full);
    assert.equal(board.isEmpty(), true);

    const lockedAbove = board.lockPiece({ type: 'O', rot: 0, x: 4, y: 0, prismCellIndex: 0 });
    assert.equal(lockedAbove, true);
  });

  it('applies cascade gravity to unsupported cells', () => {
    const board = new Board();
    board.grid[TOTAL_ROWS - 4][2] = { type: 'T', prism: false };
    assert.equal(board.applyCascadeGravity(), true);
    assert.equal(board.grid[TOTAL_ROWS - 4][2], null);
    assert.equal(board.grid[TOTAL_ROWS - 1][2]?.type, 'T');
    assert.equal(board.applyCascadeGravity(), false);
  });

  it('adds rising garbage rows and reports danger ratio', () => {
    const board = new Board();
    const overflow = board.addGarbageRow(3, true);
    assert.equal(overflow, false);
    assert.equal(board.grid[TOTAL_ROWS - 1][3], null);
    assert.equal(board.grid[TOTAL_ROWS - 1][6]?.prism, true);
    assert.equal(board.getDangerRatio(), 0);

    board.grid[BUFFER_ROWS + 2][0] = { type: 'L', prism: false };
    assert.equal(board.getHighestOccupiedRow(), 2);
    assert.equal(board.getDangerRatio(), 1);
  });
});

describe('Campaign & Classic Levels', () => {
  it('provides 10 campaign stages, endless scaling, classic marathon, and labels', () => {
    assert.equal(LEVELS.length, 10);
    const l1 = getLevelConfig(1);
    assert.equal(l1.title, 'First Light');

    const l11 = getLevelConfig(11);
    assert.match(l11.title, /\+1$/);
    assert.ok(l11.baseFallInterval < l1.baseFallInterval);

    const classic1 = getClassicLevelConfig(1);
    const classic5 = getClassicLevelConfig(5);
    assert.equal(classic1.classic, true);
    assert.equal(classic1.wrapWalls, false);
    assert.ok(classic5.baseFallInterval < classic1.baseFallInterval);

    assert.equal(getGravityLabel('cascade'), 'CASCADE GRAVITY');
    assert.equal(getGravityLabel('surge'), 'SURGE WAVES');
    assert.equal(getGravityLabel('classic'), 'CLASSIC GRAVITY');
    assert.equal(getWallsLabel(true), 'WRAP WALLS');
    assert.equal(getWallsLabel(false), 'SOLID WALLS');
    assert.equal(getThreatLabel({ interval: 10 }), 'RISING GARBAGE');
    assert.equal(getThreatLabel(null), 'STATIC WELL');
  });
});

describe('11-Level Difficulty Calibration', () => {
  it('anchors grade-10 exactly at the Normal baseline', () => {
    const normal = getDifficultyConfig('grade-10');
    assert.equal(normal.id, 'grade-10');
    assert.equal(normal.speedMultiplier, 1);
    assert.equal(normal.lockDelay, 0.5);
    assert.equal(normal.maxLockResets, 15);
    assert.equal(normal.garbageIntervalMultiplier, 1);
    assert.equal(normal.garbagePushbackMultiplier, 1);
    assert.equal(normal.prismRateMultiplier, 1);
    assert.equal(normal.ghostOpacity, 1);
    assert.equal(normal.ghostStyle, 'full');
    assert.equal(normal.nextQueueCount, 4);
    assert.equal(normal.scoreMultiplier, 1);
  });

  it('produces valid, finite, monotonic parameters across all 11 levels', () => {
    assert.equal(DIFFICULTY_LEVELS.length, 11);
    const configs = DIFFICULTY_LEVELS.map((lvl) => getDifficultyConfig(lvl.id));

    for (const cfg of configs) {
      for (const key of [
        'speedMultiplier',
        'lockDelay',
        'maxLockResets',
        'garbageIntervalMultiplier',
        'garbagePushbackMultiplier',
        'prismRateMultiplier',
        'ghostOpacity',
        'nextQueueCount',
        'scoreMultiplier',
      ]) {
        assert.equal(
          typeof cfg[key] === 'number' && Number.isFinite(cfg[key]),
          true,
          `${cfg.id}.${key} must be a finite number`
        );
      }
      assert.ok(cfg.speedMultiplier > 0);
      assert.ok(cfg.lockDelay >= 0.25);
      assert.ok(cfg.maxLockResets >= 1);
      assert.ok(cfg.nextQueueCount >= 1 && cfg.nextQueueCount <= 4);
    }

    for (let i = 1; i < configs.length; i++) {
      const prev = configs[i - 1];
      const curr = configs[i];
      assert.ok(curr.speedMultiplier > prev.speedMultiplier, 'speedMultiplier strictly increases');
      assert.ok(curr.lockDelay < prev.lockDelay, 'lockDelay strictly decreases');
      assert.ok(curr.maxLockResets <= prev.maxLockResets, 'maxLockResets non-increasing');
      assert.ok(
        curr.garbageIntervalMultiplier < prev.garbageIntervalMultiplier,
        'garbageIntervalMultiplier strictly decreases'
      );
      assert.ok(
        curr.garbagePushbackMultiplier < prev.garbagePushbackMultiplier,
        'garbagePushbackMultiplier strictly decreases'
      );
      assert.ok(
        curr.prismRateMultiplier < prev.prismRateMultiplier,
        'prismRateMultiplier strictly decreases'
      );
      assert.ok(curr.ghostOpacity <= prev.ghostOpacity, 'ghostOpacity non-increasing');
      assert.ok(curr.nextQueueCount <= prev.nextQueueCount, 'nextQueueCount non-increasing');
      assert.ok(curr.scoreMultiplier >= prev.scoreMultiplier, 'scoreMultiplier non-decreasing');
    }

    assert.equal(normalizeDifficulty('normal'), 'grade-10');
    assert.equal(normalizeDifficulty('easy'), 'grade-6');
    assert.equal(normalizeDifficulty('expert'), 'very-hard');
    assert.equal(normalizeDifficulty(3), 'grade-3');
  });
});
