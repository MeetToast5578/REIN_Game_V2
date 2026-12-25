# REIN_Game_V2

**REIN: Lake of Souls** is a small top-down arena survival game set in the world of REIN.
Merinious stands on an island in the Lake of Souls and has to outlast ten waves.

## Play

Open `index.html` in a browser. There is nothing to install or build.

| Key | Action |
|---|---|
| WASD / arrows | Move |
| Hold mouse button | Shoot light at the pointer (hold J to aim at the nearest enemy instead) |
| Shift | Dash, which also avoids damage |
| Space | Release your Rein |
| P / Esc | Pause |
| M | Sound on/off |

Souls dropped by enemies fill your **Rein**. The more you hold, the harder your light hits, but every wound spills some.
Releasing it strikes everything around you, wipes out nearby shots and heals you.

After each wave you choose one of three shards, which stack for the rest of the run.

Enemies outside the view are marked with arrows, and a red line shows where a charge is about to go.
The drowned shamans mend the others, so take them out first. Your best run is remembered in the browser.

## Files

- `sim.js`: the rules (enemies, waves, damage). Balance numbers are in `KINDS`, `WAVES` and `SHARDS` at the top.
- `main.js`: drawing, input and menus
- `sound.js`: sound effects, made in code (no audio files)
- `test.js`: plays the game without a browser; run `node test.js`
- `tools/`: helpers for development, not needed to play (difficulty check and art packer)
- `assets/`: pixel art made with [PixelLab](https://pixellab.ai)
