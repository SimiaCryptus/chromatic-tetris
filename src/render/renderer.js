import { COLS, VISIBLE_ROWS, BUFFER_ROWS, getCells, wrapCol } from '../game/tetrominoes.js';

/**
 * HiDPI Canvas 2D renderer for Chromatic Tetris.
 * Zero hardcoded color literals — every stroke, fill, glow, and bevel is driven
 * live by ChromaticGraph OKLab tokens.
 */

export const CANVAS_W = 800;
export const CANVAS_H = 880;
const CELL = 40;
const WELL_X = 200;
const WELL_Y = 40;
const WELL_W = COLS * CELL; // 400
const WELL_H = VISIBLE_ROWS * CELL; // 800

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.time = 0;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = CANVAS_W * this.dpr;
    this.canvas.height = CANVAS_H * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  render(frameDt, game, colorGraph) {
    this.time += frameDt;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Clear outer backdrop with live OKLab canvas color
    ctx.fillStyle = colorGraph.get('canvas');
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle radial ambient glow behind the well
    const bgGrad = ctx.createRadialGradient(
      WELL_X + WELL_W * 0.5,
      WELL_Y + WELL_H * 0.4,
      40,
      WELL_X + WELL_W * 0.5,
      WELL_Y + WELL_H * 0.5,
      500
    );
    bgGrad.addColorStop(0, colorGraph.get('brand', 0.12 + colorGraph.comboEnergy * 0.1));
    bgGrad.addColorStop(0.6, colorGraph.get('surface1', 0.25));
    bgGrad.addColorStop(1, colorGraph.get('canvas', 0));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const shake = game.effects.getShakeOffset();
    ctx.save();
    ctx.translate(shake.x, shake.y);

    this._drawLeftSidebar(ctx, game, colorGraph);
    this._drawRightSidebar(ctx, game, colorGraph);
    this._drawWell(ctx, game, colorGraph);
    this._drawEffects(ctx, game, colorGraph);

    ctx.restore();
  }

  _drawPanel(ctx, x, y, w, h, title, colorGraph) {
    ctx.fillStyle = colorGraph.get('surface1', 0.92);
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = colorGraph.get('border', 0.55);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (title) {
      ctx.fillStyle = colorGraph.get('textMuted');
      ctx.font = '700 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(title, x + 14, y + 12);
    }
  }

  _drawMiniPiece(ctx, type, cx, cy, size, colorGraph, dimmed = false) {
    if (!type) return;
    const cells = getCells(type, 0);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of cells) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const pw = (maxX - minX + 1) * size;
    const ph = (maxY - minY + 1) * size;
    const ox = cx - pw / 2 - minX * size;
    const oy = cy - ph / 2 - minY * size;

    for (const [x, y] of cells) {
      this._drawCell(ctx, ox + x * size, oy + y * size, size, type, colorGraph, {
        alpha: dimmed ? 0.35 : 1,
        prism: false,
      });
    }
  }

  _drawLeftSidebar(ctx, game, colorGraph) {
    const x = 22;
    const w = 158;

    // HOLD panel
    this._drawPanel(ctx, x, 40, w, 140, 'HOLD  [C]', colorGraph);
    if (game.holdType) {
      this._drawMiniPiece(ctx, game.holdType, x + w / 2, 118, 24, colorGraph, game.holdUsed);
    } else {
      ctx.fillStyle = colorGraph.get('textMuted', 0.45);
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EMPTY', x + w / 2, 118);
    }

    // STAGE / LEVEL PROGRESS panel
    const progressTitle = game.classicMode ? 'LEVEL PROGRESS' : 'STAGE PROGRESS';
    const progressSub = game.classicMode ? 'LINES TO NEXT LEVEL' : 'LINES TO NEXT STAGE';
    this._drawPanel(ctx, x, 198, w, 178, progressTitle, colorGraph);
    const goal = game.levelConfig.linesToClear;
    const done = Math.min(goal, game.levelLines);
    const ratio = goal > 0 ? done / goal : 0;

    ctx.fillStyle = colorGraph.get('text');
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${done} / ${goal}`, x + 14, 232);

    ctx.fillStyle = colorGraph.get('textMuted');
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(progressSub, x + 14, 260);

    // Progress bar
    const barX = x + 14;
    const barY = 282;
    const barW = w - 28;
    const barH = 10;
    ctx.fillStyle = colorGraph.get('surface2');
    roundRect(ctx, barX, barY, barW, barH, 5);
    ctx.fill();
    if (ratio > 0) {
      ctx.fillStyle = colorGraph.get('brand');
      roundRect(ctx, barX, barY, Math.max(8, barW * ratio), barH, 5);
      ctx.fill();
    }

    // Back-to-Back & Voice status
    ctx.fillStyle = game.backToBack ? colorGraph.get('accent') : colorGraph.get('textMuted', 0.65);
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(game.backToBack ? '★ BACK-TO-BACK' : 'B2B READY', x + 14, 308);

    ctx.fillStyle = colorGraph.get('textMuted');
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(`SYNTH: ${game.audio.getActiveVoiceName()}`, x + 14, 334);

    // CONTROLS legend panel
    this._drawPanel(ctx, x, 394, w, 210, 'CONTROLS', colorGraph);
    const hints = [
      ['← / →', 'Move'],
      ['↑ / X', 'Rotate CW'],
      ['Z', 'Rotate CCW'],
      ['↓', 'Soft Drop'],
      ['SPACE', 'Hard Drop'],
      ['C / Shift', 'Hold'],
      ['P / Esc', 'Pause'],
    ];
    ctx.font = '600 11px system-ui, sans-serif';
    hints.forEach(([key, desc], idx) => {
      const hy = 428 + idx * 23;
      ctx.textAlign = 'left';
      ctx.fillStyle = colorGraph.get('brand');
      ctx.fillText(key, x + 14, hy);
      ctx.textAlign = 'right';
      ctx.fillStyle = colorGraph.get('textMuted');
      ctx.fillText(desc, x + w - 14, hy);
    });
  }

  _drawRightSidebar(ctx, game, colorGraph) {
    const x = 620;
    const w = 158;

    // NEXT queue panel (count calibrated by difficulty: 4 at Normal, 3/2/1 at Challenge tiers)
    const previewCount = game.difficultyConfig?.nextQueueCount ?? 4;
    this._drawPanel(
      ctx,
      x,
      40,
      w,
      390,
      previewCount < 4 ? `NEXT QUEUE (${previewCount})` : 'NEXT QUEUE',
      colorGraph
    );
    const nextQueue = game.getNextQueue(previewCount);
    for (let i = 0; i < nextQueue.length; i++) {
      const cy = 104 + i * 86;
      const sz = i === 0 ? 24 : 20;
      if (i > 0) {
        ctx.strokeStyle = colorGraph.get('border', 0.25);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 18, cy - 43);
        ctx.lineTo(x + w - 18, cy - 43);
        ctx.stroke();
      }
      this._drawMiniPiece(ctx, nextQueue[i], x + w / 2, cy, sz, colorGraph, false);
    }

    // LIVE SPECTRUM panel
    this._drawPanel(ctx, x, 448, w, 156, 'LIVE SPECTRUM', colorGraph);
    const swatchKeys = ['brick1', 'brick2', 'brick3', 'brick4', 'brick5', 'brick6'];
    const sw = 18;
    const gap = 4;
    const startX = x + (w - (swatchKeys.length * sw + (swatchKeys.length - 1) * gap)) / 2;
    swatchKeys.forEach((key, i) => {
      ctx.fillStyle = colorGraph.get(key);
      roundRect(ctx, startX + i * (sw + gap), 484, sw, 26, 4);
      ctx.fill();
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = colorGraph.get('text');
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(colorGraph.getStatusLabel(), x + 14, 524, w - 28);

    // Danger meter
    ctx.fillStyle = game.danger > 0.5 ? colorGraph.get('danger') : colorGraph.get('textMuted');
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(`DANGER: ${Math.round(game.danger * 100)}%`, x + 14, 548);

    const dBarX = x + 14;
    const dBarY = 568;
    const dBarW = w - 28;
    ctx.fillStyle = colorGraph.get('surface2');
    roundRect(ctx, dBarX, dBarY, dBarW, 8, 4);
    ctx.fill();
    if (game.danger > 0.01) {
      ctx.fillStyle = game.danger > 0.5 ? colorGraph.get('danger') : colorGraph.get('gravity');
      roundRect(ctx, dBarX, dBarY, Math.max(6, dBarW * game.danger), 8, 4);
      ctx.fill();
    }
  }

  _drawWell(ctx, game, colorGraph) {
    // Well backdrop
    ctx.fillStyle = colorGraph.get('surface1', 0.94);
    roundRect(ctx, WELL_X, WELL_Y, WELL_W, WELL_H, 10);
    ctx.fill();

    ctx.save();
    roundRect(ctx, WELL_X, WELL_Y, WELL_W, WELL_H, 10);
    ctx.clip();

    // Danger atmospheric glow at top of well
    if (game.danger > 0.05) {
      const pulse = 0.65 + 0.35 * Math.sin(this.time * (5 + game.danger * 8));
      const dGrad = ctx.createLinearGradient(0, WELL_Y, 0, WELL_Y + WELL_H * 0.45);
      dGrad.addColorStop(0, colorGraph.get('danger', 0.32 * game.danger * pulse));
      dGrad.addColorStop(1, colorGraph.get('danger', 0));
      ctx.fillStyle = dGrad;
      ctx.fillRect(WELL_X, WELL_Y, WELL_W, WELL_H * 0.45);
    }

    // Surge wave subtle background pulse
    if (game.levelConfig.gravityMode === 'surge') {
      const waveY = WELL_Y + ((this.time * 90) % WELL_H);
      const sGrad = ctx.createLinearGradient(0, waveY - 60, 0, waveY + 60);
      sGrad.addColorStop(0, colorGraph.get('gravity', 0));
      sGrad.addColorStop(0.5, colorGraph.get('gravity', 0.1));
      sGrad.addColorStop(1, colorGraph.get('gravity', 0));
      ctx.fillStyle = sGrad;
      ctx.fillRect(WELL_X, waveY - 60, WELL_W, 120);
    }

    // Subtle 10x20 grid lines
    ctx.strokeStyle = colorGraph.get('border', 0.16);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      const gx = WELL_X + c * CELL + 0.5;
      ctx.moveTo(gx, WELL_Y);
      ctx.lineTo(gx, WELL_Y + WELL_H);
    }
    for (let r = 1; r < VISIBLE_ROWS; r++) {
      const gy = WELL_Y + r * CELL + 0.5;
      ctx.moveTo(WELL_X, gy);
      ctx.lineTo(WELL_X + WELL_W, gy);
    }
    ctx.stroke();

    // Locked board cells
    const clearingSet = new Set(game.clearingRows);
    const clearRatio = game.clearingRows.length > 0 ? game.clearTimer / 0.22 : 0;

    for (let r = BUFFER_ROWS; r < BUFFER_ROWS + VISIBLE_ROWS; r++) {
      const visRow = r - BUFFER_ROWS;
      const isClearing = clearingSet.has(r);
      for (let c = 0; c < COLS; c++) {
        const cell = game.board.grid[r][c];
        if (!cell) continue;
        const px = WELL_X + c * CELL;
        const py = WELL_Y + visRow * CELL;
        if (isClearing) {
          ctx.fillStyle = colorGraph.get('accent', 0.3 + clearRatio * 0.7);
          roundRect(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 6);
          ctx.fill();
        } else {
          this._drawCell(ctx, px, py, CELL, cell.type, colorGraph, {
            prism: cell.prism,
            alpha: 1,
          });
        }
      }
    }

    // Ghost piece + Active piece
    if (game.activePiece && game.clearingRows.length === 0) {
      const p = game.activePiece;
      const cells = getCells(p.type, p.rot);
      const ghostY = game.getGhostY();
      const wrap = game.levelConfig.wrapWalls;

      // Ghost drop preview (opacity calibrated by difficulty; disabled on Insane)
      const ghostOpacity = game.difficultyConfig?.ghostOpacity ?? 1;
      if (ghostOpacity > 0 && ghostY > p.y) {
        const fillAlpha = Math.min(0.4, 0.18 * ghostOpacity);
        const strokeAlpha = Math.min(0.95, 0.65 * ghostOpacity);
        for (let i = 0; i < cells.length; i++) {
          let cx = p.x + cells[i][0];
          const cy = ghostY + cells[i][1] - BUFFER_ROWS;
          if (wrap) cx = wrapCol(cx);
          if (cy < 0 || cy >= VISIBLE_ROWS) continue;
          const px = WELL_X + cx * CELL;
          const py = WELL_Y + cy * CELL;
          ctx.fillStyle = colorGraph.getPieceColor(p.type, { alpha: fillAlpha });
          ctx.strokeStyle = colorGraph.getPieceColor(p.type, { alpha: strokeAlpha });
          ctx.lineWidth = 2;
          roundRect(ctx, px + 3, py + 3, CELL - 6, CELL - 6, 6);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Active falling piece (subtle pulse as lock delay nears completion)
      const lockPulse = game.lockTimer > 0 ? 0.12 * Math.sin(this.time * 24) : 0;
      for (let i = 0; i < cells.length; i++) {
        let cx = p.x + cells[i][0];
        const cy = p.y + cells[i][1] - BUFFER_ROWS;
        if (wrap) cx = wrapCol(cx);
        if (cy < 0 || cy >= VISIBLE_ROWS) continue;
        this._drawCell(ctx, WELL_X + cx * CELL, WELL_Y + cy * CELL, CELL, p.type, colorGraph, {
          prism: i === p.prismCellIndex,
          dL: lockPulse,
          alpha: 1,
        });
      }
    }

    // Rising garbage pressure bar at the bottom of the well
    if (game.levelConfig.risingGarbage && game.garbageProgress > 0.01) {
      const gh = 6;
      const gw = WELL_W * game.garbageProgress;
      ctx.fillStyle = colorGraph.get('danger', 0.85);
      ctx.fillRect(WELL_X, WELL_Y + WELL_H - gh, gw, gh);
    }

    // Wrap-wall portal edge beams
    if (game.levelConfig.wrapWalls) {
      const leftAlpha = 0.45 + game.wrapPulseLeft * 0.55 + 0.12 * Math.sin(this.time * 4);
      const rightAlpha =
        0.45 + game.wrapPulseRight * 0.55 + 0.12 * Math.sin(this.time * 4 + Math.PI);
      const lGrad = ctx.createLinearGradient(WELL_X, 0, WELL_X + 16, 0);
      lGrad.addColorStop(0, colorGraph.get('portal', Math.min(1, leftAlpha)));
      lGrad.addColorStop(1, colorGraph.get('portal', 0));
      ctx.fillStyle = lGrad;
      ctx.fillRect(WELL_X, WELL_Y, 16, WELL_H);

      const rGrad = ctx.createLinearGradient(WELL_X + WELL_W, 0, WELL_X + WELL_W - 16, 0);
      rGrad.addColorStop(0, colorGraph.get('portal', Math.min(1, rightAlpha)));
      rGrad.addColorStop(1, colorGraph.get('portal', 0));
      ctx.fillStyle = rGrad;
      ctx.fillRect(WELL_X + WELL_W - 16, WELL_Y, 16, WELL_H);
    }

    ctx.restore();

    // Well border frame
    ctx.strokeStyle = game.levelConfig.wrapWalls
      ? colorGraph.get('portal', 0.85)
      : colorGraph.get('border', 0.8);
    ctx.lineWidth = 2;
    roundRect(ctx, WELL_X, WELL_Y, WELL_W, WELL_H, 10);
    ctx.stroke();
  }

  _drawCell(ctx, x, y, size, type, colorGraph, { prism = false, alpha = 1, dL = 0 } = {}) {
    const pad = Math.max(1.5, size * 0.06);
    const rx = x + pad;
    const ry = y + pad;
    const rw = size - pad * 2;
    const rh = size - pad * 2;
    const rad = Math.max(3, size * 0.16);

    const hueShift = prism ? (this.time * 160) % 360 : 0;
    const fill = colorGraph.getPieceColor(type, { alpha, dL, hueShift });
    const hi = colorGraph.getPieceColor(type, { alpha, dL: dL + 0.14, hueShift });
    const lo = colorGraph.getPieceColor(type, { alpha, dL: dL - 0.14, hueShift });

    // Base fill
    ctx.fillStyle = fill;
    roundRect(ctx, rx, ry, rw, rh, rad);
    ctx.fill();

    // Top-left bevel highlight
    ctx.fillStyle = hi;
    roundRect(ctx, rx + 2, ry + 2, rw - 4, rh * 0.34, rad * 0.6);
    ctx.fill();

    // Bottom edge shade
    ctx.strokeStyle = lo;
    ctx.lineWidth = 1.5;
    roundRect(ctx, rx + 0.5, ry + 0.5, rw - 1, rh - 1, rad);
    ctx.stroke();

    // Shimmering Prism diamond core
    if (prism) {
      const cx = x + size / 2;
      const cy = y + size / 2;
      const r = size * 0.24;
      ctx.fillStyle = colorGraph.get('text', 0.92 * alpha);
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawEffects(ctx, game, colorGraph) {
    // Shockwaves (stored in normalized well coords)
    for (const s of game.effects.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      const sx = WELL_X + s.x * WELL_W;
      const sy = WELL_Y + s.y * WELL_H;
      ctx.strokeStyle = colorGraph.get(s.token, alpha * 0.8);
      ctx.lineWidth = 3 * alpha + 1;
      ctx.beginPath();
      ctx.arc(sx, sy, s.radius * WELL_W * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Particles
    for (const p of game.effects.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      const px = WELL_X + p.x * WELL_W;
      const py = WELL_Y + p.y * WELL_H;
      ctx.fillStyle = colorGraph.get(p.token, alpha);
      ctx.beginPath();
      ctx.arc(px, py, p.size * alpha + 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating popups
    for (const pop of game.effects.popups) {
      const alpha = Math.max(0, Math.min(1, (pop.life / pop.maxLife) * 1.3));
      const px = WELL_X + pop.x * WELL_W;
      const py = WELL_Y + pop.y * WELL_H;
      ctx.font = '800 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = colorGraph.get('canvas', alpha * 0.75);
      ctx.fillText(pop.text, px + 2, py + 2);
      ctx.fillStyle = colorGraph.get(pop.token, alpha);
      ctx.fillText(pop.text, px, py);
    }
  }
}
