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
