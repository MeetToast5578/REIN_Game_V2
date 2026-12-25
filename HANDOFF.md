# Handoff: REIN: Lake of Souls

State of the game on 2026-12-25, for whoever works on it next (a person or an AI agent).
The README explains how to play; this file explains how it is built, why, and what is left.

## In short

- A top-down arena survival game in the browser. Merinious survives 10 waves on an island in the Lake of Souls. A full run takes about 5 minutes.
- Plain JavaScript, HTML and CSS. No dependencies, no build step, no server: open `index.html`.
- It is complete and playable from start to finish, with a win and a loss screen.
- It has only been tested by scripts and simulated players. **No human playtest has been recorded yet**, and nobody has reviewed the sound.

## Working on it

```
node test.js      # plays the rules without a browser, takes a few seconds
```

Then open `index.html` and look. To jump to a wave, open the browser console during a game and run this (it starts wave 9):

```js
game.enemies = []; game.queue = []; game.wave = 8; game.pause = 0.1;
```

`game.hero.hp = 100` and `game.hero.rein = 100` are handy too. `game` holds the whole state.

## How it is built

| File | Job |
|---|---|
| `sim.js` | All rules and numbers. No drawing and no DOM, so Node can run it. |
| `main.js` | Drawing, input, menus, best run |
| `sound.js` | Sound effects, generated with Web Audio |
| `index.html`, `style.css` | HUD, menus and panels, as HTML on top of the canvas |
| `test.js` | Rule tests and a simple bot |
| `assets/` | Art |
| `tools/balance.js` | Simulated players, to measure difficulty |
| `tools/pack.py` | Turns PixelLab downloads into the pictures in `assets/` |

The game itself needs nothing from `tools/`.

The scripts are ordinary `<script>` tags that share global names, loaded in the order `sim.js`, `sound.js`, `main.js`.
Don't turn them into ES modules: browsers block modules on `file://`, and double-clicking `index.html` would stop working.

**The loop.** `frame()` calls `step(game, input, 1/60)` as often as real time requires, then draws once.

**The link between rules and effects.** `step()` fills `game.events` (`hit`, `death`, `hurt`, `release`, `mend` and so on) and clears it on the next step.
`react()` in `main.js` turns those into sound, sparks and screen shake. A new effect needs a `tell(s, 'name', where)` in `sim.js` and an entry in `SOUNDS` or `react()`.

**Status.** `game.status` is `playing`, `choosing` (picking a shard; time stands still), `won` or `lost`. Pausing is separate, in `main.js`.

**The view** is 640x360 and scaled up by CSS. HUD sizes use `cqw` units, so text scales with it.

**The island** is defined by `shore(x, y)`: below 1 is land, above 1 is lake. The ground picture and the collision both use it, so they always match.

## Game design

**Rein** is the core idea, from the title: restrain or release.

- Souls dropped by enemies add 4 Rein each, up to 100.
- Holding it: bolt damage grows from 1 to 2, and the light around Merinious reaches farther.
- A wound costs 25 Rein as well as health, then gives 0.7 s of safety.
- Releasing it (at least 20 needed) hits everything within 70 + 1.3 x Rein pixels for 2 + 0.1 x Rein damage, removes enemy shots there, and heals 0.3 x Rein.

**Enemies**

| Kind | Health | Damage | Behaviour |
|---|---|---|---|
| `soul` (Lost One) | 3 | 10 | Walks at you, from the side |
| `machine` (Machine Elf) | 5 | 8 | Keeps its distance and shoots |
| `brute` (Drowned Brute) | 22 | 20 | Slow; charges after a red warning line |
| `shaman` (Drowned Shaman) | 9 | 8 | Stays back and heals others by 2 every 3 s. Attacks once only shamans are left |
| `angenious` | 90 | 11 | Boss of wave 5: triple shots and charges. Yields instead of dying |
| `cube` (Echo of the Black Cube) | 140 | 13 | Boss of wave 10: alternates rings and spirals, calls souls, adds aimed shots below half health |

Health grows by 9% of the base value with every wave after the first. Enemies are harmless for 0.8 s while they climb out of the ground.

**Shards.** After every wave except the last you choose 1 of 3, out of 8 kinds. They stack. Each one just changes numbers on `game.hero`.

## Common changes

- **Difficulty:** `KINDS`, `WAVES`, `TOUGHER` and `MAX_ALIVE` at the top of `sim.js`.
- **New shard:** one line in `SHARDS`. The panel, HUD and test pick it up.
- **New enemy:** add it to `KINDS` and `WAVES`, add its behaviour in `moveEnemy()`, add `assets/<kind>.png`, and list it in `SHEETS` in `main.js`.
- **Dialogue:** a wave's opening line is `line` in `WAVES`; the scene after the Angenious fight is in `yieldFight()`.
- **Obstacles and scenery:** `TOWERS` in `sim.js` are solid. `RUINS` and `CRYSTALS` in `main.js` are only decoration.

## Balance

Tuned with simulated players of three skill levels, 25 runs each. Run `node tools/balance.js` after changing any numbers (about half a minute).
The players are random, so expect a few wins more or less each time. Measurement when the game was finished:

| Simulated player | Wins | Where it lost |
|---|---|---|
| Good aim, quick | 24 of 25 | Wave 6 |
| Middling | 13 of 25 (1 unfinished after 15 minutes) | Waves 6 to 10 |
| Poor aim, slow | 0 of 25 | Mostly waves 5 to 7 |

None of them dash. The bot in `test.js` aims perfectly and wins every time, so its wins say nothing about difficulty.

Lessons worth keeping:

- Healing can make a fight endless. The first shaman healed 5 every 2.5 s, and 9 of 25 runs never finished.
- Watch run length as well as wins. Defensive shards lead to a long Cube fight, which is why its health was cut.
- Enemies that all walk straight at the player merge into one easy target. The `side` value on each enemy prevents that.

## Art

Made with [PixelLab](https://pixellab.ai) in 40 generations.

**Character sheets** (`hero`, `soul`, `machine`, `brute`, `shaman`, `angenious`)

- 9 equal columns: the first stands still, the other 8 are the walk.
- One row per direction. The hero has 5: south, south-east, east, north-east, north. The others have 3: south, east, north.
- West is east mirrored in code.
- Feet are 4 pixels above the bottom of each cell, centred horizontally.
- Cell size is worked out from the picture, so sheets may differ in size.

`tools/pack.py` makes these sheets from raw PixelLab downloads (needs Python with Pillow). Put the downloads in a folder, named after the asset, and run `python tools/pack.py <folder>`.
The top of the script explains the names. It only does the packing: generating and downloading happen in PixelLab. The raw downloads of the current art are not in the repo.

**`tiles.png`** is 16 tiles of 32x32 in a row. A tile's position is the sum of its land corners: north-west 8, north-east 4, south-west 2, south-east 1.

**To match the style** use `create_character` (v3, "low top-down", 64 px; Lost One 48, Brute 88) and `animate_character` with `template_action: "walking"`.
A character costs 2 generations and a walk 1 per direction. Descriptions used:

- Merinious: slender elf wanderer, long near-white hair, pale ivory skin, ice-blue eyes, white and pale blue nomad shaman robe with fur collar and gold trim, violet-blue crystal on the chest
- Angenious: slender dark elf prince, curved black horns, long black hair, blank white eyes, bleeding red brand on the forehead, black and deep violet shaman robe
- Lost One: hunched twisted pale ghoul that was once an elf, overlong thin arms, glowing violet-blue cracks, tattered shroud
- Machine Elf: thin biomechanical elf automaton, bone-ivory plates, blank eye sockets, pale blue veins, gold filigree tendons
- Drowned Brute: huge lake monster of fused elf spirits, broken antlers, dark indigo wet skin, heavy fists
- Drowned Shaman: drowned elf shaman, tattered dark teal robes with bone charms, antler headdress, cyan soul lantern

**Shared look:** bone-ivory, gold trim, violet-blue glow, night. Red means danger (enemy shots, charge lines, boss arrows) and cyan means shaman, so avoid both for anything else.

If the PixelLab tools answer `401 Missing Authorization header`, the saved header must be `Bearer <token>`, not the bare token, and the client needs a full restart. Never commit the token.

## Story

The world, Merinious and Angenious belong to the owner's own story, REIN. The full notes are private: ask the owner before adding names, events or lore.

These were invented for the game and **have not been confirmed as canon**:

- shards of the Elf King as power-ups
- the "echo" of the Black Cube as the last boss
- the brothers fighting at the lake, and all of their dialogue
- the Drowned Shaman and the Drowned Brute

## Known gaps

- No music, only effects.
- Mouse and keyboard only: no touch or gamepad.
- The best run is stored per browser (`localStorage`, key `rein-best`).
- The walk is the only animation. Attacks, wounds and deaths use flashes, rings and sparks.
- The lake is a still picture and its lights visibly repeat.
- Not hosted anywhere yet. GitHub Pages works as is: Settings, Pages, branch `main`, folder `/ (root)`.

## Ideas, in suggested order

1. Have real people play it, and fix what they find unfair or dull.
2. Host it on GitHub Pages so it can be shared as a link.
3. Music, ideally calm between waves and tense during bosses.
4. A casting animation for Merinious, and a kneeling one for Angenious when he yields.
5. Angenious as a second playable character who takes in light instead of giving it off.
