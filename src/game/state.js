import {
  COLS,
  VISIBLE_ROWS,
  BUFFER_ROWS,
  TOTAL_ROWS,
  SevenBag,
  getCells,
  getWallKicks,
  wrapCol,
} from './tetrominoes.js';
import { Board } from './board.js';
import {
  getLevelConfig,
  getClassicLevelConfig,
  getGravityLabel,
  getWallsLabel,
  getThreatLabel,
} from './levels.js';
import { EffectsManager } from '../render/effects.js';
import { DEFAULT_DIFFICULTY } from '../difficultySync.js';
import { getDifficultyConfig } from './difficultyConfig.js';

/**
 * Core GameState for Chromatic Tetris.
 * Orchestrates tetromino spawning, DAS/ARR input, SRS rotation & T-Spin detection,
 * lock delay, line clearing, Cascade chain gravity, Wrap Walls, Rising Garbage,
 * Prism cells, scoring, ChromaticGraph feedback, and Tartlet AudioManager telemetry.
 */

const HIGH_SCORE_KEY = 'chromatic-tetris-high-score';
const CLASSIC_HIGH_SCORE_KEY = 'chromatic-tetris-high-score-classic';
const DAS_DELAY = 0.14;
const ARR_INTERVAL = 0.038;
const CLEAR_ANIM_DURATION = 0.22;

export class GameState {
  constructor({ colorGraph, audio, onStateChange, difficulty = DEFAULT_DIFFICULTY } = {}) {
    this.colorGraph = colorGraph;
    this.audio = audio;
    this.onStateChange = onStateChange || (() => {});

    this.board = new Board();
    this.bag = new SevenBag();
    this.effects = new EffectsManager();

    this.difficultyConfig = getDifficultyConfig(difficulty);

    this.phase = 'title'; // 'title' | 'levelIntro' | 'playing' | 'paused' | 'levelClear' | 'gameOver'
    this.classicMode = false;
    this.levelNumber = 1;
    this.levelConfig = getLevelConfig(1);

    this.score = 0;
    this.highScores = {
      signature: this._readStoredHighScore(HIGH_SCORE_KEY),
      classic: this._readStoredHighScore(CLASSIC_HIGH_SCORE_KEY),
    };
    this.highScore = this.highScores.signature;
    this.lines = 0;
    this.levelLines = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.backToBack = false;
    this.cascadeChain = 0;
    this.danger = 0;

    // Active piece & hold
    this.activePiece = null;
    this.holdType = null;
    this.holdUsed = false;
    this.lastActionWasRotate = false;
    this.lastKickIndex = 0;

    // Timers
    this.phaseTimer = 0;
    this.fallAccum = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.surgeTime = 0;
    this.surgeMultiplier = 1;
    this.garbageTimer = 0;
    this.garbageProgress = 0;
    this.lastGarbageGap = 4;

    // Line-clear animation state
    this.clearingRows = [];
    this.clearTimer = 0;
    this._pendingClearMeta = null;

    // Visual warp feedback
    this.wrapPulseLeft = 0;
    this.wrapPulseRight = 0;
    this.prismBannerTimer = 0;

    // Input state (DAS/ARR)
    this.keys = {
      left: false,
      right: false,
      down: false,
    };
    this._dasDir = 0;
    this._dasTimer = 0;
    this._arrTimer = 0;

    this._initStage(1, 'title');
  }

  _readStoredHighScore(key) {
    try {
      const val = Number(localStorage.getItem(key) || 0);
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  }

  _getConfigForLevel(levelNumber) {
    return this.classicMode ? getClassicLevelConfig(levelNumber) : getLevelConfig(levelNumber);
  }

  setDifficulty(levelOrConfig) {
    const next =
      levelOrConfig && typeof levelOrConfig === 'object' && 'speedMultiplier' in levelOrConfig
        ? levelOrConfig
        : getDifficultyConfig(levelOrConfig);
    if (this.difficultyConfig?.id === next.id) return;
    this.difficultyConfig = next;
    this.onStateChange(this);
  }

  setClassicMode(enabled) {
    const next = Boolean(enabled);
    if (this.classicMode === next) return;
    this.classicMode = next;
    this.highScore = next ? this.highScores.classic : this.highScores.signature;
    if (this.phase === 'title') {
      this._initStage(1, 'title');
    } else {
      this.levelConfig = this._getConfigForLevel(this.levelNumber);
      this.onStateChange(this);
    }
  }

  returnToTitle(startStage = 1) {
    this.keys.left = false;
    this.keys.right = false;
    this.keys.down = false;
    this.score = 0;
    this.lines = 0;
    this.combo = 0;
    this.backToBack = false;
    this.cascadeChain = 0;
    this.effects.clear();
    this._initStage(this.classicMode ? 1 : startStage, 'title');
  }

  _initStage(levelNumber, targetPhase = 'levelIntro') {
    this.levelNumber = levelNumber;
    this.levelConfig = this._getConfigForLevel(levelNumber);
    this.levelLines = 0;
    this.cascadeChain = 0;
    this.clearingRows = [];
    this.clearTimer = 0;
    this._pendingClearMeta = null;
    this.fallAccum = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.surgeTime = 0;
    this.surgeMultiplier = 1;
    this.garbageTimer = 0;
    this.garbageProgress = 0;

    this.colorGraph.setBiome(this.levelConfig.biome);

    if (targetPhase === 'title') {
      this.board.reset();
      this.bag.reset();
      this.activePiece = null;
      this.holdType = null;
      this.holdUsed = false;
    } else if (!this.activePiece) {
      this._spawnNextPiece();
    }

    this.phase = targetPhase;
    this.phaseTimer = targetPhase === 'levelIntro' ? 1.75 : 0;
    this.onStateChange(this);
  }

  startNewGame(startLevel = 1, { skipIntro = false } = {}) {
    this.score = 0;
    this.lines = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.backToBack = false;
    this.cascadeChain = 0;
    this.holdType = null;
    this.holdUsed = false;
    this.board.reset();
    this.bag.reset();
    this.effects.clear();
    this.activePiece = null;
    this.audio.resetVoice();
    const initialLevel = this.classicMode ? 1 : startLevel;
    const initialPhase = skipIntro || this.classicMode ? 'playing' : 'levelIntro';
    this._initStage(initialLevel, initialPhase);
  }

  /**
   * Jump directly into a specific stage (used by tests and stage transitions).
   */
  loadLevel(levelNumber, phase = 'playing') {
    this.board.reset();
    this.bag.reset();
    this.effects.clear();
    this.holdType = null;
    this.holdUsed = false;
    this.combo = 0;
    this.backToBack = false;
    this.activePiece = null;
    this._initStage(levelNumber, phase);
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.onStateChange(this);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.onStateChange(this);
    }
  }

  skipIntro() {
    if (this.phase === 'levelIntro') {
      this.phase = 'playing';
      this.phaseTimer = 0;
      if (!this.activePiece) this._spawnNextPiece();
      this.onStateChange(this);
    }
  }

  getNextQueue(count = this.difficultyConfig.nextQueueCount) {
    return this.bag.peek(count);
  }

  getGhostY() {
    if (!this.activePiece) return 0;
    const p = this.activePiece;
    let gy = p.y;
    while (this.board.canPlace(p.type, p.rot, p.x, gy + 1, this.levelConfig.wrapWalls)) {
      gy++;
    }
    return gy;
  }

  getGravityLabel() {
    return getGravityLabel(this.levelConfig.gravityMode);
  }

  getWallsLabel() {
    return getWallsLabel(this.levelConfig.wrapWalls);
  }

  getThreatLabel() {
    return getThreatLabel(this.levelConfig.risingGarbage);
  }

  _spawnPieceOfType(type, allowPrism = true) {
    const x = 3;
    const y = 0;
    const effectivePrismRate = Math.min(
      0.6,
      this.levelConfig.prismRate * this.difficultyConfig.prismRateMultiplier
    );
    const hasPrism = allowPrism && Math.random() < effectivePrismRate;
    const piece = {
      type,
      rot: 0,
      x,
      y,
      prismCellIndex: hasPrism ? Math.floor(Math.random() * 4) : -1,
    };

    if (!this.board.canPlace(piece.type, piece.rot, piece.x, piece.y, this.levelConfig.wrapWalls)) {
      this.activePiece = piece;
      this._triggerGameOver();
      return false;
    }

    this.activePiece = piece;
    this.fallAccum = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.lastActionWasRotate = false;
    this.lastKickIndex = 0;
    return true;
  }

  _spawnNextPiece() {
    this.holdUsed = false;
    const type = this.bag.next();
    return this._spawnPieceOfType(type, true);
  }

  _pieceCenterXNorm(piece = this.activePiece) {
    if (!piece) return 0.5;
    const cells = getCells(piece.type, piece.rot);
    let sum = 0;
    for (let i = 0; i < cells.length; i++) {
      let cx = piece.x + cells[i][0];
      if (this.levelConfig.wrapWalls) cx = wrapCol(cx);
      sum += cx + 0.5;
    }
    return Math.max(0, Math.min(1, sum / (cells.length * COLS)));
  }

  _pieceCenterYNorm(piece = this.activePiece) {
    if (!piece) return 0.2;
    const cells = getCells(piece.type, piece.rot);
    let sum = 0;
    for (let i = 0; i < cells.length; i++) {
      sum += piece.y + cells[i][1] - BUFFER_ROWS;
    }
    return Math.max(0, Math.min(1, sum / (cells.length * VISIBLE_ROWS)));
  }

  _isGrounded() {
    if (!this.activePiece) return false;
    const p = this.activePiece;
    return !this.board.canPlace(p.type, p.rot, p.x, p.y + 1, this.levelConfig.wrapWalls);
  }

  _resetLockDelayIfNeeded() {
    if (this._isGrounded() && this.lockResets < this.difficultyConfig.maxLockResets) {
      this.lockTimer = 0;
      this.lockResets++;
    }
  }

  moveHorizontal(dx) {
    if (this.phase !== 'playing' || !this.activePiece || this.clearingRows.length > 0) return false;
    const p = this.activePiece;
    const wrap = this.levelConfig.wrapWalls;
    let nextX = p.x + dx;
    let wrappedSide = null;

    if (wrap) {
      if (nextX < 0) {
        nextX = wrapCol(nextX);
        wrappedSide = 'left';
      } else if (nextX >= COLS) {
        nextX = wrapCol(nextX);
        wrappedSide = 'right';
      }
    }

    if (this.board.canPlace(p.type, p.rot, nextX, p.y, wrap)) {
      p.x = nextX;
      this.lastActionWasRotate = false;
      this._resetLockDelayIfNeeded();
      if (wrappedSide) {
        if (wrappedSide === 'left') this.wrapPulseLeft = 1;
        else this.wrapPulseRight = 1;
        this.colorGraph.triggerPortalWarp();
        this.audio.sfx.playWrapWhoosh({ side: wrappedSide });
      } else {
        this.audio.sfx.playMove({ xNorm: this._pieceCenterXNorm(p) });
      }
      return true;
    }
    return false;
  }

  rotate(dir = 1) {
    if (this.phase !== 'playing' || !this.activePiece || this.clearingRows.length > 0) return false;
    const p = this.activePiece;
    const fromRot = p.rot;
    const toRot = (((fromRot + dir) % 4) + 4) % 4;
    const kicks = getWallKicks(p.type, fromRot, toRot);
    const wrap = this.levelConfig.wrapWalls;

    for (let i = 0; i < kicks.length; i++) {
      const [kx, ky] = kicks[i];
      let nx = p.x + kx;
      const ny = p.y + ky;
      if (wrap) nx = wrapCol(nx);
      if (this.board.canPlace(p.type, toRot, nx, ny, wrap)) {
        p.x = nx;
        p.y = ny;
        p.rot = toRot;
        this.lastActionWasRotate = true;
        this.lastKickIndex = i;
        this._resetLockDelayIfNeeded();
        const tSpin = this._detectTSpin();
        this.audio.sfx.playRotate({ xNorm: this._pieceCenterXNorm(p), dir, tSpin });
        return true;
      }
    }
    return false;
  }

  softDropStep() {
    if (this.phase !== 'playing' || !this.activePiece || this.clearingRows.length > 0) return false;
    const p = this.activePiece;
    if (this.board.canPlace(p.type, p.rot, p.x, p.y + 1, this.levelConfig.wrapWalls)) {
      p.y += 1;
      this.score += 1;
      this._updateHighScore();
      this.fallAccum = 0;
      this.lastActionWasRotate = false;
      this.audio.sfx.playSoftDrop({ xNorm: this._pieceCenterXNorm(p) });
      return true;
    }
    return false;
  }

  hardDrop() {
    if (this.phase === 'levelIntro') {
      this.skipIntro();
      return;
    }
    if (this.phase !== 'playing' || !this.activePiece || this.clearingRows.length > 0) return;
    const p = this.activePiece;
    const startY = p.y;
    const targetY = this.getGhostY();
    const dropped = Math.max(0, targetY - startY);
    p.y = targetY;
    if (dropped > 0) {
      this.score += dropped * 2;
      this._updateHighScore();
      this.lastActionWasRotate = false;
    }
    this.audio.sfx.playHardDrop({ xNorm: this._pieceCenterXNorm(p), type: p.type });
    this.effects.addShake(Math.min(6, 2 + dropped * 0.25), 0.1);
    this._lockActivePiece();
  }

  holdPiece() {
    if (
      this.phase !== 'playing' ||
      !this.activePiece ||
      this.holdUsed ||
      this.clearingRows.length > 0
    ) {
      return false;
    }
    const currentType = this.activePiece.type;
    this.holdUsed = true;
    this.audio.sfx.playHold();
    if (this.holdType === null) {
      this.holdType = currentType;
      this._spawnPieceOfType(this.bag.next(), true);
    } else {
      const swapType = this.holdType;
      this.holdType = currentType;
      this._spawnPieceOfType(swapType, false);
    }
    return true;
  }

  _detectTSpin() {
    const p = this.activePiece;
    if (!p || p.type !== 'T' || !this.lastActionWasRotate) return false;
    const cx = p.x + 1;
    const cy = p.y + 1;
    const wrap = this.levelConfig.wrapWalls;
    const corners = [
      [cx - 1, cy - 1],
      [cx + 1, cy - 1],
      [cx - 1, cy + 1],
      [cx + 1, cy + 1],
    ];
    let occupied = 0;
    for (const [x, y] of corners) {
      let wx = x;
      if (wrap) {
        wx = wrapCol(x);
      } else if (x < 0 || x >= COLS) {
        occupied++;
        continue;
      }
      if (y < 0 || y >= TOTAL_ROWS || this.board.grid[y][wx] !== null) {
        occupied++;
      }
    }
    return occupied >= 3;
  }

  _lockActivePiece() {
    const p = this.activePiece;
    if (!p) return;
    const tSpin = this._detectTSpin();
    const xNorm = this._pieceCenterXNorm(p);
    const lockedAbove = this.board.lockPiece(p, this.levelConfig.wrapWalls);

    // Subtle lock burst & chromatic nudge
    this.colorGraph.triggerLockShift(xNorm);
    const cells = getCells(p.type, p.rot);
    const midCell = cells[1] || cells[0];
    const bx =
      ((this.levelConfig.wrapWalls ? wrapCol(p.x + midCell[0]) : p.x + midCell[0]) + 0.5) / COLS;
    const by = (p.y + midCell[1] - BUFFER_ROWS + 0.5) / VISIBLE_ROWS;
    this.effects.spawnBurst(bx, by, this.colorGraph.getPieceToken(p.type), 8, 0.25);

    this.activePiece = null;
    this.cascadeChain = 0;

    if (lockedAbove) {
      this._triggerGameOver();
      return;
    }

    const fullRows = this.board.findFullRows();
    if (fullRows.length > 0) {
      this._beginLineClear(fullRows, { tSpin, isCascade: false });
    } else {
      this.combo = 0;
      this.audio.sfx.playPieceLock({ xNorm, type: p.type, danger: this.danger });
      this._spawnNextPiece();
    }
  }

  _beginLineClear(fullRows, { tSpin = false, isCascade = false } = {}) {
    const prismCount = this.board.countPrismInRows(fullRows);
    this.clearingRows = fullRows;
    this.clearTimer = CLEAR_ANIM_DURATION;
    this._pendingClearMeta = {
      count: fullRows.length,
      tSpin,
      prismCount,
      isCascade,
    };

    if (isCascade) {
      this.cascadeChain += 1;
    }

    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const lineCount = fullRows.length;
    const isDifficult = lineCount === 4 || tSpin;
    const b2bBonus = isDifficult && this.backToBack;
    if (isDifficult) {
      this.backToBack = true;
    } else if (lineCount > 0) {
      this.backToBack = false;
    }

    // Scoring
    const basePoints = tSpin
      ? [0, 800, 1200, 1600, 2000][lineCount] || 1600
      : [0, 100, 300, 500, 800][lineCount] || 800;
    let pts = basePoints * this.levelNumber;
    if (b2bBonus) pts = Math.round(pts * 1.5);
    if (this.combo > 1) pts += 50 * (this.combo - 1) * this.levelNumber;
    if (isCascade) pts += 250 * this.cascadeChain * this.levelNumber;
    if (prismCount > 0) pts += 300 * prismCount * this.levelNumber;
    pts = Math.round(pts * this.difficultyConfig.scoreMultiplier);

    this.score += pts;
    this._updateHighScore();

    // Push back rising garbage on multi-line or prism clears
    if (this.levelConfig.risingGarbage) {
      const pushback =
        ((lineCount >= 2 ? lineCount * this.levelConfig.risingGarbage.pushbackPerLine : 0) +
          prismCount * 3.5) *
        this.difficultyConfig.garbagePushbackMultiplier;
      this.garbageTimer = Math.max(0, this.garbageTimer - pushback);
    }

    // Chromatic Graph & Audio feedback
    if (prismCount > 0) {
      this.colorGraph.triggerPrismShift();
      this.audio.rotateVoice();
      this.prismBannerTimer = 1.6;
    } else if (lineCount >= 4 || tSpin) {
      this.colorGraph.triggerTetrisShift();
      this.audio.rotateVoice();
    } else {
      this.colorGraph.triggerLineClearShift(lineCount, { tSpin, backToBack: b2bBonus });
      this.audio.pulseClearBurst(0.45 + lineCount * 0.15);
    }

    if (this.combo >= 3 && this.combo % 3 === 0) {
      this.colorGraph.triggerComboSurge();
    }

    this.audio.sfx.playLineClear({
      lines: lineCount,
      combo: this.combo,
      tSpin,
      prism: prismCount > 0,
      cascade: this.cascadeChain,
    });

    // Visual effects in normalized board space [0..1, 0..1]
    const midRow = fullRows[Math.floor(fullRows.length / 2)] - BUFFER_ROWS;
    const ny = (midRow + 0.5) / VISIBLE_ROWS;
    const label =
      lineCount === 4
        ? b2bBonus
          ? 'B2B TETRIS!'
          : 'TETRIS!'
        : tSpin
          ? `T-SPIN ×${lineCount}`
          : isCascade
            ? `CASCADE ×${this.cascadeChain}`
            : prismCount > 0
              ? 'PRISM CLEAR!'
              : lineCount === 3
                ? 'TRIPLE'
                : lineCount === 2
                  ? 'DOUBLE'
                  : `+${pts}`;
    const token = lineCount >= 4 || prismCount > 0 ? 'accent' : tSpin ? 'brand' : 'success';
    this.effects.spawnPopup(0.5, Math.max(0.12, ny), label, token);
    this.effects.spawnShockwave(0.5, ny, token, lineCount >= 4 ? 0.65 : 0.4, 0.38);
    this.effects.spawnBurst(0.5, ny, token, 14 + lineCount * 6, 0.55);
    if (lineCount >= 3 || tSpin || prismCount > 0) {
      this.effects.addShake(4 + lineCount * 1.5, 0.2);
    }
  }

  _finishLineClear() {
    const meta = this._pendingClearMeta;
    const rows = this.clearingRows;
    this.clearingRows = [];
    this._pendingClearMeta = null;

    this.board.removeRows(rows);
    this.lines += meta.count;
    this.levelLines += meta.count;

    // Perfect Clear bonus
    if (this.board.isEmpty()) {
      const pcBonus = Math.round(1800 * this.levelNumber * this.difficultyConfig.scoreMultiplier);
      this.score += pcBonus;
      this._updateHighScore();
      this.effects.spawnPopup(0.5, 0.45, 'PERFECT CLEAR!', 'accent');
      this.colorGraph.triggerTetrisShift();
    }

    // Cascade Gravity mode: drop unsupported cells and check for chain clears
    if (this.levelConfig.gravityMode === 'cascade') {
      const moved = this.board.applyCascadeGravity();
      if (moved) {
        this.audio.sfx.playCascadeDrop({ chain: this.cascadeChain + 1 });
        const chainRows = this.board.findFullRows();
        if (chainRows.length > 0) {
          this._beginLineClear(chainRows, { tSpin: false, isCascade: true });
          return;
        }
      }
    }

    // Check stage / level progression
    if (this.levelLines >= this.levelConfig.linesToClear) {
      if (this.classicMode) {
        this.levelLines -= this.levelConfig.linesToClear;
        this.levelNumber += 1;
        this.levelConfig = getClassicLevelConfig(this.levelNumber);
        this.audio.sfx.playLevelUp();
        this.effects.spawnPopup(0.5, 0.35, `LEVEL ${this.levelNumber}!`, 'brand');
        this.onStateChange(this);
        this._spawnNextPiece();
        return;
      }
      this.phase = 'levelClear';
      this.phaseTimer = 1.9;
      this.score += Math.round(500 * this.levelNumber * this.difficultyConfig.scoreMultiplier);
      this._updateHighScore();
      this.audio.sfx.playLevelUp();
      this.colorGraph.triggerTetrisShift();
      this.onStateChange(this);
      return;
    }

    this._spawnNextPiece();
  }

  _triggerGameOver() {
    this.phase = 'gameOver';
    this._updateHighScore();
    this.audio.sfx.playGameOver();
    this.effects.addShake(9, 0.3);
    this.onStateChange(this);
  }

  _updateHighScore() {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      const bucket = this.classicMode ? 'classic' : 'signature';
      const storageKey = this.classicMode ? CLASSIC_HIGH_SCORE_KEY : HIGH_SCORE_KEY;
      this.highScores[bucket] = this.highScore;
      try {
        localStorage.setItem(storageKey, String(this.highScore));
      } catch {
        // ignore storage errors
      }
    }
  }

  /**
   * Fixed-timestep update.
   */
  update(dt) {
    this.effects.update(dt);
    this.wrapPulseLeft = Math.max(0, this.wrapPulseLeft - dt * 2.5);
    this.wrapPulseRight = Math.max(0, this.wrapPulseRight - dt * 2.5);
    this.prismBannerTimer = Math.max(0, this.prismBannerTimer - dt);

    this.danger = this.phase === 'playing' ? this.board.getDangerRatio() : 0;

    // Update ChromaticGraph continuously (even on title/intro so canvas breathes)
    this.colorGraph.update(dt, {
      combo: this.combo,
      danger: this.danger,
      reducedMotion: this.effects.reducedMotion,
    });

    // Update adaptive Tartlet soundtrack telemetry
    this.audio.update(dt, {
      combo: this.combo,
      danger: this.danger,
      backToBack: this.backToBack,
      cascadeChain: this.cascadeChain,
      wrapActive: this.levelConfig.wrapWalls,
      surgePhase: this.levelConfig.gravityMode === 'surge' ? (this.surgeMultiplier - 0.6) / 1.4 : 0,
      pieceXNorm: this._pieceCenterXNorm(),
      pieceYNorm: this._pieceCenterYNorm(),
      playing: this.phase === 'playing',
      prismActive: this.prismBannerTimer > 0,
    });

    if (this.phase === 'levelIntro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'playing';
        if (!this.activePiece) this._spawnNextPiece();
        this.onStateChange(this);
      }
      return;
    }

    if (this.phase === 'levelClear') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        // Carry over clean board or keep stack? Keep stack lowered/cleared cleanly per stage
        this.board.reset();
        this.activePiece = null;
        this._initStage(this.levelNumber + 1, 'levelIntro');
      }
      return;
    }

    if (this.phase !== 'playing') return;

    // Line-clear flash pause
    if (this.clearingRows.length > 0) {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        this._finishLineClear();
      }
      return;
    }

    // DAS / ARR horizontal auto-shift
    const desiredDir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (desiredDir !== 0) {
      if (desiredDir !== this._dasDir) {
        this._dasDir = desiredDir;
        this._dasTimer = 0;
        this._arrTimer = 0;
      } else {
        this._dasTimer += dt;
        if (this._dasTimer >= DAS_DELAY) {
          this._arrTimer += dt;
          while (this._arrTimer >= ARR_INTERVAL) {
            this._arrTimer -= ARR_INTERVAL;
            if (!this.moveHorizontal(desiredDir)) break;
          }
        }
      }
    } else {
      this._dasDir = 0;
      this._dasTimer = 0;
      this._arrTimer = 0;
    }

    // Rising garbage timer
    if (this.levelConfig.risingGarbage) {
      const interval = Math.max(
        4.5,
        this.levelConfig.risingGarbage.interval * this.difficultyConfig.garbageIntervalMultiplier
      );
      this.garbageTimer += dt;
      this.garbageProgress = Math.min(1, this.garbageTimer / interval);
      if (this.garbageTimer >= interval) {
        this.garbageTimer = 0;
        this.garbageProgress = 0;
        // Shift gap slightly so garbage rows feel organic
        const gap = (this.lastGarbageGap + 1 + Math.floor(Math.random() * (COLS - 2))) % COLS;
        this.lastGarbageGap = gap;
        const effectivePrismRate = Math.min(
          0.6,
          this.levelConfig.prismRate * this.difficultyConfig.prismRateMultiplier
        );
        const includePrism = Math.random() < effectivePrismRate;
        const overflow = this.board.addGarbageRow(gap, includePrism);
        this.audio.sfx.playGarbageRise({ danger: this.danger });
        this.effects.addShake(3.5, 0.14);
        // Lift active piece up 1 row if it now overlaps the shifted stack
        if (
          this.activePiece &&
          !this.board.canPlace(
            this.activePiece.type,
            this.activePiece.rot,
            this.activePiece.x,
            this.activePiece.y,
            this.levelConfig.wrapWalls
          )
        ) {
          this.activePiece.y = Math.max(0, this.activePiece.y - 1);
        }
        if (overflow) {
          this._triggerGameOver();
          return;
        }
      }
    } else {
      this.garbageProgress = 0;
    }

    // Surge wave gravity modulation
    if (this.levelConfig.gravityMode === 'surge') {
      this.surgeTime += dt;
      this.surgeMultiplier = 1.15 + 0.75 * Math.sin(this.surgeTime * 1.4);
    } else {
      this.surgeMultiplier = 1;
    }

    // Gravity drop & lock delay
    if (!this.activePiece) return;
    const baseInterval = Math.max(
      0.045,
      this.levelConfig.baseFallInterval /
        (this.surgeMultiplier * this.difficultyConfig.speedMultiplier)
    );
    const fallInterval = this.keys.down ? Math.min(0.045, baseInterval * 0.15) : baseInterval;

    if (this._isGrounded()) {
      this.lockTimer += dt;
      if (this.lockTimer >= this.difficultyConfig.lockDelay) {
        this._lockActivePiece();
      }
    } else {
      this.lockTimer = 0;
      this.fallAccum += dt;
      while (this.fallAccum >= fallInterval) {
        this.fallAccum -= fallInterval;
        if (
          this.board.canPlace(
            this.activePiece.type,
            this.activePiece.rot,
            this.activePiece.x,
            this.activePiece.y + 1,
            this.levelConfig.wrapWalls
          )
        ) {
          this.activePiece.y += 1;
          this.lastActionWasRotate = false;
          if (this.keys.down) {
            this.score += 1;
            this._updateHighScore();
          }
        } else {
          break;
        }
      }
    }
  }
}
