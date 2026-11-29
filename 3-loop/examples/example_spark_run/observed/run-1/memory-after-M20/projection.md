# 3D projection, camera and scene (M8-M16, spec 10, 13.3-13.5, 14)

Status: M8 7/7 with no edits. M9 replaced `render()` and reused `project()`. M12 made reset snap lazy (116/116). M16 added the endless branch (142/142).

## Facts
- Projection matches 13.3 within 1e-6 px in `chase`, `first`, `top`. `project` returns `null` behind the camera and below depth 0.05.
- Mode set after `reset()` glides (13.4): `v + (T - v) * k`, chase k = 0.12. Endless top targets `(13, 30, pz - 6)`, fov 50.
- Scene colours: wall top `#166534`, floor `#06120c`, sides `#22c55e` (N/S), `#15803d` (E/W). Sides only toward open neighbours; top only above camera height 0.8.
- Nearer sprites win overlaps (AC-9.6). Dying: Spark's disc ~35 px at start, zero by tick 58-60 of 90.

## Self-checks
- Read `getCamera` and `getState` after each step; don't infer camera values from the DOM.
- Count only on-screen points; put probe drones inside the frustum first. Sample floor only on tiles without sprites.
- Replays must match across all three camera modes.
