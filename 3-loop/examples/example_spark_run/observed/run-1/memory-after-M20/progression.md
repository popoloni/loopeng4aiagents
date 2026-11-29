# Progression, bonuses, endless chain, power-ups, endless shell (spec 5.x, 7.1, 8.5, 14, 18, 19, 20)

## Classic level flow
- Bonus at `bitsEaten` 60 (not 59) and 150. Shape `{name:'Battery', value:100, tileX:13, tileY:16, ticksLeft:540}`. Killing Spark clears `S.bonus`.
- Reset `lostLife`, `overload`, `bonus`, idle timer, `modeFrozen` on every exit. `LEVEL_COMPLETE_TICKS` (120) banner, then `ready`.
- Smoke: idle scout release, catch chain (150 on first catch), death to `dying` to `gameOver`.

## Endless basics
- Level 1, `bitsRemaining` -1, lives 1. Starts with seed 1, default loadout, phase `ready` (M19).
- Glitch (M14): starts glitchY 6, speed 2; frozen in `ready`/`paused`; 2 tiles in the first 60 `playing` ticks; 2.25 after 600, capped at 6. Catch-up x3 while `glitchY - player.y > 20`.
- Glitch kills Spark even under `invulnerable` (M20). Only `freezeDrones` or pinning the glitch keeps long runs alive.
- `sparkrun.bestDistance` read at start and updated live (AC-14.5).
- Chain bit value = `10 × (1 + floor((chain − 1) / 64))`, chain incremented first (chain 64 gives 10, 65 gives 20, 129 gives 30).
- Entering a space emits `chainBroken` and resets `chain`; cores and pickups do not break it.
- Chain 256 fires `overflow`: +100 per drone, `overflows` +1, `chain` 0. A new game resets `chain` and `overflows`.

## Power-ups (M18, spec 18)
- Loadout default `laser,freeze,bomb`; a valid custom 3-type list is used as given; invalid ones (duplicate, bad name, wrong length) fall back.
- Pickups follow `loadout[(j + k) % 3]`. Collecting emits `powerup`, sets `power` with `ticksLeft` 360 counted only in `playing`.
- Laser: `beamTiles()` up to 12 walkable tiles, stops at walls; drones destroyed (`zapped`, +100).
- Freeze: every drone speed x0.25, lancer and frightened included.
- Bomb: contact with an active drone blasts Chebyshev radius 4 (`blast`, +100 each), then `powerEnd`; also blasts at timer end.
- Stealth: active drones don't kill on contact (check spec 18 hunter/sleeper exceptions). Magnet: via `eatBitAt`. Fire: `S.endless.fire` via `trackSparkTile`.

## Endless shell (M19, spec 19; M20 integration)
- Title: `SPARK RUN`, `PRESS ENTER OR SPACE`, `OVERFLOW: PRESS E`, and `BEST DISTANCE n` only when above 0. `KeyE` starts endless; `Enter` starts classic.
- Game-over: `GAME OVER`, `DISTANCE n`, `SCORE n`; `Enter` returns to title.
- M20 checks: endless must not leak state into a classic game after reset (AC-20.4, verified by comparing against a fresh classic run); the determinism check replays the same seed and hashes the result.
