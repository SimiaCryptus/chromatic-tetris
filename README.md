# Chromatic Tetris

[![CI](https://github.com/Simiacryptus/chromatic-tetris/actions/workflows/ci.yml/badge.svg)](https://github.com/Simiacryptus/chromatic-tetris/actions/workflows/ci.yml)
[![Play on GitHub Pages](https://img.shields.io/badge/Play-GitHub%20Pages-brightgreen)](https://simiacryptus.github.io/chromatic-tetris/)
[![Cognotik Games](https://img.shields.io/badge/Arcade-Cognotik%20Games-blue)](https://games.cognotik.com/games/chromatic-tetris/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

> **Stack falling blocks to clear rows while OKLab colors and procedural music shift with every move across 10 stages featuring wrap-around walls, cascade chain gravity, prism tiles, and rising rows.**

![Chromatic Tetris screenshot](demo/series/02-signature-mechanics/screenshots/02-cascade-chain-clear.webp)

## Play Online

- **Play this repo (GitHub Pages):** https://simiacryptus.github.io/chromatic-tetris/
- **Play in the arcade:** https://games.cognotik.com/games/chromatic-tetris/
- **Player guide & game overview:** See [`COGNOTIK.md`](COGNOTIK.md).

## Quick Start (Local Development)

Requires **Node.js 20+** ([download here](https://nodejs.org/)).

```bash
git clone https://github.com/Simiacryptus/chromatic-tetris.git
cd chromatic-tetris
./setup
./serve
```

Open **http://localhost:8080** in your browser.
_(On Windows PowerShell/CMD, run `npm run setup` and `npm run serve`.)_

## Fork & Make It Yours

This repo is designed to be forked, customized, and self-hosted for free on GitHub Pages:

1. Click **Fork** at the top right of this repository.
2. In your fork, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push any change to `main` — your live playable version will automatically deploy to `https://<your-username>.github.io/chromatic-tetris/`!

### Easy First Tweaks (5-Minute Experiments)

- **Customize campaign stages:** Edit `LEVELS` in `src/game/levels.js` to change `linesToClear`, `baseFallInterval`, `wrapWalls`, `gravityMode` (`classic`, `cascade`, `surge`), or `risingGarbage`.
- **Experiment with board rules:** Inspect `Board` in `src/game/board.js` (line clearing, cascade gravity, wrap-around placement, and garbage rows) and add matching unit tests in `tests/`.
- **Tweak pieces or wall kicks:** Explore the 7-bag randomizer and SRS wall-kick tables in `src/game/tetrominoes.js`.
- **Remix colors or music:** Edit `theme.themecad.js` and run `npm run solve:theme`, or tweak `audio/soundtrack.tartlet` and validate with `npm run check:audio`.

## Project Map

```text
├── index.html          # Main entry page & HUD shell
├── style.css           # Layout & theme-aware UI styles
├── src/
│   ├── game/           # Board, 7-bag tetrominoes, SRS kicks, 10 stages & state
│   ├── engine/         # Fixed-timestep loop
│   ├── color/          # OKLab math, Chromatic Graph interpolation & theme sync
│   ├── audio/          # Tartlet adaptive music & procedural Web Audio SFX
│   ├── render/         # Canvas renderer & clear/chain particle effects
│   └── main.js         # Entrypoint wiring keyboard/touch controls & HUD
├── audio/              # Tartlet procedural soundtrack (.tartlet)
├── tests/              # Fast unit tests (*.test.js) & Playwright specs (*.spec.js)
├── e2e/                # Narrated demo recording suite
├── theme.themecad.js   # ThemeCAD color palette definitions
├── COGNOTIK.md         # Player-facing arcade description
├── setup / serve / build / test / check  # Standard lifecycle scripts
└── .github/workflows/  # CI validation & GitHub Pages auto-deploy
```

## Scripts

| Command   | Windows / npm   | What it does                                            |
| :-------- | :-------------- | :------------------------------------------------------ |
| `./setup` | `npm run setup` | Checks Node version and installs dev dependencies       |
| `./serve` | `npm run serve` | Starts local dev server at `http://localhost:8080`      |
| `./test`  | `npm test`      | Runs fast unit tests (`./test --coverage` for coverage) |
| `./build` | `npm run build` | Builds standalone static bundle in `dist/`              |
| `./check` | `npm run check` | Runs format, lint, theme/audio checks, tests, and build |

## Contributing & License

Ideas, bug reports, custom stages, and pull requests are all welcome! See [`CONTRIBUTING.md`](CONTRIBUTING.md) for a beginner-friendly walkthrough.

Licensed under the [Apache License 2.0](LICENSE).
