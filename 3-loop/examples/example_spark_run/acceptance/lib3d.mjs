// Helpers for the 3D-view acceptance tests (operator-owned).
import { MAZE, W as MW, H as MH, assert, eq, near, Fail } from './lib.mjs';
export { MAZE, MW, MH, assert, eq, near, Fail };

export const PI = Math.PI;
export const wrapA = a => a - 2 * PI * Math.floor((a + PI) / (2 * PI));
export const HEAD = { up: 0, right: PI / 2, down: PI, left: -PI / 2 };
export const KMODE = { chase: 0.12, first: 0.25, top: 0.12 };
export function targets(mode, px, pz, dir) {
  const psi = HEAD[dir];
  if (mode === 'first') return { x: px, y: 0.55, z: pz, yaw: psi, pitch: 0.05, fov: 75 };
  if (mode === 'top') return { x: 13, y: 36, z: 14, yaw: 0, pitch: PI / 2, fov: 45 };
  return { x: px - 3.2 * Math.sin(psi), y: 4.2, z: pz + 3.2 * Math.cos(psi), yaw: psi, pitch: 0.75, fov: 60 };
}
export function glideOnce(cam, T, k) {
  const o = { x: cam.x + (T.x - cam.x) * k, y: cam.y + (T.y - cam.y) * k, z: cam.z + (T.z - cam.z) * k,
    pitch: cam.pitch + (T.pitch - cam.pitch) * k, fov: cam.fov + (T.fov - cam.fov) * k };
  o.yaw = wrapA(cam.yaw + wrapA(T.yaw - cam.yaw) * k);
  return o;
}
export function projectRef(cam, Wd, Hd, p) {
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const f = [sy * cp, -sp, -cy * cp], r = [cy, 0, sy], u = [sy * sp, cp, -cy * sp];
  const d = [p[0] - cam.x, p[1] - cam.y, p[2] - cam.z];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const depth = dot(d, f);
  if (depth < 0.05) return null;
  const F = (Hd / 2) / Math.tan(cam.fov * PI / 360);
  return { x: Wd / 2 + F * dot(d, r) / depth, y: Hd / 2 - F * dot(d, u) / depth, depth, F };
}
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const C = { floor: hex('#06120c'), top: hex('#166534'), ns: hex('#22c55e'), ew: hex('#15803d'), gate: hex('#f59e0b'),
  bit: hex('#86efac'), core: hex('#f0abfc'), spark: hex('#7dd3fc'), hunter: hex('#facc15'), scout: hex('#34d399'),
  pincer: hex('#a78bfa'), drifter: hex('#cbd5e1'), fright: hex('#334155'), white: [255, 255, 255], bonus: hex('#fb923c') };
export const close = (a, b, tol = 3) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const rgbs = a => `rgb(${a.join(',')})`;

export function wrapGame(g) {
  const v = {
    setView: m => g.page.evaluate(m => SparkRun.view3d.setView(m), m),
    getView: () => g.page.evaluate(() => SparkRun.view3d.getView()),
    setCam: m => g.page.evaluate(m => SparkRun.view3d.setCameraMode(m), m),
    getCamMode: () => g.page.evaluate(() => SparkRun.view3d.getCameraMode()),
    cam: () => g.page.evaluate(() => SparkRun.view3d.getCamera()),
    render: () => g.page.evaluate(() => SparkRun.view3d.render()),
    size: () => g.page.evaluate(() => { const c = document.querySelector('#view3d'); return { w: c.width, h: c.height }; }),
    project: (x, y, z) => g.page.evaluate(([x, y, z]) => SparkRun.view3d.project(x, y, z), [x, y, z]),
    pixel: (x, y) => g.page.evaluate(([x, y]) => SparkRun.view3d.pixel(x, y), [Math.round(x), Math.round(y)]),
    draws: () => g.page.evaluate(() => SparkRun.view3d.stats().draws),
    // colour at the projection of a world point
    async at(x, y, z) { const p = await v.project(x, y, z); if (!p) return null; return { p, rgb: await v.pixel(p.x, p.y) }; },
    // small sprites: some pixel of the 3x3 block around the projected centre has the colour
    async expectNear(x, y, z, want, what) {
      const p = await v.project(x, y, z); if (!p) throw new Fail(`${what}: world point (${x}, ${y}, ${z}) did not project`);
      const cx = Math.round(p.x), cy = Math.round(p.y); let last = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { last = await v.pixel(cx + dx, cy + dy); if (close(last, want)) return; }
      throw new Fail(`${what}: no pixel within 1 px of the projected centre (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) is ${rgbs(want)} (centre pixel is ${rgbs(await v.pixel(cx, cy))})`);
    },
    async expectColour(x, y, z, want, what) {
      const r = await v.at(x, y, z);
      if (!r) throw new Fail(`${what}: world point (${x}, ${y}, ${z}) did not project`);
      if (!close(r.rgb, want)) throw new Fail(`${what}: pixel at projected (${r.p.x.toFixed(1)}, ${r.p.y.toFixed(1)}) is ${rgbs(r.rgb)}, expected ${rgbs(want)}`);
    },
  };
  return v;
}

// Spark stopped against a wall at (c, r) facing dir, no danger, camera mode converged, picture drawn.
export async function parked(g, v, { mode = 'top', tile = [1, 1], dir = 'left', opts = {}, flags = {}, settle = 220 } = {}) {
  await v.setView('3d');
  await v.setCam(mode);
  await g.reset({ phase: 'playing', ...opts });
  await g.dbg('setFlags', { invulnerable: true, freezeDrones: true, ...flags });
  await g.dbg('setPlayer', tile[0], tile[1], dir);
  if (settle) await g.step(settle);
  await v.render();
  return g.state();
}
export const tilesOf = ch => { const o = []; MAZE.forEach((row, r) => [...row].forEach((c, i) => { if (c === ch) o.push([i, r]); })); return o; };
export const pick = (arr, n) => { const out = []; const step = Math.max(1, Math.floor(arr.length / n)); for (let i = 0; i < arr.length && out.length < n; i += step) out.push(arr[i]); return out; };

// v1.3 sprite shapes (13.5). Sample points are given in units of s = size · f / depth around the projected centre.
export const SHAPE = {
  squareIn: [[0.78, 0.78, '0.78·s right and below'], [-0.78, 0.78, '0.78·s left and below'], [0.78, -0.78, '0.78·s right and above'], [-0.78, -0.78, '0.78·s left and above']],
  squareOut: [[1.1, 0, '1.1·s right'], [-1.1, 0, '1.1·s left']],
  hexIn: [[0.93, 0, '0.93·s right (the right-hand vertex)'], [-0.93, 0, '0.93·s left (the left-hand vertex)']],
  hexOut: [[0, -0.93, '0.93·s above (beyond the flat top edge at 0.866·s)'], [0, 0.93, '0.93·s below (beyond the flat bottom edge at 0.866·s)']],
  diamondIn: [[0.85, 0, '0.85·s right'], [-0.85, 0, '0.85·s left'], [0, -0.85, '0.85·s above'], [0, 0.85, '0.85·s below']],
  diamondOut: [[0.6, 0.6, '0.6·s right and below'], [-0.6, 0.6, '0.6·s left and below'], [0.6, -0.6, '0.6·s right and above'], [-0.6, -0.6, '0.6·s left and above']],
};
export async function shapeCheck(v, { what, x, y, z, size, col, inside, outside }) {
  const p = await v.project(x, y, z);
  if (!p) throw new Fail(`${what}: world point (${x}, ${y}, ${z}) did not project`);
  const cam = await v.cam(), { h } = await v.size();
  const s = size * ((h / 2) / Math.tan(cam.fov * Math.PI / 360)) / p.depth;
  for (const [ux, uy, where] of inside) {
    const px = await v.pixel(p.x + ux * s, p.y + uy * s);
    if (!close(px, col)) throw new Fail(`${what}: the pixel ${where} of the projected centre (s = size · f / depth = ${s.toFixed(1)} px) must have the sprite's colour ${rgbs(col)}, found ${rgbs(px)}`);
  }
  for (const [ux, uy, where] of outside) {
    const px = await v.pixel(p.x + ux * s, p.y + uy * s);
    if (close(px, col)) throw new Fail(`${what}: the pixel ${where} of the projected centre (s = ${s.toFixed(1)} px) must not have the sprite's colour ${rgbs(col)}: the sprite is not drawn with its 2D shape (a circle, or too large)`);
  }
}
