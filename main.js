// Drawing, input and menus. The rules live in sim.js.
const $ = id => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d');
const VIEW = { w: canvas.width, h: canvas.height };
const TILE = 32, FEET = 4, DT = 1 / 60;

// Character sheets: one row per direction, column 0 stands still, the rest are the walk.
// Every cell has the feet FEET pixels above its bottom edge. West is east flipped.
const SHEETS = {
  hero: { rows: 5, cols: 9 },
  soul: { rows: 3, cols: 9 },
  machine: { rows: 3, cols: 9 },
  brute: { rows: 3, cols: 9 },
  angenious: { rows: 3, cols: 9 },
  shaman: { rows: 3, cols: 9 },
};
const IMAGES = [...Object.keys(SHEETS), 'cube', 'tiles', 'tower', 'ruin', 'crystal'];
const RUINS = [[590, 480], [1040, 560], [740, 760], [1290, 720], [350, 500], [960, 370]];
const CRYSTALS = [[620, 300], [980, 700], [560, 640], [1300, 600], [330, 610], [900, 250], [690, 850], [1020, 960]];

const img = {}, keys = new Set(), mouse = { x: VIEW.w / 2, y: 0, down: false };
let game = null, paused = false, ground, last = 0, spare = 0, cam = { x: 0, y: 0 };
let pressed = { release: false, dash: false };
const dark = document.createElement('canvas'), glow = document.createElement('canvas');
let sparks = [], trail = [], shake = 0, pain = 0, offered = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The night is a dark sheet over the view; every light rubs a soft hole in it.
function drawNight(s) {
  const g = dark.getContext('2d');
  const light = (x, y, r) => g.drawImage(glow, x - cam.x - r, y - cam.y - r, r * 2, r * 2);
  g.globalCompositeOperation = 'copy';
  g.fillStyle = 'rgba(7, 6, 26, 0.72)';
  g.fillRect(0, 0, VIEW.w, VIEW.h);
  g.globalCompositeOperation = 'destination-out';
  light(s.hero.x, s.hero.y - 16, 170 + s.hero.rein * 1.1);
  for (const [x, y] of CRYSTALS) light(x, y - 10, 75);
  for (const t of TOWERS) light(t.x, t.y - 40, 70);
  for (const o of s.souls) light(o.x, o.y, 28);
  for (const b of s.bolts) light(b.x, b.y - 18, 45);
  for (const b of s.shots) light(b.x, b.y - 10, 30);
  for (const e of s.enemies) light(e.x, e.y - 20, e.boss ? 120 : e.r * 3);
  for (const r of s.rings) if (r.big) light(r.x, r.y, r.r * 1.4);
  ctx.drawImage(dark, cam.x, cam.y);
}

function makeGlow() {
  dark.width = VIEW.w; dark.height = VIEW.h;
  glow.width = glow.height = 128;
  const g = glow.getContext('2d'), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, '#000'); fade.addColorStop(0.35, '#000b'); fade.addColorStop(1, '#0000');
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
}

function drawGround() {
  const c = document.createElement('canvas');
  c.width = WORLD.w; c.height = WORLD.h;
  const g = c.getContext('2d'), land = (x, y) => shore(x * TILE, y * TILE) < 1;
  for (let y = 0; y < WORLD.h / TILE; y++) for (let x = 0; x < WORLD.w / TILE; x++) {
    // tiles.png is ordered by which corners are land: NW 8, NE 4, SW 2, SE 1
    const i = land(x, y) * 8 + land(x + 1, y) * 4 + land(x, y + 1) * 2 + land(x + 1, y + 1);
    g.drawImage(img.tiles, i * TILE, 0, TILE, TILE, x * TILE, y * TILE, TILE, TILE);
  }
  g.globalCompositeOperation = 'multiply'; // night
  g.fillStyle = '#9aa0dc';
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 60; i++) { // uneven stains, so the floor doesn't look like one repeated tile
    const x = i * 397 % WORLD.w, y = i * 683 % WORLD.h, r = 60 + i * 53 % 110;
    const stain = g.createRadialGradient(x, y, 0, x, y, r);
    stain.addColorStop(0, i % 3 ? '#6f73b8' : '#a58fd8'); stain.addColorStop(1, '#ffffff');
    g.fillStyle = stain;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  return c;
}

function shadow(x, y, r) {
  ctx.fillStyle = '#0b0b1a66';
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.4, 0, 0, 7); ctx.fill();
}

function drawCharacter(name, o, time) {
  const { rows, cols } = SHEETS[name], sheet = img[name];
  const w = sheet.width / cols, h = sheet.height / rows;
  // 0 = facing down, rows - 1 = facing up; left and right share rows
  const row = Math.round((Math.PI / 2 - Math.asin(Math.sin(o.face))) / Math.PI * (rows - 1));
  const col = o.moving ? 1 + Math.floor(time * 10) % (cols - 1) : 0;
  const up = o.rise > 0 ? 1 - o.rise / 0.8 : 1; // how much has climbed out of the ground so far
  if (up < 1) { ctx.fillStyle = '#4b3fd0aa'; ctx.beginPath(); ctx.ellipse(o.x, o.y, o.r * 1.6, o.r * 0.7, 0, 0, 7); ctx.fill(); }
  else shadow(o.x, o.y, o.r * 1.2);
  ctx.save();
  ctx.translate(Math.round(o.x), Math.round(o.y));
  if (Math.cos(o.face) < -0.01 && row > 0 && row < rows - 1) ctx.scale(-1, 1);
  if (o.hit > 0) ctx.filter = 'brightness(2.2)';
  if (o.yield) ctx.globalAlpha = Math.min(1, o.yield / 1.5);
  const shown = Math.max(1, Math.round(h * up));
  ctx.drawImage(sheet, col * w, row * h, w, shown, -w / 2, FEET - shown, w, shown);
  ctx.restore();
}

function drawCube(e, time) {
  const bob = Math.sin(time * 2) * 6 - Math.max(0, e.rise) * 250; // descends from the sky
  shadow(e.x, e.y + 40, 44);
  if (e.hit > 0) ctx.filter = 'brightness(1.6)';
  ctx.drawImage(img.cube, Math.round(e.x - img.cube.width / 2), Math.round(e.y - img.cube.height / 2 - 14 + bob));
  ctx.filter = 'none';
}

function drawProp(image, x, y) {
  ctx.drawImage(image, Math.round(x - image.width / 2), Math.round(y - image.height + 14));
}

function dot(x, y, r, core, glow) {
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 1.8, 0, 7); ctx.fill();
  ctx.fillStyle = core; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
}

// Points at enemies outside the view
function drawMarker(e) {
  if (e.yield) return;
  const x = Math.max(cam.x + 12, Math.min(cam.x + VIEW.w - 12, e.x)), y = Math.max(cam.y + 12, Math.min(cam.y + VIEW.h - 12, e.y - 20));
  if (Math.abs(x - e.x) < e.r + 8 && Math.abs(y - e.y + 20) < 40) return;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(Math.atan2(e.y - 20 - y, e.x - x));
  ctx.fillStyle = e.boss ? '#ff5468' : e.kind === 'shaman' ? '#4fe0d0' : '#b9b0ff'; ctx.strokeStyle = '#0b0b1a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.stroke(); ctx.fill();
  ctx.restore();
}

function burst(o, n, color, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
    sparks.push({ x: o.x, y: o.y - 16, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: 0.5, color });
  }
}

function react(s) {
  for (const e of s.events) {
    sound(e.type);
    if (e.type === 'death') burst(e, 6 + e.r, '#a99fff', 90);
    if (e.type === 'hurt') { burst(e, 10, '#ff5468', 110); shake = 0.25; pain = 0.35; }
    if (e.type === 'release') shake = 0.2;
  }
  const h = s.hero;
  if (h.dash > 0) trail.push({ x: h.x, y: h.y, r: h.r, face: h.face, moving: true, life: 0.2 });
  for (const p of sparks) { p.x += p.vx * DT; p.y += p.vy * DT; p.life -= DT; }
  for (const t of trail) t.life -= DT;
  sparks = sparks.filter(p => p.life > 0); trail = trail.filter(t => t.life > 0);
  shake = Math.max(0, shake - DT); pain = Math.max(0, pain - DT);
}

function draw(s) {
  const h = s.hero, clamp = (v, max) => Math.round(Math.max(0, Math.min(max, v)));
  // The view leans a little towards the pointer, to show more of what you aim at
  const leanX = (mouse.x - VIEW.w / 2) * 0.2, leanY = (mouse.y - VIEW.h / 2) * 0.2;
  cam = { x: clamp(h.x + leanX - VIEW.w / 2, WORLD.w - VIEW.w), y: clamp(h.y + leanY - VIEW.h / 2, WORLD.h - VIEW.h) };
  const jolt = () => calm || !shake ? 0 : Math.round((Math.random() - 0.5) * 30 * shake);
  ctx.setTransform(1, 0, 0, 1, jolt() - cam.x, jolt() - cam.y);
  ctx.drawImage(ground, 0, 0);

  for (const o of s.souls) if (o.life > 3 || Math.floor(o.life * 8) % 2) dot(o.x, o.y - 6 + Math.sin(s.time * 5 + o.x) * 2, 3, '#e6e2ff', '#7a6cff88');

  // Held Rein shows as light gathering around Merinious
  if (h.rein) {
    const size = 24 + h.rein * 0.35, glow = ctx.createRadialGradient(h.x, h.y - 20, 4, h.x, h.y - 20, size);
    glow.addColorStop(0, `rgba(150, 140, 255, ${0.15 + h.rein / 160})`); glow.addColorStop(1, 'rgba(150, 140, 255, 0)');
    ctx.fillStyle = glow; ctx.fillRect(h.x - size, h.y - 20 - size, size * 2, size * 2);
  }
  for (const t of trail) { ctx.globalAlpha = t.life * 2; drawCharacter('hero', t, s.time); ctx.globalAlpha = 1; }

  // Lower on the screen means closer, so it is drawn later
  const things = [
    ...TOWERS.map(t => [t.y, () => drawProp(img.tower, t.x, t.y + 12)]),
    ...RUINS.map(([x, y]) => [y, () => drawProp(img.ruin, x, y)]), // not solid: you can walk through the arch
    ...CRYSTALS.map(([x, y]) => [y, () => drawProp(img.crystal, x, y)]),
    ...s.enemies.map(e => [e.y, () => e.kind === 'cube' ? drawCube(e, s.time) : drawCharacter(e.kind, e, s.time + e.max)]),
    [h.y, () => { if (!(h.inv > 0 && Math.floor(h.inv * 14) % 2)) drawCharacter('hero', h, s.time); }],
  ];
  for (const [, paint] of things.sort((a, b) => a[0] - b[0])) paint();

  drawNight(s);
  // A red line shows where a charge is about to go
  for (const e of s.enemies) if (e.windup > 0) {
    ctx.strokeStyle = '#ff5468'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.face) * 170, e.y + Math.sin(e.face) * 170); ctx.stroke();
  }
  for (const e of s.enemies) if (e.kind === 'shaman' && !(e.rise > 0)) dot(e.x, e.y - 58 + Math.sin(s.time * 4) * 2, 3, '#e4fffb', '#4fe0d088'); // stands out in a crowd
  for (const b of s.bolts) dot(b.x, b.y - 18, 2.5 + b.dmg, '#ffffff', '#9fd0ff88');
  for (const b of s.shots) dot(b.x, b.y - 10, 4, '#ffd9de', '#e0304a99');
  for (const r of s.rings) {
    const t = r.t / 0.45;
    ctx.globalAlpha = 1 - t; ctx.strokeStyle = r.big ? '#cfc8ff' : r.mend ? '#4fe0d0' : '#7a6cff'; ctx.lineWidth = r.big ? 6 : 2;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r * Math.sqrt(t), 0, 7); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (const p of sparks) { ctx.fillStyle = p.color; ctx.globalAlpha = p.life * 2; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2); }
  ctx.globalAlpha = 1;
  s.enemies.forEach(drawMarker);
  if (pain) { ctx.strokeStyle = `rgba(190, 30, 60, ${pain * 2})`; ctx.lineWidth = 24; ctx.strokeRect(cam.x, cam.y, VIEW.w, VIEW.h); }
}

function drawHud(s) {
  const fill = (id, share) => { $(id).firstElementChild.style.transform = `scaleX(${Math.max(0, share)})`; };
  const say = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  fill('hp', s.hero.hp / s.hero.maxHp);
  fill('rein', s.hero.rein / 100);
  $('rein').classList.toggle('ready', s.hero.rein >= RELEASE_MIN);
  say('wave', s.wave ? `Wave ${s.wave} of ${WAVES.length}` : '');
  say('taken', [...new Set(s.taken)].map(n => { const k = s.taken.filter(t => t === n).length; return k > 1 ? `${n} x${k}` : n; }).join(', '));
  say('speech', s.lines.length ? `${s.lines[0].who}: ${s.lines[0].text}` : '');
  const boss = s.enemies.find(e => e.boss && !e.yield);
  $('boss').hidden = !boss;
  if (boss) { fill('boss', boss.hp / boss.max); $('boss').lastElementChild.textContent = boss.boss; }
  const waiting = s.pause > 0 && s.wave < WAVES.length;
  say('banner', waiting && s.pause < 2.5 ? WAVES[s.wave].text : '');
}

function readInput(s) {
  const on = (...codes) => codes.some(c => keys.has(c));
  const h = s.hero, input = {
    mx: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'),
    my: on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp'),
    aim: Math.atan2(mouse.y + cam.y - (h.y - 18), mouse.x + cam.x - h.x),
    fire: mouse.down, ...pressed,
  };
  const targets = s.enemies.filter(e => !e.yield);
  if (on('KeyJ') && targets.length) {
    input.fire = true;
    input.aim = angleTo(h, targets.reduce((a, b) => dist(a, h) < dist(b, h) ? a : b));
  }
  pressed = { release: false, dash: false };
  return input;
}

function showMenu(message, button) {
  $('message').textContent = message;
  $('play').textContent = button;
  $('menu').classList.add('over');
  $('menu').classList.remove('won');
  $('menu').hidden = false;
  $('play').focus();
}

function pause() {
  if (!game || paused || game.status !== 'playing') return;
  paused = true;
  showMenu('Paused.', 'Resume');
}

function offerShards() {
  $('shards').hidden = false;
  [...$('offer').children].forEach((button, i) => {
    button.children[0].textContent = game.offer[i].name;
    button.children[1].textContent = game.offer[i].text;
  });
  offered = performance.now();
}

function takeShard(i) {
  if ($('shards').hidden || performance.now() - offered < 400) return; // ignore clicks meant for the fight
  choose(game, i);
  sound('release');
  $('shards').hidden = true;
  document.activeElement.blur();
  run();
}

function play() {
  if (!paused) { game = newGame(); sparks = []; trail = []; shake = pain = 0; }
  startSound();
  paused = false;
  $('menu').hidden = true;
  $('hud').hidden = false;
  $('play').blur();
  run();
}

function run() {
  keys.clear(); mouse.down = false; pressed = { release: false, dash: false };
  last = performance.now(); spare = 0;
  requestAnimationFrame(frame);
}

const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// Remembers the best run in this browser: a win beats any loss, then faster wins and later waves.
function keepBest(run) {
  try {
    const old = JSON.parse(localStorage.getItem('rein-best'));
    const better = !old || (run.won !== old.won ? run.won : run.won ? run.time < old.time : run.wave > old.wave);
    if (better) localStorage.setItem('rein-best', JSON.stringify(run));
    if (better) return old ? 'Your best run yet!' : '';
    return old.won ? `Your best: a win in ${clock(old.time)}.` : `Your best: wave ${old.wave}.`;
  } catch { return ''; } // storage switched off: play on without it
}

function frame(now) {
  if (paused) return;
  spare += Math.min(0.1, (now - last) / 1000); // after a hiccup, slow down rather than skip ahead
  last = now;
  for (; spare >= DT; spare -= DT) { step(game, readInput(game), DT); react(game); }
  draw(game);
  drawHud(game);
  if (game.status === 'playing') return requestAnimationFrame(frame);
  if (game.status === 'choosing') return offerShards();
  const time = clock(game.time), best = keepBest({ won: game.status === 'won', wave: game.wave, time: game.time });
  showMenu(game.status === 'won'
    ? `The echo of the Cube goes dark. The lake is quiet, for now. ${game.freed} souls freed in ${time}. ${best}`
    : `The lake takes Merinious in wave ${game.wave}. ${game.freed} souls freed in ${time}. ${best}`, 'Play again');
  $('menu').classList.toggle('won', game.status === 'won');
  $('play').disabled = true; // Space is also Release: don't let a late press skip this screen
  setTimeout(() => { $('play').disabled = false; $('play').focus(); }, 800);
}

addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if (/^(Digit|Numpad)[123]$/.test(e.code)) takeShard(e.code.at(-1) - 1);
  if (!game || paused || game.status !== 'playing') return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') pressed.release = true;
  if (e.key === 'Shift') pressed.dash = true;
  if (e.code === 'KeyP' || e.code === 'Escape') pause();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', pause);
addEventListener('mousemove', e => {
  const box = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - box.left) / box.width * VIEW.w;
  mouse.y = (e.clientY - box.top) / box.height * VIEW.h;
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
addEventListener('mouseup', () => { mouse.down = false; });
$('play').addEventListener('click', play);
[...$('offer').children].forEach((button, i) => button.addEventListener('click', () => takeShard(i)));

Promise.all(IMAGES.map(name => new Promise((ok, fail) => {
  img[name] = new Image();
  img[name].onload = ok;
  img[name].onerror = () => fail(new Error(`Could not load assets/${name}.png`));
  img[name].src = `assets/${name}.png`;
}))).then(() => {
  makeGlow();
  ground = drawGround();
  $('play').textContent = 'Begin';
  $('play').disabled = false;
}, err => { $('message').textContent = err.message; });
