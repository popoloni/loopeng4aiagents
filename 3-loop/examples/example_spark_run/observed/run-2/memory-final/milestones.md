# Milestone status

Verifier counts are cumulative; each milestone adds its AC count.

- M1–M2: 12, 24. M3 drones: 41. M4 overload: 52 (AC-4.5 schedule pause). M5: 64. M6 shell/input/a11y: 80 (see shell_input.md). M7 3D shell: 87 (see view3d.md). M8–M12: 94, 102, 108, 114, 119 (mostly zero edits).
- M13 OVERFLOW endless: 126 after att. 2 (att. 1 missed `clearDrones`). See endless.md.
- M14 glitch: 132, zero edits.
- M15 endless drones: 139 after att. 2 (att. 1 wrong `spawnDrone` signature). New `js/edrones.js`.
- M16 endless views: 146 after att. 1. Renderers, view3d, HUD, wiring in `main.js`.
- M17 chain and overflow: 151 after att. 1. Only overflow, drone clear, event, callback and announcer were added.
- M18 power-ups: 158 after att. 1 (7 ACs). Plumbing existed; effects, events and hooks added. See endless.md.
- M19 OVERFLOW shell (7 ACs, AC-19.x): 165 after att. 2. Att. 1 reached 164/165; the miss was AC-13.7 (classic after endless must match a fresh page). Fixed in `sim.js` only. Title key E, start button, endless game-over text and best distance persistence. See shell_input.md and pitfalls.md.
- M20 endless soak and determinism (5 ACs, AC-20.x): 170 after att. 1, zero edits. Soak invariants over 20,000 ticks, same-seed determinism, step timing and a static grep. Existing code passed. See endless.md.
- M21 onward: read the milestone text in SPEC.md; these notes do not cover it.

Spec v1.3 adds touch controls (§9.1) and 3D sprites (§13). OVERFLOW is spec v1.2 (§14, milestones M13–M20).

Pattern: most milestones pass attempt 1. Failures (M13, M15, M19) were hook-contract mismatches or state leaking between games. Verification-only milestones (M14, M20) passed with no edits. Confirm hook names and argument forms first, then trace state before editing. For any new field, check the classic game still matches a fresh page.
