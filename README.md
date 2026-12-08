# Chromatic Tetris

A static HTML + ES6 Tetris remix built on the same **ThemeCAD** perceptual OKLab color graph and **Tartlet** adaptive Web Audio synth architecture as [Chromatic Breakout](../chromatic-breakout/README.md).

## Features

- **ThemeCAD Perceptual Color Graph**: 9 constraint-solved themes interpolated smoothly in OKLCH/OKLab space across pre-solved transition paths (`theme-paths.js`), maintaining WCAG contrast at every frame. Piece locks, line clears, Tetrises, T-Spins, Prism clears, combos, and stack danger all steer the live spectrum.
- **Tartlet Adaptive Soundtrack & Procedural SFX**: Zero MP3/WAV files. The D-minor soundtrack (`audio/soundtrack.tartlet`) reacts in real time to active piece column pan, height register, combos, Back-to-Back streaks, cascade chains, wrap walls, and stack danger, while `SfxEngine` synthesizes 7 distinct tetromino material timbres and melodic clear fanfares.
- **Guideline Tetris Core**: 10×20 well, 7-Bag randomizer, official SRS rotation with JLSTZ & I wall kicks, Ghost Piece preview, Hold Piece (`C`/`Shift`), Next 4 queue, DAS/ARR input handling, lock delay with move resets, T-Spin detection, Back-to-Back bonus, Combo counter, and Perfect Clear bonus.
- **Special Chromatic Rules (10 Stages + Endless)**:
  - **Wrap Walls**: Seamless cylindrical left/right wall portals with wrap-aware SRS kicks and portal warp pulses.
  - **Cascade Gravity**: After clearing lines, unsupported blocks drop under gravity to ignite multi-step chain reactions.
  - **Surge Waves**: Rhythmic gravity pulses that modulate the drop cadence in waves.
  - **Rising Garbage**: Periodic chromatic garbage rows rise from below; multi-line clears and Prism clears push the pressure gauge back.
  - **Prism Cells**: Shimmering hue-cycling cells embedded in pieces and garbage; clearing a line containing a Prism cell triggers a chromatic leap, rotates the foreground synth voice, pushes back garbage, and awards bonus points.

## Controls

| Input | Action |
|---|---|
| `←` / `→` or `A` / `D` | Move Left / Right |
| `↑` / `X` / `W` | Rotate Clockwise |
| `Z` | Rotate Counter-Clockwise |
| `↓` / `S` | Soft Drop |
| `Space` / `Enter` | Hard Drop / Start |
| `C` / `Shift` | Hold Piece |
| `P` / `Escape` | Pause / Resume |
| `M` | Mute / Unmute Audio |

## Development & Verification

```bash
npm run check:audio   # Validate Tartlet soundtrack
npm run solve:theme   # Re-solve ThemeCAD palettes
npm test              # Run Playwright E2E suite
```
