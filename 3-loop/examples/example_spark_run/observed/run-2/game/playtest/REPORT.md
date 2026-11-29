# SPARK RUN playtest report

Produced by `node playtest/play.js` (default output folder `playtest/`). The last run took about 24 seconds per session and wrote `playtest/report.json` and twelve screenshots in `playtest/shots/`. Both sessions finished with an empty `errors` list.

## Desktop

The desktop session (1440×900, keyboard only) played the classic game for 8 seconds, scoring 740 points, and saw it in both the 2D and 3D views. Pause and resume worked, and the OVERFLOW game covered a distance of 3 before the glitch ended it and the title came back. In `desktop-classic-2d.png` Spark and the green maze walls are plainly visible, with 536 Spark-coloured pixels and 22,370 wall-coloured pixels. In `desktop-classic-3d.png` the wall tops fill about 29% of the frame, so the chase-camera view is clearly drawn. `desktop-overflow-2d.png` and `desktop-overflow-3d.png` show the OVERFLOW game in both views, and `desktop-gameover.png` shows the game-over panel with distance and score after the glitch took Spark. Web Audio started 74 sounds in this session.

## Phone

The phone session (390×844, taps only) also scored, reaching 960 points in the classic game, and saw the classic game in 2D and 3D. Every action in this session was a tap on the on-screen buttons or the D-pad, and the keyboard was never used. `phone-title.png` shows the title with the Play and OVERFLOW buttons inside the narrow screen. `phone-classic-2d.png` and `phone-overflow-2d.png` show the maze with the D-pad below it, and `phone-classic-3d.png` shows the 3D view with Spark and the wall tops drawn. The phone OVERFLOW game also reached distance 3 and the glitch game over, and Web Audio started 78 sounds.

## Problems found

The phone 3D view is short, about 350 pixels high in `phone-classic-3d.png`, because the canvas shares the screen with the header and the D-pad, so the wall tops are small. This is a layout trade-off and was not changed, because the view still shows Spark, the walls and the drones clearly. In `desktop-overflow-2d.png` the top row of the maze sits directly under the HUD bar, which hides part of the visible world; this is the normal scroll position of the endless view, and changing it would alter the 2D presentation of section 14, so it was left as it is. The OVERFLOW games in this run were short, with distance 3 in both sessions, because the bot stopped steering when the glitch started; a longer run would show more of the endless world.

## Fixes

No change to the game was needed in this milestone, because every acceptance check of the playtest passed without code edits. The playtest script was rewritten to follow SPEC section 15: it now writes `report.json` as `{ sessions: [desktop, phone] }`, names its screenshots `<device>-<moment>.png` in `shots/`, plays the six moments of 15.2 in the order of 15.1, and keeps its moves to keys on the desktop and taps on the phone. The report records the phases seen, the sound counts, the pixel colour counts and the state at each screenshot, so the figures quoted above come from the run itself and not from hand-written values.
