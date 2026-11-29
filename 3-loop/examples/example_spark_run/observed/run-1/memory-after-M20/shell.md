# Browser shell, input, 3D view (M6-M20; spec 4, 6, 7.1, 9, 10, 13, 14, 19, 20)

## Where things live
- `js/app.js`: HUD (`els.hudChain`, `els.hudDistance`), `updateHud` ~86, announcer, sounds, real-time loop, title and game-over overlays, `core.hooks.onPhase` ~40, `onStep` ~99, keys ~167-177 (`keydown` listener ~217 with `keyCodeIsGame`), d-pad and swipe ~183.
- `css/style.css`: `:root` variables (`--wall`, `--bit`, `--core`, `--spark`, `--frightened`, `--white`, `--bg`). Reuse them.
- `index.html`: `#game`, `#score`, `#high-score`, `#view3d`, `#view-toggle`, `#camera-cycle`, `#pause`, d-pad, endless HUD stats. Spec 9.1 has the selector table.
- Storage keys: `sparkrun.highScore`, `sparkrun.muted`, `sparkrun.view`, `sparkrun.camera`, `sparkrun.bestDistance`.

## Contracts
- Phases (7.1): `title` (Enter or Space) -> `ready` (120 ticks) -> `playing`. Dying 90 ticks. Pause (P or Esc) freezes everything, including the mode timer and the endless glitch.
- `KeyE` starts endless from title (M19). Game-over `Enter` returns to title.
- Arrows and WASD set `nextDir` via real key events. `KeyV`/`KeyC` never reach sim input.
- 3D starts 2D with `#view3d` hidden; 3D hides `#game`; camera starts `chase`; settings survive reload.
- Announcer: `3D view`, `2D view`, `Camera first person`, `Camera top`, `Camera chase`, `Overflow` (M17), and each `powerup` capitalised, e.g. `Freeze` (M18). Edge-triggered: compare with the last seen count so each event announces once. Classic `ready` says `Level 1. Ready`.
- Touch: swipe on `#view3d` and d-pad `down` both set `nextDir`.

## Verification
- Drive the real page via `index.html?test=1`; collect page errors and `console.error`. A real-time check from `file://` without the flag also worked (M20).
- Canvas backing store = CSS size x devicePixelRatio (DPR 2 too). Keep wall-clock reads and rAF out of sim state.

## Shell approvals
- Refused or asked for approval: `cd ... && rm ...`, `sed -i`, `sed ... | grep -v ... | head`, `grep ... | awk -F: ...`, heredocs with quotes and braces, `sed -n '/14.1/,$p' && grep ...` (M16).
- A multi-part Bash line ending in `; echo "exit $?"` needed approval and was blocked; run the grep alone (M20).
- A `Write` to a new directory beside the workspace was denied (M16). Keep scratch files out of the project tree; the session scratchpad worked for `Write` and `node` runs (M20).
- Worked: `node --check /abs/path.js`, `node -e "..."`, `grep -n ... | head`, `ls -la && wc -l ...`, `sed -n A,Bp file`, `sed -n A,Bp a && sed -n C,Dp b` (M19), `timeout 180 node probe.js 2>&1 | head -80` (M19), `timeout 900 node probe.js 2>&1 | head -c 6000` (M20), `rm` of scratch files.
- `grep` with no match exits 1 and breaks an `&&` chain (M17). Use `grep ... ; true`.
- The cwd resets between calls: use absolute paths. SPEC.md is about 73 KB: `grep -n "^#"`, then `sed -n` or `Read` with `offset`/`limit`.
