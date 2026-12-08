import { defineTartletPlayer } from '../../vendor/tartlet-player.mjs';
import { SfxEngine } from './sfxEngine.js';

/**
 * Coordinates the adaptive Tartlet soundtrack (`<tartlet-player>`) and procedural SfxEngine
 * for Chromatic Tetris.
 * Strictly defers Web Audio startup until the first user gesture.
 * Batches, debounces, quantizes, and delta-diffs `player.setParams()`.
 */

export const PIECE_VOICES = [
  'Crystal Glass',
  'Woody Marimba',
  'Chiptune Pulse',
  'Overdriven Reed',
];

const PARAM_BATCH_INTERVAL = 0.2;
const PARAM_URGENT_DEBOUNCE = 0.06;

function quantize(val, step) {
  return Math.round(val / step) * step;
}

export class AudioManager {
  constructor(playerElement) {
    defineTartletPlayer();
    this.player = playerElement;
    this.sfx = new SfxEngine(playerElement);
    this.unlocked = false;
    this.muted = false;
    this.musicEnabled = true;
    this.sfxMuted = false;
    this.volume = 1;
    this._sourceLoaded = false;

    this._paramAccum = 0;
    this._urgentDirty = false;
    this._pieceVoiceIndex = 0;
    this._clearBurst = 0;
    this._lastParams = null;
    this._sentParams = {};
    this._paramFlushCount = 0;
    this._prevDiscreteKey = '';

    // Smoothed global bed params
    this._cutoff = 1200;
    this._energy = 0.45;
    this._space = 0.26;
    this._tension = 0.18;

    // Smoothed foreground piece track params
    this._piecePan = 0.5;
    this._pieceDegree = 0;
    this._pieceLpf = 2100;
    this._pieceLpq = 2;
    this._pieceRoom = 0.24;
    this._pieceDetune = 0;
    this._pieceDelay = 0.14;
    this._pieceDelayTime = 0.1875;
    this._pieceDelayFb = 0.22;
    this._pieceFm = 0.9;
    this._pieceVib = 0;
    this._pieceVibDepth = 0;
    this._pieceTrem = 0;
    this._pieceTremDepth = 0;
    this._pieceShape = 0;
    this._pieceRingFreq = 0;
    this._pieceFshift = 0;
    this._pieceVoices = [0.34, 0, 0, 0];
    this._cascadeGain = 0;
  }

  get pieceVoiceIndex() {
    return this._pieceVoiceIndex;
  }

  get paramFlushCount() {
    return this._paramFlushCount;
  }

  getActiveVoiceName() {
    return PIECE_VOICES[this._pieceVoiceIndex] || PIECE_VOICES[0];
  }

  getLastParams() {
    return this._lastParams ? { ...this._lastParams } : null;
  }

  resetVoice() {
    this._pieceVoiceIndex = 0;
    this._clearBurst = 0;
    this._urgentDirty = true;
  }

  /**
   * Rotate the foreground synth timbre on major achievements (Tetris, T-Spin, Prism clear).
   */
  rotateVoice() {
    this._pieceVoiceIndex = (this._pieceVoiceIndex + 1) % PIECE_VOICES.length;
    this._clearBurst = 1.0;
    this._urgentDirty = true;
  }

  pulseClearBurst(strength = 0.65) {
    this._clearBurst = Math.max(this._clearBurst, strength);
    this._urgentDirty = true;
  }

  async loadSoundtrack(url = './audio/soundtrack.tartlet') {
    if (this._sourceLoaded || !this.player) return;
    try {
      const resp = await fetch(url);
      if (!resp.ok) return;
      this.player.source = await resp.text();
      this._sourceLoaded = true;
      this._sentParams = {};
    } catch (err) {
      console.warn('Could not load Tartlet soundtrack:', err);
    }
  }

  async unlockAndStartMusic() {
    await this.sfx.unlock();
    this.unlocked = true;
    if (!this._sourceLoaded) {
      await this.loadSoundtrack();
    }
    if (!this.muted && this.musicEnabled && this.player && !this.player.playing) {
      try {
        await this.player.play();
      } catch (err) {
        console.warn('Tartlet player play() deferred:', err);
      }
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted) {
    this.setAudioPrefs({
      muted: Boolean(muted),
      musicMuted: !this.musicEnabled,
      sfxMuted: this.sfxMuted,
      volume: this.volume,
    });
  }

  setAudioPrefs({ muted = false, musicMuted = false, sfxMuted = false, volume = 1 } = {}) {
    this.muted = Boolean(muted);
    this.musicEnabled = !Boolean(musicMuted);
    this.sfxMuted = Boolean(sfxMuted);
    this.volume = Number.isFinite(Number(volume)) ? Math.max(0, Math.min(1, Number(volume))) : 1;

    this.sfx.setMuted(this.muted || this.sfxMuted);
    this.sfx.setVolume(0.85 * this.volume);

    if (!this.player) return;
    if (this.muted || !this.musicEnabled) {
      if (this.player.playing) this.player.stop();
    } else if (this.unlocked && !this.player.playing) {
      this.player.play().catch(() => {});
    }
  }

  update(
    dt,
    {
      combo = 0,
      danger = 0,
      backToBack = false,
      cascadeChain = 0,
      wrapActive = false,
      surgePhase = 0,
      pieceXNorm = 0.5,
      pieceYNorm = 0.2,
      playing = false,
      prismActive = false,
    } = {}
  ) {
    if (this._clearBurst > 0) {
      this._clearBurst = Math.max(0, this._clearBurst - dt * 1.4);
    }

    if (!this.unlocked || this.muted) return;

    const discreteKey = `${playing ? 1 : 0}|${backToBack ? 1 : 0}|${wrapActive ? 1 : 0}|${prismActive ? 1 : 0}|${cascadeChain > 0 ? 1 : 0}|${this._pieceVoiceIndex}`;
    if (discreteKey !== this._prevDiscreteKey) {
      this._prevDiscreteKey = discreteKey;
      this._urgentDirty = true;
    }

    this._paramAccum += dt;
    const minInterval = this._urgentDirty ? PARAM_URGENT_DEBOUNCE : PARAM_BATCH_INTERVAL;
    if (this._paramAccum < minInterval || !this.player || !this.player.playing) return;
    this._paramAccum = 0;
    this._urgentDirty = false;

    // --- Global backing bed ---
    const targetCutoff = Math.min(
      4000,
      1050 + combo * 240 + danger * 950 + (backToBack ? 450 : 0) + this._clearBurst * 600
    );
    const targetEnergy = Math.min(
      0.92,
      0.32 + combo * 0.07 + danger * 0.26 + (backToBack ? 0.14 : 0)
    );
    const targetSpace = wrapActive
      ? 0.48
      : Math.min(0.68, 0.22 + (prismActive ? 0.18 : 0) + surgePhase * 0.12);
    const targetTension = Math.max(0.12, Math.min(0.88, 0.14 + danger * 0.72));

    // --- Foreground active piece track ---
    const clampedX = Math.max(0, Math.min(1, pieceXNorm));
    const clampedY = Math.max(0, Math.min(1, pieceYNorm));
    const targetPiecePan = 0.1 + clampedX * 0.8;
    const targetPieceDegree = playing
      ? Math.round((1 - clampedY) * 5) + (backToBack ? 2 : 0)
      : 0;

    const isHot = combo >= 2 || backToBack || cascadeChain > 0;
    const piecePly = isHot ? 2 : 1;
    const pieceUnison = Math.min(3, 1 + (backToBack ? 1 : 0) + (combo >= 3 ? 1 : 0));
    const targetCascadeGain = isHot
      ? Math.min(0.38, 0.16 + combo * 0.04 + cascadeChain * 0.06 + (backToBack ? 0.08 : 0))
      : 0;

    let targetPieceDetune = isHot ? Math.min(30, 10 + combo * 4) : 0;
    let targetPieceDelay = isHot ? Math.min(0.72, 0.32 + combo * 0.08) : 0.14;
    let targetPieceDelayTime = 0.1875;
    let targetPieceDelayFb = isHot ? Math.min(0.66, 0.4 + combo * 0.05) : 0.22;
    let targetPieceLpf = Math.min(
      5800,
      1650 + combo * 220 + danger * 700 + this._clearBurst * 1100
    );
    let targetPieceLpq = 2 + danger * 3.5;
    let targetPieceRoom = 0.22 + (wrapActive ? 0.18 : 0);
    let targetPieceFm = 0.9 + Math.min(1.6, combo * 0.18) + this._clearBurst * 0.9;
    let targetPieceVib = 0;
    let targetPieceVibDepth = 0;
    let targetPieceTrem = 0;
    let targetPieceTremDepth = 0;
    let targetPieceShape = 0;
    let targetPieceRingFreq = 0;
    let targetPieceFshift = 0;

    if (backToBack) {
      targetPieceShape = 0.36;
      targetPieceFshift = 90;
      targetPieceLpq = Math.max(targetPieceLpq, 5.5);
    }
    if (wrapActive) {
      targetPieceVib = 4.5;
      targetPieceVibDepth = 0.32;
      targetPieceRoom = Math.max(targetPieceRoom, 0.44);
    }
    if (prismActive) {
      targetPieceRingFreq = 330;
      targetPieceDelay = Math.max(targetPieceDelay, 0.4);
    }
    if (danger > 0.65) {
      targetPieceTrem = 5.5;
      targetPieceTremDepth = 0.38;
    }

    const activeGain = playing
      ? Math.min(0.46, 0.3 + Math.min(0.1, combo * 0.02) + this._clearBurst * 0.08)
      : 0.14;

    const k = 0.45;
    this._cutoff += (targetCutoff - this._cutoff) * k;
    this._energy += (targetEnergy - this._energy) * k;
    this._space += (targetSpace - this._space) * k;
    this._tension += (targetTension - this._tension) * k;

    this._piecePan += (targetPiecePan - this._piecePan) * 0.55;
    this._pieceDegree += (targetPieceDegree - this._pieceDegree) * 0.5;
    this._pieceLpf += (targetPieceLpf - this._pieceLpf) * k;
    this._pieceLpq += (targetPieceLpq - this._pieceLpq) * k;
    this._pieceRoom += (targetPieceRoom - this._pieceRoom) * k;
    this._pieceDetune += (targetPieceDetune - this._pieceDetune) * k;
    this._pieceDelay += (targetPieceDelay - this._pieceDelay) * k;
    this._pieceDelayTime += (targetPieceDelayTime - this._pieceDelayTime) * k;
    this._pieceDelayFb += (targetPieceDelayFb - this._pieceDelayFb) * k;
    this._pieceFm += (targetPieceFm - this._pieceFm) * k;
    this._pieceVib += (targetPieceVib - this._pieceVib) * k;
    this._pieceVibDepth += (targetPieceVibDepth - this._pieceVibDepth) * k;
    this._pieceTrem += (targetPieceTrem - this._pieceTrem) * k;
    this._pieceTremDepth += (targetPieceTremDepth - this._pieceTremDepth) * k;
    this._pieceShape += (targetPieceShape - this._pieceShape) * k;
    this._pieceRingFreq = targetPieceRingFreq;
    this._pieceFshift += (targetPieceFshift - this._pieceFshift) * k;
    this._cascadeGain += (targetCascadeGain - this._cascadeGain) * 0.5;
    if (!isHot && this._cascadeGain < 0.01) this._cascadeGain = 0;

    if (targetPieceShape === 0 && this._pieceShape < 0.02) this._pieceShape = 0;
    if (targetPieceVib === 0 && this._pieceVib < 0.1) {
      this._pieceVib = 0;
      this._pieceVibDepth = 0;
    }
    if (targetPieceTrem === 0 && this._pieceTrem < 0.1) {
      this._pieceTrem = 0;
      this._pieceTremDepth = 0;
    }
    if (targetPieceFshift === 0 && Math.abs(this._pieceFshift) < 5) this._pieceFshift = 0;

    for (let i = 0; i < 4; i++) {
      const targetV = i === this._pieceVoiceIndex ? activeGain : 0;
      this._pieceVoices[i] += (targetV - this._pieceVoices[i]) * 0.55;
      if (targetV === 0 && this._pieceVoices[i] < 0.015) {
        this._pieceVoices[i] = 0;
      }
    }

    const nextParams = {
      cutoff: quantize(this._cutoff, 50),
      energy: Number(quantize(this._energy, 0.02).toFixed(2)),
      space: Number(quantize(this._space, 0.02).toFixed(2)),
      tension: Number(quantize(this._tension, 0.02).toFixed(2)),
      piecePan: Number(quantize(this._piecePan, 0.04).toFixed(2)),
      pieceDegree: Math.round(this._pieceDegree),
      pieceLpf: quantize(this._pieceLpf, 50),
      pieceLpq: Number(quantize(this._pieceLpq, 0.5).toFixed(1)),
      pieceRoom: Number(quantize(this._pieceRoom, 0.02).toFixed(2)),
      piecePly,
      pieceUnison,
      pieceDetune: quantize(this._pieceDetune, 2),
      pieceDelay: Number(quantize(this._pieceDelay, 0.02).toFixed(2)),
      pieceDelayTime: Number(quantize(this._pieceDelayTime, 0.02).toFixed(3)),
      pieceDelayFb: Number(quantize(this._pieceDelayFb, 0.02).toFixed(2)),
      pieceFm: Number(quantize(this._pieceFm, 0.1).toFixed(1)),
      pieceVib: Number(quantize(this._pieceVib, 0.2).toFixed(1)),
      pieceVibDepth: Number(quantize(this._pieceVibDepth, 0.04).toFixed(2)),
      pieceTrem: Number(quantize(this._pieceTrem, 0.2).toFixed(1)),
      pieceTremDepth: Number(quantize(this._pieceTremDepth, 0.04).toFixed(2)),
      pieceShape: Number(quantize(this._pieceShape, 0.05).toFixed(2)),
      pieceRingFreq: quantize(this._pieceRingFreq, 10),
      pieceFshift: quantize(this._pieceFshift, 10),
      pieceV0: Number(quantize(this._pieceVoices[0], 0.02).toFixed(2)),
      pieceV1: Number(quantize(this._pieceVoices[1], 0.02).toFixed(2)),
      pieceV2: Number(quantize(this._pieceVoices[2], 0.02).toFixed(2)),
      pieceV3: Number(quantize(this._pieceVoices[3], 0.02).toFixed(2)),
      cascadeGain: Number(quantize(this._cascadeGain, 0.02).toFixed(2)),
    };

    const delta = {};
    let changed = false;
    for (const key in nextParams) {
      if (this._sentParams[key] !== nextParams[key]) {
        delta[key] = nextParams[key];
        this._sentParams[key] = nextParams[key];
        changed = true;
      }
    }

    this._lastParams = nextParams;
    if (changed) {
      this._paramFlushCount += 1;
      this.player.setParams(delta);
    }
  }
}
