import {
  describeDifficulty,
  interpolateDifficulty,
  pickDifficultyTier,
} from '../difficultySync.js';

/**
 * Chromatic Tetris 11-level difficulty calibration.
 *
 * Anchored at `grade-10` (Grade 10 (Normal)) so default gameplay matches the
 * original handcrafted 10-stage campaign and Classic Marathon balance exactly:
 *   - speedMultiplier = 1.0
 *   - lockDelay = 0.50s, maxLockResets = 15
 *   - garbageIntervalMultiplier = 1.0, garbagePushbackMultiplier = 1.0
 *   - prismRateMultiplier = 1.0
 *   - ghostOpacity = 1.0, nextQueueCount = 4
 *   - scoreMultiplier = 1.0
 *
 * Scales smoothly downward to `grade-3` (ages 8–9: slower gravity, generous lock
 * grace, gentler rising garbage, high-visibility ghost preview) and upward to
 * `insane` (faster drop cadence, tighter lock window, faster garbage, reduced
 * preview aids, higher score multiplier) while remaining fair and solvable.
 */

const GHOST_TIERS = Object.freeze({
  'grade-3': Object.freeze({ ghostStyle: 'bright', ghostOpacity: 1.3 }),
  'grade-4': Object.freeze({ ghostStyle: 'bright', ghostOpacity: 1.25 }),
  'grade-5': Object.freeze({ ghostStyle: 'bright', ghostOpacity: 1.2 }),
  'grade-6': Object.freeze({ ghostStyle: 'bright', ghostOpacity: 1.15 }),
  'grade-7': Object.freeze({ ghostStyle: 'full', ghostOpacity: 1.0 }),
  'grade-8': Object.freeze({ ghostStyle: 'full', ghostOpacity: 1.0 }),
  'grade-9': Object.freeze({ ghostStyle: 'full', ghostOpacity: 1.0 }),
  'grade-10': Object.freeze({ ghostStyle: 'full', ghostOpacity: 1.0 }),
  hard: Object.freeze({ ghostStyle: 'subtle', ghostOpacity: 0.55 }),
  'very-hard': Object.freeze({ ghostStyle: 'faint', ghostOpacity: 0.3 }),
  insane: Object.freeze({ ghostStyle: 'off', ghostOpacity: 0 }),
});

const NEXT_QUEUE_TIERS = Object.freeze({
  'grade-3': 4,
  'grade-4': 4,
  'grade-5': 4,
  'grade-6': 4,
  'grade-7': 4,
  'grade-8': 4,
  'grade-9': 4,
  'grade-10': 4,
  hard: 3,
  'very-hard': 2,
  insane: 1,
});

function roundTo(value, decimals = 3) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Resolve the calibrated mechanical parameters for any canonical difficulty ID,
 * alias, rank (3..13), or descriptor object.
 */
export function getDifficultyConfig(levelOrId) {
  const info = describeDifficulty(levelOrId);
  const id = info.id;

  const speedMultiplier = roundTo(interpolateDifficulty(0.55, 1.0, 1.65, id), 3);
  const lockDelay = roundTo(0.5 * interpolateDifficulty(1.8, 1.0, 0.65, id), 3);
  const maxLockResets = Math.round(interpolateDifficulty(24, 15, 8, id));
  const garbageIntervalMultiplier = roundTo(interpolateDifficulty(1.85, 1.0, 0.62, id), 3);
  const garbagePushbackMultiplier = roundTo(interpolateDifficulty(1.5, 1.0, 0.7, id), 3);
  const prismRateMultiplier = roundTo(interpolateDifficulty(1.35, 1.0, 0.7, id), 3);
  const scoreMultiplier = roundTo(interpolateDifficulty(0.75, 1.0, 1.5, id), 2);

  const ghostTier = pickDifficultyTier(GHOST_TIERS, id);
  const nextQueueCount = pickDifficultyTier(NEXT_QUEUE_TIERS, id);

  return Object.freeze({
    id: info.id,
    label: info.label,
    shortLabel: info.shortLabel,
    rank: info.rank,
    tier: info.tier,
    speedMultiplier,
    lockDelay,
    maxLockResets,
    garbageIntervalMultiplier,
    garbagePushbackMultiplier,
    prismRateMultiplier,
    ghostStyle: ghostTier.ghostStyle,
    ghostOpacity: ghostTier.ghostOpacity,
    nextQueueCount,
    scoreMultiplier,
  });
}
