# SPARK RUN — Specification (SDD v1.4: adds milestone M21, a playtest by the agent, section 15; v1.3 added on-screen controls for touch play and 3D sprites with the 2D shapes; v1.2 added the endless mode OVERFLOW, section 14 and milestones M13–M20)

This document is the single source of truth for the game. Code is correct when it satisfies this specification; it is accepted when the acceptance criteria in section 11 pass. Where this document is silent, choose the simplest behaviour that does not contradict it.

## 1. Product summary

SPARK RUN is an original single-player arcade maze-chase game for the browser. The player steers **Spark**, a small electric maintenance bot, through a circuit-board maze, collecting **bits** and **cores** while four security **drones** hunt it. Eating a core **overloads** the drones for a short time: they flee, and Spark can catch them for points. Clearing every bit and core completes the level; the next level is faster.

The game is original. Do not use the names, characters, artwork, maze, sounds or text of any existing commercial game.

## 2. Glossary

| Term | Meaning |
|---|---|
| tick | One fixed simulation step; 60 ticks = 1 second of game time |
| tile | One cell of the maze grid |
| bit | Small collectible on a corridor tile (`.`) |
| core | Large collectible (`o`) that starts an overload |
| collectible | A bit or a core |
| drone | Enemy. Four exist: `hunter`, `scout`, `pincer`, `drifter` |
| dock | Enclosed drone base in the centre of the maze (`=` tiles) |
| gate | The single tile (`-`) between the dock and the maze |
| overload | Period after a core is eaten in which drones are vulnerable |
| mode | Global drone behaviour outside overload: `scatter` or `chase` |
| phase | Global game state: `title`, `ready`, `playing`, `paused`, `dying`, `levelComplete`, `gameOver` |

## 3. Architecture constraints

- **A1.** Plain HTML, CSS and JavaScript (ES2020). No frameworks, libraries, build step, package manager, web fonts or other external resources.
- **A2.** Files: `index.html`, `css/style.css`, and one or more files in `js/`. `index.html` loads scripts with classic `<script src="js/…" defer>` tags (no `type="module"`), so the game runs when `index.html` is opened directly from disk (`file://`).
- **A3.** No network requests of any kind. No `http://` or `https://` URLs anywhere in `index.html`, `css/` or `js/` (the SVG namespace string `http://www.w3.org/2000/svg` is the only exception).
- **A4.** Simulation and rendering are separate. The simulation advances in fixed ticks (60 per second of game time) and never reads wall-clock time; rendering reads simulation state. Real-time play uses `requestAnimationFrame` with an accumulator that runs as many ticks as elapsed time requires (at most 10 per frame).
- **A5.** All randomness used by gameplay comes from a seeded pseudo-random generator (for example mulberry32). `Math.random` must not influence gameplay. The same seed and the same inputs produce the same game.
- **A6.** One global object `window.SparkRun` exposes the test hook (section 6). No other globals are required; others are allowed.
- **A7.** The page always starts in phase `title`. **Test mode:** when the page URL contains `test=1`, the simulation never advances on its own; only `SparkRun.step()` advances it. Rendering may continue. Outside test mode the game runs in real time.

## 4. Visual identity (original)

- Background: dark circuit board (`#06120c`). Walls are drawn as glowing green circuit traces (`#22c55e`) outlining wall areas, not as filled blocks. The gate is a dashed amber line (`#f59e0b`).
- Bits: small squares (`#86efac`). Cores: pulsing diamonds (`#f0abfc`).
- Spark: a rounded square body (`#7dd3fc`) with a short antenna and two eyes that look in the direction of travel; a faint glow.
- Drones: hexagonal bodies with one round lens that points in their direction of travel. Colours: hunter `#facc15` (gold), scout `#34d399` (mint), pincer `#a78bfa` (violet), drifter `#cbd5e1` (silver).
- Frightened drones: body `#334155` with white static lines; while flashing (7.8) they alternate between that and white every 15 ticks.
- Returning drones: only the lens is drawn.
- Colours are defined as CSS custom properties on `:root`; `body` has an explicit background colour.

## 5. World model

### 5.1 Maze

The maze is 27 columns × 29 rows. It is reproduced exactly below (row 0 first). Legend: `#` wall, `.` bit, `o` core, space = empty corridor, `-` gate, `=` dock interior.

```
###########################
#............#............#
#o###.######.#.######.###o#
#.###.######.#.######.###.#
#.........................#
#.###.###.#######.###.###.#
#.###.###.#######.###.###.#
#.....###.........###.....#
#####.#######.#######.#####
#####.#######.#######.#####
#####.###         ###.#####
#####.### ###-### ###.#####
#####.### #=====# ###.#####
          #=====#          
#####.### #=====# ###.#####
#####.### ####### ###.#####
#####.###         ###.#####
#####.#######.#######.#####
#####.#######.#######.#####
#.........................#
#.###.###.#######.###.###.#
#.###.###.#######.###.###.#
#o....###.... ....###....o#
###.#.###.#######.###.#.###
###.#.###.#######.###.#.###
#.....###.........###.....#
#.###.###.#######.###.###.#
#.........................#
###########################
```

Every row is exactly 27 characters (row 13 starts and ends with spaces). The maze holds 229 bits and 4 cores (233 collectibles). It is identical at the start of every level.

### 5.2 Coordinates

- A tile is addressed as `(col, row)`; `col` 0–26 left to right, `row` 0–28 top to bottom.
- Entity positions `x, y` are in tile units and refer to the entity's centre. An entity centred on tile `(c, r)` has `x = c, y = r`.
- An entity's tile is `tileX = round(x)` wrapped into 0–26, `tileY = round(y)` (JavaScript `Math.round`).
- Direction vectors: `up (0,-1)`, `down (0,1)`, `left (-1,0)`, `right (1,0)`.

### 5.3 Walkability

- Spark may occupy `.`, `o` and space tiles. Never `#`, `-` or `=`.
- Drones in states `active`, `frightened` and `returning` may occupy `.`, `o` and space tiles. Only drones in states `docked`, `leaving` and `entering` may occupy `-` and `=` tiles.

### 5.4 Tunnel

Row 13 is open at both edges. An entity moving left past `x < -0.5` reappears at `x + 27`; moving right past `x ≥ 26.5` reappears at `x − 27`. The **tunnel zone** is row 13, columns 0–4 and 22–26.

### 5.5 Movement

- Each tick an entity moves `speed / 60` tiles in its direction (speed in tiles per second, section 8).
- Turns happen only at tile centres. When an entity reaches or crosses a tile centre during a tick, it is placed exactly on the centre, makes its decision (5.6 for Spark, 7.5 for drones), and continues with the remaining distance of that tick in the chosen direction. Movement therefore averages exactly `speed` tiles per second along any path.
- An entity placed exactly on a tile centre (by reset or by `debug`) makes its decision on its next tick.

### 5.6 Spark's decisions

- `nextDir` is the buffered desired direction set by input. It persists until it is applied or replaced.
- At a tile centre: if `nextDir` is set and the neighbour in that direction is walkable, Spark turns (`dir = nextDir`, `nextDir = null`). Otherwise, if the neighbour in `dir` is walkable, Spark continues. Otherwise Spark stops on the centre: `moving = false`, `dir` keeps its last value.
- If `nextDir` is the opposite of `dir`, Spark reverses immediately, anywhere, without waiting for a centre.
- A stopped Spark starts moving as soon as `nextDir` points to a walkable neighbour.
- At the start of every `playing` period after `ready`, Spark is at `(13, 22)` with `dir = left` and moves left.

### 5.7 Starting positions

| Entity | Tile | dir | state |
|---|---|---|---|
| Spark | (13, 22) | left | — |
| hunter | (13, 10) | left | `active` |
| scout | (13, 13) | up | `docked` |
| pincer | (11, 13) | up | `docked` |
| drifter | (15, 13) | up | `docked` |

The **gate exit tile** is (13, 10). The **dock centre** is (13, 13). The **bonus tile** is (13, 16).

## 6. Test hook contract

`window.SparkRun` must exist as soon as the page's scripts have run (after `DOMContentLoaded`).

| Member | Behaviour |
|---|---|
| `reset(options?)` | Starts a new game immediately and returns `getState()`. Options (all optional): `seed` (default 1), `level` (1), `lives` (3), `score` (0), `phase` (`'ready'`; may also be `'playing'` or `'title'`). Restores the full maze and the starting positions, and clears overload, bonus, events and all debug flags. `bitsEaten` = 0 and `extraLifeAwarded` = false (or true when `score` ≥ 10000). The mode schedule starts from its beginning. |
| `step(n = 1)` | Synchronously advances the simulation by `n` ticks and returns `getState()`. |
| `input(dir)` | Same effect as the player pressing a direction: `dir` is `'up'`, `'down'`, `'left'`, `'right'` or `null` (clears `nextDir`). |
| `key(code)` | Same effect as a keydown with `KeyboardEvent.code` = `code` (for example `'Enter'`, `'Space'`, `'KeyP'`, `'Escape'`, `'KeyM'`, `'ArrowUp'`, `'KeyW'`). |
| `getState()` | Returns a deep copy, as plain JSON-compatible data, of the state described below. Mutating it has no effect on the game. |
| `debug.setPlayer(tileX, tileY, dir)` | Places Spark centred on the tile with that `dir`; `nextDir = null`. |
| `debug.setDrone(name, props)` | `props` may contain `tileX`, `tileY` (centres the drone on that tile), `dir` and `state`. |
| `debug.setMode(mode)` | Forces `mode` (`'scatter'` or `'chase'`) and freezes the mode schedule until the next `reset`. Applying it does not reverse drones. |
| `debug.eatBits(n)` | Removes up to `n` remaining collectibles in row-major order (row 0 first, left to right) as if eaten: updates `bitsEaten`, `bitsRemaining`, release counters and the idle timer, and triggers bonus spawns and level completion. No score, no sound, no overload. |
| `debug.setScore(n)` | Sets the score. Does not award an extra life by itself. |
| `debug.setFlags(flags)` | Updates only the flags given (others keep their values). `invulnerable`: active drones cannot kill Spark. `freezeDrones`: drones do not move or change state, but targets are still computed. Flags persist until `reset`. |
| `debug.kill()` | Kills Spark as if an active drone had touched it. |

State returned by `getState()` (all fields required):

```js
{
  phase: 'title'|'ready'|'playing'|'paused'|'dying'|'levelComplete'|'gameOver',
  tick: 0,               // ticks simulated since the last reset (every phase, including paused)
  level: 1, score: 0, highScore: 0, lives: 3, extraLifeAwarded: false,
  bitsEaten: 0,          // collectibles eaten this level (bits and cores)
  bitsRemaining: 233,    // collectibles left in maze.tiles
  maze: { width: 27, height: 29, tiles: [/* 29 strings; eaten collectibles become ' ' */] },
  player: { x, y, tileX, tileY, dir, nextDir, moving, speed },
  drones: [ // always 4, in the order hunter, scout, pincer, drifter
    { name, x, y, tileX, tileY, dir, state, target, speed }
  ],
  mode: 'scatter'|'chase',
  modeTicksLeft: 360,    // ticks until the next mode switch; -1 when the current mode lasts forever
  overload: { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 },
  bonus: null,           // or { name, value, tileX, tileY, ticksLeft }
  audio: { available: true, muted: false, lastSfx: null },
  reducedMotion: false,
  events: []             // the last 50 events, oldest first: { tick, type, ...details }
}
```

- `dir` values are `'up'`, `'down'`, `'left'`, `'right'`; `nextDir` may also be `null`.
- `speed` is the speed in tiles per second that applies to the entity on this tick (0 when it is not moving).
- `drone.state` is `'docked'`, `'leaving'`, `'active'`, `'frightened'`, `'returning'` or `'entering'`.
- `drone.target` is `{ x, y }` with integer tile coordinates for `active` drones (the mode target, 7.4) and `returning` drones (the gate exit tile); otherwise `null`.
- Event `type` values: `bit`, `core`, `droneEaten`, `death`, `bonusSpawn`, `bonusEaten`, `bonusExpired`, `extraLife`, `levelComplete`, `modeChange`, `phase`. `phase` events carry `{ phase }`.

## 7. Game rules

### 7.1 Phases

| Phase | Behaviour | Ends |
|---|---|---|
| `title` | Title overlay. Nothing moves. | `Enter` or `Space` starts a new game (score 0, lives 3, level 1) → `ready` |
| `ready` | Entities at starting positions. Nothing moves. Lasts 120 ticks. | → `playing` |
| `playing` | Normal play. | collision, level cleared, or pause |
| `paused` | Nothing changes except `tick`. | `KeyP` or `Escape` → `playing` |
| `dying` | Nothing moves. Lasts 90 ticks. | `lives > 0` → reset positions → `ready`; `lives = 0` → `gameOver` |
| `levelComplete` | Nothing moves; maze flashes unless reduced motion. Lasts 120 ticks. | `level += 1`, restore maze, reset positions → `ready` |
| `gameOver` | Game-over overlay; high score saved. | `Enter` or `Space` → `title` |

`KeyP` or `Escape` during `playing` → `paused`. A `phase` event is logged on every phase change.

### 7.2 Collecting

- When Spark's tile holds a bit: the tile becomes a space, score +10, `bitsEaten` +1, `bitsRemaining` −1, event `bit`, sound `bit`.
- When Spark's tile holds a core: the same, but score +50, event `core`, sound `core`, and an overload starts (7.8).
- When `bitsRemaining` reaches 0: event `levelComplete`, phase `levelComplete`.

### 7.3 Drone states and the dock

- **docked**: stays on its starting dock tile (visual bobbing may be drawn but `x, y` do not change).
- **leaving**: moves at 4 tiles/s horizontally to column 13, then up through the gate to the gate exit tile (13, 10). On reaching it: state `active`, `dir = left`.
- **active**: moves through the maze following mode targets (7.4–7.6).
- **frightened**: during overload (7.8).
- **returning**: after being caught. Moves at 14 tiles/s towards target (13, 10) using the decision rule of 7.5. On reaching (13, 10): state `entering`.
- **entering**: moves at 4 tiles/s down through the gate to the dock centre (13, 13). On arrival: state `leaving` (it immediately leaves again).

**Release.** Release order is scout, pincer, drifter. A docked drone becomes `leaving` when every drone before it in the release order is no longer docked and either:

- `bitsEaten` (this level) ≥ its release threshold (table 8.4), or
- the idle timer fires: when no collectible has been eaten for 240 consecutive `playing` ticks, the first docked drone in release order is released.

The idle timer restarts (counts from 0 again) whenever a collectible is eaten, whenever any drone is released, and whenever `playing` begins after `ready`.

After Spark loses a life, thresholds no longer apply for the rest of that level. Instead the scout, pincer and drifter are released 60, 180 and 300 `playing` ticks after play resumes (the idle timer still applies).

### 7.4 Targets

Chase targets (`hero` = Spark's tile, `dirVec` = Spark's `dir` vector):

- **hunter**: `hero`.
- **scout**: `hero + 4 × dirVec`.
- **pincer**: `2 × hero − hunterTile`, where `hunterTile` is the hunter's current tile.
- **drifter**: `hero` if the Euclidean distance between the drifter's tile and `hero` is greater than 6; otherwise its scatter corner.

Scatter corners: hunter (24, −2), scout (2, −2), pincer (26, 30), drifter (0, 30).

Targets may lie outside the maze or on walls. **Overdrive** (8.6): while the hunter is in overdrive, its target is its chase target even in scatter mode.

### 7.5 Drone decision rule

At each tile centre, an `active` or `returning` drone chooses its next direction:

1. Candidates are the four directions whose neighbour tile (with tunnel wrap) is walkable for that drone (5.3), excluding the reverse of the current `dir`.
2. Choose the candidate whose neighbour tile has the smallest squared Euclidean distance to the target.
3. Break ties in the order up, left, down, right.
4. If there are no candidates, reverse.

A `frightened` drone uses the same candidate set but chooses uniformly at random with the seeded generator: `candidates[floor(rng() × candidates.length)]`, with candidates ordered up, left, down, right.

Drones never reverse except as stated in 7.6 and 7.8.

### 7.6 Mode schedule

- Modes alternate between `scatter` and `chase` according to table 8.2, starting with `scatter`. The schedule restarts at the beginning of each level and after each lost life.
- The schedule counts only `playing` ticks during which no overload is active (it is paused during overload).
- On every switch: event `modeChange`, and every `active` drone reverses (`dir` = opposite).

### 7.7 Collisions

Spark and a drone collide when they are on the same tile or their centres are less than 0.6 tiles apart.

- Drone `active` → Spark dies (unless `invulnerable`): `lives −1`, event `death`, sound `death`, phase `dying`. Overload and bonus end.
- Drone `frightened` → the drone is caught: state `returning`, score + chain value, `chainIndex` +1, event `droneEaten`, sound `droneEaten`.
- Any other state → nothing happens.

After `dying`, all entities return to their starting positions and states; collected bits stay collected.

### 7.8 Overload

- Eating a core starts (or restarts) an overload: `active = true`, `ticksLeft` = duration (table 8.3), `chainIndex = 0`. Every drone in state `active` or `frightened` becomes `frightened` and reverses. Drones in other states are unaffected.
- `ticksLeft` decreases by 1 per `playing` tick. `flashing` is true while `ticksLeft ≤ 120` (so always, if the duration is 120 or less).
- When `ticksLeft` reaches 0: `active = false`; every `frightened` drone becomes `active` (no reversal).
- Chain values: 150, 300, 600, 1200 for the 1st to 4th drone caught during one overload.

### 7.9 Bonus items

- A bonus appears on the bonus tile (13, 16) when `bitsEaten` reaches 60, and again when it reaches 150 (event `bonusSpawn`). It lasts 540 ticks (event `bonusExpired` when it times out).
- When Spark's tile is the bonus tile: score + value, event `bonusEaten`, sound `bonus`, the bonus disappears.
- The bonus disappears when Spark dies or the level is completed.
- Name and value per level: table 8.5.

### 7.10 Lives and extra life

- `lives` counts the lives left including the one in play. A new game starts with 3.
- The first time the score reaches 10,000 or more in a game: `lives +1`, `extraLifeAwarded = true`, event `extraLife`, sound `extraLife`. Only once per game.

### 7.11 High score

- `highScore` = the maximum of the stored high score and the current score, updated live.
- It is stored in `localStorage` under `sparkrun.highScore` at the latest when the game enters `gameOver`, and loaded on start-up.

## 8. Tables

### 8.1 Speeds (tiles per second)

| Level | Spark | Spark during overload | Drone | Drone frightened | Drone in tunnel zone |
|---|---|---|---|---|---|
| 1 | 7.5 | 8.0 | 7.0 | 4.5 | 3.5 |
| 2–4 | 8.5 | 9.0 | 8.0 | 5.0 | 4.0 |
| 5+ | 9.0 | 9.0 | 8.5 | 5.5 | 4.5 |

`leaving` and `entering`: 4.0. `returning`: 14.0. The tunnel-zone speed replaces the active or frightened speed while the drone's tile is in the tunnel zone. It does not apply to `returning`.

### 8.2 Mode schedule (seconds; 60 ticks per second)

| Level | Sequence |
|---|---|
| 1 | scatter 6, chase 22, scatter 6, chase 22, scatter 4, chase forever |
| 2–4 | scatter 5, chase 25, scatter 5, chase 25, scatter 3, chase forever |
| 5+ | scatter 4, chase 30, scatter 4, chase forever |

### 8.3 Overload duration (ticks)

| Level | 1 | 2 | 3 | 4 | 5 | 6–8 | 9+ |
|---|---|---|---|---|---|---|---|
| Ticks | 420 | 360 | 300 | 240 | 180 | 120 | 60 |

### 8.4 Release thresholds (`bitsEaten`)

| Level | scout | pincer | drifter |
|---|---|---|---|
| 1 | 0 | 30 | 60 |
| 2 | 0 | 0 | 40 |
| 3+ | 0 | 0 | 0 |

### 8.5 Bonus items

| Level | 1 | 2 | 3–4 | 5–6 | 7–8 | 9–10 | 11–12 | 13+ |
|---|---|---|---|---|---|---|---|---|
| Name | Battery | Capacitor | Resistor | Transistor | Diode | Relay | Coil | Processor |
| Value | 100 | 300 | 500 | 700 | 1000 | 2000 | 3000 | 5000 |

### 8.6 Overdrive

While the hunter is `active` and `bitsRemaining ≤ 20`, its speed is multiplied by 1.05; while `bitsRemaining ≤ 10`, by 1.10. The tunnel-zone speed still overrides it. Overdrive also changes the hunter's scatter target (7.4).

### 8.7 Scores

Bit 10. Core 50. Drone chain 150 / 300 / 600 / 1200. Bonus per table 8.5.

## 9. Presentation

### 9.1 Page and DOM contract

`index.html` contains at least the following elements:

| Selector | Requirement |
|---|---|
| `#game` | The `<canvas>` the maze is drawn on. Has `role="img"` and an `aria-label`. |
| `#score` | `textContent` is the current score as a plain decimal integer (for example `1230`). |
| `#high-score` | `textContent` is `highScore` in the same format. |
| `#level` | `textContent` contains the current level number. |
| `#lives` | Attribute `data-lives` equals `lives`; shows one icon per life. |
| `#overlay` | Visible message layer. Not hidden in `title` (text contains `SPARK RUN` and `ENTER`), `ready` (`READY`), `paused` (`PAUSED`) and `gameOver` (`GAME OVER`). Hidden (`hidden` attribute or `display: none`) in `playing`. |
| `#announcer` | `aria-live="polite"`. On each phase change its text announces the phase in words: `Ready`, `Paused`, `Game over`, `Level N` (when a new level starts), `Title`. |
| `#dpad` | Four `<button>` elements with `data-dir` = `up`, `down`, `left`, `right`, each with an `aria-label`. Visible when the primary pointer is coarse (`@media (pointer: coarse)`), hidden otherwise. |
| `#mute` | `<button>`; `aria-pressed` = `"true"` when muted. Click toggles mute. |
| `#pause` | `<button>`; `aria-pressed` = `"true"` when paused. Click toggles pause during `playing`/`paused`. |
| `#start-classic` | `<button>` inside `#overlay` whose accessible name contains `Play`. Visible in `title` and hidden in every other phase. Activating it (click or tap) does what `Enter` does in `title`. (v1.3) |
| `#continue` | `<button>` inside `#overlay`. Visible in `gameOver` and hidden in every other phase. Activating it does what `Enter` does in `gameOver`. (v1.3) |

The HUD (score, high score, level, lives) is updated at least once per rendered frame and after every `step()` call.

### 9.2 Canvas and layout

- The canvas keeps the maze aspect ratio (27:29), fits entirely inside the viewport together with the HUD at any viewport from 320×480 upwards, and is centred. The page never scrolls horizontally.
- The canvas backing store is scaled by `devicePixelRatio`: `canvas.width ≈ cssWidth × devicePixelRatio` (within 2 px). It is resized on window resize.

### 9.3 Input

- Keyboard (keydown): ArrowUp/KeyW, ArrowDown/KeyS, ArrowLeft/KeyA, ArrowRight/KeyD set `nextDir`. Enter/Space start (in `title` and `gameOver`). KeyP/Escape toggle pause. KeyM toggles mute. Default browser scrolling is prevented for arrows and Space.
- Touch: a swipe on the canvas of at least 24 CSS px sets `nextDir` to the dominant axis direction. Detect swipes with Pointer Events (`pointerdown` … `pointerup`, any `pointerType`) and set `touch-action: none` on the canvas. A `pointerdown` on a `#dpad` button sets `nextDir` to its `data-dir`.
- On-screen controls (v1.3): the whole game can be played by touch alone, and the keyboard controls stay exactly as they are. Every keyboard action has an on-screen control: `#start-classic` (Enter or Space on the title), `#continue` (Enter or Space on game over), the d-pad (arrows), `#pause` (P or Escape) and `#mute` (M); section 13 adds `#view-toggle` (V) and `#camera-cycle` (C), and section 14 adds `#start-endless` (E). The overlay's buttons receive clicks and taps (the overlay itself may let other pointer events through to the canvas). `#start-classic`, `#continue`, `#start-endless` and each d-pad button are at least 44×44 CSS px. On a 390×844 touch screen, those buttons and `#pause` lie fully inside the viewport, without scrolling, in the phases where they are visible.

### 9.4 Audio

- Sound effects are synthesised with the Web Audio API (no audio files): `bit`, `core`, `droneEaten`, `death`, `bonus`, `extraLife`, `levelComplete`.
- Every effect request sets `audio.lastSfx` to its name, whether or not it is audible.
- The `AudioContext` is created or resumed only after a user gesture. If the Web Audio API is unavailable, `audio.available = false` and the game works normally without errors.
- KeyM and `#mute` toggle `audio.muted`. The setting is stored in `localStorage` under `sparkrun.muted` (`"1"`/`"0"`) and restored on load.

### 9.5 Accessibility and motion

- If `prefers-reduced-motion: reduce` matches, `reducedMotion = true`: no maze flashing on level completion and no screen shake. Overload flashing remains (it carries game information).
- All controls are reachable by keyboard; buttons have accessible names.

## 10. Non-functional requirements

- **N1.** No uncaught exceptions and no `console.error` output in any phase.
- **N2.** `step(3600)` completes in under 1.5 s in headless Chromium.
- **N3.** Determinism: same seed and the same sequence of `input`/`step` calls give an identical `getState()`.
- **N4.** State invariants hold at every tick: `bitsRemaining` equals the number of `.` and `o` in `maze.tiles`; entity tiles are inside the maze and walkable for their state (5.3); `0 ≤ x < 27` after wrapping.
- **N5.** The game remains playable for at least 20,000 ticks of arbitrary input across several levels.

## 11. Milestones and acceptance criteria

Each criterion has an ID and a class (in brackets). A milestone is accepted when all of its criteria and all criteria of earlier milestones pass. Unless stated otherwise, tests run in test mode (`?test=1`), call `reset(...)` first, and may use `debug` functions to arrange situations. "Within N ticks" allows the event to happen on any tick up to N.

### M1 — Foundation

- **AC-1.1** [quality] Opening `index.html` from `file://` (not in test mode) produces no page errors and no `console.error` within 2 s, and makes no requests other than `file:`, `data:` or `blob:` URLs.
- **AC-1.2** [hook-contract] `window.SparkRun` has the functions `reset`, `step`, `input`, `key`, `getState` and `debug.setPlayer`, `debug.setDrone`, `debug.setMode`, `debug.eatBits`, `debug.setScore`, `debug.setFlags`, `debug.kill`.
- **AC-1.3** [hook-contract] `getState()` contains every field of section 6 with the documented types, and returns an independent copy.
- **AC-1.4** [geometry] After `reset()`, `maze.tiles` equals the maze of 5.1 exactly, and `maze.width`/`maze.height` are 27/29.
- **AC-1.5** [geometry] `reset()` gives phase `ready`, `bitsRemaining` 233, `bitsEaten` 0, score 0, lives 3, level 1. `reset({phase:'playing', level:3, lives:5, score:1234})` honours every option.
- **AC-1.6** [timing] In test mode `tick` does not change during 500 ms of wall time; `step(10)` increases it by exactly 10.
- **AC-1.7** [timing] After `reset()`, the phase is `ready` after `step(119)` and `playing` after one more step.
- **AC-1.8** [dom] Every element of 9.1 exists with the required attributes.
- **AC-1.9** [dom] After `debug.setScore(1230)` and `step(1)`, `#score` reads `1230`; `#level` contains `1`; `#lives` has `data-lives="3"`.
- **AC-1.10** [timing] Outside test mode the page starts in phase `title`; after `Enter` it reaches `playing` within 3 s of wall time, and `tick` advances at 60 per second (±25%).
- **AC-1.11** [geometry] After `reset()`, entities match table 5.7 (positions, `dir`, states).
- **AC-1.12** [quality] The files of A2 exist; `index.html` links `css/style.css` and loads scripts from `js/` without `type="module"`; A3 holds.

### M2 — Spark

- **AC-2.1** [movement] Moving left from (20, 4) on level 1 for 60 ticks moves Spark 7.5 tiles (±0.25) and keeps `y = 4`.
- **AC-2.2** [movement] Spark moving left from (1, 4) stays at `x = 1` with `moving = false`.
- **AC-2.3** [movement] From (8, 4) moving left with `nextDir = down` set immediately, Spark turns down at column 5 (`x = 5` exactly, `y > 4`, `dir = down`) within 60 ticks.
- **AC-2.4** [movement] `input` of the opposite direction reverses Spark on the next tick, away from tile centres.
- **AC-2.5** [movement] From (2, 13) moving left, Spark wraps through the tunnel within 60 ticks (`x > 20`, `y = 13`) and `tileX` always stays within 0–26.
- **AC-2.6** [movement] Spark on (13, 10) with `nextDir = down` never enters the gate.
- **AC-2.7** [scoring] Each bit Spark passes is removed and adds exactly 10 points; `bitsEaten` and `bitsRemaining` change accordingly.
- **AC-2.8** [scoring] Eating the core at (1, 2) adds 50 points, removes it, and logs a `core` event.
- **AC-2.9** [scoring] During 600 ticks of play with changing inputs, `bitsRemaining` always equals the number of `.` and `o` in `maze.tiles`.
- **AC-2.10** [rules] Eating the last collectible gives phase `levelComplete`; 120 ticks later the level is 2, the phase is `ready`, the maze is restored (233), and score and lives are kept.
- **AC-2.11** [timing] Two fresh pages with the same seed and the same `input`/`step` script produce identical `getState()` after 1,200 ticks.
- **AC-2.12** [movement] Spark's speed while moving is 7.5 on level 1, 8.5 on level 2 and 9.0 on level 5.

### M3 — Drones

- **AC-3.1** [ai] In chase mode the hunter's target is Spark's tile.
- **AC-3.2** [ai] In chase mode the scout's target is Spark's tile + 4 × Spark's direction vector, for all four directions.
- **AC-3.3** [ai] In chase mode the pincer's target is `2 × hero − hunterTile`.
- **AC-3.4** [ai] In chase mode the drifter targets Spark when farther than 6 tiles and its corner (0, 30) when 6 or fewer tiles away.
- **AC-3.5** [ai] In scatter mode the four targets are the four scatter corners.
- **AC-3.6** [ai] At a junction an active drone picks the neighbour closest to its target, never reverses, and breaks ties in the order up, left, down, right.
- **AC-3.7** [rules] During 1,500 ticks of normal play, no active drone reverses except on a tick where the mode switches.
- **AC-3.8** [timing] Level 1 schedule: scatter for the first 360 playing ticks, then chase for 1,320, then scatter again (±1 tick); `modeTicksLeft` counts down.
- **AC-3.9** [rules] At a mode switch, every drone that was active before and after the switch has reversed.
- **AC-3.10** [movement] An active drone on level 1 moves at 7.0 tiles/s (`speed` field, and path length over 60 ticks ±0.3).
- **AC-3.11** [movement] An active drone in the tunnel zone on level 1 has speed 3.5.
- **AC-3.12** [rules] Level 1 release: scout leaves within 5 playing ticks; pincer stays docked until `bitsEaten` ≥ 30 and leaves within 2 ticks after; drifter likewise at 60.
- **AC-3.13** [rules] With no collectible eaten, the pincer is released after 240 playing ticks and the drifter after a further 240 (±2).
- **AC-3.14** [rules] A leaving drone passes the gate at `x = 13` and becomes `active` with `dir = left` on (13, 10).
- **AC-3.15** [rules] Touching an active drone kills Spark: phase `dying`, lives −1, event `death`; 90 ticks later phase `ready` with entities back at their starting positions and eaten bits still eaten.
- **AC-3.16** [rules] Losing the last life leads to `gameOver` 90 ticks after death.
- **AC-3.17** [rules] During 1,500 ticks of play, drones in states `active`, `frightened` and `returning` only occupy walkable tiles (5.3).

### M4 — Overload

- **AC-4.1** [rules] Eating a core starts an overload: `active`, `ticksLeft` = 420 on level 1, active drones become `frightened` and reverse.
- **AC-4.2** [movement] Frightened drones on level 1 have speed 4.5 and `target = null`; Spark's speed is 8.0 during overload.
- **AC-4.3** [ai] Frightened movement is deterministic for a given seed.
- **AC-4.4** [timing] `flashing` is false while `ticksLeft > 120` and true while `ticksLeft ≤ 120`.
- **AC-4.5** [rules] When the overload ends, frightened drones become `active`, and the mode schedule did not advance during the overload.
- **AC-4.6** [scoring] Catching four frightened drones in one overload scores 150, 300, 600 and 1200; each becomes `returning` with target (13, 10) and speed 14.
- **AC-4.7** [rules] A returning drone goes back through the gate (`entering`), then `leaving`, then `active`, within 15 s.
- **AC-4.8** [rules] Touching a frightened or returning drone never kills Spark.
- **AC-4.9** [scoring] A second core during an overload restarts the duration and resets the chain to 150.
- **AC-4.10** [timing] Overload duration follows table 8.3 for levels 2, 3, 4, 5, 6, 8, 9 and 12.
- **AC-4.11** [rules] Docked drones stay `docked` when an overload starts.

### M5 — Progression

- **AC-5.1** [scoring] The bonus appears when `bitsEaten` reaches 60 (not at 59) as `{ name: 'Battery', value: 100, tileX: 13, tileY: 16, ticksLeft: 540 }`.
- **AC-5.2** [scoring] A second bonus appears when `bitsEaten` reaches 150.
- **AC-5.3** [timing] The bonus disappears after 540 ticks with a `bonusExpired` event.
- **AC-5.4** [scoring] Spark reaching the bonus tile scores its value, removes it, and logs `bonusEaten`.
- **AC-5.5** [scoring] Bonus name and value follow table 8.5 for levels 1, 2, 3, 4, 5, 7, 9, 11, 13 and 20.
- **AC-5.6** [scoring] Reaching 10,000 points awards one extra life (`extraLife` event, `extraLifeAwarded`); reaching 20,000 does not award another.
- **AC-5.7** [movement] Speeds follow table 8.1 on levels 1, 2, 4, 5 and 9 for Spark, active drones, frightened drones and the tunnel zone.
- **AC-5.8** [rules] The mode schedule follows table 8.2 on levels 2 and 5, including `modeTicksLeft = -1` in the final chase.
- **AC-5.9** [rules] Release thresholds follow table 8.4 on levels 2 and 3.
- **AC-5.10** [rules] Overdrive: with ≤ 20 collectibles left the hunter's speed is 7.35 on level 1, with ≤ 10 it is 7.7, and in scatter mode its target is Spark's tile.
- **AC-5.11** [rules] After a lost life, docked drones are released 60, 180 and 300 playing ticks after play resumes (±2).
- **AC-5.12** [rules] A new level keeps the score, restores the maze and uses that level's tables.

### M6 — Shell, audio, input and accessibility

- **AC-6.1** [dom] Outside test mode the page opens in `title` with the title overlay; `Enter` shows `READY`; in `playing` the overlay is hidden.
- **AC-6.2** [input] Real keyboard events (arrows and WASD) set `nextDir`.
- **AC-6.3** [dom] `KeyP` pauses (overlay `PAUSED`, nothing moves, mode timer frozen, `#pause` `aria-pressed="true"`); `KeyP` or `Escape` resumes.
- **AC-6.4** [audio] `KeyM` toggles `audio.muted` and `#mute` `aria-pressed`; the setting survives a reload.
- **AC-6.5** [audio] `audio.lastSfx` becomes `bit`, `core`, `droneEaten` and `death` when those events happen.
- **AC-6.6** [audio] Without Web Audio support the page loads and plays without errors and reports `audio.available = false`.
- **AC-6.7** [persistence] After a game over with 5,000 points, `localStorage['sparkrun.highScore']` is `5000`, and after a reload `highScore` and `#high-score` show 5000.
- **AC-6.8** [dom] In `gameOver`, `Enter` goes to `title`; `Enter` again starts a new game (score 0, lives 3, level 1).
- **AC-6.9** [a11y] `#announcer` announces `Ready`, `Paused` and `Game over`.
- **AC-6.10** [a11y] With reduced motion emulated, `reducedMotion` is true.
- **AC-6.11** [input] On a touch device the d-pad is visible and pressing a button sets `nextDir`; a swipe on the canvas sets `nextDir`.
- **AC-6.12** [dom] At 390×844 and 1440×900 the canvas lies fully inside the viewport, there is no horizontal scroll, and with `devicePixelRatio` 2 the backing store is about twice the CSS size.
- **AC-6.13** [quality] `step(3600)` completes in under 1.5 s.
- **AC-6.14** [quality] 20,000 ticks of random input across several levels raise no errors, and the invariants of N4 hold throughout.
- **AC-6.15** [input] (v1.3) In `title`, `#start-classic` is a visible `<button>` inside `#overlay`, at least 44×44 CSS px, with an accessible name containing `Play`; clicking it starts a new game (phase `ready`, score 0, lives 3, level 1) and it is hidden in `playing`. In `gameOver`, `#continue` is visible and clicking it returns to `title`. `Enter` still does both.
- **AC-6.16** [input] (v1.3) On a 390×844 touch screen a whole game can be played by tapping alone: `#start-classic`, the four d-pad buttons, `#pause` and `#continue` lie fully inside the viewport when visible, and tapping them starts the game, steers Spark, pauses and resumes, and returns from game over to the title.

### M7 — 3D shell

- **AC-7.1** [hook-contract] `SparkRun.view3d` has the functions `getView`, `setView`, `getCameraMode`, `setCameraMode`, `getCamera`, `project`, `render`, `pixel`, `stats`; initially `getView()` is `'2d'` and `getCameraMode()` is `'chase'`; `getCamera()` returns the six numeric fields.
- **AC-7.2** [dom] `#view3d` (a `<canvas>` with `role="img"` and an `aria-label` starting `SPARK RUN 3D view`), `#view-toggle` (`aria-pressed="false"`) and `#camera-cycle` (`data-camera="chase"`) exist; initially `#game` is visible and `#view3d` hidden.
- **AC-7.3** [dom] `setView('3d')` shows `#view3d`, hides `#game`, sets `#view-toggle` `aria-pressed="true"`; `setView('2d')` restores it. Clicking `#view-toggle` toggles.
- **AC-7.4** [input] `KeyV` (real keyboard and `SparkRun.key`) toggles the view; `KeyC` cycles `chase → first → top → chase`, keeping `#camera-cycle` `data-camera` equal to `getCameraMode()`; clicking `#camera-cycle` cycles too.
- **AC-7.5** [persistence] `sparkrun.view` and `sparkrun.camera` are written and restored after a reload; invalid stored values are ignored and the defaults apply.
- **AC-7.6** [quality] View and camera changes do not alter `tick`, `events` or any game state, and `reset()` keeps the view and camera mode; no page errors.
- **AC-7.7** [dom] At `devicePixelRatio` 2 the `#view3d` backing store is about twice its CSS size (±2 px), its CSS size equals that of `#game`, and this holds after a window resize.

### M8 — Projection and camera

- **AC-8.1** [projection] `project(x, y, z)` equals the formulas of 13.3 (tolerance 1e-6 px) for several points and several camera states (all three modes).
- **AC-8.2** [projection] `project` returns `null` for points behind the camera and for depth below 0.05, and a value just above it.
- **AC-8.3** [camera] After `reset()` the camera equals the targets of the current camera mode for Spark's start (13, 22) facing left (for `chase`: `(16.2, 4.2, 22)`, yaw −π/2, pitch 0.75, fov 60), for each camera mode selected before the `reset()`.
- **AC-8.4** [camera] The glide rule holds exactly for one tick (tolerance 1e-9) in `chase`, `first` and `top`.
- **AC-8.5** [camera] With Spark stopped against a wall, 200 ticks bring every mode's camera within 1e-4 of its targets.
- **AC-8.6** [camera] Yaw takes the shortest way round (from `left` to `down` it passes through −π, never through 0).
- **AC-8.7** [camera] With `reducedMotion` true the camera reaches its targets in one tick.

### M9 — Static scene

- **AC-9.1** [render] In `top` mode, pixels at the projected centres of wall tops are `#166534`, and at projected corridor centres with no collectible (`' '` tiles) are `#06120c`.
- **AC-9.2** [render] Bits and cores are drawn at the projected positions in their colours (sampled at several positions).
- **AC-9.3** [render] Spark and all four drones are drawn in their colours at their projected positions; along the horizontal axis the sprite's half-width matches `size · f / depth` (±1.5 px).
- **AC-9.4** [render] In `first` mode facing a wall, the pixel at the canvas centre has the side-face colour: `#22c55e` for a north/south face, `#15803d` for an east/west face.
- **AC-9.5** [render] A drone directly behind a one-tile wall is not visible (occlusion); the same drone in the open is.
- **AC-9.6** [render] Of two overlapping sprites the nearer one is on top.
- **AC-9.7** [render] The gate is drawn `#f59e0b` in `top` mode; the canvas background outside the maze is `#06120c`.
- **AC-9.8** [render] (v1.3) Sprites keep their 2D shapes (13.5): Spark is a square (points at 0.78·s on both diagonals have Spark's colour, points at 1.1·s on the horizontal axis do not); a drone is a hexagon (points at 0.93·s left and right of the centre have its colour, points at 0.93·s above and below do not); a core is a diamond (points at 0.85·s on both axes have its colour, points at 0.6·s on both diagonals do not).

### M10 — Dynamic visuals

- **AC-10.1** [render] Frightened drones are `#334155`; while `overload.flashing` they alternate with `#ffffff` every 15 ticks; returning drones are small white dots.
- **AC-10.2** [render] An eaten bit is no longer drawn; an eaten core likewise.
- **AC-10.3** [render] During `dying` Spark shrinks per 13.5 and disappears after 60 ticks.
- **AC-10.4** [render] A bonus is drawn at its tile in `#fb923c`.
- **AC-10.5** [render] During `levelComplete` the wall tops flash white every 15 ticks, and do not when reduced motion is on.
- **AC-10.6** [timing] Automatic drawing: in 3D view `stats().draws` increases with real time and after every `step()`; in 2D view it does not increase.

### M11 — Shell integration

- **AC-11.1** [dom] Real-time play (not test mode) in 3D view from `file://`: `Enter` starts, Spark moves with the keyboard, no errors, the HUD works.
- **AC-11.2** [input] A swipe on `#view3d` and the d-pad set `nextDir` in 3D view.
- **AC-11.3** [a11y] The announcements of 13.1 are made; `#view3d` keeps its `aria-label`.
- **AC-11.4** [dom] At 390×844 and 1440×900 `#view3d` lies fully inside the viewport with no horizontal scroll.
- **AC-11.5** [dom] The overlay (`READY`, `PAUSED`, `GAME OVER`) remains visible and correct in 3D view.
- **AC-11.6** [quality] The 3D view does not change the game: for seeds 1 to 3 a fixed 600-tick scripted input sequence ends in the same `getState()` with the view `3d` (any camera mode) as with `2d`.

### M12 — Performance and soak

- **AC-12.1** [quality] `render()` takes on average under 60 ms at a 1000×1075 backing store (20 draws, headless Chromium).
- **AC-12.2** [quality] `step(3600)` in `3d` view completes in under 1.5 s.
- **AC-12.3** [quality] 20,000 ticks of random input and random view/camera switching across several levels raise no errors, and the invariants of N4 hold.
- **AC-12.4** [timing] Determinism: the same seed and inputs give identical `getState()` **and** identical `getCamera()` in every camera mode.
- **AC-12.5** [quality] `js/*.js` contain no `Math.random`, no `eval`/`new Function`, and no `http://`/`https://` URLs (A3); the page makes no requests other than `file:`, `data:`, `blob:`.

### M13 — Endless world

- **AC-13.1** [hook-contract] `reset({ mode: 'endless' })` gives `gameMode: 'endless'`, `lives` 1, `level` 1, `bitsRemaining` −1 and an `endless` object with every field of 14.10 and the right initial values; `SparkRun.endless.tileAt` exists; a classic `reset()` gives `gameMode: 'classic'` and `endless: null`.
- **AC-13.2** [generation] Chunk 0 is template `S`, and for several seeds the template sequence equals the `mulberry32(seed + 1000)` rule of 14.2.
- **AC-13.3** [generation] `tileAt` returns the template characters of generated chunks (drone markers as `.`), and `null` for rows `y > 0`, for `x` outside 0–26 and for rows not generated yet.
- **AC-13.4** [generation] Generation keeps `topRow > player.y − 40` false after every tick (at the start `topRow = −47`), generates no more chunks than needed, and logs `chunk` events.
- **AC-13.5** [movement] Spark starts at (13, −2) facing up, moves north at 7.5 tiles/s once playing, obeys walls and the side columns (no tunnel), and turns by the rules of 5.6.
- **AC-13.6** [scoring] Eating bits scores 10 each (at the start of a chain), increments `bitsEaten` and logs `bit` events with `value` and `chain`; a core scores 50 and starts an overload.
- **AC-13.7** [quality] Determinism: the same seed and inputs give identical states; different seeds give different worlds; after an endless game, a classic `reset()` gives exactly the classic starting state.

### M14 — The glitch

- **AC-14.1** [glitch] The glitch starts at 6 with speed 2, does not move in `ready` or `paused`, and moves 2 tiles in the first 60 `playing` ticks.
- **AC-14.2** [glitch] Speed schedule: 2.25 after 600 playing ticks, capped at 6; catch-up ×3 while `glitchY − player.y > 20`.
- **AC-14.3** [rules] The glitch kills Spark on contact (event `death` with `cause: 'glitch'`, `lives` 0, `dying` for 90 ticks, then `gameOver`), even when `invulnerable`.
- **AC-14.4** [generation] Rows more than 2 south of the glitch are discarded: `tileAt` returns `null`, `bottomRow` follows 14.2, and nothing can enter them.
- **AC-14.5** [rules] `distance` grows with northward progress, never decreases, and `bestDistance` follows it live.
- **AC-14.6** [glitch] `freezeGlitch` stops the glitch from moving but not from killing; `setGlitch` sets `glitchY`.

### M15 — Endless drones

- **AC-15.1** [hook-contract] Drones spawn from the markers of generated chunks with increasing ids, their type, start `dir` and state; `drones` is ordered by `id`; `spawnDrone`, `clearDrones` and `setDrone(id, …)` work.
- **AC-15.2** [ai] Hunter: speed 6.5, target = Spark's tile, decision rule 7.5.
- **AC-15.3** [ai] Sleeper: asleep and harmless when far, wakes at Manhattan distance ≤ 6, sleeps again beyond 12.
- **AC-15.4** [ai] Lancer: idle until sighted along a clear row or column within 12 tiles, charges at 10 tiles/s in a straight line, stops at a wall; never sighted through walls.
- **AC-15.5** [ai] Faller (speed 4, prefers down, side rule) and sweeper (speed 5, horizontal, reverses at walls).
- **AC-15.6** [rules] Collisions: an active drone kills (`cause: 'drone'`), `invulnerable` protects, asleep drones are harmless; a core frightens active drones (speed 4), caught drones are destroyed and score 150, 300, 600, 1200.
- **AC-15.7** [glitch] Drones reached by the glitch are destroyed with `droneLost` events, and drones never move into discarded rows.

### M16 — Endless views

- **AC-16.1** [render] 2D: `viewTop = player.y − 20`; the pixel at Spark's centre is Spark's colour, also after Spark has moved far north (the view scrolls).
- **AC-16.2** [render] 2D: bits are drawn at their tiles and every pixel south of the glitch front is red-dominant.
- **AC-16.3** [camera] 3D: in the endless game the camera snaps after `reset` and glides by 13.4 towards the endless targets, including the endless `top` target; in `first` mode Spark is not drawn (classic and endless).
- **AC-16.4** [render] 3D: wall tops of the endless maze from above, and the five drone types in their colours (asleep sleeper darker).
- **AC-16.5** [render] 3D: the glitch quad is drawn in `#ef4444`.
- **AC-16.6** [dom] `#hud-chain` and `#hud-distance` show `chain` and `distance` during an endless game and are hidden in the classic game.
- **AC-16.7** [render] (v1.3) 3D: endless drones are hexagons (13.5), checked as in AC-9.8 for a lancer and a sweeper seen in `first` mode.

### M17 — Chains and the overflow

- **AC-17.1** [scoring] `chain` counts bits; bit values are 10, 20, 30 and 40 by chain band, as in 14.6.
- **AC-17.2** [scoring] Entering an empty tile breaks the chain (`chainBroken` with its length); cores and pickups neither add to nor break it.
- **AC-17.3** [scoring] Reaching 256 triggers the overflow: every drone destroyed for +100 each, `overflows` +1, chain back to 0, event `overflow`.
- **AC-17.4** [scoring] `bestChain` keeps the longest chain of the game; a new game starts with `chain` and `bestChain` 0.
- **AC-17.5** [a11y] `#announcer` says `Overflow`, and `#hud-chain` follows `chain`.

### M18 — Power-ups

- **AC-18.1** [power] Loadout default, custom and invalid; pickup types follow `loadout[(j + k) % 3]`; `pickups` lists them.
- **AC-18.2** [power] Collecting activates the power-up for 360 ticks (event `powerup`, announcement); the timer counts only `playing` ticks and ends with `powerEnd`; a further pickup is a big bit (+60 ticks up to 600, +50 score).
- **AC-18.3** [power] Laser: `beam` follows Spark's direction up to 12 tiles and stops at walls; drones in it are destroyed for 100 points.
- **AC-18.4** [power] Freeze quarters drone speeds; bomb turns a deadly contact into an explosion of radius 4 and also explodes when time runs out.
- **AC-18.5** [power] Stealth: no death on contact, hunters wander, lancers are not sighted. Fire: burning trail for 120 ticks destroys drones, contacts destroy drones.
- **AC-18.6** [power] Magnet eats the bits within Manhattan distance 3 every tick.
- **AC-18.7** [render] 3D: pickups are drawn at `(x, 0.3, y)` in their type colours.

### M19 — Endless shell

- **AC-19.1** [input] The title overlay shows `OVERFLOW`; `KeyE` starts an endless game from the title, `Enter` still starts the classic game.
- **AC-19.2** [dom] The endless game-over overlay shows `GAME OVER`, `DISTANCE n` and `SCORE n`; `Enter` returns to the title.
- **AC-19.3** [persistence] `bestDistance` is saved under `sparkrun.bestDistance`, restored after a reload, shown on the title as `BEST DISTANCE n`, and invalid stored values are ignored.
- **AC-19.4** [a11y] `#announcer` says `Distance n` when an endless game ends.
- **AC-19.5** [dom] Real-time endless play from `file://`, in 2D and 3D: `KeyE` starts, Spark goes north with the arrow keys, the glitch advances, no errors.
- **AC-19.6** [input] Pause freezes the endless game (glitch included); the d-pad and swipes steer Spark in the endless game.
- **AC-19.7** [input] (v1.3) In `title`, `#start-endless` is a visible `<button>` inside `#overlay`, at least 44×44 CSS px, with an accessible name containing `OVERFLOW`, and on a 390×844 touch screen it lies fully inside the viewport; clicking or tapping it starts an endless game (`gameMode` `endless`, phase `ready`). After an endless game over, `#continue` returns to the title.

### M20 — Endless integration

- **AC-20.1** [quality] 20,000 ticks of an endless game with random input (invulnerable, power-ups collected along the way) keep the invariants: Spark and drones on walkable live tiles, `topRow ≤ player.y − 40`, discarded rows `null`, score never decreasing, no errors.
- **AC-20.2** [timing] Determinism of the endless game including power-ups, chains and the 3D camera.
- **AC-20.3** [quality] Endless `step(3600)` under 1.5 s; 3D `render()` in the endless game under 60 ms on average.
- **AC-20.4** [quality] A classic game after several endless games behaves exactly like a classic game in a fresh page (same states for the same seed and inputs).
- **AC-20.5** [quality] The static rules of AC-12.5 still hold.

### M21 — Playtest

- **AC-21.1** [playtest] (v1.4) The test runs `node playtest/play.js --out <dir>` itself, in a fresh `<dir>`. The script exits with status 0 within 150 s and writes `report.json` with a `desktop` session (1440×900, `touch` false) and a `phone` session (390×844, `touch` true), and the twelve screenshots of 15.2: PNG files with the proportions of their session's viewport.
- **AC-21.2** [playtest] (v1.4) In both sessions of that report: the classic game scored (`classic.maxScore` > 0) and was seen in the 2D and 3D views; the endless game covered distance (`endless.maxDistance` > 0), ended (`endless.gameOver` true) and returned to the title (`endless.backToTitle` true); sounds were started (`soundsStarted` > 0); `errors` is empty; the state recorded with each screenshot matches its moment (15.2). The pictures show the game: in `classic-2d` and `overflow-2d` at least 30 pixels have Spark's colour `#7dd3fc` and at least 300 the wall colour `#22c55e`; in `classic-3d` and `overflow-3d` at least 1% of the pixels have the wall-top colour `#166534`.
- **AC-21.3** [playtest] (v1.4) `playtest/REPORT.md` has the four sections of 15.4, each with at least one full sentence, and cites at least six of the twelve screenshot file names.
- **AC-21.4** [playtest] (v1.4) An independent real-time playthrough by the operator's own bot, from `file://` without `?test=1`, succeeds on a 1440×900 desktop with the keyboard only and on a 390×844 phone with taps only. The classic game starts and scores, the 3D view appears and is drawn, pause and resume work, OVERFLOW starts and covers distance, the glitch ends it, and the title comes back. Web Audio sounds start (9.4), and there are no errors.

## 12. Out of scope

Intermission animations, multiplayer, an attract-mode demo, online leaderboards, and gamepad support.

## 13. 3D view (v1.1 addition)

SPARK RUN gains an optional **3D view** of the same game. The simulation, rules and the whole of sections 1–12 are unchanged; the 3D view only reads `getState()`-equivalent state. The existing 2D view stays the default and must keep working exactly as before.

### 13.1 Surfaces, modes and controls

- `index.html` gets a second canvas `#view3d` (`role="img"`, an `aria-label` that starts with `SPARK RUN 3D view`), placed in the same stage as `#game`. Both canvases have the same CSS size and the same backing-store rule (9.2). It is drawn with the **Canvas 2D API only** (`getContext('2d')`; no WebGL, no libraries, no images).
- **View** is `2d` (default) or `3d`. In `2d` the element `#game` is visible and `#view3d` is hidden (`hidden` attribute or `display: none`); in `3d` the reverse. Only the visible view needs to be drawn: while the view is `2d`, the 3D scene is not drawn.
- **Camera mode** is `chase` (default), `first` or `top`.
- `#view-toggle` is a `<button>` with `aria-pressed="true"` in `3d`, `"false"` in `2d`; clicking it toggles the view. `#camera-cycle` is a `<button>` whose attribute `data-camera` equals the camera mode; clicking it cycles `chase → first → top → chase`. Both have accessible names.
- Keyboard: `KeyV` toggles the view, `KeyC` cycles the camera mode, in every phase. `SparkRun.key('KeyV')` and `SparkRun.key('KeyC')` do the same. These keys never change the simulation: `tick`, positions, score and `events` are unaffected.
- Persistence: localStorage `sparkrun.view` (`"2d"`/`"3d"`) and `sparkrun.camera` (`"chase"`/`"first"`/`"top"`) are written when changed and restored on load; any other stored value is ignored (defaults apply). `reset()` does not change the view or camera mode.
- Announcements: `#announcer` says `3D view` or `2D view` after a view change, and `Camera chase`, `Camera first person` or `Camera top` after a camera change.

### 13.2 Hook: `SparkRun.view3d`

| Member | Behaviour |
|---|---|
| `getView()` / `setView(v)` | Get or set the view (`'2d'`/`'3d'`); same effects as `KeyV` would have. |
| `getCameraMode()` / `setCameraMode(m)` | Get or set the camera mode. Setting does **not** move the camera instantly (13.4). |
| `getCamera()` | `{ x, y, z, yaw, pitch, fov }`, plain numbers: position in world units (13.3), `yaw` in radians in `[−π, π)`, `pitch` in radians, `fov` (vertical) in degrees. |
| `project(x, y, z)` | Projects a world point (13.3) with the current camera onto `#view3d`; returns `{ x, y, depth }` (backing-store pixels, `depth` in world units) or `null` when `depth < 0.05`. |
| `render()` | Synchronously draws the current scene (13.5) into `#view3d`, whatever the view is. |
| `pixel(px, py)` | `[r, g, b]` (0–255 integers) of the `#view3d` backing-store pixel `(px, py)` as last drawn. |
| `stats()` | `{ draws }`: the number of times the 3D scene has been drawn since page load (`render()` and automatic drawing both count). |

### 13.3 World and projection

- World axes: `X` east, `Y` up, `Z` south. A tile `(c, r)` occupies `X ∈ [c−0.5, c+0.5]`, `Z ∈ [r−0.5, r+0.5]`; the floor is `Y = 0`. An entity at `(x, y)` in tile units is at world `X = x`, `Z = y`.
- A camera has position `C = (x, y, z)`, `yaw` (0 looks toward −Z i.e. up the map, positive turns toward +X), `pitch` (positive looks down) and `fov`.
  - `forward = (sin yaw · cos pitch, −sin pitch, −cos yaw · cos pitch)`
  - `right = (cos yaw, 0, sin yaw)`
  - `up = (sin yaw · sin pitch, cos pitch, −cos yaw · sin pitch)`
- For a world point `P`, with `d = P − C`: `xc = d·right`, `yc = d·up`, `depth = d·forward`. If `depth < 0.05` there is no projection. Otherwise, with canvas backing-store size `W × H` and `f = (H / 2) / tan(fov / 2)`:
  `screenX = W / 2 + f · xc / depth`, `screenY = H / 2 − f · yc / depth`.

### 13.4 Camera rules

- **Targets.** Let `(px, pz)` = Spark's `(x, y)` and `ψ` = the heading angle of Spark's `dir`: `up 0`, `right π/2`, `down π`, `left −π/2`.

| Mode | position target | yaw target | pitch | fov | `k` |
|---|---|---|---|---|---|
| `chase` | `(px − 3.2·sin ψ, 4.2, pz + 3.2·cos ψ)` | `ψ` | 0.75 | 60 | 0.12 |
| `first` | `(px, 0.55, pz)` | `ψ` | 0.05 | 75 | 0.25 |
| `top` | `(13, 36, 14)` | 0 | π/2 | 45 | 0.12 |

- **Snap.** After `reset()` and at page load the camera equals the targets of the current mode exactly.
- **Glide.** At the end of every simulated tick (every phase, including `paused`), after the simulation update and using the post-update state, every camera component `v` moves toward its target `T`: `v ← v + (T − v) · k`, with `k` of the current camera mode, except `yaw`: `yaw ← yaw + wrap(T − yaw) · k`, then `yaw ← wrap(yaw)`, where `wrap(a) = a − 2π · floor((a + π) / (2π))` (range `[−π, π)`). When `reducedMotion` is true, `k = 1`.
- `setCameraMode` changes only which targets and `k` apply from the next tick on.

### 13.5 Scene

Each draw fills the whole canvas with `#06120c`, then draws, in this order:

1. Floor decal: the gate tile `-` as a flat quad at `Y = 0.02`, colour `#f59e0b`.
2. Every other object, sorted by squared distance from the camera position to the object's centre, farthest first (painter's algorithm; ties: larger `Z`, then larger `X` first):
   - **Wall boxes** for every `#` tile in `maze.tiles` (the maze is static), `Y ∈ [0, 0.8]`. Each box has a **top face** (colour `#166534`) at `Y = 0.8`, drawn only when the camera's `Y` is greater than 0.8, and a **side face** for each of its four sides whose neighbouring tile exists in the maze and is not `#`, drawn only when the camera is outside that side's plane; north and south faces `#22c55e`, east and west faces `#15803d`. Side faces are drawn before the top face. A face with any corner whose depth is `< 0.05` is skipped. Centre: `(c, 0.4, r)`.
   - **Sprites** (v1.3: the same shapes as in 2D, section 4): flat billboards drawn upright in screen space, centred on the projected centre `(cx, cy)`, with screen size `s = size · f / depth`. A screen point `(cx + dx, cy + dy)` belongs to the sprite according to its shape:
     - **square**: `|dx| ≤ s` and `|dy| ≤ s`; Spark's square has its corners rounded with radius `0.35 · s`;
     - **diamond**: `|dx| + |dy| ≤ s`;
     - **hexagon**: the regular hexagon with circumradius `s` and vertices at 0°, 60°, …, 300°, so a vertex points right and the top and bottom edges are horizontal at `dy = ±0.866 · s`;
     - **circle**: `dx² + dy² ≤ s²`.

     Details are optional in 3D: Spark's antenna and eyes, and a drone's lens. When drawn, they stay within `0.6 · s` of the centre, except the antenna, which sits above the top edge.

| Sprite | World centre | size | shape | colour |
|---|---|---|---|---|
| bit (`.` in `maze.tiles`) | `(c, 0.12, r)` | 0.07 | square | `#86efac` |
| core (`o`) | `(c, 0.25, r)` | 0.2 | diamond | `#f0abfc` |
| Spark | `(x, 0.4, y)` | 0.35 | square, rounded corners | `#7dd3fc` |
| drone `hunter`, `scout`, `pincer`, `drifter` | `(x, 0.4, y)` | 0.35 | hexagon | `#facc15`, `#34d399`, `#a78bfa`, `#cbd5e1` |
| bonus | `(tileX, 0.35, tileY)` | 0.25 | circle | `#fb923c` |

   - A `frightened` drone is a hexagon in `#334155`; while `overload.flashing` and `floor(tick / 15)` is odd it is `#ffffff`. A `returning` drone is only its lens: a circle of size 0.12 in `#ffffff`.
   - In `first` camera mode Spark itself is not drawn (v1.2 correction: the gliding camera can otherwise sit right behind Spark's sprite).
   - While `phase` is `dying`, Spark's size is multiplied by `max(0, 1 − (tick − t0) / 60)` where `t0` is the `tick` of the most recent `phase` event with `phase: 'dying'`; at 0 it is not drawn.
   - While `phase` is `levelComplete` and `reducedMotion` is false, wall top faces are `#ffffff` when `floor((tick − t0) / 15)` is odd (`t0` = tick of the most recent `phase` event `levelComplete`), else `#166534`.
- Colour tests allow ±3 per channel (anti-aliasing).

### 13.6 Automatic drawing

While the view is `3d`, the scene is drawn every rendered frame (also in test mode, where only `step()` advances the simulation) and after every `step()`. While the view is `2d` nothing is drawn into `#view3d` and `stats().draws` does not increase.

## 14. OVERFLOW: the endless mode (v1.2 addition)

OVERFLOW is a second way to play SPARK RUN: an endless maze that grows to the north while **the glitch** eats it from the south. Spark has one life, chains of bits multiply their value, and power-ups appear in the maze. The classic game (sections 1–13) is unchanged: every earlier criterion keeps passing, and `reset()` without a `mode` option still starts the classic game.

### 14.1 Game modes

- `getState().gameMode` is `'classic'` or `'endless'` (in both modes).
- `reset({ mode: 'endless', seed, phase, loadout })` starts an endless game (`phase` default `'ready'`; `loadout` see 14.7). Any other or missing `mode` starts the classic game.
- In the endless game: `lives` = 1, `level` = 1 for the whole game, `mode` = `'chase'`, `modeTicksLeft` = −1, `bitsRemaining` = −1, `bonus` = null, no level completion, no extra life, no tunnel. `bitsEaten` counts the bits eaten in this game. Phases: `ready` (120 ticks) → `playing` ⇄ `paused` → `dying` (90 ticks) → `gameOver`.
- In the endless game `maze` is `{ width: 27, height: null, tiles: [] }`; tiles are read through `SparkRun.endless.tileAt` (14.10).

### 14.2 The endless world

- Columns 0–26; rows are integers `y ≤ 0`, unbounded towards the north (smaller `y`). Rows `y > 0` do not exist. North is `up` (direction vectors as in 5.2).
- The world is made of **chunks** of 16 rows. Chunk `j` (j = 0, 1, 2, …) covers rows `y = −16j − 15` (its template row 0, the northernmost) to `y = −16j` (template row 15): template row `i` is world row `y = −16j − 15 + i`.
- Chunk 0 is template `S`. For `j ≥ 1` the template is `'ABCDEF'[Math.floor(gen() * 6)]`, where `gen = mulberry32(seed + 1000)` is a generator used only for this and called once per chunk, in order `j = 1, 2, 3, …`:

```js
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

- Template characters: `#` wall, `.` bit, `o` core, space = empty corridor, `P` power-up pickup (14.7), and drone markers `H` hunter, `L` lancer, `Z` sleeper, `F` faller, `W` sweeper. When a chunk is generated, a drone spawns centred on each marker (14.5) and the marker tile becomes a bit (`.`).
- World tiles are therefore `#`, `.`, `o`, space and `P`. Spark and endless drones may occupy `.`, `o`, space and `P` tiles of live rows only.
- **Generation.** After `reset` and after every tick, chunks are generated in order while `topRow > player.y − 40`, where `topRow` is the northernmost generated row. (At the start Spark is at `y = −2`, so chunks 0, 1 and 2 exist: `topRow = −47`.) Each generated chunk logs an event `chunk` with `{ index: j, template }`.
- **Discarding.** A row is **live** while `y ≤ glitchY + 2`. Rows south of that are discarded for good as the glitch advances: `tileAt` returns `null` for them. `bottomRow` = the southernmost live row = `min(0, Math.floor(glitchY + 2))`.

### 14.3 Spark in the endless game

- Start: tile `(13, −2)`, `dir = up`; when `playing` begins Spark moves up. Speed 7.5 tiles/s, 8.0 during an overload. Movement and decisions as in 5.5 and 5.6 (no tunnel).
- Collecting when Spark's tile holds: a bit → score + bit value (14.6), `bitsEaten` +1, event `bit` `{ value, chain }`, sound `bit`; a core → score +50, event `core`, overload (14.5); a pickup → 14.7. The tile becomes a space.
- `distance` = the maximum over the game of `−2 − player.tileY`, never below 0. `bestDistance` = the maximum of the stored best (14.9) and `distance`, updated live.

### 14.4 The glitch

- `glitchY` (a number) is the glitch front. It starts at 6. During `playing` ticks only it moves north: `glitchY −= v / 60`, where `v` (tiles/s) = `min(6, 2 + 0.25 × Math.floor(playTicks / 600))`, multiplied by 3 while `glitchY − player.y > 20` (catch-up). `playTicks` counts the `playing` ticks of this game before the current one. `glitchSpeed` reports the `v` of the latest `playing` tick (2 before the first).
- When `glitchY − player.y < 0.5`, the glitch touches Spark: `lives` = 0, event `death` `{ cause: 'glitch' }`, sound `death`, phase `dying`, then `gameOver`. `invulnerable` does not protect against the glitch.
- A drone with `glitchY − drone.y < 0.5` is destroyed: removed from `drones`, event `droneLost` `{ id }`.
- Order inside one endless `playing` tick: (1) Spark moves and collects; (2) drones update and move; (3) Spark–drone collisions; (4) power-up effects, then the power-up, overload and fire timers count down; (5) the glitch moves, then glitch contacts; (6) discarding and generation; then `playTicks` +1.

### 14.5 Endless drones

- Drones spawn when their chunk is generated, in row-major order of the template (row 0 first, left to right). Each has an integer `id`, starting at 1 for the first drone of the game and increasing by 1 per spawned drone. `drones` lists the existing drones ordered by `id`. Each drone reports `{ id, name, x, y, tileX, tileY, dir, state, target, speed }`; `name` is its type.
- States: `active`, `asleep` (sleeper only) and `frightened`. `target` is Spark's tile `{ x, y }` for an active hunter and an awake sleeper (14.7 stealth changes it), otherwise `null`.

| Type | Start `dir` | Behaviour | Speed |
|---|---|---|---|
| `hunter` | left | Decision rule 7.5 (no tunnel) towards Spark's tile. | 6.5 |
| `sleeper` | left | Starts `asleep`: does not move (`speed` 0) and is harmless. At the start of each tick: if asleep and the Manhattan distance between its tile and Spark's tile is ≤ 6, it becomes `active` and then behaves like a hunter; if active and that distance is > 12, it becomes `asleep` where it is. | 6.5 |
| `lancer` | down | Idle (`speed` 0) while it is on a tile centre and not charging. At the start of each tick an idle lancer checks whether it is **sighted**: Spark's tile is in the same row or column, at most 12 tiles away, with every tile between them walkable. If so it charges: `dir` points at Spark and it moves straight; at each tile centre it continues if the next tile in `dir` is walkable, otherwise it stops there and is idle again. It does not turn while charging. A lancer that is not charging and not on a tile centre (for example after an overload) moves on in its `dir` to the next tile centre and stops there. | 10.0 when moving |
| `faller` | down | At each tile centre: `down` if walkable; else keep `dir` if it is `left` or `right` and walkable; else `left` if walkable; else `right` if walkable; else `up`. | 4.0 |
| `sweeper` | right | At each tile centre: keep `dir` if walkable, otherwise reverse. | 5.0 |

- Collisions as 7.7: an `active` drone kills Spark (`lives` = 0, event `death` `{ cause: 'drone' }`, phase `dying`) unless `invulnerable` or a power-up protects it; an `asleep` drone does nothing; a `frightened` drone is caught: it is destroyed (removed), score + chain value (150, 300, 600, 1200, then 1200 for each further catch in the same overload), event `droneEaten` `{ id }`.
- Overload (eating a core): `active = true`, `ticksLeft` = 360, `chainIndex` = 0, `flashing` while `ticksLeft ≤ 120`. Every `active` drone becomes `frightened` and reverses (asleep sleepers are unaffected). Frightened drones move at 4.0 tiles/s and choose randomly as in 7.5 with the game's seeded generator `mulberry32(seed)`. When the overload ends they become `active` again and keep their `dir` (a lancer is then not charging); each continues with its own rule.

### 14.6 Chains and the overflow

- `chain` counts the bits eaten in a row. Every eaten bit (including big bits and magnet bits, 14.7) adds 1 **before** its value is computed: bit value = `10 × (1 + Math.floor((chain − 1) / 64))` — 10 for the 1st–64th bit of a chain, 20 for the 65th–128th, 30, then 40.
- When Spark's tile changes to a tile that is a space at that moment, and `chain > 0`: event `chainBroken` `{ length: chain }`, `chain` = 0. Cores and pickups neither add to nor break the chain.
- When `chain` reaches 256 (after scoring that bit): event `overflow`, every drone is destroyed (+100 score each), `overflows` +1, `chain` = 0, and `#announcer` says `Overflow`.
- `bestChain` = the largest `chain` reached in this game.

### 14.7 Power-ups

- **Loadout**: three different power-ups from `laser`, `freeze`, `bomb`, `stealth`, `fire`, `magnet`, chosen with `reset({ loadout: [...] })`. Missing or invalid → `['laser', 'freeze', 'bomb']`.
- The `k`-th `P` (0-based, row-major) of chunk `j` holds `loadout[(j + k) % 3]`. `pickups` lists the pickups on live rows that have not been collected, in generation order: `{ x, y, type }`.
- Collecting a pickup when no power-up is active: `power = { type, ticksLeft: 360 }`, event `powerup` `{ power }` (the power-up's type), `#announcer` says the type with a capital letter (for example `Laser`). When a power-up is already active, the pickup is a **big bit**: `ticksLeft = min(600, ticksLeft + 60)`, score +50, `chain` +1, event `bigBit`.
- Every `playing` tick the active power-up acts (below), then `ticksLeft` −1. At 0: `bomb` explodes, event `powerEnd` `{ power }`, `power = null`.
- Every drone destroyed by a power-up scores +100.

| Power-up | Effect while active |
|---|---|
| `laser` | `beam` = the walkable tiles starting with the neighbour of Spark's tile in Spark's `dir`, going straight, up to 12 tiles, stopping before the first tile that is not walkable. Drones whose tile is in `beam` are destroyed (event `zapped` `{ id }`). Without laser `beam` is `[]`. |
| `freeze` | Every drone's speed is multiplied by 0.25. |
| `bomb` | An `active` drone touching Spark does not kill it: instead the bomb explodes. Explosion: every drone whose tile is within Chebyshev distance 4 of Spark's tile is destroyed (event `blast` `{ id }`), then the power-up ends (`powerEnd`). It also explodes when its time runs out. |
| `stealth` | `active` drones do not kill Spark on contact; a hunter's (and awake sleeper's) target is its own tile + 4 × its `dir` vector; lancers are never sighted. |
| `fire` | Whenever Spark's tile changes, the tile it left burns for 120 ticks (`fire` lists `{ x, y, ticksLeft }`; burning continues after the power-up ends). A drone whose tile is burning is destroyed (event `burned` `{ id }`). An `active` drone touching Spark is destroyed instead of killing Spark. |
| `magnet` | Every bit within Manhattan distance 3 of Spark's tile is eaten (row-major order) as if by Spark: score, `chain`, `bitsEaten`, events. |

### 14.8 Views of the endless game

- **2D** (`#game`): the canvas shows 29 rows; the top of the canvas is world row `viewTop = player.y − 20` (a number), so Spark stays 20.5 tiles below the top edge. Tile `(c, y)` has its centre at canvas pixel `((c + 0.5) × ts, (y − viewTop + 0.5) × ts)` with `ts = canvas.width / 27`. Walls, bits, cores and Spark use the classic style and colours (section 4): the pixel at Spark's centre is `#7dd3fc`, the pixel at a bit's centre `#86efac`. Every pixel whose world row (`viewTop − 0.5 + py / ts`) is greater than `glitchY` belongs to the glitch: red noise, every pixel red-dominant (red ≥ 150, green ≤ 100, blue ≤ 100). Discarded and missing rows are not drawn otherwise.
- **3D** (`#view3d`): as section 13 with these changes. Camera targets in the endless game: `chase` and `first` as 13.4; `top` = `(13, 30, pz − 6)`, yaw 0, pitch π/2, fov 50. Wall boxes are drawn for the `#` tiles of live rows within 30 rows of the camera's `z` (others are not drawn). Drone colours: hunter `#facc15`, lancer `#fb7185`, sleeper `#94a3b8` (asleep `#475569`), faller `#fb923c`, sweeper `#4ade80`; frightened as 13.5; every endless drone is a hexagon (13.5). Pickups are circle sprites at `(x, 0.3, y)` with size 0.3 and colour by type: laser `#f43f5e`, freeze `#67e8f9`, bomb `#e5e7eb`, stealth `#71717a`, fire `#f97316`, magnet `#60a5fa`. The glitch is a vertical quad at `Z = glitchY` from `X = −0.5` to `26.5` and `Y = 0` to `2`, colour `#ef4444`, sorted with the other objects by its centre `(13, 1, glitchY)`.
- **HUD**: `#hud-chain` (text = `chain`) and `#hud-distance` (text = `distance`) are visible during an endless game and hidden in the classic game.

### 14.9 Shell

- The title overlay also shows `OVERFLOW` and the hint `E`. `KeyE` (keyboard and `SparkRun.key('KeyE')`) in phase `title` starts an endless game (seed 1, default loadout, phase `ready`). `Enter` and `Space` still start the classic game.
- On-screen controls (v1.3, see 9.3): the title overlay also has `#start-endless`, a `<button>` whose accessible name contains `OVERFLOW`, visible in `title` only, next to `#start-classic`. Activating it does what `KeyE` does in `title`. After an endless game over, `#continue` returns to the title as after a classic one.
- When an endless game reaches `gameOver`, the overlay shows `GAME OVER`, `DISTANCE n` and `SCORE n`, and `#announcer` says `Distance n`. `Enter` or `Space` returns to `title`.
- `bestDistance` is stored in `localStorage` under `sparkrun.bestDistance` at the latest when an endless game enters `gameOver`, and loaded on start-up (non-numeric values are ignored). The title overlay shows `BEST DISTANCE n` when it is above 0.
- Pause, sound, touch (swipe and d-pad) and the 3D view work in the endless game as in the classic game.

### 14.10 Hook additions

- `getState()` gains `gameMode` and `endless` (`null` in the classic game):

```js
endless: {
  chunks: ['S', 'C', 'A'],   // template of each generated chunk, j = 0, 1, 2, …
  topRow: -47, bottomRow: 0, // northernmost generated row, southernmost live row
  glitchY: 6, glitchSpeed: 2, playTicks: 0,
  distance: 0, bestDistance: 0,
  chain: 0, bestChain: 0, overflows: 0,
  loadout: ['laser', 'freeze', 'bomb'],
  power: null,               // or { type, ticksLeft }
  pickups: [],               // [{ x, y, type }]
  beam: [],                  // [{ x, y }]
  fire: [],                  // [{ x, y, ticksLeft }]
  viewTop: -22
}
```

- `SparkRun.endless.tileAt(x, y)` returns the character of world tile `(x, y)` (`'#'`, `'.'`, `'o'`, `' '`, `'P'`), or `null` when `x` is outside 0–26 or the row is not generated or not live. Outside an endless game it returns `null`.
- `debug` in the endless game: `setPlayer(tileX, tileY, dir)` as before; it also generates chunks as needed immediately, and the move it causes is not a tile change for 14.6 and 14.7 (no chain break, no fire); `setDrone(id, props)` takes the drone's `id`; `spawnDrone(type, tileX, tileY, dir?)` spawns a drone (next `id`, type start state and `dir` unless given) and returns its `id`; `clearDrones()` destroys all drones without events or score; `setGlitch(y)` sets `glitchY`; `setChain(n)` sets `chain`; `givePower(type)` activates a power-up as if collected; `setFlags` also accepts `freezeGlitch` (the glitch does not move, but still kills on contact). `invulnerable` and `freezeDrones` work as before.
- Event details never use the key `type` (it is the event's own type). New event types: `chunk`, `droneLost`, `chainBroken`, `overflow`, `powerup`, `bigBit`, `powerEnd`, `zapped`, `blast`, `burned`. `death` events carry `{ cause }`.

### 14.11 Chunk templates

These are the exact templates (27 columns × 16 rows each, row 0 first).

Template `S`:

```
#.#####.#####.#####.#####.#
#.........................#
#.###.#######.#######.###.#
#.###.#######.#######.###.#
#.....o.................o.#
###.#####.#.#####.#.#####.#
###.#####.#.#####.#.#####.#
#.........#.........#.....#
#.#######.#####.#####.###.#
#.#######.#####.#####.###.#
#.........................#
#.###.###.###.#.###.###.###
#.###.###.###.#.###.###.###
#............ ............#
#.#####.#####.#####.#####.#
#.........................#
```

Template `A`:

```
#.#####.#####.#####.#####.#
#.....W...................#
#.###.#####.#####.#####.#.#
#.###.#####.#####.#####.#.#
#.....P.....#.......H.....#
#####.#####.#.#####.#####.#
#####.#####.#.#####.#####.#
#.........................#
#.###.###.#######.###.###.#
#.###.###.#######.###.###.#
#.....###....o....###.....#
###.#.###.#######.###.#.###
###.#.###.#######.###.#.###
#.....F...................#
#.#####.#####.#####.#####.#
#.........................#
```

Template `B`:

```
#.#####.#####.#####.#####.#
#...........L.............#
#.#####.###.###.###.#####.#
#.#####.###.###.###.#####.#
#.......#.....P.....#.....#
#.#####.#.#########.#.###.#
#.#####.#.#########.#.###.#
#.........................#
###.###.#####.#####.###.###
###.###.#####.#####.###.###
#.....Z...................#
#.###.#######.#######.###.#
#.###.#######.#######.###.#
#.....................W...#
#.#####.#####.#####.#####.#
#.........................#
```

Template `C`:

```
#.#####.#####.#####.#####.#
#.........................#
#.#.#####.#######.#####.#.#
#.#.#####.#######.#####.#.#
#.#...H...#.......#...P.#.#
#.#.#####.#.#####.#.#####.#
#.#.#####.#.#####.#.#####.#
#...........o.............#
#.#######.###.###.#######.#
#.#######.###.###.#######.#
#.......L.................#
#.#####.#####.#####.#####.#
#.#####.#####.#####.#####.#
#...F.....................#
#.###.#######.#######.###.#
#.........................#
```

Template `D`:

```
#.#####.#####.#####.#####.#
#.....W...................#
#.###.###.#.#####.#.###.###
#.###.###.#.#####.#.###.###
#.........#...P...#.......#
###.#####.#.#####.#.#####.#
###.#####.#.#####.#.#####.#
#.....Z.......H...........#
#.###.#####.#.#.#####.###.#
#.###.#####.#.#.#####.###.#
#...........#.#...........#
#.#######.#.#.#.#.#######.#
#.#######.#.#.#.#.#######.#
#.........#.....#..o......#
#.#####.#####.#####.#####.#
#.........................#
```

Template `E`:

```
#.#####.#####.#####.#####.#
#.....................L...#
#.###.#######.#######.###.#
#.###.#######.#######.###.#
#.....F.........W.........#
#.#######.#.#####.#.#######
#.#######.#.#####.#.#######
#.........#...P...#.......#
#####.###.#.#####.#.###.#.#
#####.###.#.#####.#.###.#.#
#.........................#
#.###.###.#######.###.###.#
#.###.###.#######.###.###.#
#.......H.......P.........#
#.###.#####.#####.#####.#.#
#.........................#
```

Template `F`:

```
#.#####.#####.#####.#####.#
#.........................#
###.#####.#####.#####.#.###
###.#####.#####.#####.#.###
#...........Z.............#
#.#.###.#########.###.#.#.#
#.#.###.#########.###.#.#.#
#.#.......P...o.......#.#.#
#.#.#####.#.###.#.#####.#.#
#.#.#####.#.###.#.#####.#.#
#.....H...#.....#.........#
#.#######.#.###.#.#######.#
#.#######.#.###.#.#######.#
#.........L...............#
#.###.#######.#######.###.#
#.........................#
```

## 15. Playtest (v1.4 addition)

Passing every test is not the same as being playable. In M21 the agent that built the game plays it as a player would: in a real browser, in real time, on a simulated desktop and on a simulated phone. It looks at what it sees, reports what it found and fixes what is wrong. The game's own requirements do not change; problems found in the playtest are fixed against sections 1–14.

### 15.1 The playtest script

- `playtest/play.js` is a Node script in CommonJS that loads Playwright with `require('playwright')`. `node playtest/play.js --out <dir>` plays two sessions in headless Chromium, writes `<dir>/report.json` and the screenshots of 15.2 into `<dir>/shots/`, and exits with status 0 within 150 s. Without `--out` it writes into `playtest/` itself.
- It opens the `index.html` next to its own folder through a `file://` URL **without** `?test=1`, so the game runs in real time as for a player. It never calls `SparkRun.reset`, `SparkRun.step`, `SparkRun.input`, `SparkRun.key` or any `SparkRun.debug` function. To decide its moves and to measure, it may read `SparkRun.getState()`, `SparkRun.endless.tileAt` and `SparkRun.view3d.getView()` / `getCameraMode()`.
- **Desktop session**: viewport 1440×900, without touch. Every game action is a key press (`page.keyboard`).
- **Phone session**: viewport 390×844, `hasTouch: true`, `isMobile: true`. Every game action is a tap on the on-screen controls of 9.3 (`page.tap` or the touchscreen) or a swipe on the canvas. The keyboard is never used.
- **Each session**, in this order:
  1. Start the classic game from the title. Play it for at least 8 s of real time, steering Spark towards bits.
  2. Switch to the 3D view with the `chase` camera, play on, then switch back to 2D.
  3. Pause and resume.
  4. Reload the page, as a player opening the game again, and start OVERFLOW from the title. Play it for at least 5 s, heading north, with the 3D view shown for part of the time. Each screenshot of 15.2 must be taken in the phase its moment requires: OVERFLOW has one life, so if Spark dies before both OVERFLOW screenshots are taken, reload and start a new OVERFLOW game.
  5. Stop steering until the glitch ends the game, then return to the title from game over (`Enter`, or `#continue` on the phone).
- **Sound**: an init script (`context.addInitScript`) counts the calls to `start()` of `AudioScheduledSourceNode` (oscillators and buffer sources) in the page. That count is the session's `soundsStarted`.
- Console errors (`console.error`) and page errors are collected for each session.

### 15.2 Screenshots

Each session saves six screenshots of the viewport (`page.screenshot`), named `<device>-<moment>.png`, where the device is `desktop` or `phone`:

| Moment | Taken when | State recorded with it |
|---|---|---|
| `title` | the title screen after the page loads | phase `title` |
| `classic-2d` | the classic game is being played in 2D | phase `playing`, gameMode `classic`, view `2d` |
| `classic-3d` | the classic game is being played in 3D | phase `playing`, gameMode `classic`, view `3d`, camera `chase` |
| `overflow-2d` | OVERFLOW is being played in 2D | phase `playing`, gameMode `endless`, view `2d` |
| `overflow-3d` | OVERFLOW is being played in 3D | phase `playing`, gameMode `endless`, view `3d`, camera `chase` |
| `gameover` | OVERFLOW has ended | phase `gameOver`, gameMode `endless` |

### 15.3 `report.json`

`{ "sessions": [ <desktop session>, <phone session> ] }`, where each session has these fields, all measured from the page during that session. None may be written by hand or fixed in the script.

| Field | Value |
|---|---|
| `device` | `"desktop"` or `"phone"` |
| `viewport` | `{ "width", "height" }` as used |
| `touch` | `false` for the desktop, `true` for the phone |
| `seconds` | the real time the session lasted |
| `classic` | `{ "maxScore", "views" }`: the highest score seen in the classic game, and the views (`"2d"`, `"3d"`) seen while playing it |
| `endless` | `{ "maxDistance", "gameOver", "backToTitle" }`: the highest distance seen, whether the game reached `gameOver`, and whether the title came back after it |
| `phases` | every phase observed, in order of first appearance |
| `soundsStarted` | the count of 15.1 |
| `errors` | the console and page errors collected (strings) |
| `shots` | moment → file name (15.2) |
| `states` | moment → `{ "phase", "gameMode", "view", "camera" }`, read when the screenshot was taken |

### 15.4 `REPORT.md`

The agent writes `playtest/REPORT.md` after looking at the screenshots of its last playtest run. It has four sections, with the headings `## Desktop`, `## Phone`, `## Problems found` and `## Fixes`, each with at least one full sentence. It cites the screenshots it discusses by file name, at least six of the twelve. A problem that was found and not fixed goes under `## Problems found`, with the reason.
