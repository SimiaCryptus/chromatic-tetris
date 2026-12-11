(() => {
  try {
    const LOCAL_THEMES = new Set([
      'mainMenu',
      'newGame',
      'hardcoreMode',
      'synthwave',
      'hydroZone',
      'jungleBiome',
      'questLog',
      'powerUp',
      'rosewood',
      'amberCrt',
      'solstice',
    ]);
    const ALIASES = {
      dark: 'mainMenu',
      slate: 'mainMenu',
      midnight: 'mainMenu',
      cosmic: 'mainMenu',
      light: 'newGame',
      paper: 'newGame',
      ivory: 'newGame',
      classic: 'newGame',
      highContrast: 'hardcoreMode',
      contrast: 'hardcoreMode',
      blueprint: 'hydroZone',
      aegean: 'hydroZone',
      nile: 'hydroZone',
      forest: 'jungleBiome',
      emeraldCavern: 'jungleBiome',
      amazonia: 'jungleBiome',
      terracotta: 'questLog',
      ochrePaper: 'questLog',
      matcha: 'powerUp',
      solarpunk: 'powerUp',
      neon: 'synthwave',
      vaporwave: 'synthwave',
      saveRoom: 'hydroZone',
      voidRunner: 'mainMenu',
      finalBoss: 'synthwave',
      lavaLevel: 'synthwave',
      rainbowRoad: 'questLog',
      sakura: 'questLog',
    };
    const LIGHT_SET = new Set([
      'newGame',
      'questLog',
      'powerUp',
      'rainbowRoad',
      'light',
      'paper',
      'ivory',
      'classic',
      'terracotta',
      'ochrePaper',
      'matcha',
      'solarpunk',
      'sakura',
    ]);

    const params = new URLSearchParams(window.location.search);
    const urlTheme = params.get('theme');
    const override = localStorage.getItem('cognotik:theme:game:chromatic-tetris');
    const siteChoice = localStorage.getItem('cognotik:theme');
    const legacy =
      !siteChoice &&
      (localStorage.getItem('chromatic-tetris-theme') || localStorage.getItem('chromatic-theme'));
    const choice =
      urlTheme ||
      (override && LOCAL_THEMES.has(override) ? override : null) ||
      siteChoice ||
      legacy ||
      'auto';
    const dark = !window.matchMedia || window.matchMedia('(prefers-color-scheme: dark)').matches;

    const candidate = choice === 'auto' ? (dark ? 'mainMenu' : 'newGame') : choice;
    let resolved = LOCAL_THEMES.has(candidate) ? candidate : null;
    if (!resolved) {
      let hop = candidate;
      for (let i = 0; i < 3; i++) {
        const next = ALIASES[hop];
        if (!next) break;
        if (LOCAL_THEMES.has(next)) {
          resolved = next;
          break;
        }
        hop = next;
      }
    }
    if (!resolved) {
      resolved = LIGHT_SET.has(candidate) ? 'newGame' : 'mainMenu';
    }

    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.dataset.themeChoice = choice;
    root.dataset.themeScheme = LIGHT_SET.has(resolved) ? 'light' : 'dark';
  } catch (_) {
    document.documentElement.setAttribute('data-theme', 'mainMenu');
    document.documentElement.dataset.themeScheme = 'dark';
  }
})();
