# Overload, frightened drones, visuals (M4, M10; spec 4.x, 7.x, 7.8, 8.x)

Status: M4 52/52. M10 (AC-10.1 to 10.6) 105/105 cumulative; only `js/render.js` changed.

## Rules
- Overload existed before M4 (timer, durations, `sparkSpeed()`); frightened, returning and entering lacked movers and handlers. Check every `DRONE_STATES` entry.
- Overload start: active and frightened drones become `frightened` and reverse. Docked drones untouched.
- `modeFrozen` during overload, so `modeTicksLeft` does not advance. Record it every tick (cross-tick snapshots gave a false failure).
- Overload end: frightened drones return to `active` without reversing; schedule resumes.
- Frightened direction is random via seeded `S.rng`, at frightened speed. Catches set `returning` (to the gate); `entering` at 4.0 tiles/s.

## Visuals (spec 4, 7.8)
- Frightened body `#334155` (`--frightened`); while `overload.flashing`, alternates with `#ffffff` every 15 ticks, in BOTH views.
- Returning drones are small white dots. Eaten bits and cores are not drawn.
