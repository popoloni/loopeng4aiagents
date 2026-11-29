# Workflow that worked

Results (turns, time, score, cost): M1 18t 12/12; M2 16t 24/24; M3 19t 41/41; M4 29t 52/52; M5 22t 64/64; M6 34t 80/80; M7 43t 247 s 87/87; M8 22t 94; M9 25t 102; M10 36t 108; M11 18t 114; M12 18t 119; M13 att. 1 59t 123/126 (hook missing), att. 2 27t 126; M14 22t 132 (no edits); M15 att. 1 60t 133/139 ($0.434), att. 2 33t 139 ($0.047); M16 att. 1 40t 266 s 146 ($0.154); M17 att. 1 32t 124 s 151 ($0.036); M18 att. 1 39t 223 s 158/158 ($0.114); M19 att. 1 37t 152 s 164/165 (AC-13.7 state leak, $0.040), att. 2 38t 150 s 165/165 ($0.041); M20 att. 1 29t 309 s 170/170 (no edits, $0.026).

Attempts share one workspace. Read current files first; the feature is often partly built (M13, M15, M17, M18, M19, M20).

Steps (M16–M20 passed or nearly passed with these):
1. Read SPEC.md in chunks. Grep AC ids and terms (`power`, `loadout`, `chain`, `overflow`, `drone`, `debug`, `SparkRun`, `seed`, `bestDistance`). The milestone text is the contract.
2. For each hook the ACs name, read its signature before coding.
3. Read `sim.js`, `main.js`, renderers and the milestone's module. If the ACs already pass, verify rather than rewrite. For partial work, fix the narrow mismatch.
4. Code order: pure rule module (`edrones.js`), `sim.js` core, renderers, `main.js` and hook, then index.html and CSS.
5. Checks go in the session scratchpad and are deleted before finishing:
   - Node VM harness for `maze.js` + `sim.js` (junctions, timing, determinism, fuzz).
   - Playwright on `index.html?test=1` over `file://` for hooks and page errors; one real-time pass without `test=1`.
   - Classic regression after any shell, renderer or state change, with invulnerable Spark. Include a classic run after an endless run in one page, compared with a fresh context (M19).
   - One PASS/FAIL line per AC; grep `FAIL|TOTAL` after each edit.
   - Read the `events` log for the event under test, then the state.
   - Soak runs: report playing-tick counts, not just tick counts (M20).
6. Grep `js/` for `https?://` and `Math.random` before finishing.
7. Before finishing, re-run the earlier milestones' checks too. M19 att. 1 said it had none to re-run and then failed a cumulative AC; keep a small regression script that covers earlier AC groups.

Tooling:
- One simple command per call, absolute paths. In M18 a compound `cd && sed && node` command was refused for approval; use the Edit tool to change scratch scripts and run each script alone.
- A `cd` outside the working directory is blocked (M19). Run scripts by absolute path from the workspace.
- Playwright resolves as the bare `playwright` module; an absolute `node_modules` path failed (M19).
- Run cheap static checks first (`node --check`, greps). Budget is tight in some runs.
