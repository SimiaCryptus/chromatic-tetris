/**
 * 10 handcrafted Chromatic Tetris stages with escalating speed, ThemeCAD biome pairs/triads,
 * cylindrical wrap walls, cascade chain gravity, surge waves, prism cells, and rising garbage.
 */

export const LEVELS = [
  {
    id: 1,
    title: 'First Light',
    subtitle: 'Classic well with smooth OKLab spectrum drift. Lock pieces and clear 8 lines.',
    linesToClear: 8,
    biome: ['synthwave', 'hydroZone'],
    gravityMode: 'classic',
    baseFallInterval: 0.78,
    wrapWalls: false,
    risingGarbage: null,
    prismRate: 0.15,
  },
  {
    id: 2,
    title: 'Cylindrical Horizon',
    subtitle: 'Left and right walls open into seamless wrap portals. Slide pieces across the seam.',
    linesToClear: 10,
    biome: ['hydroZone', 'solstice'],
    gravityMode: 'classic',
    baseFallInterval: 0.68,
    wrapWalls: true,
    risingGarbage: null,
    prismRate: 0.2,
  },
  {
    id: 3,
    title: 'Chromatic Cascade',
    subtitle:
      'Cascade gravity: after every clear, unsupported clusters drop to ignite chain reactions.',
    linesToClear: 10,
    biome: ['jungleBiome', 'solstice'],
    gravityMode: 'cascade',
    baseFallInterval: 0.62,
    wrapWalls: false,
    risingGarbage: null,
    prismRate: 0.22,
  },
  {
    id: 4,
    title: 'Rising Tide',
    subtitle: 'Chromatic garbage rises periodically from below. Multi-line clears push it back.',
    linesToClear: 12,
    biome: ['amberCrt', 'rosewood'],
    gravityMode: 'classic',
    baseFallInterval: 0.56,
    wrapWalls: false,
    risingGarbage: { interval: 14, pushbackPerLine: 2.8 },
    prismRate: 0.25,
  },
  {
    id: 5,
    title: 'Gravity Surge',
    subtitle: 'Rhythmic gravity pulses accelerate and relax the drop cadence in waves.',
    linesToClear: 12,
    biome: ['synthwave', 'rosewood', 'solstice'],
    gravityMode: 'surge',
    baseFallInterval: 0.52,
    wrapWalls: false,
    risingGarbage: null,
    prismRate: 0.25,
  },
  {
    id: 6,
    title: 'Toroidal Cascade',
    subtitle: 'Wrap portals meet cascade chain gravity for sweeping wrap-around combos.',
    linesToClear: 12,
    biome: ['hydroZone', 'jungleBiome', 'synthwave'],
    gravityMode: 'cascade',
    baseFallInterval: 0.46,
    wrapWalls: true,
    risingGarbage: null,
    prismRate: 0.28,
  },
  {
    id: 7,
    title: 'Daylight Prism',
    subtitle: 'Bright daylight polarity biome with abundant Prism cells and rising chromatic rows.',
    linesToClear: 14,
    biome: ['questLog', 'powerUp'],
    gravityMode: 'classic',
    baseFallInterval: 0.42,
    wrapWalls: false,
    risingGarbage: { interval: 12.5, pushbackPerLine: 2.6 },
    prismRate: 0.35,
  },
  {
    id: 8,
    title: 'Portal Tide',
    subtitle: 'Wrap walls and rising garbage collide — stay low and chain doubles or Tetrises.',
    linesToClear: 14,
    biome: ['rosewood', 'amberCrt', 'solstice'],
    gravityMode: 'surge',
    baseFallInterval: 0.36,
    wrapWalls: true,
    risingGarbage: { interval: 11.5, pushbackPerLine: 2.5 },
    prismRate: 0.3,
  },
  {
    id: 9,
    title: 'Zero-G Float',
    subtitle: 'Floaty low-gravity drop with extended lock grace — line up Cascade chain combos.',
    linesToClear: 15,
    biome: ['solstice', 'hydroZone', 'synthwave'],
    gravityMode: 'cascade',
    baseFallInterval: 0.5,
    wrapWalls: true,
    risingGarbage: { interval: 10.5, pushbackPerLine: 2.4 },
    prismRate: 0.32,
  },
  {
    id: 10,
    title: 'Chromatic Apex',
    subtitle:
      'Full spectrum mastery: fast cadence, wrap portals, cascade chains, and rising pressure.',
    linesToClear: 16,
    biome: ['synthwave', 'hydroZone', 'jungleBiome', 'rosewood', 'amberCrt'],
    gravityMode: 'cascade',
    baseFallInterval: 0.26,
    wrapWalls: true,
    risingGarbage: { interval: 9.5, pushbackPerLine: 2.2 },
    prismRate: 0.35,
  },
];

export function getLevelConfig(levelNumber) {
  if (levelNumber <= LEVELS.length) {
    return LEVELS[Math.max(0, levelNumber - 1)];
  }
  const base = LEVELS[(levelNumber - 1) % LEVELS.length];
  const loopIndex = Math.floor((levelNumber - 1) / LEVELS.length);
  return {
    ...base,
    id: levelNumber,
    title: `${base.title} +${loopIndex}`,
    linesToClear: base.linesToClear + loopIndex * 2,
    baseFallInterval: Math.max(0.08, base.baseFallInterval * Math.pow(0.84, loopIndex)),
    risingGarbage: base.risingGarbage
      ? {
          interval: Math.max(6, base.risingGarbage.interval - loopIndex * 1.2),
          pushbackPerLine: base.risingGarbage.pushbackPerLine,
        }
      : { interval: Math.max(7, 13 - loopIndex * 1.5), pushbackPerLine: 2.5 },
  };
}

export function getClassicLevelConfig(levelNumber) {
  const lvl = Math.max(1, Math.floor(levelNumber) || 1);
  return {
    id: lvl,
    title: 'Marathon',
    subtitle:
      'Classic 10×20 solid-wall well, 7-bag tetrominoes, standard gravity, progressive speed.',
    linesToClear: 10,
    biome: ['synthwave', 'hydroZone'],
    gravityMode: 'classic',
    baseFallInterval: Math.max(0.06, 0.8 * Math.pow(0.82, lvl - 1)),
    wrapWalls: false,
    risingGarbage: null,
    prismRate: 0,
    classic: true,
  };
}

export function getGravityLabel(mode) {
  switch (mode) {
    case 'cascade':
      return 'CASCADE GRAVITY';
    case 'surge':
      return 'SURGE WAVES';
    default:
      return 'CLASSIC GRAVITY';
  }
}

export function getWallsLabel(wrapWalls) {
  return wrapWalls ? 'WRAP WALLS' : 'SOLID WALLS';
}

export function getThreatLabel(risingGarbage) {
  return risingGarbage ? 'RISING GARBAGE' : 'STATIC WELL';
}
