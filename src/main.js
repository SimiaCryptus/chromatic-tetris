import { themes } from '../themes.js';
import { ChromaticGraph } from './color/chromaticGraph.js';
import { createThemeSync } from './color/themeSync.js';
import { AudioManager } from './audio/audioManager.js';
import { createAudioSync } from './audio/audioSync.js';
import { createUrlSettings, parsers } from './urlSettings.js';
import { createDifficultySync, DEFAULT_DIFFICULTY, normalizeDifficulty } from './difficultySync.js';
import { getDifficultyConfig } from './game/difficultyConfig.js';
import { LEVELS } from './game/levels.js';
import { GameLoop } from './engine/loop.js';
import { GameRenderer } from './render/renderer.js';
import { GameState } from './game/state.js';

const canvas = document.getElementById('game-canvas');
const tartletPlayer = document.getElementById('soundtrack-player');

// HUD elements
const scoreEl = document.getElementById('hud-score');
const highEl = document.getElementById('hud-high');
const linesEl = document.getElementById('hud-lines');
const levelEl = document.getElementById('hud-level');
const difficultyBadgeEl = document.getElementById('hud-difficulty-badge');
const classicBadgeEl = document.getElementById('hud-classic-badge');
const comboEl = document.getElementById('hud-combo');
const pillGravity = document.getElementById('pill-gravity');
const pillWalls = document.getElementById('pill-walls');
const pillThreat = document.getElementById('pill-threat');
const pillSpectrum = document.getElementById('pill-spectrum');

// Overlays & controls
const overlay = document.getElementById('game-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySubtitle = document.getElementById('overlay-subtitle');
const overlayMeta = document.getElementById('overlay-meta');
const primaryBtn = document.getElementById('btn-primary');
const pauseBtn = document.getElementById('btn-pause');
const muteBtn = document.getElementById('btn-mute');
const audioDrawerBtn = document.getElementById('btn-audio-drawer');
const audioDrawer = document.getElementById('audio-drawer');
const themeMenu = document.getElementById('theme-list');
const lockThemeToggle = document.getElementById('toggle-lock-theme');
const overlayPickers = document.getElementById('overlay-pickers');
const difficultyPickerRow = document.getElementById('difficulty-picker-row');
const difficultySelect = document.getElementById('select-difficulty');
const stagePickerRow = document.getElementById('stage-picker-row');
const startStageSelect = document.getElementById('select-start-stage');
const modeSwitcher = document.getElementById('mode-switcher');
const btnModeSignature = document.getElementById('btn-mode-signature');
const btnModeClassic = document.getElementById('btn-mode-classic');
const modeHintEl = document.getElementById('mode-hint');
const btnPauseRestart = document.getElementById('btn-pause-restart');
const btnPauseMenu = document.getElementById('btn-pause-menu');
const btnOverlayHelp = document.getElementById('btn-overlay-help');
const helpBtn = document.getElementById('btn-help');
const helpModal = document.getElementById('help-modal');
const helpCloseBtn = document.getElementById('btn-help-close');
const themeDropdown = document.querySelector('.theme-dropdown');

// Initialize core systems
const colorGraph = new ChromaticGraph();
const audio = new AudioManager(tartletPlayer);
const renderer = new GameRenderer(canvas);

const motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
const game = new GameState({
  colorGraph,
  audio,
  onStateChange: syncOverlay,
});
game.effects.reducedMotion = motionMedia.matches;
motionMedia.addEventListener('change', (e) => {
  game.effects.reducedMotion = e.matches;
});

audio.loadSoundtrack('./audio/soundtrack.tartlet');

function syncMuteButton(muted) {
  muteBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
  muteBtn.setAttribute('aria-pressed', String(Boolean(muted)));
}

const audioSync = createAudioSync({
  onApply: (prefs) => {
    audio.setAudioPrefs(prefs);
    syncMuteButton(prefs.muted);
  },
});

const urlSettings = createUrlSettings({
  schema: {
    classic: {
      default: false,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
    },
    stage: {
      default: 1,
      parse: parsers.int(1, LEVELS.length, 1),
      serialize: (v) => String(v),
    },
    lockTheme: {
      default: false,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
    },
    difficulty: {
      default: DEFAULT_DIFFICULTY,
      parse: (raw) => normalizeDifficulty(raw),
      serialize: (v) => (v === DEFAULT_DIFFICULTY ? null : v),
    },
  },
});

function syncDifficultyUi(info = game.difficultyConfig) {
  if (!info) return;
  if (difficultySelect && difficultySelect.value !== info.id) {
    difficultySelect.value = info.id;
  }
  if (difficultyBadgeEl) {
    difficultyBadgeEl.textContent = info.shortLabel;
    difficultyBadgeEl.title = `Difficulty: ${info.label}`;
    difficultyBadgeEl.dataset.tier = info.tier || 'grade';
  }
}

const difficultySync = createDifficultySync({
  onApply: (info, { source }) => {
    const cfg = getDifficultyConfig(info.id);
    game.setDifficulty(cfg);
    syncDifficultyUi(info);
    if (source !== 'boot' || info.id !== DEFAULT_DIFFICULTY) {
      urlSettings.write({ difficulty: info.id });
    }
    if ((source === 'bar' || source === 'storage') && game.phase === 'playing') {
      game.effects.spawnPopup(0.5, 0.25, info.label.toUpperCase(), 'brand');
    }
  },
});

if (difficultySelect) {
  difficultySync.populateSelect(difficultySelect);
  difficultySelect.addEventListener('change', (e) => {
    difficultySync.set(e.target.value);
  });
}
syncDifficultyUi(difficultySync.getInfo());

let selectedStartStage = 1;
let lastFocusedBeforeHelp = null;
let pausedByHelp = false;

function readEffectiveSettings() {
  const settings = urlSettings.read();
  const rawParams = new URLSearchParams(window.location.search);
  if (!settings.classic && rawParams.get('mode') === 'classic') {
    settings.classic = true;
  }
  return settings;
}

function shouldAutostart() {
  const rawParams = new URLSearchParams(window.location.search);
  return (
    rawParams.get('autostart') === '1' ||
    rawParams.get('autostart') === 'true' ||
    Boolean(rawParams.get('room'))
  );
}

function syncModeUi(isClassic = game.classicMode) {
  if (btnModeSignature) {
    btnModeSignature.classList.toggle('active', !isClassic);
    btnModeSignature.setAttribute('aria-pressed', String(!isClassic));
  }
  if (btnModeClassic) {
    btnModeClassic.classList.toggle('active', isClassic);
    btnModeClassic.setAttribute('aria-pressed', String(isClassic));
  }
  if (modeHintEl) {
    modeHintEl.textContent = isClassic
      ? 'Pure 10×20 solid-wall Marathon Tetris · 7-bag · progressive speed'
      : '10 stages with wrap portals, cascade chains, prisms & rising rows';
  }
  if (classicBadgeEl) {
    classicBadgeEl.hidden = !isClassic;
  }
}

function setClassicMode(enabled, { syncUrl = true } = {}) {
  const next = Boolean(enabled);
  game.setClassicMode(next);
  if (syncUrl) {
    urlSettings.write({
      classic: next,
      ...(next ? { stage: 1 } : { stage: selectedStartStage }),
    });
  }
  syncModeUi();
  syncOverlay(game);
}

function populateStartStageSelect() {
  if (!startStageSelect) return;
  startStageSelect.innerHTML = '';
  for (const lvl of LEVELS) {
    const opt = document.createElement('option');
    opt.value = String(lvl.id);
    opt.textContent = `${lvl.id} · ${lvl.title}`;
    startStageSelect.append(opt);
  }
}
populateStartStageSelect();

function applyUrlSettings(settings) {
  selectedStartStage = settings.stage;
  if (startStageSelect) {
    startStageSelect.value = String(selectedStartStage);
  }
  lockThemeToggle.checked = Boolean(settings.lockTheme);
  colorGraph.setLocked(Boolean(settings.lockTheme));
  game.setClassicMode(Boolean(settings.classic));
  if (!game.classicMode && game.phase === 'title' && game.levelNumber !== selectedStartStage) {
    game._initStage(selectedStartStage, 'title');
  }
  syncModeUi();
  syncOverlay(game);
}

// Build extensible theme switcher dynamically from ThemeCAD's themes.js manifest
function syncThemeButtons(activeId) {
  for (const el of themeMenu.querySelectorAll('.theme-option')) {
    el.classList.toggle('active', el.dataset.themeId === activeId);
  }
}

const themeSync = createThemeSync({
  gameId: 'chromatic-tetris',
  themes,
  legacyStorageKeys: ['chromatic-tetris-theme', 'chromatic-theme'],
  onApply: (themeId) => {
    colorGraph.selectTheme(themeId);
    syncThemeButtons(themeId);
  },
});

function buildThemePicker() {
  const activeId = themeSync.getTheme();

  themeMenu.innerHTML = '';
  for (const t of themes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-option';
    btn.dataset.themeId = t.id;
    if (t.id === activeId) btn.classList.add('active');

    const chips = document.createElement('span');
    chips.className = 'theme-chips';
    for (const swatchKey of ['canvas', 'brand', 'accent']) {
      const dot = document.createElement('i');
      dot.style.background = t.swatches[swatchKey];
      chips.append(dot);
    }

    const label = document.createElement('span');
    label.textContent = t.label;

    btn.append(chips, label);
    btn.addEventListener('click', () => {
      themeSync.select(t.id);
    });
    themeMenu.append(btn);
  }
}
buildThemePicker();

lockThemeToggle.addEventListener('change', (e) => {
  const locked = e.target.checked;
  colorGraph.setLocked(locked);
  urlSettings.write({ lockTheme: locked });
});

if (startStageSelect) {
  startStageSelect.addEventListener('change', (e) => {
    const nextStage = Math.max(
      1,
      Math.min(LEVELS.length, Number.parseInt(e.target.value, 10) || 1)
    );
    selectedStartStage = nextStage;
    urlSettings.write({ stage: nextStage });
    if (game.phase === 'title') {
      game._initStage(nextStage, 'title');
    }
  });
}

if (btnModeSignature) {
  btnModeSignature.addEventListener('click', () => setClassicMode(false));
}
if (btnModeClassic) {
  btnModeClassic.addEventListener('click', () => setClassicMode(true));
}

applyUrlSettings(readEffectiveSettings());
urlSettings.onNavigate(() => {
  const settings = readEffectiveSettings();
  applyUrlSettings(settings);
  const rawParams = new URLSearchParams(window.location.search);
  const nextDiff =
    rawParams.has('difficulty') || rawParams.has('diff')
      ? settings.difficulty
      : difficultySync.get();
  if (nextDiff !== difficultySync.get()) {
    difficultySync.set(nextDiff);
  }
});

// Help modal management
function isHelpOpen() {
  return Boolean(helpModal && !helpModal.hidden);
}

function openHelpModal() {
  if (!helpModal || isHelpOpen()) return;
  lastFocusedBeforeHelp = document.activeElement;
  if (game.phase === 'playing') {
    pausedByHelp = true;
    game.togglePause();
  } else {
    pausedByHelp = false;
  }
  helpModal.hidden = false;
  helpCloseBtn?.focus();
}

function closeHelpModal() {
  if (!helpModal || !isHelpOpen()) return;
  helpModal.hidden = true;
  if (pausedByHelp && game.phase === 'paused') {
    game.togglePause();
  }
  pausedByHelp = false;
  if (lastFocusedBeforeHelp && typeof lastFocusedBeforeHelp.focus === 'function') {
    lastFocusedBeforeHelp.focus();
  }
  lastFocusedBeforeHelp = null;
}

if (helpBtn) {
  helpBtn.addEventListener('click', () => {
    if (isHelpOpen()) closeHelpModal();
    else openHelpModal();
  });
}
if (btnOverlayHelp) {
  btnOverlayHelp.addEventListener('click', () => openHelpModal());
}
if (helpCloseBtn) {
  helpCloseBtn.addEventListener('click', () => closeHelpModal());
}
if (helpModal) {
  helpModal.addEventListener('click', (e) => {
    if (e.target === helpModal) closeHelpModal();
  });
}

// Overlay management
function syncOverlay(state = game) {
  const { phase, levelConfig, score, highScore, lines, classicMode } = state;
  syncModeUi(classicMode);
  if (phase === 'playing') {
    overlay.hidden = true;
    pauseBtn.textContent = 'Pause';
    return;
  }

  overlay.hidden = false;
  const showModePicker = phase === 'title' || phase === 'gameOver';
  if (modeSwitcher) modeSwitcher.hidden = !showModePicker;
  if (modeHintEl) modeHintEl.hidden = !showModePicker;
  if (overlayPickers) overlayPickers.hidden = !showModePicker;
  if (difficultyPickerRow) difficultyPickerRow.hidden = !showModePicker;
  if (stagePickerRow) {
    stagePickerRow.hidden = !(showModePicker && !classicMode);
  }
  if (btnPauseRestart) btnPauseRestart.hidden = phase !== 'paused';
  if (btnPauseMenu) btnPauseMenu.hidden = phase !== 'paused';
  if (btnOverlayHelp) btnOverlayHelp.hidden = phase !== 'title';

  if (phase === 'title') {
    overlayTitle.textContent = 'Chromatic Tetris';
    overlaySubtitle.textContent = classicMode
      ? 'Classic Marathon Tetris: 10×20 solid-wall well, 7-bag tetrominoes, standard line-clear gravity, and progressive speed levels.'
      : 'Dynamic OKLab color spectrums, adaptive Tartlet synth audio, cylindrical wrap walls, cascade chain gravity, and rising chromatic garbage.';
    overlayMeta.textContent =
      'Move: ←/→ or A/D  •  Rotate: ↑/X/Z  •  Drop: ↓ / Space  •  Hold: C  •  Pause: P';
    primaryBtn.textContent = classicMode ? 'Play Classic' : 'Play Campaign';
    primaryBtn.hidden = false;
  } else if (phase === 'levelIntro') {
    overlayTitle.textContent = `Stage ${levelConfig.id}: ${levelConfig.title}`;
    overlaySubtitle.textContent = levelConfig.subtitle;
    overlayMeta.textContent = `${state.getGravityLabel()}  •  ${state.getWallsLabel()}  •  ${state.getThreatLabel()}`;
    primaryBtn.hidden = true;
  } else if (phase === 'paused') {
    overlayTitle.textContent = 'Paused';
    overlaySubtitle.textContent = classicMode
      ? `Classic Marathon · Level ${levelConfig.id}`
      : `Stage ${levelConfig.id}: ${levelConfig.title}`;
    overlayMeta.textContent = `Score: ${score.toLocaleString()}  •  Lines: ${lines}  •  Best: ${highScore.toLocaleString()}`;
    primaryBtn.textContent = 'Resume';
    primaryBtn.hidden = false;
    pauseBtn.textContent = 'Resume';
  } else if (phase === 'levelClear') {
    overlayTitle.textContent = `Stage ${levelConfig.id} Clear!`;
    overlaySubtitle.textContent = 'Spectrum synchronized — advancing to next stage...';
    overlayMeta.textContent = `Score: ${score.toLocaleString()}  •  Total Lines: ${lines}`;
    primaryBtn.hidden = true;
  } else if (phase === 'gameOver') {
    overlayTitle.textContent = 'Game Over';
    overlaySubtitle.textContent = classicMode
      ? `Classic Marathon · Reached Level ${levelConfig.id}`
      : `Reached Stage ${levelConfig.id}: ${levelConfig.title}`;
    overlayMeta.textContent = `Final Score: ${score.toLocaleString()}  •  Lines: ${lines}  •  Best: ${highScore.toLocaleString()}`;
    primaryBtn.textContent = 'Play Again';
    primaryBtn.hidden = false;
  }
}

// Primary action button (also serves as Web Audio user gesture)
primaryBtn.addEventListener('click', async () => {
  primaryBtn.blur();
  await audio.unlockAndStartMusic();
  if (game.phase === 'title' || game.phase === 'gameOver') {
    game.startNewGame(selectedStartStage);
  } else if (game.phase === 'paused') {
    game.togglePause();
  }
});

if (btnPauseRestart) {
  btnPauseRestart.addEventListener('click', async () => {
    btnPauseRestart.blur();
    await audio.unlockAndStartMusic();
    game.startNewGame(selectedStartStage);
  });
}

if (btnPauseMenu) {
  btnPauseMenu.addEventListener('click', () => {
    btnPauseMenu.blur();
    game.returnToTitle(selectedStartStage);
  });
}

pauseBtn.addEventListener('click', () => {
  if (game.phase === 'playing' || game.phase === 'paused') {
    game.togglePause();
  }
});

muteBtn.addEventListener('click', async () => {
  const next = audioSync.toggleMute();
  if (!next.muted && !audio.unlocked) {
    await audio.unlockAndStartMusic();
  }
});

audioDrawerBtn.addEventListener('click', () => {
  const open = !audioDrawer.hidden;
  audioDrawer.hidden = open;
  audioDrawerBtn.setAttribute('aria-expanded', String(!open));
});

// Touch buttons (with DAS/ARR hold support on directional keys)
const bindTouch = (id, fn) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('pointerdown', async (e) => {
    e.preventDefault();
    await audio.unlockAndStartMusic();
    fn();
  });
};
const bindTouchHold = (id, keyProp, stepFn) => {
  const el = document.getElementById(id);
  if (!el) return;
  const release = () => {
    game.keys[keyProp] = false;
  };
  el.addEventListener('pointerdown', async (e) => {
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    await audio.unlockAndStartMusic();
    if (!game.keys[keyProp]) stepFn();
    game.keys[keyProp] = true;
  });
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
};
bindTouchHold('touch-left', 'left', () => game.moveHorizontal(-1));
bindTouchHold('touch-right', 'right', () => game.moveHorizontal(1));
bindTouch('touch-ccw', () => game.rotate(-1));
bindTouch('touch-cw', () => game.rotate(1));
bindTouchHold('touch-down', 'down', () => game.softDropStep());
bindTouch('touch-drop', () => game.hardDrop());
bindTouch('touch-hold', () => game.holdPiece());

// Keyboard controls
window.addEventListener('keydown', async (e) => {
  // Never swallow browser/OS shortcuts (Ctrl/Cmd/Alt)
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const target = e.target;
  const isEditable =
    target?.tagName === 'INPUT' ||
    target?.tagName === 'SELECT' ||
    target?.tagName === 'TEXTAREA' ||
    target?.isContentEditable;

  if (e.key === 'Escape') {
    if (isEditable) {
      target.blur();
      return;
    }
    if (isHelpOpen()) {
      e.preventDefault();
      closeHelpModal();
      return;
    }
    if (themeDropdown?.open) {
      e.preventDefault();
      themeDropdown.open = false;
      return;
    }
    if (!audioDrawer.hidden) {
      e.preventDefault();
      audioDrawer.hidden = true;
      audioDrawerBtn.setAttribute('aria-expanded', 'false');
      return;
    }
    game.togglePause();
    return;
  }

  if (isEditable) return;

  if (e.key === '?' || e.key === 'F1') {
    e.preventDefault();
    if (isHelpOpen()) closeHelpModal();
    else openHelpModal();
    return;
  }

  // Do not run gameplay shortcuts while Help modal is open
  if (isHelpOpen()) return;

  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
    e.preventDefault();
    if (!game.keys.left) game.moveHorizontal(-1);
    game.keys.left = true;
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    e.preventDefault();
    if (!game.keys.right) game.moveHorizontal(1);
    game.keys.right = true;
  } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    e.preventDefault();
    if (!game.keys.down) game.softDropStep();
    game.keys.down = true;
  } else if (
    e.key === 'ArrowUp' ||
    e.key === 'x' ||
    e.key === 'X' ||
    e.key === 'w' ||
    e.key === 'W'
  ) {
    e.preventDefault();
    if (!e.repeat) game.rotate(1);
  } else if (e.key === 'z' || e.key === 'Z') {
    e.preventDefault();
    if (!e.repeat) game.rotate(-1);
  } else if (e.key === 'c' || e.key === 'C' || e.key === 'Shift') {
    e.preventDefault();
    if (!e.repeat) game.holdPiece();
  } else if (e.key === ' ' || e.key === 'Enter') {
    const active = document.activeElement;
    if (active?.tagName === 'BUTTON' && !active.hidden && active.offsetParent !== null) return;
    e.preventDefault();
    await audio.unlockAndStartMusic();
    if (game.phase === 'title' || game.phase === 'gameOver') {
      game.startNewGame(selectedStartStage);
    } else if (game.phase === 'levelIntro') {
      game.skipIntro();
    } else if (!e.repeat) {
      game.hardDrop();
    }
  } else if (e.key === 'p' || e.key === 'P') {
    game.togglePause();
  } else if (e.key === 'm' || e.key === 'M') {
    const next = audioSync.toggleMute();
    if (!next.muted && !audio.unlocked) {
      await audio.unlockAndStartMusic();
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
    game.keys.left = false;
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    game.keys.right = false;
  } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    game.keys.down = false;
  }
});

// Auto-pause when tab is hidden & clear stuck keys on blur
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    game.keys.left = false;
    game.keys.right = false;
    game.keys.down = false;
    if (game.phase === 'playing') {
      game.togglePause();
    }
  }
});

window.addEventListener('blur', () => {
  game.keys.left = false;
  game.keys.right = false;
  game.keys.down = false;
});

window.addEventListener('resize', () => renderer.resize());
if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
  new ResizeObserver(() => renderer.resize()).observe(canvas.parentElement);
}

// HUD refresh throttled lightly per frame
let hudAccum = 0;
function updateHud(dt) {
  hudAccum += dt;
  if (hudAccum < 0.08) return;
  hudAccum = 0;

  scoreEl.textContent = game.score.toLocaleString();
  highEl.textContent = game.highScore.toLocaleString();
  linesEl.textContent = String(game.lines);
  levelEl.textContent = game.classicMode
    ? `Lv. ${game.levelNumber} · Marathon`
    : `${game.levelNumber} · ${game.levelConfig.title}`;
  comboEl.textContent = game.combo > 1 ? `×${game.combo}` : '—';
  comboEl.classList.toggle('hot', game.combo >= 3);

  pillGravity.textContent = game.getGravityLabel();
  pillWalls.textContent = game.getWallsLabel();
  pillThreat.textContent = game.getThreatLabel();
  pillSpectrum.textContent = colorGraph.getStatusLabel();
}

// Start fixed-timestep game loop
const loop = new GameLoop({
  fixedDt: 1 / 120,
  onUpdate: (dt) => {
    game.update(dt);
  },
  onRender: (frameDt) => {
    renderer.render(frameDt, game, colorGraph);
    updateHud(frameDt);
  },
});

syncOverlay(game);
if (shouldAutostart()) {
  game.startNewGame(selectedStartStage, { skipIntro: true });
} else if (game.phase === 'title' && primaryBtn && !primaryBtn.hidden) {
  primaryBtn.focus({ preventScroll: true });
}
loop.start();

// Expose state for automated Playwright testing and inspection
window.__chromatic = {
  game,
  colorGraph,
  audio,
  audioSync,
  themeSync,
  difficultySync,
  getDifficultyConfig,
  urlSettings,
};

// Standardized read-only playtest observation adapter (visible state only; no cheating)
window.__cognotikPlaytest = Object.freeze({
  version: 1,
  gameId: 'chromatic-tetris',
  getConfig() {
    const cfg = game.difficultyConfig || getDifficultyConfig(difficultySync.get());
    const diffId = cfg.id || difficultySync.get();
    const params = new URLSearchParams();
    if (diffId && diffId !== DEFAULT_DIFFICULTY) params.set('difficulty', diffId);
    if (game.classicMode) params.set('classic', '1');
    if (game.levelNumber && game.levelNumber !== 1) params.set('stage', String(game.levelNumber));
    const seed = new URLSearchParams(window.location.search).get('seed');
    if (seed) params.set('seed', seed);
    const qs = params.toString();
    return {
      difficultyId: diffId,
      levelOrMode: game.classicMode ? `classic-L${game.levelNumber}` : `S${game.levelNumber}`,
      seed: seed || undefined,
      params: {
        speedMultiplier: cfg.speedMultiplier,
        lockDelay: cfg.lockDelay,
        maxLockResets: cfg.maxLockResets,
        garbageIntervalMultiplier: cfg.garbageIntervalMultiplier,
        nextQueueCount: cfg.nextQueueCount,
        ghostStyle: cfg.ghostStyle,
        scoreMultiplier: cfg.scoreMultiplier,
      },
      shareUrl: qs ? `../../index.html?${qs}` : '../../index.html',
    };
  },
  getPhase() {
    if (game.phase === 'levelClear' || game.phase === 'victory') return 'won';
    if (game.phase === 'gameOver') return 'lost';
    if (game.phase === 'paused') return 'paused';
    if (game.phase === 'title') return 'title';
    return 'playing';
  },
  getMetrics() {
    const targetLines = game.levelConfig?.linesToClear ?? game.levelConfig?.targetLines ?? 10;
    const progress =
      targetLines > 0
        ? Math.max(0, Math.min(1, (game.levelLines ?? game.lines ?? 0) / targetLines))
        : 0;
    const occupiedCells = (game.board?.grid ?? []).reduce(
      (sum, row) => sum + row.reduce((rSum, c) => rSum + (c ? 1 : 0), 0),
      0
    );
    return {
      score: game.score ?? 0,
      elapsedMs: Math.round((game.phaseTimer ?? 0) * 1000),
      moves: Math.floor((occupiedCells + (game.lines ?? 0) * 10) / 4),
      progress,
      mistakes: 0,
      custom: {
        lines: game.lines ?? 0,
        levelLines: game.levelLines ?? 0,
        level: game.levelNumber ?? 1,
        combo: game.combo ?? 0,
      },
    };
  },
  getVisibleState() {
    const cfg = game.difficultyConfig || {};
    const visibleNextCount = Math.max(0, Number(cfg.nextQueueCount ?? 4));
    const grid = (game.board?.grid ?? []).slice(2).map((row) => row.map((c) => (c ? 1 : 0)));
    const ap = game.activePiece;
    const queue = Array.isArray(game.nextQueue)
      ? game.nextQueue
          .slice(0, visibleNextCount)
          .map((p) => (typeof p === 'string' ? p : (p?.type ?? '')))
      : [];
    return {
      cols: 10,
      rows: grid.length,
      grid,
      activePiece: ap ? { type: ap.type, rot: ap.rot ?? 0, x: ap.x, y: ap.y } : null,
      holdType: game.holdType ?? null,
      nextQueue: queue,
      wrapWalls: Boolean(game.levelConfig?.wrapWalls && !game.classicMode),
      phaseRaw: game.phase,
    };
  },
});
