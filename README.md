# Chromatic Tetris

**A Tetris remix where every drop, combo, and close call reshapes the color spectrum and live synth soundtrack around you.**

## What is this?

Chromatic Tetris takes the familiar 10×20 falling-block well and turns both color and sound into live gameplay telemetry. You play through a 10-stage campaign — from *First Light* to *Chromatic Apex* — followed by an escalating endless loop, clearing each stage's line target before your stack tops out.

Underneath the visual spectacle is a crisp, guideline-faithful Tetris core: a 7-Bag randomizer, official SRS rotation with wall kicks, a ghost landing preview, a Hold slot, a Next 4 queue, lock delay with move resets, T-Spin detection, Back-to-Back streaks, combos, and Perfect Clear bonuses.

As you progress through the campaign, each stage layers in new spatial twists — cylindrical wrap-around walls, cascade chain gravity, rhythmic gravity surges, shimmering Prism cells, and rising chromatic garbage — before bringing them all together in the finale.

## The idea in brief

Most puzzle games treat themes and music as static wallpaper. Chromatic Tetris instead connects its playfield to a perceptual OKLab color graph (built with ThemeCAD) and a zero-asset procedural synthesizer (built with Tartlet).

Every palette transition travels along a pre-solved path that preserves readability and WCAG contrast at every frame, while the D-minor synth soundtrack continuously morphs its stereo pan, register, filter cutoff, and timbre in response to your active piece, streak energy, and stack height.

## Why it's interesting

- **Five remix rules that combine across 10 stages.** *Wrap Walls* join the left and right edges into a seamless cylinder with wrap-aware SRS kicks so pieces can slide and kick across the seam. *Cascade Gravity* drops unsupported block clusters after every clear to ignite multi-step chain reactions. *Surge Waves* pulse the fall cadence in rhythmic waves, while *Rising Garbage* pushes chromatic rows up from below until multi-line clears shove the pressure gauge back.
- **Prism cells reward bold clears.** Shimmering, hue-cycling Prism cells appear inside falling pieces and garbage rows. Clearing a line that contains a Prism cell triggers a smooth chromatic leap across the color graph, rotates the foreground synth voice (*Crystal Glass*, *Woody Marimba*, *Chiptune Pulse*, *Overdriven Reed*), pushes back rising garbage, and awards bonus points.
- **Color as live state, with optional lock.** Piece locks, Tetrises, T-Spins, combos, and stack danger all nudge the live spectrum across 11 constraint-solved palettes. If you prefer a steady look, open the **Spectrum** menu and toggle **Lock Theme** to hold your chosen palette in place.
- **Procedural sound you can inspect live.** There are no MP3 or WAV files — each of the seven tetrominoes has its own synthesized material timbre (glass, marimba, vibraphone, kalimba, harpsichord, steelpan, and reed), and clicking **Synth** opens the live Tartlet player so you can watch the soundtrack respond to your play in real time.

## The 10-stage campaign

1. **First Light** — Classic well with smooth OKLab spectrum drift.
2. **Cylindrical Horizon** — Wrap-around left and right walls open up seam plays.
3. **Chromatic Cascade** — Unsupported blocks drop after clears to spark chain combos.
4. **Rising Tide** — Periodic chromatic garbage rises from below; multi-line clears push it back.
5. **Gravity Surge** — Rhythmic waves speed up and relax the drop cadence.
6. **Toroidal Cascade** — Wrap walls and cascade gravity combine for sweeping combos.
7. **Daylight Prism** — High-contrast daylight biome with abundant Prism cells and rising rows.
8. **Portal Tide** — Wrap walls, surge waves, and rising garbage collide.
9. **Zero-G Float** — Floatier drop speed with cascade chains and wrap walls for big setups.
10. **Chromatic Apex** — Fast cadence with every special rule active, leading into an endless loop.

## Who might enjoy this

- Guideline Tetris fans looking for a fresh campaign of spatial twists without giving up crisp SRS rotation, Hold, or T-Spin feel.
- Players who enjoy audio-visual feedback loops where combos, danger, and stage mechanics are felt through shifting harmony and color.
- Quick-session arcade players who want to jump straight into a favorite stage — or push deep into the endless loop after Stage 10.

## Playing a game

Play directly in your browser with zero installs, using keyboard or on-screen touch controls:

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

You can pick any starting stage (1–10) right on the start or game-over overlay and toggle **Lock Theme** in the **Spectrum** menu. Your starting stage (`?stage=`), theme lock (`?lockTheme=1`), palette (`?theme=`), and audio state (`?mute=`) are stored in the URL so any setup can be bookmarked or shared with a single link.
