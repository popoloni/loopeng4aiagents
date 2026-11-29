# SPARK RUN codebase (vanilla JS, canvas)

Files: `index.html`, `css/style.css`, `js/{maze,chunks,sim,render,view3d,app}.js`, `chunks.json`, `maze.txt`, `SPEC.md`. Scripts load with `defer`; `chunks.js` before `sim.js`. Grep names; line numbers drift.

## js/sim.js
- IIFE, strict, fixed ticks only; never reads wall-clock time.
- Constants (~1-75): `DYING_TICKS=90`, `BONUS_TICKS=540`, `LEVEL_COMPLETE_TICKS=120`, `IDLE_RELEASE_TICKS=240`, `POST_LIFE_RELEASE=[60,180,300]`, `DRONE_STATES`, `MARKER_TYPE` (~76), `BONUSES` (~42). `PHASES` ~18.
- `rememberBest()` ~275 (reset) and ~719 (endless end); `storedBestDistance` ~89.
- `freshState()` ~118; `killSpark()` ~615; `playingTick()` ~645 (wire new classic steps here); `step(n)` ~1205.
- Phase loop ~700-870: `ready` counts `phaseTicks` to `READY_TICKS`, then resets `idleTicks`/`playTicks`; `playing` calls `endlessTick()` or `playingTick()` by `isEndless()`.
- Endless: `endlessTile` ~275, `newEndlessState` ~735-817, endless world ~743+, `moveEndlessDrones()` ~970 (with `sleeperWake`), `endlessSnapshot()` ~1206 (renderers read it).
- `startEndlessGame()` (M19): seed 1, default loadout, phase `ready`; `handleKey` calls it on `KeyE` in `title`.
- `afterChain()` ~835: `bestChain`, overflow at 256. Check before adding chain logic.
- `debug` ~1120-1200 (setPlayer, setDrone, setMode, eatBits, clearDrones, setFlags, setGlitch, spawnDrone, setChain, give...). Call as `window.SparkRun.debug.*`. M20 soak used `givePower` to force power-ups; grep to confirm the exact name.
- Hook surface (M20): `SparkRun.reset`, `step`, `input`, `key`, `getState`, `debug`.
- `SparkCore.bestDistance()` (M19) returns the stored best; overlays use it.

## Endless
- Chunks generate upward, keeping `topRow <= player.y - 40`; each logs `chunk`.
- Templates: `window.SparkChunks.S` in `js/chunks.js`, 27 cols x 16 rows, row 0 first. To inspect, `eval` the file in node with `global.window={}`.
- `endlessTick` step (4) runs power-up effects; `trackSparkTile` records fire; `eatBitAt` is shared by Spark and the magnet.
- `clearDrones()` emits nothing. `spawnDrone` returns id or null. `setDrone` takes a numeric id in endless, a name in classic.

## Renderers, shell, hooks
- `render.js`: 2D; `drawEndless` (`VIEW_ROWS` 29, `viewTop = player.y - 20`, red glitch below `glitchY`). Colours keyed by name (`colours[d.name]`).
- `view3d.js`: defaults `'2d'` and `'chase'`; `project()` = spec 13.3; `render()`/`drawScene` ~230; endless top target `(13, 30, pz - 6)`, fov 50. Camera read via `RUN.view3d.getCamera()`.
- Endless drone colours must exist in BOTH `view3d.js` and `render.js` (five types plus `asleep`).
- `index.html` `#hud-chain-stat` / `#hud-distance-stat` (`hidden`); `app.js` `setEndlessItem` ~88, `updateHud` ~86.
- `window.SparkRun` after DOMContentLoaded; browser checks use `index.html?test=1`. `SparkRun.endless.tileAt`. Raw state: M20 cited `SparkCore.raw()` while earlier notes say `SparkRun.raw()`; grep `raw` before use.
- `debug.eatBits(n)`: row-major; updates release counters, idle timer, bonus, level completion; no score or sound. `debug.setFlags` changes only the flags given.

## Milestones (cumulative verifier count)
M3 41, M4 52, M5 64, M6 78, M7 85, M8 92, M9 99, M10 105, M11 111, M12 116, M13 123, M14 129, M15 136, M16 142, M17 147, M18 154, M19 160 (endless shell, AC-19.1 to 19.6), M20 165 (endless soak and integration, AC-20.1 to 20.5; no code change).
