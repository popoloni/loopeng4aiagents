# 3D view and visuals (M7–M10, M12, M13, M16; js/view3d.js, render.js, main.js)

Spec: §13 (13.3 projection, 13.4 camera, 13.5 scene and sprites), §9.2, AC-7.x to 12.x, plus endless drawing (M16).

Contract (AC-7.1): `SparkRun.view3d` has `getView`, `setView`, `getCameraMode`, `setCameraMode`, `getCamera`, `project`, `render`, `pixel`, `stats`. Initial view `'2d'`, camera `'chase'`, fov 60.

Verified:
- `project(x,y,z)` follows §13.3 in chase, first and top; points behind the camera return `null`.
- `reset()` snaps the camera to each mode's target (chase: x 16.2, y 4.2, z 22, yaw −π/2, pitch 0.75). Glide k: chase 0.12, first 0.25. Yaw uses the shortest arc. Reduced motion reaches target in one tick.
- Colours: wall tops `#166534`; corridor `#06120c`; facing walls `#22c55e` (N/S) and `#15803d` (E/W).
- `render()` ~0.7 ms at 1000×1075 (M12). 3D on vs off gives identical sim state over 900 ticks.

Dynamic visuals (M10): bonus `#fb923c`; dying Spark scale `max(0, 1 − (tick − t0)/60)`; levelComplete wall strokes `#ffffff` when `floor((tick − t0)/15)` is odd. Check each effect in both `render.js` and `view3d.js`.

Pitfalls:
- `getBoundingClientRect()` reads 0 on a hidden canvas (M7). Read size from style.
- Chase camera with Spark moving west hides north points (M10). Use `top` for whole-maze checks.
- Count fixed-colour pixels (Spark `#7dd3fc`, bit `#86efac`) and assert the expected count (M10).
