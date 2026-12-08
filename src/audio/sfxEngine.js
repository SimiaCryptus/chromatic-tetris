import {
  check,
  compile,
  locator,
  rat,
  eq,
  sub,
  toNumber,
  AudioEngine,
} from '../../vendor/tartlet-player.mjs';

/**
 * Procedural Tartlet SFX Engine for Chromatic Tetris.
 * Zero external audio assets; uses lightweight FM + filter shaping with
 * per-category cooldowns and sliding-window voice budgeting.
 */

const OPTS = { documentId: 'chromatic-tetris-sfx', blobIndex: '0' };
// C major pentatonic / major MIDI notes for melodic line-clear & cascade escalation
const SCALE_NOTES = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79];

const CATEGORY_COOLDOWNS_MS = {
  move: 28,
  rotate: 35,
  softDrop: 40,
  lock: 32,
  hardDrop: 45,
  hold: 70,
  wrap: 65,
  garbage: 90,
  cascade: 55,
};

const VOICE_WINDOW_MS = 250;
const MAX_VOICES_PER_WINDOW = 10;

// Seven distinct chromatic material timbres mapped to tetromino types
export const PIECE_TIMBRES = {
  I: {
    name: 'glass',
    controls: { s: 'triangle', timbre: 'glass', peak: 4, peakfreq: 2800, peakq: 2.0 },
    env: { attack: 0.002, decay: 0.11, sustain: 0.05, release: 0.14 },
    gain: 0.27,
  },
  O: {
    name: 'marimba',
    controls: { s: 'sine', fm: 0.7, fmh: 4, peak: 6, peakfreq: 920, peakq: 2.4 },
    env: { attack: 0.002, decay: 0.11, sustain: 0.04, release: 0.12 },
    gain: 0.29,
  },
  T: {
    name: 'vibraphone',
    controls: { s: 'sine', fm: 1.9, fmh: 3.5, trem: 6, tremdepth: 0.25 },
    env: { attack: 0.002, decay: 0.15, sustain: 0.05, release: 0.18 },
    gain: 0.26,
  },
  S: {
    name: 'kalimba',
    controls: { s: 'sine', fm: 0.9, fmh: 5.4, peak: 5, peakfreq: 1350, peakq: 2.8 },
    env: { attack: 0.002, decay: 0.12, sustain: 0.02, release: 0.14 },
    gain: 0.28,
  },
  Z: {
    name: 'harpsichord',
    controls: { s: 'square', pw: 0.22, peak: 4, peakfreq: 1150, peakq: 1.8 },
    env: { attack: 0.002, decay: 0.09, sustain: 0.04, release: 0.11 },
    gain: 0.23,
  },
  J: {
    name: 'steelpan',
    controls: { s: 'sine', fm: 1.45, fmh: 2, peak: 5, peakfreq: 1600, peakq: 2.2 },
    env: { attack: 0.002, decay: 0.12, sustain: 0.06, release: 0.14 },
    gain: 0.27,
  },
  L: {
    name: 'reed',
    controls: { s: 'sawtooth', timbre: 'reed', peak: 4, peakfreq: 1400, peakq: 2.0 },
    env: { attack: 0.002, decay: 0.1, sustain: 0.04, release: 0.12 },
    gain: 0.24,
  },
};

export class SfxEngine {
  constructor(player = null) {
    this.player = player;
    this.engine = null;
    this.muted = false;
    this.volume = 0.85;
    this._cache = new Map();
    this._lastCategoryMs = new Map();
    this._voiceTimestamps = [];
  }

  async unlock() {
    if (!this.engine) {
      this.engine = await AudioEngine.create();
    }
    if (this.engine?.ctx && this.engine.ctx.state === 'suspended') {
      await this.engine.ctx.resume();
    }
    return this.engine;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  _nowMs() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  _pruneVoiceWindow(nowMs) {
    const cutoff = nowMs - VOICE_WINDOW_MS;
    while (this._voiceTimestamps.length > 0 && this._voiceTimestamps[0] < cutoff) {
      this._voiceTimestamps.shift();
    }
  }

  _canPlayCategory(category, priority = false) {
    const nowMs = this._nowMs();
    const cooldown = CATEGORY_COOLDOWNS_MS[category] ?? 0;
    if (cooldown > 0) {
      const prev = this._lastCategoryMs.get(category) ?? -Infinity;
      if (nowMs - prev < cooldown) return false;
    }

    this._pruneVoiceWindow(nowMs);
    if (!priority && this._voiceTimestamps.length >= MAX_VOICES_PER_WINDOW) {
      return false;
    }

    if (cooldown > 0) {
      this._lastCategoryMs.set(category, nowMs);
    }
    return true;
  }

  _hasHeadroom(maxActive = 6) {
    this._pruneVoiceWindow(this._nowMs());
    return this._voiceTimestamps.length < maxActive;
  }

  _triggerVoice(controls, dur = 0.14, delayOffset = 0, priority = false) {
    if (this.muted || !this.engine || this.volume <= 0.01) return;
    const nowMs = this._nowMs();
    this._pruneVoiceWindow(nowMs);
    if (!priority && this._voiceTimestamps.length >= MAX_VOICES_PER_WINDOW) return;

    this._voiceTimestamps.push(nowMs);
    const now = this.engine.ctx.currentTime + 0.006 + delayOffset;
    const gain = Math.min(0.65, (controls.gain ?? 0.25) * this.volume);
    const normalized = { ...controls, gain };
    if (typeof normalized.note === 'number') {
      normalized.note = { kind: 'midi', value: normalized.note };
    }
    this.engine.play(normalized, now, dur);
  }

  _playPattern(source, gainScale = 1) {
    if (this.muted || !this.engine || this.volume <= 0.01) return;
    let compiled = this._cache.get(source);
    if (!compiled) {
      const r = check(source, OPTS);
      if (!r.program) return;
      const program = compile(r.program, { locate: locator(source), ...OPTS });
      const cps = toNumber(r.program.settings.cps);
      compiled = { program, cps };
      this._cache.set(source, compiled);
    }

    const now = this.engine.ctx.currentTime + 0.01;
    const { program, cps } = compiled;
    const events = program.query({ begin: rat(0), end: rat(1) }, { provenance: false }).events;
    for (const ev of events) {
      if (!ev.whole || !eq(ev.whole.begin, ev.part.begin)) continue;
      const at = now + toNumber(ev.whole.begin) / cps;
      const dur = toNumber(sub(ev.whole.end, ev.whole.begin)) / cps;
      const val = {
        ...ev.value,
        gain: Math.min(0.65, (ev.value.gain ?? 0.28) * this.volume * gainScale),
      };
      this.engine.play(val, at, dur);
    }
  }

  playMove({ xNorm = 0.5 } = {}) {
    if (!this._canPlayCategory('move')) return;
    const pan = 0.14 + Math.max(0, Math.min(1, xNorm)) * 0.72;
    this._triggerVoice(
      {
        note: 62,
        s: 'sine',
        lpf: 1400,
        attack: 0.002,
        decay: 0.035,
        sustain: 0,
        release: 0.03,
        pan,
        room: 0.08,
        gain: 0.14,
      },
      0.045
    );
  }

  playRotate({ xNorm = 0.5, dir = 1, tSpin = false } = {}) {
    if (!this._canPlayCategory('rotate')) return;
    const pan = 0.14 + Math.max(0, Math.min(1, xNorm)) * 0.72;
    this._triggerVoice(
      {
        note: tSpin ? 74 : dir > 0 ? 69 : 65,
        s: 'triangle',
        timbre: 'glass',
        fm: tSpin ? 2.2 : 0.8,
        fmh: 3,
        lpf: tSpin ? 3600 : 2200,
        attack: 0.002,
        decay: 0.06,
        sustain: 0.02,
        release: 0.08,
        pan,
        room: tSpin ? 0.32 : 0.14,
        gain: tSpin ? 0.26 : 0.18,
      },
      0.08
    );
  }

  playSoftDrop({ xNorm = 0.5 } = {}) {
    if (!this._canPlayCategory('softDrop')) return;
    const pan = 0.18 + Math.max(0, Math.min(1, xNorm)) * 0.64;
    this._triggerVoice(
      {
        note: 50,
        s: 'sine',
        lpf: 900,
        attack: 0.002,
        decay: 0.03,
        sustain: 0,
        release: 0.03,
        pan,
        room: 0.06,
        gain: 0.12,
      },
      0.04
    );
  }

  playHardDrop({ xNorm = 0.5, type = 'I' } = {}) {
    if (!this._canPlayCategory('hardDrop', true)) return;
    const pan = 0.16 + Math.max(0, Math.min(1, xNorm)) * 0.68;
    const timbreDef = PIECE_TIMBRES[type] || PIECE_TIMBRES.I;
    this._triggerVoice(
      {
        note: 42,
        s: 'sine',
        penv: 18,
        pdecay: 0.08,
        attack: 0.002,
        decay: 0.12,
        sustain: 0.02,
        release: 0.12,
        pan,
        room: 0.2,
        gain: 0.34,
      },
      0.14,
      0,
      true
    );
    if (this._hasHeadroom(7)) {
      this._triggerVoice(
        {
          note: 57,
          ...timbreDef.controls,
          lpf: 2400,
          attack: timbreDef.env.attack,
          decay: timbreDef.env.decay,
          sustain: timbreDef.env.sustain,
          release: timbreDef.env.release,
          pan,
          room: 0.22,
          gain: timbreDef.gain * 0.85,
        },
        0.11,
        0.01
      );
    }
  }

  playPieceLock({ xNorm = 0.5, type = 'O', danger = 0 } = {}) {
    if (!this._canPlayCategory('lock')) return;
    const pan = 0.16 + Math.max(0, Math.min(1, xNorm)) * 0.68;
    const timbreDef = PIECE_TIMBRES[type] || PIECE_TIMBRES.O;
    this._triggerVoice(
      {
        note: 50 + Math.round(danger * 5),
        ...timbreDef.controls,
        lpf: 1500 + danger * 900,
        attack: timbreDef.env.attack,
        decay: timbreDef.env.decay,
        sustain: timbreDef.env.sustain,
        release: timbreDef.env.release,
        pan,
        room: 0.18,
        gain: timbreDef.gain,
      },
      0.11
    );
  }

  playHold() {
    if (!this._canPlayCategory('hold')) return;
    this._triggerVoice(
      {
        note: 65,
        s: 'triangle',
        timbre: 'soft',
        lpf: 2000,
        attack: 0.004,
        decay: 0.07,
        sustain: 0.02,
        release: 0.09,
        pan: 0.2,
        room: 0.25,
        gain: 0.22,
      },
      0.09
    );
    if (this._hasHeadroom(7)) {
      this._triggerVoice(
        {
          note: 72,
          s: 'sine',
          lpf: 2400,
          attack: 0.004,
          decay: 0.08,
          sustain: 0.02,
          release: 0.1,
          pan: 0.8,
          room: 0.25,
          gain: 0.18,
        },
        0.09,
        0.04
      );
    }
  }

  playWrapWhoosh({ side = 'left' } = {}) {
    if (!this._canPlayCategory('wrap')) return;
    const startPan = side === 'left' ? 0.1 : 0.9;
    const endPan = 1 - startPan;
    this._triggerVoice(
      {
        note: 62,
        s: 'sine',
        fm: 1.2,
        fmh: 2,
        lpf: 2200,
        attack: 0.01,
        release: 0.14,
        pan: startPan,
        room: 0.42,
        gain: 0.2,
      },
      0.11
    );
    if (this._hasHeadroom(7)) {
      this._triggerVoice(
        {
          note: 69,
          s: 'triangle',
          timbre: 'glass',
          lpf: 2600,
          attack: 0.01,
          release: 0.16,
          pan: endPan,
          room: 0.42,
          gain: 0.18,
        },
        0.12,
        0.045
      );
    }
  }

  playLineClear({ lines = 1, combo = 1, tSpin = false, prism = false, cascade = 0 } = {}) {
    const baseIdx = Math.min(SCALE_NOTES.length - 5, Math.max(0, combo + cascade - 1));
    if (lines >= 4) {
      // Shimmering Tetris 4-line fanfare (C major glockenspiel)
      this._playPattern(
        'setcpm(220/4); $: note("c5 e5 g5 c6 e6").echo(2, 1/12, 0.58).s("sine").fm(2.6).fmh(3.5).attack(0.002).decay(0.16).sustain(0).release(0.28).room(0.52).gain(0.3);'
      );
      return;
    }
    if (tSpin) {
      this._playPattern(
        'setcpm(210/4); $: note("c5 g5 b5 e6").s("square").pw(0.18).penv(10).pdecay(0.05).shape(0.25).attack(0.002).decay(0.12).sustain(0.05).release(0.22).room(0.42).gain(0.26);'
      );
      return;
    }
    if (prism) {
      this._playPattern(
        'setcpm(200/4); $: note("c5 g5 d6 g6").s("sine").fm(2).fmh(5.4).attack(0.003).release(0.34).room(0.55).gain(0.28);'
      );
      return;
    }

    // 1-3 line clear melodic arpeggio climbing D-minor with combo/cascade
    const count = Math.min(4, lines + 1);
    for (let i = 0; i < count; i++) {
      const midi = SCALE_NOTES[Math.min(SCALE_NOTES.length - 1, baseIdx + i)];
      const pan = count === 1 ? 0.5 : 0.22 + (i / (count - 1)) * 0.56;
      this._triggerVoice(
        {
          note: midi,
          s: 'triangle',
          timbre: 'glass',
          fm: 1.1 + lines * 0.25,
          fmh: 3,
          lpf: 2800 + lines * 550,
          attack: 0.003,
          decay: 0.14,
          sustain: 0.05,
          release: 0.2,
          pan,
          room: 0.36 + lines * 0.06,
          gain: 0.26,
        },
        0.18,
        i * 0.045,
        true
      );
    }
  }

  playCascadeDrop({ chain = 1 } = {}) {
    if (!this._canPlayCategory('cascade')) return;
    const midi = SCALE_NOTES[Math.min(SCALE_NOTES.length - 1, 2 + chain * 2)];
    this._triggerVoice(
      {
        note: midi,
        s: 'sine',
        fm: 1.5,
        fmh: 3.5,
        lpf: 2600,
        attack: 0.003,
        decay: 0.11,
        sustain: 0.04,
        release: 0.14,
        pan: 0.5,
        room: 0.35,
        gain: 0.24,
      },
      0.13
    );
  }

  playGarbageRise({ danger = 0 } = {}) {
    if (!this._canPlayCategory('garbage')) return;
    this._triggerVoice(
      {
        note: danger > 0.6 ? 41 : 38,
        s: 'sawtooth',
        lpf: 340 + danger * 620,
        lpq: 3 + danger * 4,
        attack: 0.005,
        release: 0.16,
        pan: 0.5,
        room: 0.18,
        gain: 0.24 + danger * 0.1,
      },
      0.16
    );
  }

  playLevelUp() {
    this._playPattern(
      'setcpm(180/4); $: note("d4 f4 a4 d5 f5 a5").s("triangle").timbre("glass").lpf(3400).attack(0.008).release(0.35).room(0.48).gain(0.3);'
    );
  }

  playGameOver() {
    this._playPattern(
      'setcpm(110/4); $: note("a3 f3 d3 a2").s("sawtooth").lpf(900).release(0.35).room(0.5).gain(0.34);'
    );
  }
}
