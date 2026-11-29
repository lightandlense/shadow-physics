# Shadow Physics

Push the floating ball into the green ring with your real shadow.

## Play at a desk (no camera)
1. Double-click `index.html` (Chrome).
2. Mouse mode is on until a camera is calibrated: move the mouse and its dark blob shoves the ball. M toggles it.

## Play on the wall
1. Put the webcam on top of the projector (or high near the wall), aimed at the projection. Darken the room.
2. Double-click `index.html` on the projector screen, press F for fullscreen.
3. Press D, allow the camera, pick it in the list, and set "Camera placement".
4. Press F first (fullscreen), then A. The wall flashes white, black, then each game colour, and finds the corners (green outline in the preview).
   If the outline is wrong, press C and click the 4 corners in the preview: top-left, top-right, bottom-right, bottom-left.
5. Wave a hand: red dots in the preview should follow it. Adjust the sliders if needed, then press D to play.
Calibration is saved; next time just open it.
Sleep: the page keeps the screen awake while open (Chrome/Edge). On the museum PC also set Settings > System > Power > Screen and sleep to Never, as a backstop.

Keys: B ball look (default: Mystify sparkles + gold glow) · G light reveal (level is faded grey, the ball colours in what it gets close to) · K switches Classic / Paint mode, also picked at the top of the L menu (Paint: the ball leaves permanent neon splotches, UON Visuals colour harmony; clears on R or a new level) · T tuning switches · V shadow overlay + camera fps · L level menu (or 1-8) · R reset ball · N/P next/previous level · M mouse mode · H hide text · D setup (incl. push strength) · F fullscreen.
Pieces: walls, moving walls, bumpers, spinners, breakable walls, switch doors (cover the round yellow switch with your shadow; the door stays open 2 s after, the ring counts down), portals (hidden until found; in one, out the other going the same way), targets (hit every bullseye; some move).
After this update press A once to recalibrate so the camera learns the new target and pipe colours.

Art: walls (brick), pipe, switch button, blast door and bumpers are the Gizmo Factory sprites (sprites.js, rebuilt by `python make_sprites.py`). Switches and pipes always sit on a wall block (unless a pipe ends at the screen edge). Breakable walls stay flat until they get their own brick art. The darkest pixels are lifted to mid grey (LIFT in index.html) so they don't read as shadow.

Tests: `node test.js`.

## Credits
Fonts, embedded as small subsets so the game works offline: Fredoka (Google Fonts, SIL Open Font License) and Appo Paint by Grafito Design (free font via dafont).
