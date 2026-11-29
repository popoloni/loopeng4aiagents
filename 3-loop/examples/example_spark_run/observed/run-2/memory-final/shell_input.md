# Shell, input, announcer and focus (M6, M11–M13, M17–M19; main.js, sim.js, index.html)

Already present (do not rewrite):
- Title overlay opens outside test mode. Enter/Space in `title` starts a classic game (score 0, lives 3, level 1) → `ready`.
- M19: `KeyE` in `title` starts an OVERFLOW (endless) game: seed 1, default loadout, phase `ready`. Button `<button id="start-endless">` sits in `#overlay` next to `#start-classic`.
- Arrows and WASD reach the sim via `api.input(dir)` (sets `nextDir`); `null` clears it.
- Pause: `tickOne` skips `tickPlaying` while paused. Pause label and mute `aria-pressed` are set in `main.js`.
- Sound: the sim calls `sfx(name)`; the page only plays. Clear `audio.lastSfx` in `reset` (M13).
- Announcements: sim fires `api.onSfx`, `api.onPhase`, `api.onOverflow`, `api.onPowerup`; `main.js` sets `#announcer`. Follow this pattern for new announcements.
- `KeyV`/`KeyC` in `main.js` with announcements. Swipe on `#view3d` and `#game`. D-pad sets `nextDir`.

M19 title and game-over text (main.js):
- Title: `OVERFLOW: press E`, plus `BEST DISTANCE n` when n > 0.
- Endless game over: `GAME OVER`, `DISTANCE n`, `SCORE n`; announcer says `Distance n`.
- Distance = `max(0, -2 - round(player.y))`, kept as a running max in `updateDistance` (sim.js). Best = max(stored, run).

Fixes made in M6 (each caught by a check):
1. Spark reversal into a wall (`sim.js`; found by the fuzz wall invariant).
2. Announcer said `Level 1` on a new game (`main.js`). New game needs `Ready`.
3. Space on a focused button fired both sim input and click. Fix: Enter and Space on a focused button go to that button's click.

Checklist:
- After any keydown change, test Enter and Space on a button and on the canvas.
- Any new title key or button must also be checked for the classic path: Enter must still start seed 1 classic (see pitfalls.md, state leaks).
- Real-time Playwright pass from `file://` (no `test=1`): Enter start, arrows, HUD vs `getState()`, no page errors.
- `#view3d` and the title overlay (with the extra OVERFLOW line and button) must fit at 390×844 and 1440×900 with no horizontal scroll (M11, M19).
- Grep `main.js` and `index.html` before adding any key, control or announcer text.
