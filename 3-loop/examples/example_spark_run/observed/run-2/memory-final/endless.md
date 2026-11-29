# OVERFLOW endless mode (§14; M13–M20 done)

Core (M13):
- `endless.js`: seven §14.11 templates (27×16, walled edges); generator `mulberry32(seed + 1000)`; chunk 0 = `S`; `ensureRows` generates while `topRow > playerY − 40`.
- `bitValue(chain) = 10 * (1 + floor((chain − 1) / 64))`. Core: +50 and `startOverload(360)`.
- Tick order (§14.4): Spark move, distance, drones and collisions, power-ups (step 4), timers, then glitch.
- Endless has one life and no extra life (`checkExtraLife` returns early when `S.endless`, §14.1).

Chain and overflow (M17):
- Chain rises by one per bit. Re-entering an eaten tile logs `chainBroken` and resets the chain to 0.
- Overflow in `checkOverflow`: every live drone (`droneList()`, id order) dies for +100, `overflows` increments, chain resets, `overflow` event is logged, `api.onOverflow` fires (announcer `Overflow`). Observed: `setChain(255)` then one bit gave `bestChain` 256 and `overflows` 1. Confirm the threshold against SPEC §14.
- Judge overflow by event log plus score delta: bits plus 100 per drone counted from state beforehand.


Drones (M15):
- Chunk drone markers become spawns with numeric ids from 1 (`nextDroneId`). Overload loops iterate by id, not name.
- `placeEntities` places endless drones only in endless mode and must not wipe `reset` spawns.
- Collisions: active drone kills (`cause: 'drone'`) unless invulnerable; frightened drones are caught; drones behind the glitch are removed with `droneLost` and never score.
- `edrones.js`: hunter 6.5 t/s toward Spark. Sleeper wakes at Manhattan ≤ 6, sleeps beyond 12. Lancer charges at 10 t/s within 12 along a clear line, speed 0 on the stop tick. Faller 4 t/s. Sweeper moves horizontally. Frightened speed 4.
- `setDrone` resets lancer charging. `spawnDrone(type, tileX, tileY, dir?)` is positional.

Drawing (M16): 2D world via tile lookup, translated by `viewTop = player.y − 20`; glitch red noise (`#ef4444`, `#991b1b`); pickups are circles. 3D endless `top` camera (13, 30, pz − 6), yaw 0, pitch π/2, fov 50; pickup sprites at `(x, 0.3, y)`.

Power-ups (M18, 158/158 after att. 1):
- Already present: loadout validation, pickup assignment (k-th `P` of chunk j holds `loadout[(j + k) % 3]`), `pickups`, `powerEnd` 360-tick timer, big bit. Grep `powerEnd` and `collectEndless` first.
- `LOADOUT_TYPES` = laser, freeze, bomb, stealth, fire, magnet; `DEFAULT_LOADOUT` = laser, freeze, bomb.
- Added in `sim.js`: effects in step (4) of `tickEndless`; `beam`/`fire` state; events `zapped`, `blast`, `burned`; `api.onPowerup` (announcer in `main.js`); `givePower` debug hook.
- Laser: `beam` follows Spark up to 12 tiles, stops at walls; drones hit get +100 (`zapped`).
- Freeze: drone speeds × 0.25. Stealth: hunter targeting changes and lancer sighting stops (`edrones.js` `sight`).
- Bomb: contact with an active drone explodes, radius 4 Chebyshev; also explodes at timeout (`blast`).
- Fire: `collectEndless` lays trails (`burned`).
- Power timer counts only on playing ticks (`tickEndless` runs only from the playing branch).
- Keep classic bit handling unchanged when routing through the new helpers.

Shell and best distance (M19, 165/165 after att. 2):
- Entry from the title is `KeyE` (see shell_input.md). Start-up: `reset({ mode: 'endless' })`.
- Distance: `updateDistance` in `sim.js` sets `distance = max(0, -2 - round(player.y))` as a running max. `bestDistance` is saved under `sparkrun.bestDistance` and reloaded.
- Endless game over shows distance and score; see shell_input.md.

Soak invariants (M20, 170/170 after att. 1, no edits):
- Invariants that held over 20,000 invulnerable ticks: Spark and drones on walkable live tiles, `topRow ≤ y − 40`, rows above `topRow` are `null`, score never decreases.
- Same seed and same input sequence give identical hashes (tick, score, phase, position, chain, power, camera).

Next-milestone checklist:
- Match hook names and argument forms to SPEC.md.
- Reset power, beam, fire, timers and per-run distance in `reset`.
- Guard endless render changes so classic output is unchanged.
- Re-run the classic-after-endless comparison whenever an endless field is exposed through `getState()`.
