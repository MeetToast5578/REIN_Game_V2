// Game rules only: no drawing, no DOM. main.js draws this state, test.js plays it in Node.
const WORLD = { w: 1600, h: 1216 };
const CX = WORLD.w / 2, CY = WORLD.h / 2;

const KINDS = {
  soul: { hp: 3, speed: 72, r: 11, dmg: 10, souls: 1 },
  machine: { hp: 5, speed: 55, r: 12, dmg: 8, souls: 2 },
  brute: { hp: 22, speed: 42, r: 22, dmg: 20, souls: 4 },
  shaman: { hp: 9, speed: 58, r: 12, dmg: 8, souls: 3 },
  angenious: { hp: 90, speed: 75, r: 13, dmg: 11, souls: 12, boss: 'Angenious' },
  cube: { hp: 140, speed: 22, r: 44, dmg: 13, souls: 0, boss: 'Echo of the Black Cube' },
};

const WAVES = [
  { text: 'The lake stirs', soul: 8 },
  { text: 'More of them rise', soul: 14 },
  { text: 'The Machine Elves wake', soul: 10, machine: 4 },
  { text: 'Something heavy moves below', soul: 12, machine: 4, brute: 2 },
  { text: 'Your brother is here', angenious: 1, soul: 4, line: ['Angenious', 'You should have stayed in the Dreamlands, brother.'] },
  { text: 'The lake empties itself', soul: 16, machine: 6, brute: 3, shaman: 1 },
  { text: 'They were built to work, not to stop', machine: 12, soul: 8, shaman: 2 },
  { text: 'The deep ones climb out', brute: 6, soul: 14, shaman: 2 },
  { text: 'Everything the lake has left', soul: 22, machine: 9, brute: 5, shaman: 3 },
  { text: 'The Cube has noticed you', cube: 1 },
];

// One of three is chosen after each wave. They stack.
const SHARDS = [
  { name: 'Twin Light', text: 'One more bolt with every shot, each a little weaker', take: h => { h.bolts++; h.power *= 0.8; } },
  { name: 'Piercing Light', text: 'Bolts pass through one more enemy', take: h => { h.pierce++; } },
  { name: 'Quick Hands', text: 'Shoot 20% faster', take: h => { h.fireGap /= 1.2; } },
  { name: 'Firm Grip', text: 'Wounds spill half as much Rein', take: h => { h.spill /= 2; } },
  { name: 'Wide Release', text: 'Release reaches 25% farther and hits 40% harder', take: h => { h.reach *= 1.25; h.force *= 1.4; } },
  { name: 'Nomad\'s Step', text: 'Move 12% faster and dash more often', take: h => { h.speed *= 1.12; h.dashGap *= 0.75; } },
  { name: 'Call of Souls', text: 'Souls come from farther away and fill more Rein', take: h => { h.pull *= 1.5; h.gain += 2; } },
  { name: 'Unbroken', text: '20 more health, and heal 40 now', take: h => { h.maxHp += 20; heal(h, 40); } },
];

const TOWERS = [[470, 400], [1130, 380], [420, 800], [1180, 830], [800, 960]].map(([x, y]) => ({ x, y, r: 26 }));

const MAX_ALIVE = 28;
const TOUGHER = 0.09; // enemies gain this share of health with every wave
const RELEASE_MIN = 20;

// Distance from the island's centre: below 1 is land, above 1 is lake. The wobble depends only on the
// angle, so scaling a point towards the centre scales this value by the same factor.
function shore(x, y) {
  const dx = (x - CX) / 720, dy = (y - CY) / 530, a = Math.atan2(dy, dx);
  return Math.hypot(dx, dy) / (1 + 0.06 * Math.sin(3 * a + 1) + 0.04 * Math.sin(7 * a));
}

function keepOnIsland(o) {
  const k = 0.9 / shore(o.x, o.y);
  if (k < 1) { o.x = CX + (o.x - CX) * k; o.y = CY + (o.y - CY) * k; }
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

function pushOut(o, solid) {
  const d = dist(o, solid), min = o.r + solid.r;
  if (d >= min) return;
  const a = d ? angleTo(solid, o) : 0;
  o.x = solid.x + Math.cos(a) * min;
  o.y = solid.y + Math.sin(a) * min;
}

function newGame(rng = Math.random) {
  return {
    rng, status: 'playing', time: 0, wave: 0, pause: 3, queue: [], spawnCd: 0, freed: 0,
    hero: { x: CX, y: CY, r: 10, hp: 100, rein: 0, inv: 0, dash: 0, dashCd: 0, fireCd: 0, face: Math.PI / 2, moving: false,
      maxHp: 100, bolts: 1, power: 1, pierce: 0, fireGap: 0.2, spill: 25, reach: 1, force: 1, speed: 135, dashGap: 1, pull: 95, gain: 4 },
    taken: [], // names of the shards chosen so far
    offer: [], // the shards to choose from while status is 'choosing'
    enemies: [], bolts: [], shots: [], souls: [], rings: [],
    lines: [], // spoken, one after the other: { who, text, life }
    events: [], // what happened in the last step, for sound and effects
  };
}

function heal(h, amount) { h.hp = Math.min(h.maxHp, h.hp + amount); }

function tell(s, type, o) { s.events.push({ type, x: o.x, y: o.y, r: o.r }); }

function spawn(s, kind, near) {
  const hp = KINDS[kind].hp * (1 + TOUGHER * Math.max(0, s.wave - 1));
  const e = { kind, ...KINDS[kind], hp, max: hp, cd: 1.5, cd2: 4, windup: 0, dash: 0, spin: 0, hit: 0, rise: 0.8, side: (s.rng() - 0.5) * 1.8, face: Math.PI / 2, moving: true };
  if (near) {
    const a = s.rng() * Math.PI * 2;
    e.x = near.x + Math.cos(a) * 70; e.y = near.y + Math.sin(a) * 70;
  } else if (kind === 'cube') {
    e.x = CX; e.y = CY - 260;
  } else {
    do { // rise out of the lake, never on top of the hero
      const a = s.rng() * Math.PI * 2;
      e.x = CX + Math.cos(a) * 1000; e.y = CY + Math.sin(a) * 1000;
      keepOnIsland(e);
    } while (dist(e, s.hero) < 250);
  }
  s.enemies.push(e);
  tell(s, 'rise', e);
}

function shoot(s, from, a, speed) {
  s.shots.push({ x: from.x, y: from.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 5, dmg: from.dmg, life: 5 });
  tell(s, 'enemyShot', from);
}

function hurtHero(s, dmg) {
  const h = s.hero;
  if (h.inv > 0 || h.dash > 0) return;
  h.hp = Math.max(0, h.hp - dmg);
  h.rein = Math.max(0, h.rein - h.spill);
  h.inv = 0.7;
  tell(s, 'hurt', h);
  if (h.hp === 0) s.status = 'lost';
}

function hurtEnemy(s, e, dmg) {
  if (e.hp <= 0 || e.yield) return;
  e.hp -= dmg;
  e.hit = 0.1;
  if (e.kind === 'angenious' && e.hp <= 0) yieldFight(s, e);
  else {
    tell(s, e.hp > 0 ? 'hit' : 'death', e);
    if (e.hp > 0) return;
    s.freed++;
  }
  s.rings.push({ x: e.x, y: e.y, r: e.r * 2.5, t: 0 });
  for (let i = 0; i < e.souls; i++) {
    const a = s.rng() * Math.PI * 2, d = s.rng() * e.r * 1.5;
    s.souls.push({ x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, r: 6, life: 14 });
  }
}

// Angenious is beaten, not killed: the lake lets go, the brothers speak, and he walks away.
function yieldFight(s, e) {
  Object.assign(e, { hp: 1, yield: 5.5, windup: 0, dash: 0 });
  tell(s, 'yield', e);
  s.shots = [];
  s.lines = [{ who: 'Angenious', text: 'Finish it, then.', life: 2.2 }, { who: 'Merinious', text: 'No. You are my brother.', life: 3 }];
  for (const o of s.enemies) if (o !== e) hurtEnemy(s, o, Infinity);
}

// Letting go of everything held: shockwave, heal, and enemy shots nearby are wiped out.
function release(s) {
  const h = s.hero;
  if (h.rein < RELEASE_MIN) return;
  const radius = (70 + h.rein * 1.3) * h.reach;
  for (const e of s.enemies) if (dist(e, h) < radius + e.r) {
    hurtEnemy(s, e, (2 + h.rein * 0.1) * h.force);
    if (!e.boss) { const a = angleTo(h, e); e.x += Math.cos(a) * 40; e.y += Math.sin(a) * 40; }
  }
  s.shots = s.shots.filter(b => dist(b, h) > radius);
  heal(h, h.rein * 0.3);
  h.rein = 0;
  tell(s, 'release', h);
  s.rings.push({ x: h.x, y: h.y, r: radius, t: 0, big: true });
}

function moveHero(s, input, dt) {
  const h = s.hero;
  for (const k of ['inv', 'dash', 'dashCd', 'fireCd']) h[k] = Math.max(0, h[k] - dt);
  const len = Math.hypot(input.mx, input.my);
  h.moving = len > 0;
  if (h.moving) h.face = Math.atan2(input.my, input.mx);
  if (input.dash && h.dashCd === 0) { h.dash = 0.18; h.dashCd = h.dashGap; h.dashDir = h.face; tell(s, 'dash', h); }
  if (h.dash > 0) {
    h.x += Math.cos(h.dashDir) * 520 * dt; h.y += Math.sin(h.dashDir) * 520 * dt;
  } else if (h.moving) {
    h.x += input.mx / len * h.speed * dt; h.y += input.my / len * h.speed * dt;
  }
  for (const t of TOWERS) pushOut(h, t);
  keepOnIsland(h);
  if (input.fire) {
    h.face = input.aim;
    if (h.fireCd === 0) {
      h.fireCd = h.fireGap;
      tell(s, 'bolt', h);
      for (let i = 0; i < h.bolts; i++) {
        const a = input.aim + (i - (h.bolts - 1) / 2) * 0.13;
        s.bolts.push({ x: h.x, y: h.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, r: 5, dmg: (1 + h.rein / 100) * h.power, life: 0.9, pierce: h.pierce, struck: [] });
      }
    }
  }
  if (input.release) release(s);
}

function moveEnemy(s, e, dt) {
  const h = s.hero, d = dist(e, h), a = angleTo(e, h);
  let speed = e.speed, dir = a;
  e.hit = Math.max(0, e.hit - dt);
  if (e.yield) { // stands, then turns and leaves
    e.yield -= dt;
    if (!h.moving) h.face = angleTo(h, e);
    e.moving = e.yield < 2.4;
    e.face = e.moving ? a + Math.PI : a;
    if (e.moving) { e.x += Math.cos(e.face) * 55 * dt; e.y += Math.sin(e.face) * 55 * dt; keepOnIsland(e); }
    if (e.yield <= 0) e.hp = 0;
    return;
  }
  if (e.rise > 0) { e.rise -= dt; return; } // still climbing out of the lake: harmless
  e.cd -= dt; e.cd2 -= dt;
  if (d > 120) dir = a + e.side; // come from different sides instead of in one crowd

  if (e.dash > 0) { // Angenious and brutes charge in a straight line
    e.dash -= dt; dir = e.dashDir; speed = e.kind === 'brute' ? 300 : 430;
  } else if (e.windup > 0) {
    e.windup -= dt; speed = 0;
    if (e.windup <= 0) { e.dash = e.kind === 'brute' ? 0.6 : 0.4; e.dashDir = a; }
  } else if (e.kind === 'brute') {
    if (e.cd2 <= 0 && d < 240) { e.cd2 = 5; e.windup = 0.8; tell(s, 'windup', e); }
  } else if (e.kind === 'machine') {
    if (d < 130) dir = a + Math.PI; else if (d < 210) speed = 0;
    if (e.cd <= 0 && d < 330) { e.cd = 2.2; shoot(s, e, a, 150); }
  } else if (e.kind === 'shaman') {
    // Keeps behind the others; with nobody left to mend it comes for the hero itself
    if (s.enemies.some(o => o.kind !== 'shaman')) { if (d < 200) dir = a + Math.PI; else if (d < 270) speed = 0; }
    if (e.cd <= 0) {
      e.cd = 3;
      const hurt = s.enemies.filter(o => !o.boss && o.kind !== 'shaman' && o.hp > 0 && o.hp < o.max && dist(o, e) < 170);
      for (const o of hurt) o.hp = Math.min(o.max, o.hp + 2);
      if (hurt.length) { tell(s, 'mend', e); s.rings.push({ x: e.x, y: e.y, r: 170, t: 0, mend: true }); }
    }
  } else if (e.kind === 'angenious') {
    if (d < 170) dir = a + Math.PI / 2; // circle the hero instead of standing on them
    if (e.cd <= 0) { e.cd = 2; for (const o of [-0.3, 0, 0.3]) shoot(s, e, a + o, 165); }
    if (e.cd2 <= 0) { e.cd2 = 4.5; e.windup = 0.55; tell(s, 'windup', e); }
  } else if (e.kind === 'cube') {
    if (e.spiral > 0) {
      e.spiral -= dt; e.arm -= dt;
      if (e.arm <= 0) { e.arm = 0.1; e.spin += 0.24; for (const o of [0, Math.PI]) shoot(s, e, e.spin + o, 135); }
    }
    if (e.cd <= 0) {
      const angry = e.hp < e.max / 2;
      e.spin += 0.2;
      e.turn = !e.turn;
      if (!e.turn) { // every second attack is a spiral
        e.cd = angry ? 2.3 : 2.9; e.spiral = 1.6; e.arm = 0;
      } else {
        e.cd = angry ? 1.4 : 2;
        if (angry) for (const o of [-0.12, 0, 0.12]) shoot(s, e, a + o, 210);
        for (let i = 0; i < 14; i++) shoot(s, e, e.spin + i * Math.PI / 7, 120);
      }
    }
    if (e.cd2 <= 0) { e.cd2 = 10; if (s.enemies.length < 5) for (let i = 0; i < 3; i++) spawn(s, 'soul', e); }
  }

  e.moving = speed > 0;
  e.face = e.dash > 0 ? dir : a;
  e.x += Math.cos(dir) * speed * dt; e.y += Math.sin(dir) * speed * dt;
  if (e.kind !== 'cube') {
    for (const t of TOWERS) pushOut(e, t);
    for (const o of s.enemies) if (o !== e && !o.boss) pushOut(e, { x: o.x, y: o.y, r: o.r * 0.8 });
  }
  keepOnIsland(e);
  if (dist(e, h) < e.r + h.r) hurtHero(s, e.dmg);
}

function fly(list, dt) {
  for (const b of list) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
  return list.filter(b => b.life > 0 && shore(b.x, b.y) < 1.05 && !TOWERS.some(t => dist(b, t) < t.r));
}

function runWaves(s, dt) {
  if (s.queue.length) {
    s.spawnCd -= dt;
    if (s.spawnCd <= 0 && s.enemies.length < MAX_ALIVE) { s.spawnCd = 0.6 - 0.04 * s.wave; spawn(s, s.queue.shift()); }
  } else if (s.pause > 0) {
    s.pause -= dt;
    if (s.pause > 0) return;
    const wave = WAVES[s.wave++];
    tell(s, 'wave', s.hero);
    if (wave.line) s.lines.push({ who: wave.line[0], text: wave.line[1], life: 3.5 });
    const kinds = Object.keys(KINDS).flatMap(k => Array(wave[k] || 0).fill(k));
    // Bosses first, then everyone else in random order
    s.queue = kinds.map(k => [KINDS[k].boss ? -1 : s.rng(), k]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
  } else if (!s.enemies.length) {
    if (s.wave === WAVES.length) s.status = 'won';
    else {
      s.pause = 3;
      heal(s.hero, 15);
      s.status = 'choosing';
      s.offer = SHARDS.map(shard => [s.rng(), shard]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(p => p[1]);
    }
  }
}

function choose(s, i) {
  if (s.status !== 'choosing' || !s.offer[i]) return;
  s.offer[i].take(s.hero);
  s.taken.push(s.offer[i].name);
  s.offer = [];
  s.status = 'playing';
}

function step(s, input, dt) {
  s.events = [];
  if (s.status !== 'playing') return;
  s.time += dt;
  const h = s.hero;
  if (s.lines.length && (s.lines[0].life -= dt) <= 0) s.lines.shift();
  moveHero(s, input, dt);
  for (const e of [...s.enemies]) moveEnemy(s, e, dt);

  s.bolts = fly(s.bolts, dt);
  for (const b of s.bolts) {
    const e = s.enemies.find(e => e.hp > 0 && !e.yield && !b.struck.includes(e) && dist(e, b) < e.r + b.r + 4);
    if (!e) continue;
    hurtEnemy(s, e, b.dmg);
    b.struck.push(e);
    if (b.pierce-- === 0) b.life = 0;
  }
  s.bolts = s.bolts.filter(b => b.life > 0);

  s.shots = fly(s.shots, dt);
  for (const b of s.shots) if (dist(b, h) < b.r + h.r) { hurtHero(s, b.dmg); b.life = 0; }
  s.shots = s.shots.filter(b => b.life > 0);

  for (const o of s.souls) {
    o.life -= dt;
    const d = dist(o, h);
    if (d < h.pull) { const a = angleTo(o, h); o.x += Math.cos(a) * 230 * dt; o.y += Math.sin(a) * 230 * dt; }
    if (d < 16) { o.life = 0; h.rein = Math.min(100, h.rein + h.gain); tell(s, 'soul', h); }
  }
  s.souls = s.souls.filter(o => o.life > 0);

  s.enemies = s.enemies.filter(e => e.hp > 0);
  for (const r of s.rings) r.t += dt;
  s.rings = s.rings.filter(r => r.t < 0.45);
  if (s.status === 'playing') runWaves(s, dt);
}

if (typeof module !== 'undefined') module.exports = { WORLD, KINDS, WAVES, TOWERS, RELEASE_MIN, shore, dist, angleTo, SHARDS, newGame, choose, spawn, release, hurtHero, step };
