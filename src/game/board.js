import { COLS, TOTAL_ROWS, BUFFER_ROWS, getCells, wrapCol } from './tetrominoes.js';

/**
 * Tetris Board: 10x22 grid (2 hidden spawn buffer rows + 20 visible rows).
 * Supports solid or cylindrical wrap walls, full-row clearing, rising garbage rows,
 * Prism cells, and Cascade gravity drops.
 */

export class Board {
  constructor() {
    this.grid = [];
    this.reset();
  }

  reset() {
    this.grid = Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(null));
  }

  canPlace(type, rot, px, py, wrapWalls = false) {
    const cells = getCells(type, rot);
    for (let i = 0; i < cells.length; i++) {
      let cx = px + cells[i][0];
      const cy = py + cells[i][1];
      if (cy >= TOTAL_ROWS) return false;
      if (wrapWalls) {
        cx = wrapCol(cx);
      } else if (cx < 0 || cx >= COLS) {
        return false;
      }
      if (cy >= 0 && this.grid[cy][cx] !== null) {
        return false;
      }
    }
    return true;
  }

  /**
   * Lock a piece into the grid. Returns true if any cell locked entirely above the visible well.
   */
  lockPiece(piece, wrapWalls = false) {
    const cells = getCells(piece.type, piece.rot);
    let lockedAboveVisible = true;
    for (let i = 0; i < cells.length; i++) {
      let cx = piece.x + cells[i][0];
      const cy = piece.y + cells[i][1];
      if (wrapWalls) cx = wrapCol(cx);
      if (cy >= BUFFER_ROWS) lockedAboveVisible = false;
      if (cy >= 0 && cy < TOTAL_ROWS && cx >= 0 && cx < COLS) {
        this.grid[cy][cx] = {
          type: piece.type,
          prism: i === piece.prismCellIndex,
        };
      }
    }
    return lockedAboveVisible;
  }

  /**
   * Find indices of all completely filled rows.
   */
  findFullRows() {
    const rows = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      let full = true;
      for (let c = 0; c < COLS; c++) {
        if (!this.grid[r][c]) {
          full = false;
          break;
        }
      }
      if (full) rows.push(r);
    }
    return rows;
  }

  /**
   * Inspect full rows for Prism cells before removing them.
   */
  countPrismInRows(rows) {
    let count = 0;
    for (const r of rows) {
      for (let c = 0; c < COLS; c++) {
        if (this.grid[r][c]?.prism) count++;
      }
    }
    return count;
  }

  /**
   * Remove specified row indices and collapse upper rows down (classic gravity).
   */
  removeRows(rows) {
    if (!rows || rows.length === 0) return;
    const rowSet = new Set(rows);
    const kept = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (!rowSet.has(r)) kept.push(this.grid[r]);
    }
    while (kept.length < TOTAL_ROWS) {
      kept.unshift(Array(COLS).fill(null));
    }
    this.grid = kept;
  }

  /**
   * Cascade gravity: drop any cell that has empty space below it down to its resting row.
   * Returns true if at least one cell moved downward.
   */
  applyCascadeGravity() {
    let moved = false;
    for (let c = 0; c < COLS; c++) {
      let writeRow = TOTAL_ROWS - 1;
      for (let r = TOTAL_ROWS - 1; r >= 0; r--) {
        const cell = this.grid[r][c];
        if (cell) {
          if (r !== writeRow) {
            this.grid[writeRow][c] = cell;
            this.grid[r][c] = null;
            moved = true;
          }
          writeRow--;
        }
      }
    }
    return moved;
  }

  /**
   * Push the entire stack up by 1 row and insert a chromatic garbage row at the bottom
   * with a single open column. Returns true if the top row overflowed.
   */
  addGarbageRow(gapCol = Math.floor(Math.random() * COLS), includePrism = false) {
    const overflow = this.grid[0].some((cell) => cell !== null);
    this.grid.shift();
    const row = Array(COLS).fill(null);
    const prismCol = includePrism ? (gapCol + 3) % COLS : -1;
    for (let c = 0; c < COLS; c++) {
      if (c === gapCol) continue;
      row[c] = {
        type: 'G',
        prism: c === prismCol,
      };
    }
    this.grid.push(row);
    return overflow;
  }

  /**
   * Returns true if the entire board is empty (Perfect Clear).
   */
  isEmpty() {
    for (let r = 0; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.grid[r][c]) return false;
      }
    }
    return true;
  }

  /**
   * Returns the highest occupied visible row index (0 = top of visible well, 20 = empty).
   */
  getHighestOccupiedRow() {
    for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.grid[r][c]) return r - BUFFER_ROWS;
      }
    }
    return TOTAL_ROWS - BUFFER_ROWS;
  }

  /**
   * Returns danger ratio in [0, 1] as the stack climbs into the upper half of the well.
   */
  getDangerRatio() {
    const topRow = this.getHighestOccupiedRow();
    // Safe below row 10 (half height); climbs smoothly to 1.0 by row 2
    if (topRow >= 11) return 0;
    return Math.max(0, Math.min(1, (11 - topRow) / 9));
  }
}
