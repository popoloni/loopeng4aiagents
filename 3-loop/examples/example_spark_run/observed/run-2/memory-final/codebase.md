# SPARK RUN codebase (after M20)

SPEC.md in project root is the contract. Grep AC ids and function names; line numbers drift.

Files:
- `index.html`: `#score`, `#lives`, `#announcer`, `#continue`, `#overlay` (holds `#start-classic` and `#start-endless`), `#hud` (`hud-chain`, `hud-distance`; endless only), `<canvas id="view3d" hidden>`. Script order (defer): maze.js, endless.js, edrones.js, sim.js, render.js, view3d.js, main.js. edrones.js must load before sim.js.
- `js/maze.js`: `SparkMaze`, 27×29, BITS 229, CORES 4.
- `js/endless.js`: OVERFLOW templates, seeded generator, `tileAt`, `bottomRow`, `LOADOUT_TYPES`, `DEFAULT_LOADOUT`, `validLoadout`. World has `topRow` and `pickups`.
- `js/edrones.js`: pure per-type endless drone rules (`sight`, speeds, freeze/stealth modifiers). No state.
- `js/sim.js`: all game logic. Grep `collectEndless`, `CHAIN` (`[150, 300, 600, 1200]`), `checkOverflow`, `startOverload`, `death(cause)`, `tickEndless`, `tickOne`, `endlessState()`, `powerEnd`, `logEvent`, `droneList`, `updateDistance`, `bestDistanceStored`, `DIRS`, `DRONES` (classic types), `api.debug`, `api.on*`, `api.key`.
- `js/render.js`: 2D renderer. Classic uses `st.maze.tiles`; endless uses the tile lookup and `viewTop`.
- `js/view3d.js`: `SparkView3D.create()`, projection, cameras, scene.
- `js/main.js`: DOM, keys, audio, announcer, title/game-over text, loop, `window.SparkRun`. `TEST_MODE` = `test=1`. Wires `core.onSfx/onPhase/onOverflow/onPowerup`.

Wiring rule: logic in `sim.js` or a pure module it calls; drawing in renderers; `main.js` only DOM/input/audio/presentation. Presentation reads `getState()`. `sim.js` talks out only through `api.on*` slots.

Test hook (`window.SparkRun`): `reset(options?)`, `debug.setScore`, `debug.eatBits`, `debug.setPlayer(x, y, dir)`, `debug.setDrone`, `debug.spawnDrone(type, x, y, dir?)`, `debug.clearDrones`, `debug.setGlitch(y)`, `debug.setFlags`, `debug.setChain(n)`, `debug.givePower`, `debug.kill`, `step(n)`, `input`, `getState()`, `view3d`, `endless.tileAt(x, y)`. Keep these names and argument forms. `setFlags` lives under `debug`, not on the top-level object.

Verified facts (do not rewrite):
- Outside test mode the page starts in `title`. In test mode a new game sits in `ready` ~120 ticks, then `playing`.
- An unprotected classic game left idle dies and returns to `ready`. Use `setFlags({ invulnerable: true })` for long classic runs.
- Classic start: 233 bits (229 + 4 cores).
- `getState().endless` is null in classic. `endlessState()` includes `viewTop` and `pickups` (`{x, y, type}`).
- Classic after 900 ticks (invulnerable): playing, 4 drones.

Checklist:
- Grep SPEC.md for each hook in the new ACs and match its argument form.
- Reset every new per-game field in `reset`. Check that no new field leaks into classic `getState()`.
- Endless rules start in `tickEndless`; drone rules go in `edrones.js`.
- Guard endless render changes so classic output stays unchanged.
- Grep `sim.js` before writing a feature; much was already present (M13, M14, M17, M18, M19, M20).
