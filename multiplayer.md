# Chromatic Tetris — Multiplayer Design

> **Pattern:** Parallel Attack ("VS") + Seeded Race  
> **Players:** 2–6 (default 2, max 6; server cap 16)  
> **Server Primitives Used:** Monotonic `seq`, ring-buffer `?since=seq` replay, atomic `claimKey` (KO/finish ordering & single-claim match start) — `turnMode: false`  
> **Hosting / Origin:** `https://games.cognotik.com/games/chromatic-tetris/` (same-origin `/api/mp/*` and `/ws/mp/*`)

---

## 1. Concept & Player Experience

Friends click a single invite link (`?room=<serverTag>-<roomCode>`) and play **parallel Chromatic Tetris wells** fed by the exact same 7-bag tetromino and Prism tile stream. In **Chromatic VS**, every Double, Triple, Tetris, T-Spin, Cascade chain, and Prism clear fires chromatic garbage rows into a rival's well while a compact rival-meters strip shows each player's live stack height, danger glow, and KO status. Incoming garbage can be countered by clearing lines before your next non-clearing piece lock, creating snappy back-and-forth momentum swings without waiting on network latency.

**Explicitly NOT synced:**

- 60 Hz piece `(x, y, rot)` coordinates, ghost previews, or soft-drop ticks
- Full `10×22` board grids (only scalar stack height / danger telemetry at 1 Hz)
- Local `ChromaticGraph` OKLab drift, particle bursts, screen shake, or Tartlet synth voices (each player's theme lock, palette, and audio stay 100% local)

---

## 2. Codebase Readiness Audit

| Area                              | Current State in `games/chromatic-tetris/`                                                                                                                                                                                                                                                                                                                                                                                                           | Readiness / Gap                                                                                                                                               |
| :-------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Core Architecture**             | Clean ES modules: `src/main.js` wires `GameState` (`src/game/state.js`), `Board` (`src/game/board.js`), `SevenBag` (`src/game/tetrominoes.js`), `LEVELS` (`src/game/levels.js`), `GameRenderer` (`src/render/renderer.js`, 800×880 HiDPI canvas), `GameLoop` (`src/engine/loop.js`, `fixedDt: 1/120`), `ChromaticGraph`, and `AudioManager`. Exposes `window.__chromatic`.                                                                           | **Ready** — simulation is decoupled from DOM and renderer.                                                                                                    |
| **Garbage Infrastructure**        | `Board.addGarbageRow(gapCol, includePrism)` (`src/game/board.js:132`) already shifts the 10×22 grid up, inserts a `'G'` row with one open column + optional Prism cell, and reports overflow. `GameState.update()` (`src/game/state.js:783–801`) already lifts `activePiece.y` on rise.                                                                                                                                                              | **Ready** — needs an `incomingGarbage` queue + cancellation step on line clears.                                                                              |
| **Existing Modes & URL Settings** | Two modes: **Signature** (10-stage campaign + endless loop, `classic: false`, `stage: 1..10`) and **Classic** (Marathon, `classic: true` or `?mode=classic`, solid walls, `prismRate: 0`). Managed via `createUrlSettings` (`src/urlSettings.js`) with `?classic=1`, `?stage=`, `?lockTheme=1`, preserving `?theme=`, `?mute=`, `?room=`.                                                                                                            | **Minor fix** — `shouldAutostart()` (`src/main.js:116–123`) treats `?room=` as immediate autostart; must defer start until `applyRoomConfig` + `match:start`. |
| **RNG / Seeding**                 | **Unseeded `Math.random()` in 4 gameplay sites:** `SevenBag._refill()` (`src/game/tetrominoes.js:108`), `GameState._spawnPieceOfType()` Prism roll & cell index (`src/game/state.js:262,268`), `GameState.update()` rising-garbage gap & Prism (`src/game/state.js:780,782`), and `Board.addGarbageRow()` default `gapCol` (`src/game/board.js:132`). Cosmetic RNG in `src/render/effects.js` and `src/color/chromaticGraph.js:258` is non-gameplay. | **Primary gap** — inject deterministic PRNG (`mulberry32`) into `SevenBag` and `GameState`.                                                                   |
| **Local 2P / AI Hooks**           | None. Single `GameState` instance per page.                                                                                                                                                                                                                                                                                                                                                                                                          | Expected; parallel remote rivals only need summary telemetry.                                                                                                 |
| **CSP & Game Bar**                | `index.html:6–9` enforces `connect-src 'self'`; `style.css:54` already applies `var(--cognotik-safe-left, 0px)` on `.topbar` for `<cognotik-game-bar>`.                                                                                                                                                                                                                                                                                              | **Ready** — zero CSP changes needed for same-origin `/api/mp/*` and `/ws/mp/*`.                                                                               |

---

## 3. Multiplayer Modes & Rules

### Mode 1: `vs` — Chromatic VS (Default, 2–6 Players)

- **Ruleset:** Uses the host's chosen ruleset (`classic: true` for pure Classic 10×20 solid-wall VS, or `classic: false` + `stage: 1..10` for Signature stage rules: wrap walls, cascade gravity, surge waves, Prism tiles; stage ambient `risingGarbage` is disabled in VS so all garbage comes from rivals).
- **Start:** Host clicks **Start Match** in `<cognotik-game-bar>` (or overlay); `match:start` broadcasts `{ seed, startAt }` with a 3-second synchronized countdown (`levelIntro` replaced by `3… 2… 1… GO`). Local pause (`P`, `Esc`, `visibilitychange`, Help modal) is disabled during active VS rounds.
- **Attack Calculation (on `_beginLineClear`):**
  - Base garbage: Single `0`, Double `1`, Triple `2`, Tetris `4`; T-Spin Single/Double/Triple `2 / 4 / 6`; Perfect Clear `+4`.
  - Bonuses: Back-to-Back `+1`, Combo `floor(combo / 2)` (cap `+4`), Cascade chain `+1` per chain step, Prism tile cleared `+1` (and sets `includePrism: true` on the sent attack so rivals can turn it around).
  - **Cancellation:** Outgoing attack lines first cancel the player's own queued `incomingGarbage` 1:1. Remaining lines emit `attack:garbage` to `targetId` (chosen via cycling target pill: `Leader`, `Random`, or specific rival).
  - **Garbage Application:** Queued garbage applies on the next piece lock that does **not** clear lines (capped at 8 rows per lock) via `board.addGarbageRow(holeCol, includePrism)`.
- **Win Condition:** Last player standing. Each top-out emits `player:ko`; placement is ordered by server `seq`. Host can trigger an instant rematch with a fresh `seed`.

### Mode 2: `race` — Seeded Sprint / Stage Race (2–6 Players)

- **Ruleset:** Same shared seed and ruleset (`classic` 40-line Sprint or `signature` single-stage/3-stage clear race). No `attack:garbage` events; Signature ambient `risingGarbage` stays enabled using the seeded `garbageRng`.
- **Win Condition:** First player to reach `targetLines` (default `40` in Classic, or clear the configured stage count in Signature) emits `race:finish` (`claimKey: "finish:<uid>"`). Server `seq` + `elapsedMs` break ties; if all players top out before finishing, highest `lines` then `score` wins.

---

## 4. Room Settings, Determinism & URL Format

`getSettings()` returns the host's active configuration (matching existing `urlSettings` keys plus MP-only options):

```js
{
  classic: Boolean(game.classicMode),      // false = Signature, true = Classic
  stage: game.classicMode ? 1 : selectedStartStage, // 1..10 (Signature ruleset)
  targetLines: 40,                         // Used by 'race' mode (default 40)
  garbageScale: 1,                         // 1 = standard, 0.5 = chill
}
```

**Determinism & Fairness:**

- Server assigns a 64-bit `seed` per room (and host sends a fresh `seed` on rematch).
- Split `seed` into two independent `mulberry32` streams (`src/game/rng.js`):
  1. `pieceRng = createRng(seed ^ 0x9e3779b9)` — exclusively drives `SevenBag._refill()` and `_spawnPieceOfType()` Prism rolls/indices. Every player sees the **exact same piece and Prism sequence** regardless of drop speed or incoming attacks.
  2. `garbageRng = createRng(seed ^ 0x85ebca6b)` — drives outgoing attack `holeCol` selection (with 70% same-column cheese clustering within a single attack burst) and Signature ambient rising-garbage gaps in `race` mode.
- Visual-only `Math.random()` in `effects.js` and `chromaticGraph.js` remains unseeded.

**Example Share URL:**

```text
https://games.cognotik.com/games/chromatic-tetris/?stage=6&room=k4x9m2-7p2q8r
https://games.cognotik.com/games/chromatic-tetris/?classic=1&room=k4x9m2-7p2q8r
```

---

## 5. Event Bus Protocol

All events ride the flat `/ws/mp/rooms/:roomId` JSON envelope (`turnMode: false`, max 4 KB/frame, < 10 events/sec per player).

| `type`           | Dir                      | `claimKey` / Target                        | `payload` JSON                                                                                                     | Rate / Frequency              |
| :--------------- | :----------------------- | :----------------------------------------- | :----------------------------------------------------------------------------------------------------------------- | :---------------------------- |
| `match:start`    | Host → All               | `claimKey: "round:<n>:start"`              | `{ "round": 1, "seed": 31894021, "startAt": 1765396600000, "mode": "vs", "settings": { ... } }`                    | 1 per round                   |
| `attack:garbage` | Player → Target (or All) | `targetId: "<uid>"` (or `null` for spread) | `{ "round": 1, "lines": 4, "holeCol": 3, "includePrism": true, "reason": "tetris" }`                               | Discrete on clears (~0–2/sec) |
| `state:summary`  | Player → All             | none                                       | `{ "round": 1, "score": 4200, "lines": 18, "stackH": 9, "danger": 0.45, "combo": 3, "pending": 2, "alive": true }` | 1 Hz heartbeat                |
| `player:ko`      | Player → All             | `claimKey: "round:<n>:ko:<uid>"`           | `{ "round": 1, "score": 4200, "lines": 18, "elapsedMs": 94210 }`                                                   | Once per player/round         |
| `race:finish`    | Player → All             | `claimKey: "round:<n>:fin:<uid>"`          | `{ "round": 1, "score": 12800, "lines": 40, "elapsedMs": 68140 }`                                                  | Once per player/round         |
| `match:end`      | Host → All               | `claimKey: "round:<n>:end"`                | `{ "round": 1, "winnerId": "u_8f3a1c", "standings": [{ "uid": "u_8f3a1c", "rank": 1, "score": 12800 }] }`          | 1 per round                   |

**Reconnect & Replay (`?since=seq`):**

- Client tracks `lastSeq`. On WebSocket reconnect, SDK connects with `?since=<lastSeq>` and replays missed events from the server's 500-event ring buffer.
- During replay, `attack:garbage` events with `round === currentRound` and `seq > lastAppliedSeq` are queued into `incomingGarbage` (idempotent by `seq`); `player:ko` / `race:finish` / `match:end` update the rival strip and standings immediately.
- If a player reloads the page mid-round (`lastSeq === 0` after `match:start` already ran), they enter as a **spectator** for the remainder of the current round (viewing live `state:summary` rival meters) and automatically join on the next `match:start`.

---

## 6. Client Integration Plan

**Files to add / modify:**

1. **Add `src/game/rng.js`** (~20 lines): `createRng(seed)` (`mulberry32`) returning `() => number` in `[0, 1)`.
2. **Modify `src/game/tetrominoes.js`**: Accept optional `rng = Math.random` in `SevenBag(rng)` and `reset(rng)` so single-player defaults to `Math.random` with zero behavior change.
3. **Modify `src/game/state.js`**:
   - Accept `{ pieceRng, garbageRng, mpMode, onLineClear, onGameOver }` options in `GameState` / `startNewGame()`.
   - Add `this.incomingGarbage = []`, `queueGarbage({ lines, holeCol, includePrism, seq })`, and cancellation + lock-time flush in `_beginLineClear()` / `_lockActivePiece()`.
   - Disable `togglePause()` when `this.mpMode` is active; emit `onLineClear({ count, tSpin, b2b, combo, cascadeChain, prismCount, perfectClear })` and `onGameOver({ score, lines })`.
4. **Add `src/mp/adapter.js`** (~90 lines): Registers with `window.CognotikMultiplayer`, computes attack lines, manages rival telemetry map, 1 Hz `state:summary` interval, and target selection.
5. **Modify `src/main.js`**:
   - Gate `shouldAutostart()` so `?room=` does **not** immediately call `game.startNewGame()`.
   - Initialize `initMultiplayer({ game, urlSettings, onRivalsChange })` if `window.CognotikMultiplayer` is present or `?room=` is set.
   - Skip `visibilitychange` auto-pause and Help-modal auto-pause while `game.mpMode` is active.
6. **Modify `index.html` & `style.css` & `src/render/renderer.js`**:
   - Add a compact `#mp-rivals-bar` (hidden in solo mode) directly below `.rule-strip` using existing `--color-surface-1`, `--color-border`, `--color-brand`, and `--color-accent` tokens, plus a vertical incoming-garbage gauge along the left edge of the well in `renderer.js` (`WELL_X - 10`, reusing `colorGraph.get('accent')`). Top-left `<cognotik-game-bar>` clearance (`var(--cognotik-safe-left, 0px)` on `.topbar`) remains untouched.

**Concrete `registerGame` Adapter Sketch (`src/mp/adapter.js`):**

```js
window.CognotikMultiplayer?.registerGame({
  gameId: 'chromatic-tetris',
  modes: [
    { id: 'vs', label: 'Chromatic VS', minPlayers: 2, maxPlayers: 6 },
    { id: 'race', label: 'Seeded Race', minPlayers: 2, maxPlayers: 6 },
  ],
  getSettings: () => ({
    classic: Boolean(game.classicMode),
    stage: game.classicMode ? 1 : selectedStartStage,
    targetLines: 40,
    garbageScale: 1,
  }),
  applyRoomConfig: ({ settings, seed, mode, isHost }) => {
    game.setClassicMode(Boolean(settings.classic));
    selectedStartStage = settings.stage || 1;
    mpState.configure({ settings, seed, mode, isHost });
    syncOverlay(game); // Shows Waiting Room / "Start Match" for host
  },
  onPresence: (players) => mpState.setRoster(players),
  onEvent: (ev) => {
    if (ev.type === 'match:start') {
      const { seed, mode, settings, round } = ev.payload;
      mpState.beginRound(round, mode);
      game.startNewGame(settings.stage || 1, {
        skipIntro: true,
        mpMode: mode,
        pieceRng: createRng(seed ^ 0x9e3779b9),
        garbageRng: createRng(seed ^ 0x85ebca6b),
      });
    } else if (ev.type === 'attack:garbage' && ev.senderId !== mpState.selfId) {
      if (!ev.targetId || ev.targetId === mpState.selfId) {
        game.queueGarbage({ ...ev.payload, seq: ev.seq });
      }
    } else if (ev.type === 'state:summary') {
      mpState.updateRival(ev.senderId, ev.payload);
    } else if (ev.type === 'player:ko' || ev.type === 'race:finish') {
      mpState.recordResult(ev.senderId, ev.type, ev.payload, ev.seq);
    } else if (ev.type === 'match:end') {
      mpState.showStandings(ev.payload);
    }
  },
});
```

---

## 7. Edge Cases & Verification

- **Disconnects & Tab Backgrounding:** If a player drops mid-round, `onPresence` marks them offline; after a 15-second grace window without `state:summary`, remaining clients treat them as KO'd so the match cannot stall. Reconnecting within 15s replays missed `attack:garbage` via `?since=seq`.
- **Simultaneous KO / Finish Race:** Both clients emit `player:ko` (or `race:finish`) with unique per-player `claimKey`; the server's monotonic `seq` unambiguously orders placements (higher `seq` survives longer in VS; lower `seq` wins in Race).
- **Host Leaving:** `<cognotik-game-bar>` / SDK promotes the lowest-seat remaining player (or allows any remaining player to trigger `match:start` for the next round via `claimKey: "round:<n>:start"` so duplicate clicks get `409`).
- **Single-Player Offline Isolation:** When no `?room=` param is present and the user does not open Multiplayer, `js/multiplayer.js` is never loaded, `game.mpMode` is `null`, `SevenBag` uses `Math.random()`, pause works normally, and the game runs 100% offline.

**2-Player Playwright E2E Test Plan (`tests/multiplayer.spec.js`):**

1. Boot local Rust relay (`cargo run`) + static game server (`npx http-server`) and mint two test session cookies (Host A, Guest B).
2. Open two isolated `browser.newContext()` pages; Host A creates a `vs` room (`?classic=1`), copies invite URL, and Guest B opens it. Assert both pages render `#mp-rivals-bar` with 2 players and **do not** prematurely start before `match:start`.
3. Host A triggers `match:start`. Assert both `window.__chromatic.game.getNextQueue(4)` arrays and active piece types match identically (determinism check).
4. Drive deterministic line clears on Host A (via `window.__chromatic.game` board setup + hard drop for a Tetris) and assert Guest B's `incomingGarbage` increases by 4 and applies on Guest B's next non-clearing lock via `Board.addGarbageRow`.
5. Force Guest B top-out; assert `player:ko` and `match:end` display Host A as Winner on both contexts with zero console/page errors or CSP violations.
6. Verify solo regression: open `/` without `?room=`, confirm `#mp-rivals-bar` is hidden, `P` pauses normally, and zero `/api/mp/` or `/ws/mp/` network requests occur.
