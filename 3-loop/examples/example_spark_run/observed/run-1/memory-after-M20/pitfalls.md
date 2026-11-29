# Pitfalls from past attempts

Recurring M3-M20: missing movers or handlers; reset and ordering errors; missing hook members; float drift; flag interactions; exact-pixel probes; missing announcer, HUD or key-forwarding glue; probes that move Spark; soaks that end early. The verifier's cumulative hidden checks are the real test; your own passing probes are not enough.

## Logic and hooks
1. Grep every spec hook name against `sim.js`, `window.SparkRun` and `debug` (M13 lacked `debug.clearDrones`; M14 `R.setFlags is not a function`).
2. Each state needs a mover and a handler (M3, M4; M15 `asleep`).
3. Reset every flag and timer on every exit: death, level complete, new game, level reset (M5 `lostLife`). Power-ups and fire are cleared on death and glitch kills (M18).
4. A timer spawned and decremented on one tick reads one less (bonus 539, not 540). Don't hard-code timings when release depends on eating.
5. Round derived speeds to three decimals (M14 drift to 4.000000000000007). Use `===` probes to catch drift.
6. Flags gate state, not just movement. M15: a sleeper on Spark's tile with `freezeDrones` woke and killed Spark. Skip wake and movement; collisions still run.
7. Check `sim.js` before writing logic. M17, M18 and M20 had the rules already; only the announcer, effects or checks were missing.
8. Playing-time timers (power-up 360) must not decrement in `ready`, `paused` or `dying`.
9. A new key shortcut needs both the `handleKey` branch and `keyCodeIsGame` (M19), or the browser layer never forwards it.
10. Overlays and HUD read the same accessor as the sim (`SparkCore.bestDistance()`), not a separate copy of storage.
11. `invulnerable` does NOT stop the endless glitch (M20: Spark went `dying` at tick 495 under invulnerability). For long endless soaks, freeze the glitch or pin it about 10 tiles behind Spark, and check `phase` every tick.

## Pixels and probes
12. Antialiasing breaks exact colours (M16: a 0.12-tile square gave rgb(125,224,160), not `#86efac`). Snap squares to whole device pixels covering the centre (min 3 px).
13. Probe every visible instance. Exclude drone sprites standing on the checked tile. Spark's centre hits an eye facing left: sample after it moves north or use the bounding box.
14. A zero count is a failed probe: put entities inside the view or frustum first (M16 x=2 and x=6 were outside).
15. Spark moves on its own in endless. Trace per-tick values before blaming code (M18 bomb "timeout" was a correct contact blast at tick 11). Hold Spark or keep drones away when the probe needs a timeout.
16. Unfrozen glitch ends long soaks (M18 stopped at tick 316). Freeze it or pin it (see 11), collect page errors, soak about 20,000 ticks with random input and view switches.
17. Record per-tick values in one loop; cross-tick comparisons gave false failures (overload `modeTicksLeft`).
18. Pause checks: `S.tick` keeps counting while paused (`tickOnce`). Measure pause through `glitchY`, Spark position and phase ticks, not raw tick (M20 false failure).
19. localStorage leaks between probes (`view`, `camera`, best distance): clear it first. Step past `ready` (120) before forcing collisions; wait one frame before reading pixels.
20. Probe event counters across boundaries (overflow at 256) and after a new game.
21. Place Spark on the sleeper tile before setting `freezeDrones` (M15).

## Fixing after a verifier failure
22. Change only the code that owns the failing criterion, then rerun the whole cumulative set (M16 attempt 2: one `Edit`, 142/142).
23. Prefer targeted `Edit` over rewriting a shared renderer (M16 attempt 1 rewrite cost turns).

## Touch and tooling
24. Check `#view3d` and d-pad bounds at 390x844 and 1440x900 (M11).
25. Performance has headroom (`render()` ~1.3 ms; `step(3600)` 3D ~9 ms; M20 20,000-tick soak well inside budget). Don't optimise unless a probe fails.
26. Playwright `page.evaluate` takes one argument: pass an object, not several (M20 fatal error).
27. Delete throwaway probe scripts after use; keep them out of the project files.
