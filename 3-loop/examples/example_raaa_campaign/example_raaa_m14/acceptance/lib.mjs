// Shared helpers for the hidden acceptance suite (operator-owned; executors never see this code).
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const MAZE = readFileSync(path.join(here, '..', 'spec', 'maze.txt'), 'utf8').replace(/\n$/, '').split('\n');
export const W = 27, H = 29;
export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
export const NAMES = ['hunter', 'scout', 'pincer', 'drifter'];
export const tileAt = (c, r) => (r < 0 || r >= H) ? '#' : MAZE[r][((c % W) + W) % W];
export const inTunnel = (c, r) => r === 13 && (c <= 4 || c >= 22);
export const PARK = [9, 10, 'up']; // bit-free ring tile; moving up is blocked

export class Fail extends Error {}
export function assert(cond, msg) { if (!cond) throw new Fail(msg); }
export function eq(actual, expected, msg) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Fail(`${msg}: expected ${e}, got ${a}`);
}
export function near(actual, expected, tol, msg) {
  if (typeof actual !== 'number' || Math.abs(actual - expected) > tol) throw new Fail(`${msg}: expected ${expected} ±${tol}, got ${actual}`);
}
export const drone = (s, name) => s.drones.find(d => d.name === name);

export function makeHarness(browser, gameDir) {
  const url = (test, query = '') => pathToFileURL(path.join(gameDir, 'index.html')).href + (test ? `?test=1${query}` : (query ? `?${query.slice(1)}` : ''));
  return {
    async open({ test = true, context = {}, init = null, query = '' } = {}) {
      const ctx = await browser.newContext(context);
      if (init) await ctx.addInitScript(init);
      const page = await ctx.newPage();
      const errors = [], requests = [];
      page.on('pageerror', e => errors.push('pageerror: ' + String(e.message || e).slice(0, 300)));
      page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text().slice(0, 300)); });
      page.on('request', r => requests.push(r.url()));
      await page.goto(url(test, query));
      try {
        await page.waitForFunction(() => window.SparkRun && typeof window.SparkRun.getState === 'function', null, { timeout: 5000 });
      } catch { throw new Fail('window.SparkRun.getState is not available within 5 s of loading index.html'); }
      const call = (expr, arg) => page.evaluate(([e, a]) => {
        const f = new Function('S', 'a', 'return (' + e + ')');
        return f(window.SparkRun, a);
      }, [expr, arg]);
      const g = {
        page, ctx, errors, requests,
        reset: (o = {}) => call('S.reset(a)', o),
        step: (n = 1) => call('S.step(a)', n),
        state: () => call('S.getState()'),
        input: d => call('S.input(a)', d),
        key: c => call('S.key(a)', c),
        dbg: (fn, ...args) => call(`S.debug.${fn}(...a)`, args),
        // run a loop inside the page: body is a function source (S, i, out) => void
        loop: (n, body, setup = '') => page.evaluate(([n, body, setup]) => {
          const S = window.SparkRun; const out = [];
          if (setup) (new Function('S', setup))(S);
          const f = new Function('S', 'i', 'out', body);
          for (let i = 0; i < n; i++) f(S, i, out);
          return out;
        }, [n, body, setup]),
        reload: async () => {
          await page.reload();
          await page.waitForFunction(() => window.SparkRun && typeof window.SparkRun.getState === 'function', null, { timeout: 5000 });
        },
        // Spark parked on a bit-free tile, drones harmless
        async playing(opts = {}, flags = { invulnerable: true }) {
          await g.reset({ phase: 'playing', ...opts });
          await g.dbg('setFlags', flags);
          return g.state();
        },
        async park() { await g.dbg('setPlayer', ...PARK); },
      };
      return g;
    },
    url,
  };
}
