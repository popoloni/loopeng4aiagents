# Workflow for a SPARK RUN milestone

1. Read the milestone in `SPEC.md` (`grep -n "^#"`, then `### Mx` and its AC-x.y). For M13+ read section 14 and the 14.10 hook list. Never edit the spec.
2. Size the workspace (`ls`, `wc -l js/*.js`). Earlier attempts may have left partial work. Grep names before rewriting. Often the gap is only the UI, key forwarding or announcer (M17-M19); M20 needed no edits at all.
3. Edit the owning file: classic rules in `playingTick`, endless rules in `endlessTick`, counters reset on every exit; HUD, overlays, keys and announcer in `app.js`; 2D in `render.js`; 3D in `view3d.js`. Prefer targeted `Edit`.
4. `node --check` each touched JS file (absolute path).
5. Self-check with a throwaway probe driving `window.SparkRun`; delete it after use. Confirm every hook member exists. Cover each criterion, each new state under each spec 6 flag, and a smoke pass (release, movement, reversal, catch chain, death, game over, title/ready/playing).
6. Shell and UI: real key events, swipe and d-pad, bounding boxes at 390x844 and 1440x900. Real-time smoke from `file://` without `?test=1` (KeyE start, steering, glitch advancing, pause) passed in M20.
7. Soak and performance: 20,000-tick soak, run twice (glitch frozen, and glitch pinned about 10 tiles behind Spark, M20), since `invulnerable` leaves glitch kills active. Also `step(3600)` timing, replays in all camera modes, and identical hashes across fresh runs.
8. After a verifier failure, fix only the failing criterion's code, then rerun the full cumulative set.
9. Report implemented, verified and not verified. The verifier's cumulative run is the real check for earlier milestones; M18, M19 and M20 did not rerun them separately and all passed.

## Cost history
- M13 $0.254 (120/123), then $0.032 (123/123). M15 $0.231 (135/136, frozen sleeper), then $0.009 (136/136).
- M16 $0.144 (141/142, bit pixel), then $0.019 (one `Edit`, 142/142).
- M17 $0.021 (16 turns, 147/147): one `Edit`, rest already present.
- M18 $0.247 (54 turns, 154/154): about 15 `Edit`s in `sim.js`; probe fixes drove most turns.
- M19 $0.030 (23 turns, 160/160 first try): 4 `Edit`s in `sim.js`, 3 in `app.js`, no fix cycle.
- M20 $0.042 (31 turns, 165/165 first try): no project edits; turns went to soak and pause probes (one Playwright argument fix, one pause measurement fix).
- Probe fixes, not game code, drove most extra turns in M13-M16 and M20.

## Next milestones (M21 onward, untested)
- Extend the `endless` object; reset everything on game over, death and new game.
- After changes to `playingTick`, `endlessTick`, `moveEndlessDrones`, `afterChain`, renderers, key handling or reset, rerun the classic smoke pass and the M13-M20 endless checks (chunk letters, `clearDrones`, glitch, best distance, sleeper wake, `freezeDrones` on a sleeper, bit pixels, HUD, chain bands, overflow, loadout, beam, freeze, bomb, stealth, magnet, fire, title and overlays, soak, pause).
