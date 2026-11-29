# Drones (spec 7.3, 7.5, 8.1, 8.4, 14.5)

## Speeds (table 8.1, tiles/s, L1 / L2-4 / L5+)
- Drone 7.0 / 8.0 / 8.5. Frightened 4.5 / 5.0 / 5.5. Tunnel 3.5 / 4.0 / 4.5. `leaving` and `entering` 4.0 at every level.

## Classic release (7.3, table 8.4)
- Order scout, pincer, drifter. Release at the `bitsEaten` threshold or after 240 idle playing ticks.
- Thresholds L1 0/30/60; L2 0/0/40; L3+ 0/0/0. A scout releasing on tick 1 at L1 is correct.
- After a lost life, thresholds become playing-tick timers 60/180/300; clear on level complete.
- `S.idleTicks` resets on eating, any release, play start and level reset. Test with eating and idling, not hard-coded ticks.

## Movement
- Active drones choose direction only at tile centres (7.5). Leaving drones move at `LEAVING_SPEED` until out of the dock.
- `reverseActiveDrones()` only on the mode-switch tick. A stopped Spark never reverses into a wall (5.5, 5.6).

## Endless drones (M15, spec 14.5)
- Markers (`MARKER_TYPE`): H hunter, L lancer, Z sleeper, F faller, W sweeper. Spawn row-major as chunks generate.
- Integer ids from 1 per game; `S.drones` stays ordered by id.
- Start dirs: hunter left, sleeper left, lancer down. Sleeper starts `asleep`; others `active`.
- Sleeper: wakes within Manhattan distance 6 of Spark; active beyond 12 falls asleep again.
- Frozen (`freezeDrones`): no sleeper wake, no movement; collisions still run.
- Probe-observed speeds: hunter 6.5, sweeper 5.
- Power-ups (M18): freeze scales speeds by 0.25; laser destroys drones in the beam; bomb blasts radius 4; stealth stops contact kills. Apply inside the endless tick only.
