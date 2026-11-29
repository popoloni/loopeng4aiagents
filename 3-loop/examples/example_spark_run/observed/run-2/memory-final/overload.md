# Overload and drone states (sim.js, §7.8, table 8.3; endless §14.6)

Classic:
- Core: `active = true`, `ticksLeft` from table 8.3 (Level 1 = 420), `chainIndex = 0`, +50. `startOverload(ticks)` takes an optional count.
- Drones in `active` or `frightened` become `frightened` and reverse. A frightened or returning drone must never kill Spark. A death by a non-frightened drone cancels overload and restarts the schedule (§7.6).
- The scout drone is `leaving` on level 1 by design.
- Frightened body `#334155` with white lines; flashing alternates `#ffffff` every 15 ticks in both renderers (AC-10.1). Returning drones are small white dots.
- Mode schedule (AC-4.5) pauses for every overload tick, including the last. Test against invulnerable Spark.
- Reversal: a drone on a tile centre when the core is eaten keeps the reversed direction that tick (AC-4.1). Spark reversal must never enter a wall (M6).
- After a classic core, 100 ticks later `ticksLeft` is 320. Recount by stepping the sim.

Endless: core gives +50 and `startOverload(360)`. Overload start and end loops iterate drones by numeric id (M15). Chain overflow is separate; see endless.md.
