import { assert, eq, near, wrapGame } from './lib3d.mjs';

const INIT3D = "try{localStorage.setItem('sparkrun.view','3d')}catch(e){}";
const overlay = g => g.page.evaluate(() => {
  const o = document.querySelector('#overlay'); if (!o) return { visible: false, text: '' };
  const cs = getComputedStyle(o), r = o.getBoundingClientRect();
  return { visible: !o.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0 && r.width > 0 && r.height > 0, text: (o.innerText || o.textContent || '').toUpperCase() };
});
const announcer = g => g.page.evaluate(() => (document.querySelector('#announcer')?.textContent || '').toLowerCase());

export default [
  { id: 'AC-11.1', cls: 'dom', title: 'real-time play in 3D view', async run(t) {
    const g = await t.open({ test: false, init: INIT3D });
    eq(await g.page.evaluate(() => SparkRun.view3d.getView()), '3d', 'view restored from localStorage');
    await g.page.keyboard.press('Enter');
    const t0 = Date.now(); while ((await g.state()).phase !== 'playing' && Date.now() - t0 < 3500) await g.page.waitForTimeout(100);
    eq((await g.state()).phase, 'playing', 'phase after Enter');
    const a = await g.state(); await g.page.keyboard.press('ArrowDown'); await g.page.waitForTimeout(900); const b = await g.state();
    assert(Math.hypot(a.player.x - b.player.x, a.player.y - b.player.y) > 0.5, 'Spark should move in real time');
    const d0 = await g.page.evaluate(() => SparkRun.view3d.stats().draws); await g.page.waitForTimeout(300);
    assert((await g.page.evaluate(() => SparkRun.view3d.stats().draws)) > d0, 'the 3D scene must keep being drawn');
    const px = await g.page.evaluate(() => { const c = document.querySelector('#view3d'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) if (d[i] > 12 || d[i + 1] > 30) n++; return n / (d.length / 40); });
    assert(px > 0.2, `the 3D canvas should show a scene, only ${(px * 100).toFixed(1)}% of sampled pixels are non-background`);
    await g.page.keyboard.press('KeyP'); await g.page.waitForTimeout(100); const c = await g.state();
    eq(await g.page.evaluate(() => document.querySelector('#score').textContent.trim()), String(c.score), '#score after play (paused)');
  } },
  { id: 'AC-11.2', cls: 'input', title: 'swipe and d-pad in 3D view', async run(t) {
    const g = await t.open({ init: INIT3D, context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
    await g.playing({}, { invulnerable: true, freezeDrones: true }); await g.dbg('setPlayer', 1, 1, 'up'); await g.input(null);
    const box = await g.page.evaluate(() => { const r = document.querySelector('#view3d').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    for (const [dx, dy, want] of [[60, 0, 'right'], [0, 60, 'down'], [-60, 5, 'left']]) {
      await g.input(null); await g.page.mouse.move(box.x, box.y); await g.page.mouse.down(); await g.page.mouse.move(box.x + dx, box.y + dy, { steps: 4 }); await g.page.mouse.up();
      eq((await g.state()).player.nextDir, want, `swipe (${dx}, ${dy}) on #view3d`);
    }
    await g.input(null);
    const shown = await g.page.evaluate(() => { const e = document.querySelector('#dpad'); return getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0; });
    assert(shown, 'the d-pad must be visible on a touch device in 3D view');
    await g.page.click('#dpad [data-dir="right"]'); eq((await g.state()).player.nextDir, 'right', 'd-pad button');
  } },
  { id: 'AC-11.3', cls: 'a11y', title: 'announcements and label', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); assert((await announcer(g)).includes('3d view'), `after switching to 3D, #announcer says ${JSON.stringify(await announcer(g))}`);
    await v.setView('2d'); assert((await announcer(g)).includes('2d view'), `after switching to 2D, #announcer says ${JSON.stringify(await announcer(g))}`);
    for (const [pressed, want] of [['KeyC', 'camera first person'], ['KeyC', 'camera top'], ['KeyC', 'camera chase']]) {
      await g.page.keyboard.press(pressed); assert((await announcer(g)).includes(want), `after ${pressed}, #announcer should say "${want}", says ${JSON.stringify(await announcer(g))}`);
    }
    await v.setCam('first'); assert((await announcer(g)).includes('camera first person'), 'setCameraMode announces too');
    await v.setView('3d'); await g.reset({ phase: 'playing' }); await g.key('KeyP'); await g.key('KeyP');
    const label = await g.page.evaluate(() => document.querySelector('#view3d').getAttribute('aria-label'));
    assert(/^SPARK RUN 3D view/.test(label || ''), `#view3d aria-label must be kept, got ${JSON.stringify(label)}`);
  } },
  { id: 'AC-11.4', cls: 'dom', title: 'layout in 3D view', async run(t) {
    for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      const g = await t.open({ init: INIT3D, context: { viewport: vp } }); await g.page.waitForTimeout(200);
      const r = await g.page.evaluate(() => { const b = document.querySelector('#view3d').getBoundingClientRect(), d = document.documentElement; return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, vw: innerWidth, vh: innerHeight, sw: d.scrollWidth, cw: d.clientWidth }; });
      assert(r.w > 50 && r.l >= -0.5 && r.t >= -0.5 && r.r <= r.vw + 0.5 && r.b <= r.vh + 0.5, `#view3d must lie inside the ${vp.width}×${vp.height} viewport: ${JSON.stringify(r)}`);
      assert(r.sw <= r.cw, `no horizontal scroll at ${vp.width}×${vp.height}: scrollWidth ${r.sw} > clientWidth ${r.cw}`);
    }
  } },
  { id: 'AC-11.5', cls: 'dom', title: 'overlays in 3D view', async run(t) {
    const g = await t.open({ init: INIT3D });
    await g.reset({ phase: 'title' }); let o = await overlay(g); assert(o.visible && o.text.includes('SPARK RUN') && o.text.includes('ENTER'), 'title overlay in 3D view');
    await g.reset({ seed: 2 }); o = await overlay(g); assert(o.visible && o.text.includes('READY'), 'READY overlay in 3D view');
    await g.step(121); o = await overlay(g); assert(!o.visible, 'overlay hidden while playing in 3D view');
    await g.key('KeyP'); o = await overlay(g); assert(o.visible && o.text.includes('PAUSED'), 'PAUSED overlay in 3D view');
    await g.key('KeyP'); o = await overlay(g); assert(!o.visible, 'overlay hidden after resuming');
    await g.reset({ phase: 'playing', lives: 1 }); await g.dbg('kill'); await g.step(95); o = await overlay(g); assert(o.visible && o.text.includes('GAME OVER'), 'GAME OVER overlay in 3D view');
  } },
  { id: 'AC-11.6', cls: 'quality', title: '3D view does not change the game', async run(t) {
    const g = await t.open();
    const run = (view, cam) => g.page.evaluate(([view, cam]) => {
      const S = SparkRun, V = S.view3d; V.setView(view); V.setCameraMode(cam); const out = [];
      for (const seed of [1, 2, 3]) {
        S.reset({ seed, phase: 'playing' }); S.debug.setFlags({ invulnerable: seed === 2 });
        for (let i = 0; i < 600; i++) { if (i % 25 === 0) S.input(['up', 'left', 'down', 'right'][((i / 25) + seed) % 4]); S.step(1); }
        out.push(JSON.stringify(S.getState()));
      }
      return out;
    }, [view, cam]);
    const base = await run('2d', 'chase');
    for (const [view, cam] of [['2d', 'first'], ['3d', 'chase'], ['3d', 'first'], ['3d', 'top']]) {
      const r = await run(view, cam);
      for (let i = 0; i < 3; i++) assert(r[i] === base[i], `seed ${i + 1}: game state after 600 ticks differs between 2D/chase and ${view}/${cam}`);
    }
  } },
];
