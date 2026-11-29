# Pitfalls and self-checks

Hook contracts (costliest: M13, M15)
- Verifier calls hooks your checks may not. M13 att. 1: `S.debug.clearDrones is not a function` (123/126).
- M15 att. 1 wrote `spawnDrone(props)`; spec is `spawnDrone(type, tileX, tileY, dir?)`. Six ACs failed.
- On `X is not a function`: grep SPEC.md and `js/` for X, then add and expose it in `api.debug` and `window.SparkRun`.
- `setFlags` is `window.SparkRun.debug.setFlags`, not a top-level function (M20 probe failed on `R.setFlags`).
- Check named DOM ids exist in `index.html` (M16 HUD was missing).

State leaks between games (M19 att. 1 failed AC-13.7 with 164/165)
- A classic game after an endless game must be indistinguishable from a fresh page. Test this: play endless (not just reset it), then compare classic `getState()` checkpoints with a fresh browser context.
- A new `getState()` field added for the endless shell (e.g. `bestDistance`) must be `null` or neutral in classic. Att. 1 exposed a non-null best in classic, which the verifier flagged.
- Title Enter must not reuse the last game's seed (`S.seed`). Start seed 1 explicitly. Att. 1 reused the endless seed.
- Closure-level values (`highScore`, `bestDistanceStored`) persist for the page. Read them from storage at load only; do not reread per game.
- Spec §14.9 and the default `reset` describe the seed 1 defaults; match them.

Long soak runs (M20)
- The glitch ends endless runs even with invulnerable Spark. Random input reached a game over in ~166 ticks. For long runs, freeze the glitch (the M20 check used a freeze option) and report the natural run separately.
- `step(n)` keeps stepping through `gameOver` without error. Count `playing` ticks and assert on that, not on `step` count (M20 first run showed 166 of 20,000 playing).
- Check invariants per tick, not only at the end: tiles under Spark and drones are walkable, `topRow ≤ y − 40`, rows above `topRow` are `null`, score never drops.
- Determinism: run twice with the same seed and input sequence and compare a hash of tick, score, phase, position, chain, power and camera.

Spec reading
- Read cited sub-sections (§14.4, 14.8, 14.10, 14.11). Copy operators and thresholds exactly (`y > 4`, not `>=`).
- Same effect often needed in both renderers (M10, M16).
- Some ACs run over `file://` in real time, not in test mode. Test both.

Resets and persistence
- Anything a new game clears must be reset in `reset` (M13: `audio.lastSfx` broke determinism).
- `placeEntities` must not wipe entities `reset` spawned (M15).
- localStorage persists (high score, best distance, view, camera). Use fresh browser contexts for determinism.
- An init script that calls `localStorage.clear()` on every navigation wipes state on reload. Clear once per context, not per load (M19).

Harness errors that look like bugs
- Trace phase, tick, position and camera before editing sim or view code.
- Endless probes need `reset({ mode: 'endless' })`; `S.endless` is null otherwise (M15).
- `Number(null)` is 0; null-check search results (M15, M17).
- Uneaten bits are `.`, not empty tiles. Step over a bit first to get an empty tile (M17).
- Score deltas include bits eaten while Spark moves. M18 laser read 110 instead of 100 for this reason. Use invulnerable, stationary Spark or subtract bits.
- Count drones from state before judging an overflow delta (M17).
- Wait for `playing` before timing a stop; setup tiles must be open ((13,23) is a wall, M9).
- Column 13 in the endless world has a wall at (13,−6): Spark holding Up stops at y −5 (M19). Compute the wall from tiles before asserting a distance.
- `debug.kill()` enters `dying`; game over comes only after the dying ticks. Step past them before asserting `gameOver` (M19).
- Two drones in one column occlude each other (M16). Test each drone alone.
- `events` is a rolling window of 50; search it for one-off events (`overflow`, `chainBroken`, `zapped`, `blast`) by type and tick (M15).
- Pass Node variables into `page.evaluate` as arguments. A closure variable inside the evaluated function is a ReferenceError (M13, M19).
- Don't assert a value you just set; assert an effect the sim produced.

Verifier expectations
- Hidden tests exist; re-read each AC against the code.
- Lancer that stops at a wall and still sees Spark charges back (correct, M15). Stopped drone reports speed 0 on the stop tick.
- Walking over collectibles resets the idle timer (M3); a death cancels overload and restarts the schedule (M4).
- Fuzz wall invariants need per-life baselines reset on death (M5, M6).
- Presentation must not change the sim (M7, M12).

Code changes
- Re-check `main.js` hook wiring after each edit there (M1, M7, M13, M15–M19).
- If code already passes, don't change it. Fix only what a failing check proves (M14, M20 needed no edits).
- Recompute derived fields at end of tick; dying effects use the tick of the last event (`t0`).
- Power-up effects go in step (4) of `tickEndless`; new state is reset in `reset`.
- Keyboard: a focused button's Enter/Space goes to its click (M6).
- Static greps for `https?://`, `Math.random`, `eval(`, `new Function` in `js/` stayed clean M6–M20.
- `node --check` each edited JS file before any browser run (M18, M19, M20).
