// Simulated players of three skill levels, to see how hard the game is.
// Run with: node tools/balance.js [runs per level, default 25]
const { dist, angleTo, newGame, step, choose } = require('../sim.js');

const RUNS = Number(process.argv[2]) || 25, LIMIT = 900; // seconds of game time before a run counts as unfinished
const PLAYERS = [ // noise: how far off the aim can be, in radians; react: seconds between decisions
  { name: 'good', noise: 0.2, react: 0.2 },
  { name: 'middling', noise: 0.5, react: 0.35 },
  { name: 'poor', noise: 0.8, react: 0.5 },
];

// Shoot at the nearest enemy, back away from threats, drift to the centre. Never dashes, always takes the first shard.
function decide(s, noise) {
  const h = s.hero, near = s.enemies.filter(e => !e.yield).sort((a, b) => dist(a, h) - dist(b, h))[0];
  if (!near) return { mx: 0, my: 0, aim: 0, fire: false };
  let mx = (800 - h.x) / 500, my = (608 - h.y) / 400;
  for (const t of [...s.enemies, ...s.shots]) {
    const d = dist(t, h) - t.r;
    if (d < 110) { const a = angleTo(t, h); mx += Math.cos(a) * 60 / (d + 5); my += Math.sin(a) * 60 / (d + 5); }
  }
  return { mx, my, aim: angleTo(h, near) + (Math.random() - 0.5) * noise, fire: Math.random() < 0.8 };
}

function play({ noise, react }) {
  const s = newGame(), h = s.hero;
  let held, next = 0;
  while (['playing', 'choosing'].includes(s.status) && s.time < LIMIT) {
    choose(s, 0);
    if (s.time >= next) { next = s.time + react; held = decide(s, noise); }
    step(s, { ...held, release: h.rein >= 95 || (h.hp < 40 && h.rein >= 30), dash: false }, 1 / 60);
  }
  return s;
}

for (const p of PLAYERS) {
  const runs = Array.from({ length: RUNS }, () => play(p)), count = status => runs.filter(s => s.status === status);
  console.log(`${p.name}: won ${count('won').length} of ${RUNS}, unfinished ${count('playing').length},`,
    `average ${Math.round(runs.reduce((sum, s) => sum + s.time, 0) / RUNS)} s,`,
    `lost in waves: ${count('lost').map(s => s.wave).sort((a, b) => a - b).join(' ') || 'none'}`);
}
