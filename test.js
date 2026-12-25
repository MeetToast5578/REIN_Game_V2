// Run with: node test.js
const assert = require('node:assert');
const { KINDS, WAVES, shore, dist, angleTo, SHARDS, newGame, choose, spawn, release, hurtHero, step } = require('./sim.js');

const DT = 1 / 60;
const IDLE = { mx: 0, my: 0, aim: 0, fire: false, release: false, dash: false };

function seeded(n) { // mulberry32, so a failing run can be repeated
  return () => {
    n = (n + 0x6D2B79F5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A simple player: shoot the nearest enemy, back away from threats, drift to the centre, release when full or hurt.
function bot(s) {
  const h = s.hero, near = s.enemies.filter(e => !e.yield).sort((a, b) => dist(a, h) - dist(b, h))[0];
  if (!near) return IDLE;
  let mx = (800 - h.x) / 500, my = (608 - h.y) / 400;
  for (const t of [...s.enemies, ...s.shots]) {
    const d = dist(t, h) - t.r;
    if (d < 110) { const a = angleTo(t, h); mx += Math.cos(a) * 60 / (d + 5); my += Math.sin(a) * 60 / (d + 5); }
  }
  return { mx, my, aim: angleTo(h, near), fire: true, release: h.rein >= 90 || (h.hp < 50 && h.rein >= 30), dash: dist(near, h) < near.r + 30 };
}

function play(seed, immortal) {
  const s = newGame(seeded(seed));
  while (['playing', 'choosing'].includes(s.status) && s.time < 900) {
    choose(s, 0);
    step(s, bot(s), DT);
    if (immortal) s.hero.hp = 100, s.status = s.status === 'lost' ? 'playing' : s.status;
    for (const o of [s.hero, ...s.enemies]) assert(shore(o.x, o.y) < 0.95, `${o.kind || 'hero'} left the island`);
    assert(s.hero.rein >= 0 && s.hero.rein <= 100);
  }
  return s;
}

// Every wave can be finished, and every enemy that appears is counted once (Angenious walks away).
{
  const s = play(1, true), planned = WAVES.flatMap(w => Object.keys(KINDS).map(k => w[k] || 0)).reduce((a, b) => a + b);
  assert.equal(s.status, 'won');
  assert.equal(s.wave, WAVES.length);
  assert(s.freed >= planned - 1, `${s.freed} of ${planned} enemies counted`);
}

// Standing still loses.
{
  const s = newGame(seeded(2));
  while (s.status === 'playing' && s.time < 300) step(s, IDLE, DT);
  assert.equal(s.status, 'lost');
}

// Release does nothing below the minimum; above it, it hits, heals and empties the bar.
{
  const s = newGame(seeded(3));
  spawn(s, 'brute', s.hero);
  s.hero.hp = 50; s.hero.rein = 10; release(s);
  assert.equal(s.hero.rein, 10);
  s.hero.rein = 100; release(s);
  assert.deepEqual([s.hero.rein, s.hero.hp, s.enemies[0].hp], [0, 80, 10]);
}

// A hit costs health and Rein, then gives a moment of safety.
{
  const s = newGame(seeded(4));
  s.hero.rein = 40; hurtHero(s, 10); hurtHero(s, 10);
  assert.deepEqual([s.hero.hp, s.hero.rein], [90, 15]);
}

// Three different shards are offered after a wave, and time waits for the choice.
{
  const s = newGame(seeded(5));
  s.wave = 1; s.pause = 0; step(s, IDLE, DT);
  assert.equal(s.status, 'choosing');
  assert.equal(new Set(s.offer).size, 3);
  const before = s.time; step(s, IDLE, DT); assert.equal(s.time, before);
  choose(s, 7); assert.equal(s.status, 'choosing'); // no such option
  choose(s, 1); assert.equal(s.status, 'playing');
}

// Every shard changes the hero. A piercing bolt hits two enemies in a row, once each.
for (const shard of SHARDS) {
  const { hero } = newGame(), before = JSON.stringify(hero);
  shard.take(hero);
  assert.notEqual(JSON.stringify(hero), before, shard.name);
}
{
  const s = newGame(seeded(6));
  s.hero.pierce = 1; s.pause = 99;
  for (const x of [60, 100, 140]) { spawn(s, 'brute', s.hero); Object.assign(s.enemies.at(-1), { x: s.hero.x + x, y: s.hero.y, r: 8, rise: 9 }); }
  step(s, { ...IDLE, fire: true }, DT);
  for (let i = 0; i < 50; i++) step(s, IDLE, DT);
  assert.deepEqual(s.enemies.map(e => e.hp), [21, 21, 22]);
}

// Angenious yields: nothing can hurt him or the hero any more, and the wave ends once he has left.
{
  const s = newGame(seeded(7));
  s.wave = 5; s.pause = 0;
  spawn(s, 'angenious'); spawn(s, 'soul');
  const a = s.enemies[0];
  a.hp = 1; a.rise = 0; a.x = s.hero.x + 60; a.y = s.hero.y;
  for (let i = 0; i < 30; i++) step(s, { ...IDLE, fire: true }, DT);
  assert(a.yield > 0); assert.equal(s.enemies.length, 1); assert.equal(s.lines[0].text, 'Finish it, then.');
  const hp = s.hero.hp;
  while (s.status === 'playing' && s.time < 20) step(s, { ...IDLE, fire: true }, DT);
  assert.equal(s.status, 'choosing'); assert(s.time < 7); assert(s.hero.hp >= hp);
}

// A shaman mends hurt enemies near it, never above their full health.
{
  const s = newGame(seeded(8));
  s.pause = 99; s.hero.x = 400;
  spawn(s, 'shaman', { x: 900, y: 600 }); spawn(s, 'brute', { x: 900, y: 600 }); spawn(s, 'soul', { x: 900, y: 600 });
  const [, brute, soul] = s.enemies;
  brute.hp = 10; soul.hp = 1;
  while (!s.events.some(e => e.type === 'mend') && s.time < 5) step(s, IDLE, DT);
  assert.deepEqual([brute.hp, soul.hp], [12, 3]);
}

const runs = Array.from({ length: 20 }, (_, i) => play(i + 10, false));
console.log('ok. Bot reached waves:', runs.map(s => s.status === 'won' ? 'W' : s.wave).join(' '),
  '| win time:', Math.round(play(1, true).time) + 's');
