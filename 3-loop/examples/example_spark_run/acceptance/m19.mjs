import { assert, eq, near, endlessPlaying, isVisible } from './lib256.mjs';
import { PHONE, ui, shown as uiShown, control, inViewport, press } from './lib.mjs';

const overlay = g => g.page.evaluate(() => { const o = document.querySelector('#overlay'); if (!o) return { visible: false, text: '' }; const cs = getComputedStyle(o), r = o.getBoundingClientRect(); return { visible: !o.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0, text: (o.innerText || o.textContent || '').toUpperCase().replace(/\s+/g, ' ') }; });
const ann = g => g.page.evaluate(() => (document.querySelector('#announcer')?.textContent || '').toLowerCase());
async function endGame(g, y) {
  await endlessPlaying(g, { seed: 2 }, { invulnerable: true, freezeGlitch: true });
  await g.dbg('setPlayer', 13, y, 'up'); await g.dbg('clearDrones'); let s = await g.step(1);
  await g.dbg('kill'); s = await g.step(95); return s;
}

export default [
  { id: 'AC-19.1', cls: 'input', title: 'OVERFLOW on the title screen', async run(t) {
    const g = await t.open();
    await g.reset({ phase: 'title' }); let o = await overlay(g);
    assert(o.visible && o.text.includes('OVERFLOW'), `title overlay must mention OVERFLOW: ${JSON.stringify(o.text)}`);
    await g.page.keyboard.press('KeyE'); let s = await g.state();
    eq([s.gameMode, s.phase], ['endless', 'ready'], 'keyboard E on the title');
    await g.reset({ phase: 'title' }); await g.key('KeyE'); s = await g.state(); eq([s.gameMode, s.phase], ['endless', 'ready'], 'SparkRun.key("KeyE") on the title');
    await g.reset({ phase: 'title' }); await g.page.keyboard.press('Enter'); s = await g.state(); eq([s.gameMode, s.phase], ['classic', 'ready'], 'Enter still starts the classic game');
  } },
  { id: 'AC-19.2', cls: 'dom', title: 'endless game-over overlay', async run(t) {
    const g = await t.open();
    const s = await endGame(g, -20);
    eq([s.phase, s.endless.distance], ['gameOver', 18], 'game over after reaching distance 18');
    const o = await overlay(g);
    for (const want of ['GAME OVER', 'DISTANCE 18', `SCORE ${s.score}`]) assert(o.visible && o.text.includes(want), `game-over overlay must show ${want}: ${JSON.stringify(o.text)}`);
    await g.page.keyboard.press('Enter'); eq((await g.state()).phase, 'title', 'Enter returns to the title');
  } },
  { id: 'AC-19.3', cls: 'persistence', title: 'best distance', async run(t) {
    const g = await t.open();
    const s = await endGame(g, -20);
    eq(await g.page.evaluate(() => localStorage.getItem('sparkrun.bestDistance')), String(s.endless.bestDistance), 'stored best distance');
    eq(s.endless.bestDistance, 18, 'bestDistance');
    await g.reload(); await g.reset({ phase: 'title' });
    let o = await overlay(g); assert(o.text.includes('BEST DISTANCE 18'), `title must show BEST DISTANCE 18: ${JSON.stringify(o.text)}`);
    eq((await g.reset({ mode: 'endless' })).endless.bestDistance, 18, 'bestDistance restored after a reload');
    const h = await t.open({ init: "try{localStorage.setItem('sparkrun.bestDistance','lots')}catch(e){}" });
    eq((await h.reset({ mode: 'endless' })).endless.bestDistance, 0, 'a non-numeric stored value is ignored');
    await h.reset({ phase: 'title' }); o = await overlay(h); assert(!o.text.includes('BEST DISTANCE'), 'no BEST DISTANCE line without a best');
  } },
  { id: 'AC-19.4', cls: 'a11y', title: 'distance announcement', async run(t) {
    const g = await t.open();
    await endGame(g, -33);
    assert((await ann(g)).includes('distance 31'), `#announcer should say "Distance 31", says ${JSON.stringify(await ann(g))}`);
  } },
  { id: 'AC-19.5', cls: 'dom', title: 'real-time endless play', async run(t) {
    const g = await t.open({ test: false });
    await g.page.keyboard.press('KeyE');
    const t0 = Date.now(); while ((await g.state()).phase !== 'playing' && Date.now() - t0 < 3500) await g.page.waitForTimeout(100);
    let s = await g.state(); eq([s.gameMode, s.phase], ['endless', 'playing'], 'endless game running');
    await g.page.waitForTimeout(700); s = await g.state();
    assert(s.player.y < -2.5, `Spark should have moved north (y ${s.player.y})`); assert(s.endless.glitchY < 6, `the glitch should advance (glitchY ${s.endless.glitchY})`);
    await g.page.keyboard.press('KeyV'); const d0 = await g.page.evaluate(() => SparkRun.view3d.stats().draws);
    await g.page.keyboard.press('ArrowLeft'); await g.page.waitForTimeout(600);
    assert((await g.page.evaluate(() => SparkRun.view3d.stats().draws)) > d0, 'the 3D view keeps drawing the endless game');
    s = await g.state(); assert(s.endless.playTicks > 60, 'the endless game keeps running in 3D');
  } },
  { id: 'AC-19.6', cls: 'input', title: 'pause and touch in the endless game', async run(t) {
    const g = await t.open({ context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
    await endlessPlaying(g, { seed: 2 }, { invulnerable: true }, false); let s = await g.step(30);
    await g.key('KeyP'); const a = await g.state(); s = await g.step(60);
    eq(s.phase, 'paused', 'paused'); eq(s.tick, a.tick + 60, 'tick counts while paused');
    eq([s.endless.glitchY, s.player.y, s.drones.map(d => [d.x, d.y])], [a.endless.glitchY, a.player.y, a.drones.map(d => [d.x, d.y])], 'nothing moves while paused');
    await g.key('KeyP'); await g.dbg('clearDrones'); await g.input(null);
    const shown = await isVisible(g, '#dpad'); assert(shown, 'the d-pad is visible on a touch device');
    await g.page.click('#dpad [data-dir="right"]'); eq((await g.state()).player.nextDir, 'right', 'd-pad in the endless game');
    await g.input(null);
    const box = await g.page.evaluate(() => { const r = document.querySelector('#game').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await g.page.mouse.move(box.x, box.y); await g.page.mouse.down(); await g.page.mouse.move(box.x - 60, box.y + 4, { steps: 4 }); await g.page.mouse.up();
    eq((await g.state()).player.nextDir, 'left', 'swipe in the endless game');
  } },
  { id: 'AC-19.7', cls: 'input', title: 'on-screen OVERFLOW button', async run(t) {
    const g = await t.open();
    await g.reset({ phase: 'title' }); await g.page.waitForTimeout(150);
    const b = await control(g, '#start-endless', { phase: 'title', name: /OVERFLOW/i });
    assert(b.inOverlay, '#start-endless must be inside #overlay');
    await press(g, '#start-endless');
    let s = await g.state(); eq([s.gameMode, s.phase], ['endless', 'ready'], '[gameMode, phase] after clicking #start-endless on the title');
    await g.page.waitForTimeout(150);
    assert(!(await uiShown(g, '#start-endless')), '#start-endless must be hidden in phase ready');
    s = await endGame(g, -20); eq(s.phase, 'gameOver', 'phase after the endless game ends'); await g.page.waitForTimeout(150);
    await control(g, '#continue', { phase: 'gameOver (endless game)' });
    await press(g, '#continue'); eq((await g.state()).phase, 'title', 'phase after clicking #continue at the end of an endless game');
    const p = await t.open({ context: PHONE });
    await p.reset({ phase: 'title' }); await p.page.waitForTimeout(200);
    inViewport(await control(p, '#start-endless', { phase: 'title', name: /OVERFLOW/i }), '#start-endless');
    inViewport(await control(p, '#start-classic', { phase: 'title', name: /Play/i }), '#start-classic');
    await press(p, '#start-endless', 'tap');
    s = await p.state(); eq([s.gameMode, s.phase], ['endless', 'ready'], '[gameMode, phase] after tapping #start-endless on a phone');
  } },
];
