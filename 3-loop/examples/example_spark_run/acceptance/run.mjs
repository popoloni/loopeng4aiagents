// Hidden acceptance runner. Usage:
//   node acceptance/run.mjs --game <dir> [--milestones M1,M2] [--ids AC-1.1,AC-2.3] [--out results.json]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // resolves via NODE_PATH (global install)
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { makeHarness, Fail } from './lib.mjs';
import m1 from './m1.mjs'; import m2 from './m2.mjs'; import m3 from './m3.mjs';
import m4 from './m4.mjs'; import m5 from './m5.mjs'; import m6 from './m6.mjs';
import m7 from './m7.mjs'; import m8 from './m8.mjs'; import m9 from './m9.mjs';
import m10 from './m10.mjs'; import m11 from './m11.mjs'; import m12 from './m12.mjs';
import m13 from './m13.mjs'; import m14 from './m14.mjs'; import m15 from './m15.mjs'; import m16 from './m16.mjs';
import m17 from './m17.mjs'; import m18 from './m18.mjs'; import m19 from './m19.mjs'; import m20 from './m20.mjs';
import m21 from './m21.mjs';

export const SUITE = { M1: m1, M2: m2, M3: m3, M4: m4, M5: m5, M6: m6, M7: m7, M8: m8, M9: m9, M10: m10, M11: m11, M12: m12, M13: m13, M14: m14, M15: m15, M16: m16, M17: m17, M18: m18, M19: m19, M20: m20, M21: m21 };
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const gameDir = path.resolve(arg('--game', '.'));
const ms = arg('--milestones', Object.keys(SUITE).join(',')).split(',').filter(Boolean);
const ids = arg('--ids', '') ? arg('--ids').split(',') : null;
const out = arg('--out', null);
const TIMEOUT = 60000; // per test, unless the test sets its own `timeout` (ms)

const tests = ms.flatMap(m => SUITE[m].map(t => ({ ...t, milestone: m }))).filter(t => !ids || ids.includes(t.id));
const browser = await chromium.launch();
const harness = makeHarness(browser, gameDir);
const results = [];
for (const test of tests) {
  const opened = [];
  const t = { gameDir, open: async o => { const g = await harness.open(o); opened.push(g); return g; } };
  const t0 = Date.now();
  let pass = true, message = '';
  try {
    let timer;
    const limit = test.timeout || TIMEOUT;
    await Promise.race([test.run(t), new Promise((_, rej) => { timer = setTimeout(() => rej(new Fail(`timed out after ${limit / 1000} s`)), limit); })]).finally(() => clearTimeout(timer));
    const errs = opened.flatMap(g => g.errors);
    if (errs.length) { pass = false; message = 'page errors: ' + errs.slice(0, 3).join(' | '); }
  } catch (e) {
    pass = false;
    message = e instanceof Fail ? e.message : `test crashed: ${String(e && e.message || e).split('\n')[0].slice(0, 400)}`;
    const errs = opened.flatMap(g => g.errors);
    if (errs.length) message += ' (page errors: ' + errs.slice(0, 2).join(' | ') + ')';
  }
  for (const g of opened) await g.ctx.close().catch(() => {});
  results.push({ id: test.id, milestone: test.milestone, cls: test.cls, title: test.title, pass, message: message.slice(0, 600), ms: Date.now() - t0 });
  process.stderr.write(`${pass ? 'PASS' : 'FAIL'} ${test.id} ${test.title}${pass ? '' : ' — ' + message.slice(0, 160)}\n`);
}
await browser.close();
const summary = { total: results.length, passed: results.filter(r => r.pass).length };
summary.failed = summary.total - summary.passed;
const report = { gameDir, milestones: ms, summary, results };
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
else console.log(JSON.stringify(report, null, 2));
process.stderr.write(`${summary.passed}/${summary.total} passed\n`);
process.exit(0);
