import { test, expect } from '@playwright/test';

function attachErrorTrackers(page) {
  const pageErrors = [];
  const consoleErrors = [];
  const failedResponses = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      consoleErrors.push(text);
    } else if (msg.type() === 'warning' && text.includes('Tartlet worker unavailable')) {
      consoleErrors.push(text);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  return { pageErrors, consoleErrors, failedResponses };
}

test.describe('Chromatic Tetris E2E Suite', () => {
  test('boots cleanly with zero uncaught errors and renders canvas + HUD', async ({ page }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    await expect(page.locator('#overlay-title')).toHaveText('Chromatic Tetris');
    await expect(page.locator('#btn-primary')).toBeVisible();
    await expect(page.locator('#game-canvas')).toBeVisible();

    const canvasColor = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-canvas').trim()
    );
    expect(canvasColor.length).toBeGreaterThan(0);

    const hasPixels = await page.evaluate(() => {
      const c = document.getElementById('game-canvas');
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(0, 0, 100, 100).data;
      return data.some((v, idx) => idx % 4 !== 3 && v > 0);
    });
    expect(hasPixels).toBe(true);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('Spectrum theme picker lists all 11 ThemeCAD themes and supports Lock Theme', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('.theme-dropdown summary').click();
    const options = page.locator('#theme-list .theme-option');
    await expect(options).toHaveCount(11);

    await page.locator('#toggle-lock-theme').check();
    await page.locator('.theme-option[data-theme-id="questLog"]').click();

    const statusLabel = await page.evaluate(() => window.__chromatic.colorGraph.getStatusLabel());
    expect(statusLabel).toContain('Quest Log');
    expect(statusLabel).toContain('Locked');

    await page.locator('#toggle-lock-theme').uncheck();
    const unlockedLabel = await page.evaluate(() => window.__chromatic.colorGraph.getStatusLabel());
    expect(unlockedLabel).not.toContain('Locked');

    expect(pageErrors).toEqual([]);
  });

  test('Tartlet soundtrack loads cleanly and Synth drawer / Mute toggle work', async ({ page }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('#btn-primary').click();

    await page.locator('#btn-audio-drawer').click();
    await expect(page.locator('#audio-drawer')).toBeVisible();
    await expect(page.locator('#soundtrack-player')).toBeVisible();

    await page.waitForFunction(() => {
      const p = document.getElementById('soundtrack-player');
      return p && p.source && p.source.includes('setcpm');
    });

    const diagErrors = await page.evaluate(() => {
      const p = document.getElementById('soundtrack-player');
      return (p.diagnostics || []).filter((d) => d.severity === 'error');
    });
    expect(diagErrors).toEqual([]);

    await page.locator('#btn-mute').click();
    await expect(page.locator('#btn-mute')).toHaveText('Sound: Off');
    await page.locator('#btn-mute').click();
    await expect(page.locator('#btn-mute')).toHaveText('Sound: On');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('core gameplay: move, rotate, hold, hard drop, pause/resume, and line clear', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('#btn-primary').click();
    await page.keyboard.press('Space'); // skip intro
    await expect(page.locator('#game-overlay')).toBeHidden();

    const start = await page.evaluate(() => ({
      phase: window.__chromatic.game.phase,
      x: window.__chromatic.game.activePiece.x,
      rot: window.__chromatic.game.activePiece.rot,
      type: window.__chromatic.game.activePiece.type,
    }));
    expect(start.phase).toBe('playing');

    // Move right & rotate
    await page.keyboard.press('ArrowRight');
    const afterRight = await page.evaluate(() => window.__chromatic.game.activePiece.x);
    expect(afterRight).toBe(start.x + 1);

    await page.keyboard.press('ArrowUp');
    const afterRot = await page.evaluate(() => window.__chromatic.game.activePiece.rot);
    if (start.type !== 'O') {
      expect(afterRot).toBe(1);
    }

    // Hold piece
    await page.keyboard.press('c');
    const holdType = await page.evaluate(() => window.__chromatic.game.holdType);
    expect(holdType).toBe(start.type);

    // Pause & resume
    await page.keyboard.press('p');
    await expect(page.locator('#overlay-title')).toHaveText('Paused');
    await page.keyboard.press('p');
    await expect(page.locator('#game-overlay')).toBeHidden();

    // Fill bottom row except 1 cell and hard-drop an I-piece to clear it
    const clearResult = await page.evaluate(() => {
      const g = window.__chromatic.game;
      g.loadLevel(1, 'playing');
      const bottomRow = g.board.grid.length - 1;
      for (let c = 0; c < 10; c++) {
        if (c < 6) g.board.grid[bottomRow][c] = { type: 'J', prism: false };
      }
      g.activePiece = { type: 'I', rot: 0, x: 6, y: 0, prismCellIndex: 0 };
      g.hardDrop();
      // Advance past clear animation
      for (let i = 0; i < 30; i++) g.update(0.02);
      return { lines: g.lines, score: g.score, combo: g.combo };
    });

    expect(clearResult.lines).toBe(1);
    expect(clearResult.score).toBeGreaterThan(300);
    expect(clearResult.combo).toBeGreaterThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });

  test('special rules: wrap walls, cascade gravity, rising garbage, and stage progression', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    // 1. Stage 2: Cylindrical Wrap Walls
    const wrapResult = await page.evaluate(() => {
      const g = window.__chromatic.game;
      g.loadLevel(2, 'playing');
      g.activePiece = { type: 'T', rot: 0, x: 0, y: 4, prismCellIndex: -1 };
      const moved = g.moveHorizontal(-1);
      return {
        moved,
        x: g.activePiece.x,
        label: g.getWallsLabel(),
      };
    });
    expect(wrapResult.label).toBe('WRAP WALLS');
    expect(wrapResult.moved).toBe(true);
    expect(wrapResult.x).toBe(9);

    // 2. Stage 3: Cascade Gravity drops floating blocks to trigger chain clear
    const cascadeResult = await page.evaluate(() => {
      const g = window.__chromatic.game;
      g.loadLevel(3, 'playing');
      const rows = g.board.grid.length;
      // Row rows-1: full except col 0
      for (let c = 1; c < 10; c++) {
        g.board.grid[rows - 1][c] = { type: 'J', prism: false };
      }
      // Row rows-2: full except col 0 and col 5
      for (let c = 1; c < 10; c++) {
        if (c !== 5) g.board.grid[rows - 2][c] = { type: 'L', prism: false };
      }
      // Floating block at rows-4, col 5 that drops into the col-5 gap after first clear
      g.board.grid[rows - 4][5] = { type: 'O', prism: false };

      // Vertical I-piece (rot: 1 -> column offset +2, so x = -2 places it cleanly in col 0)
      g.activePiece = { type: 'I', rot: 1, x: -2, y: 0, prismCellIndex: -1 };
      g.hardDrop();
      for (let i = 0; i < 60; i++) g.update(0.02);
      return {
        lines: g.lines,
        cascadeChain: g.cascadeChain,
        label: g.getGravityLabel(),
      };
    });
    expect(cascadeResult.label).toBe('CASCADE GRAVITY');
    expect(cascadeResult.lines).toBe(2);
    expect(cascadeResult.cascadeChain).toBeGreaterThanOrEqual(1);

    // 3. Stage 4: Rising Garbage inserts a bottom row after interval
    const garbageResult = await page.evaluate(() => {
      const g = window.__chromatic.game;
      g.loadLevel(4, 'playing');
      g.activePiece = { type: 'O', rot: 0, x: 4, y: 0, prismCellIndex: -1 };
      const rows = g.board.grid.length;
      const beforeCount = g.board.grid[rows - 1].filter(Boolean).length;
      g.garbageTimer = g.levelConfig.risingGarbage.interval - 0.05;
      g.update(0.1);
      const afterCount = g.board.grid[rows - 1].filter(Boolean).length;
      return {
        beforeCount,
        afterCount,
        label: g.getThreatLabel(),
      };
    });
    expect(garbageResult.label).toBe('RISING GARBAGE');
    expect(garbageResult.beforeCount).toBe(0);
    expect(garbageResult.afterCount).toBe(9);

    // 4. Stage clear progression
    const clearStageResult = await page.evaluate(() => {
      const g = window.__chromatic.game;
      g.loadLevel(1, 'playing');
      g.levelLines = g.levelConfig.linesToClear - 1;
      const bottomRow = g.board.grid.length - 1;
      for (let c = 0; c < 6; c++) {
        g.board.grid[bottomRow][c] = { type: 'S', prism: false };
      }
      g.activePiece = { type: 'I', rot: 0, x: 6, y: 0, prismCellIndex: -1 };
      g.hardDrop();
      for (let i = 0; i < 30; i++) g.update(0.02);
      return { phase: g.phase, score: g.score };
    });
    expect(clearStageResult.phase).toBe('levelClear');
    await expect(page.locator('#overlay-title')).toHaveText('Stage 1 Clear!');

    expect(pageErrors).toEqual([]);
  });

  test('theme transitions maintain WCAG contrast, high chroma, and smooth continuity', async ({
    page,
  }) => {
    const { pageErrors } = attachErrorTrackers(page);
    await page.goto('/');

    const report = await page.evaluate(() => {
      function oklabToLin(c) {
        const l_ = c.L + 0.3963377774 * c.a + 0.2158037573 * c.b;
        const m_ = c.L - 0.1055613458 * c.a - 0.0638541728 * c.b;
        const s_ = c.L - 0.0894841775 * c.a - 1.291485548 * c.b;
        const l = l_ * l_ * l_;
        const m = m_ * m_ * m_;
        const s = s_ * s_ * s_;
        return [
          +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
          -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
          -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
        ];
      }
      function lum(c) {
        const [r, g, b] = oklabToLin(c);
        const cl = (v) => Math.max(0, Math.min(1, v));
        return 0.2126 * cl(r) + 0.7152 * cl(g) + 0.0722 * cl(b);
      }
      function contrast(a, b) {
        const la = lum(a);
        const lb = lum(b);
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      }
      function oklabDist(a, b) {
        return Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b);
      }

      const cg = window.__chromatic.colorGraph;
      const g = window.__chromatic.game;
      let minTextCanvas = Infinity;
      let minTextSurface1 = Infinity;
      let minPieceCanvas = Infinity;
      let minCanvasChroma = Infinity;
      let maxCanvasStep = 0;

      for (let lvl = 1; lvl <= 10; lvl++) {
        g.loadLevel(lvl, 'playing');
        cg.setLocked(false);
        for (const danger of [0, 0.8]) {
          let prevCanvas = null;
          for (let step = 0; step <= 40; step++) {
            cg.edgeProgress = step / 40;
            cg.update(0.0001, { combo: danger > 0 ? 6 : 0, danger });
            const c = cg.current;
            const crText = contrast(c.text, c.canvas);
            const crSurf = contrast(c.text, c.surface1);
            const crPiece = Math.min(
              contrast(c.brick1, c.canvas),
              contrast(c.brick2, c.canvas),
              contrast(c.brick3, c.canvas),
              contrast(c.brick4, c.canvas),
              contrast(c.brick5, c.canvas),
              contrast(c.brick6, c.canvas),
              contrast(c.accent, c.canvas)
            );
            const canvasChroma = Math.hypot(c.canvas.a, c.canvas.b);
            if (crText < minTextCanvas) minTextCanvas = crText;
            if (crSurf < minTextSurface1) minTextSurface1 = crSurf;
            if (crPiece < minPieceCanvas) minPieceCanvas = crPiece;
            if (canvasChroma < minCanvasChroma) minCanvasChroma = canvasChroma;
            if (prevCanvas) {
              maxCanvasStep = Math.max(maxCanvasStep, oklabDist(prevCanvas, c.canvas));
            }
            prevCanvas = { ...c.canvas };
          }
        }
      }

      // Smooth prism shift without single-frame jump
      g.loadLevel(1, 'playing');
      cg.dangerWeight = 0;
      cg.comboEnergy = 0;
      cg.edgeProgress = 0.4;
      cg.update(0.0001, { combo: 0, danger: 0 });
      const beforePrism = { ...cg.current.canvas };
      cg.triggerPrismShift();
      cg.update(0.0001, { combo: 0, danger: 0 });
      const prismJump = oklabDist(beforePrism, cg.current.canvas);

      // Forbidden cross-polarity biome rejected
      cg.setBiome(['hydroZone', 'powerUp']);
      const forbiddenAllowed = cg.isTransitionAllowed('hydroZone', 'powerUp');
      const resolvedTarget = cg.targetVertex;

      return {
        minTextCanvas,
        minTextSurface1,
        minPieceCanvas,
        minCanvasChroma,
        maxCanvasStep,
        prismJump,
        forbiddenAllowed,
        resolvedTarget,
      };
    });

    expect(report.minTextCanvas).toBeGreaterThanOrEqual(7.0);
    expect(report.minTextSurface1).toBeGreaterThanOrEqual(5.5);
    expect(report.minPieceCanvas).toBeGreaterThanOrEqual(4.5);
    expect(report.minCanvasChroma).toBeGreaterThanOrEqual(0.065);
    expect(report.maxCanvasStep).toBeLessThan(0.04);
    expect(report.prismJump).toBeLessThan(0.01);
    expect(report.forbiddenAllowed).toBe(false);
    expect(report.resolvedTarget).not.toBe('powerUp');
    expect(pageErrors).toEqual([]);
  });

  test('adaptive Tartlet audio responds to piece position, combos, back-to-back, and rotates voices', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    await page.locator('#btn-primary').click();
    await page.keyboard.press('Space');

    await page.waitForFunction(() => {
      const p = document.getElementById('soundtrack-player');
      return p && p.playing && p.source.includes('piece:') && p.source.includes('cascade:');
    });

    const report = await page.evaluate(() => {
      const { game, audio } = window.__chromatic;
      const stepAudio = (steps = 8) => {
        for (let i = 0; i < steps; i++) game.update(0.05);
      };

      stepAudio(8);
      const baseParams = audio.getLastParams();
      const voice0 = audio.pieceVoiceIndex;

      // Rotate voice + activate Back-to-Back & combo
      audio.rotateVoice();
      game.combo = 3;
      game.backToBack = true;
      stepAudio(10);
      const hotParams = audio.getLastParams();
      const voice1 = audio.pieceVoiceIndex;

      return { voice0, voice1, baseParams, hotParams };
    });

    expect(report.voice0).toBe(0);
    expect(report.voice1).toBe(1);
    expect(report.baseParams.piecePly).toBe(1);
    expect(report.baseParams.cascadeGain).toBe(0);
    expect(report.hotParams.piecePly).toBe(2);
    expect(report.hotParams.cascadeGain).toBeGreaterThan(0.05);
    expect(report.hotParams.pieceShape).toBeGreaterThan(0.1);
    expect(report.hotParams.pieceFshift).toBeGreaterThan(20);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('ThemeCAD & Tartlet documentation page is wired into UI and renders cleanly', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors, failedResponses } = attachErrorTrackers(page);
    await page.goto('/');

    const docsLink = page.locator('#link-docs');
    await expect(docsLink).toBeVisible();
    await docsLink.click();

    await expect(page).toHaveURL(/\/docs\/tartlet-and-themecad\.html$/);
    await expect(page.locator('h1')).toContainText('ThemeCAD & Tartlet');
    await expect(page.locator('#theme-swatch-grid .swatch-card')).toHaveCount(11);

    await page.locator('#theme-swatch-grid .swatch-card[data-theme-id="powerUp"]').click();
    const appliedTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    expect(appliedTheme).toBe('powerUp');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });
});
