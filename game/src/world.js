// world.js — the match: state, physics, AI, goals and the clock.
// A fixed-step simulation (STEP = 1/60 s) so a scripted run is reproducible.
import { FIELD, MATCH, PLAYER, BALL, TEAMS, STEP } from './config.js';
import { mulberry32, range } from './random.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_PLAY = 'play';
export const PHASE_CELEBRATE = 'celebrate';
export const PHASE_FULLTIME = 'fulltime';

const GOAL_Y0 = FIELD.y + (FIELD.height - FIELD.goalMouth) / 2;
const GOAL_Y1 = GOAL_Y0 + FIELD.goalMouth;
const CENTER_X = FIELD.x + FIELD.width / 2;
const CENTER_Y = FIELD.y + FIELD.height / 2;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a team lines up, given it attacks right; mirrored for the other. */
function formationSpots(teamKey) {
  const dir = TEAMS[teamKey].attack;
  const spots = [
    { x: FIELD.x + 34, y: CENTER_Y, role: 'gk' },
    { x: FIELD.x + FIELD.width * 0.26, y: FIELD.y + FIELD.height * 0.30, role: 'out' },
    { x: FIELD.x + FIELD.width * 0.26, y: FIELD.y + FIELD.height * 0.70, role: 'out' },
    { x: FIELD.x + FIELD.width * 0.42, y: FIELD.y + FIELD.height * 0.50, role: 'out' },
  ];
  if (dir === 1) return spots;
  return spots.map((s) => ({ x: FIELD.x + FIELD.width - (s.x - FIELD.x), y: s.y, role: s.role }));
}

function makePlayers(teamKey) {
  const spots = formationSpots(teamKey);
  const numbers = teamKey === 'blue' ? [1, 4, 8, 9] : [1, 3, 7, 10];
  return spots.map((s, i) => ({
    team: teamKey,
    role: s.role,
    number: numbers[i],
    x: s.x, y: s.y, vx: 0, vy: 0,
    homeX: s.x, homeY: s.y,
    kickCd: 0,
    faceX: TEAMS[teamKey].attack, faceY: 0,
  }));
}

/** A fresh match. `seed` drives every AI tie-break and bounce. */
export function createWorld(seed = 7) {
  return {
    seed,
    rng: mulberry32(seed),
    phase: PHASE_COUNTDOWN,
    phaseT: 0,
    clock: MATCH.lengthSeconds,
    score: { blue: 0, red: 0 },
    players: [...makePlayers('blue'), ...makePlayers('red')],
    ball: { x: CENTER_X, y: CENTER_Y, vx: 0, vy: 0, lastTouch: null, trail: [] },
    controlled: 3, // the blue striker starts as the controlled player
    stats: { shotsBlue: 0, shotsRed: 0 },
    lastScorer: null,
    scorerName: '',
    events: [],
    particles: [],
    shake: 0,
    onEvent: null, // set by main.js: (name) => void — 'kick' | 'goal' | 'whistle' | 'click'
    over: false,
    winner: null, // 'blue' | 'red' | 'draw'
  };
}

function emit(world, name) {
  world.events.push(name);
  if (world.onEvent) world.onEvent(name);
}

/** The x of the goal a team attacks: blue attacks right, red attacks left. */
function goalCenterX(teamKey) {
  return teamKey === 'blue' ? FIELD.x + FIELD.width : FIELD.x;
}

/** Everyone back in formation for a kickoff; `kickingTeam` restarts. */
export function resetKickoff(world, kickingTeam) {
  for (const p of world.players) {
    p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0; p.kickCd = 0;
  }
  // The kicking team's striker starts on the ball.
  const strikerNo = kickingTeam === 'blue' ? 9 : 10;
  const striker = world.players.find((p) => p.team === kickingTeam && p.role === 'out' && p.number === strikerNo);
  world.ball.x = CENTER_X; world.ball.y = CENTER_Y; world.ball.vx = 0; world.ball.vy = 0;
  world.ball.lastTouch = kickingTeam;
  world.ball.trail = [];
  if (striker) {
    striker.x = CENTER_X - TEAMS[kickingTeam].attack * 26;
    striker.y = CENTER_Y;
  }
  world.controlled = world.players.findIndex((p) => p.team === 'blue' && p.role === 'out' && p.number === 9);
}

/** Steer a player toward (tx, ty) at up to `speed`. */
function steer(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return;
  p.vx += (dx / d) * PLAYER.accel * dt;
  p.vy += (dy / d) * PLAYER.accel * dt;
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > speed) { p.vx = (p.vx / sp) * speed; p.vy = (p.vy / sp) * speed; }
}

function nearestOutfielder(world, teamKey) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.team !== teamKey || p.role !== 'out') continue;
    const d = dist(p.x, p.y, world.ball.x, world.ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return { player: best, dist: bestD };
}

/** One kick: strike the ball toward (tx, ty) with `power`. */
function kick(world, p, tx, ty, power) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy) || 1;
  // The ball leaves the foot: place it just clear of the player along the
  // kick direction, so the dribble check cannot eat the shot next step.
  world.ball.x = p.x + (dx / d) * (PLAYER.radius + BALL.radius + 2);
  world.ball.y = p.y + (dy / d) * (PLAYER.radius + BALL.radius + 2);
  world.ball.vx = (dx / d) * power;
  world.ball.vy = (dy / d) * power;
  world.ball.lastTouch = p.team;
  p.kickCd = PLAYER.kickCooldown;
  if (power >= PLAYER.shootPower * 0.9) {
    if (p.team === 'blue') world.stats.shotsBlue += 1;
    else world.stats.shotsRed += 1;
  }
  emit(world, 'kick');
}

/** AI for one outfield player. The controlled blue player is human-driven. */
function aiOutfield(world, p, dt) {
  const ball = world.ball;
  const oppGoalX = goalCenterX(p.team); // the goal this team attacks
  const myGoalX = goalCenterX(p.team === 'blue' ? 'red' : 'blue');
  const { player: chaser, dist: chaseD } = nearestOutfielder(world, p.team);
  const isChaser = chaser === p;
  const myTeamHasBall = ball.lastTouch === p.team;
  const dGoal = dist(ball.x, ball.y, oppGoalX, CENTER_Y);

  if (isChaser) {
    // Chase the ball; shoot when close enough to the opponent's goal.
    const inRange = dGoal < 300;
    const closeToBall = chaseD < PLAYER.radius + BALL.radius + 8;
    if (closeToBall && inRange && p.kickCd <= 0) {
      const corner = CENTER_Y + (world.rng() < 0.5 ? -1 : 1) * (FIELD.goalMouth / 2 - 18);
      kick(world, p, oppGoalX, corner + range(world.rng, -14, 14), PLAYER.shootPower);
      return;
    }
    // Rarely pass to the furthest-forward teammate when pressed.
    if (closeToBall && p.kickCd <= 0 && world.rng() < 0.004) {
      const mates = world.players.filter((q) => q.team === p.team && q.role === 'out' && q !== p);
      const bestMate = mates.reduce(
        (a, b) => (b.x * TEAMS[p.team].attack > a.x * TEAMS[p.team].attack ? b : a),
        mates[0],
      );
      if (bestMate && Math.abs(bestMate.x - p.x) > 120) {
        kick(world, p, bestMate.x, bestMate.y, PLAYER.passPower);
        return;
      }
    }
    steer(p, ball.x, ball.y, PLAYER.outSpeed, dt);
  } else if (myTeamHasBall) {
    // Support: push upfield on the weak side of the ball.
    const upX = ball.x + TEAMS[p.team].attack * 130;
    const sideY = p.homeY < CENTER_Y ? FIELD.y + FIELD.height * 0.22 : FIELD.y + FIELD.height * 0.78;
    steer(p, Math.min(Math.max(upX, FIELD.x + 60), FIELD.x + FIELD.width - 60), sideY, PLAYER.outSpeed * 0.8, dt);
  } else {
    // Defend: drop back toward our own half, between ball and goal.
    const tx = myGoalX + (ball.x - myGoalX) * 0.45;
    const ty = CENTER_Y + (ball.y - CENTER_Y) * 0.6;
    steer(p, tx, ty, PLAYER.outSpeed * 0.85, dt);
  }
}

/** AI for a goalkeeper. */
function aiKeeper(world, p, dt) {
  const ball = world.ball;
  const myGoalX = p.team === 'blue' ? FIELD.x : FIELD.x + FIELD.width;
  const dir = p.team === 'blue' ? 1 : -1; // stand just inside the goal line
  const dBall = dist(p.x, p.y, ball.x, ball.y);
  if (dBall < 170 && ball.lastTouch !== p.team) {
    // Rush out at a loose ball near the goal.
    steer(p, ball.x, ball.y, PLAYER.keeperSpeed, dt);
    if (dBall < PLAYER.keeperRadius + BALL.radius + 6 && p.kickCd <= 0) {
      kick(world, p, CENTER_X + TEAMS[p.team].attack * 300, ball.y < CENTER_Y ? FIELD.y + 90 : FIELD.y + FIELD.height - 90, PLAYER.passPower);
    }
    return;
  }
  // Track the ball along the line, staying goal-side.
  const ty = Math.min(Math.max(ball.y, GOAL_Y0 + 10), GOAL_Y1 - 10);
  steer(p, myGoalX + dir * 26, ty, PLAYER.keeperSpeed, dt);
}

/** Human control: WASD/arrows move, Space shoots at the goal this team attacks. */
function humanControl(world, p, input, dt) {
  let ix = 0;
  let iy = 0;
  if (input.left) ix -= 1;
  if (input.right) ix += 1;
  if (input.up) iy -= 1;
  if (input.down) iy += 1;
  if (ix !== 0 || iy !== 0) {
    const len = Math.hypot(ix, iy);
    const speed = input.sprint ? PLAYER.outSpeed * 1.18 : PLAYER.outSpeed;
    p.vx += (ix / len) * PLAYER.accel * dt;
    p.vy += (iy / len) * PLAYER.accel * dt;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > speed) { p.vx = (p.vx / sp) * speed; p.vy = (p.vy / sp) * speed; }
    p.faceX = ix / len;
    p.faceY = iy / len;
  }
  const dBall = dist(p.x, p.y, world.ball.x, world.ball.y);
  if (input.shoot && p.kickCd <= 0 && dBall < PLAYER.radius + BALL.radius + 26) {
    // Aim at the goal THIS team attacks (not our own).
    const oppGoalX = goalCenterX(p.team);
    const aimY = CENTER_Y + (p.faceY >= 0 ? 1 : -1) * (FIELD.goalMouth / 2 - 24);
    const useY = ix === 0 && iy === 0 ? aimY : CENTER_Y + p.faceY * 60;
    kick(world, p, oppGoalX, useY, PLAYER.shootPower);
  }
}

/** Keep players from standing inside each other. */
function separatePlayers(world) {
  const ps = world.players;
  for (let i = 0; i < ps.length; i += 1) {
    for (let j = i + 1; j < ps.length; j += 1) {
      const a = ps[i];
      const b = ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER.radius * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
      }
    }
  }
}

function clampPlayers(world) {
  for (const p of world.players) {
    p.x = Math.min(Math.max(p.x, FIELD.x - FIELD.goalDepth + 6), FIELD.x + FIELD.width + FIELD.goalDepth - 6);
    p.y = Math.min(Math.max(p.y, FIELD.y + 8), FIELD.y + FIELD.height - 8);
  }
}

/** Move the ball one step. Returns the scoring team, or null. */
function stepBall(world, dt) {
  const ball = world.ball;
  // Dribble: a player overlapping the ball pushes it along.
  for (const p of world.players) {
    const d = dist(p.x, p.y, ball.x, ball.y);
    const min = PLAYER.radius + BALL.radius - 2;
    if (d < min && d > 0.01) {
      const nx = (ball.x - p.x) / d;
      const ny = (ball.y - p.y) / d;
      ball.x = p.x + nx * min;
      ball.y = p.y + ny * min;
      ball.vx = ball.vx * 0.4 + p.vx * PLAYER.dribblePush + nx * 40;
      ball.vy = ball.vy * 0.4 + p.vy * PLAYER.dribblePush + ny * 40;
      ball.lastTouch = p.team;
    }
  }
  const damp = Math.exp(-BALL.friction * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > BALL.maxSpeed) { ball.vx = (ball.vx / sp) * BALL.maxSpeed; ball.vy = (ball.vy / sp) * BALL.maxSpeed; }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Top and bottom walls always bounce.
  if (ball.y < FIELD.y + BALL.radius) { ball.y = FIELD.y + BALL.radius; ball.vy = Math.abs(ball.vy) * BALL.wallBounce; }
  if (ball.y > FIELD.y + FIELD.height - BALL.radius) { ball.y = FIELD.y + FIELD.height - BALL.radius; ball.vy = -Math.abs(ball.vy) * BALL.wallBounce; }

  // End walls: a goal when the ball crosses inside the mouth, else bounce.
  // (No throw-ins — the arcade tempo never stops.)
  const inMouth = ball.y > GOAL_Y0 && ball.y < GOAL_Y1;
  if (ball.x < FIELD.x - BALL.radius) {
    if (inMouth) return 'red'; // red attacks the left goal
    ball.x = FIELD.x - BALL.radius;
    ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
  }
  if (ball.x > FIELD.x + FIELD.width + BALL.radius) {
    if (inMouth) return 'blue'; // blue attacks the right goal
    ball.x = FIELD.x + FIELD.width + BALL.radius;
    ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
  }
  // Trail for the renderer's speed lines.
  if (sp > 320) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > BALL.trail) ball.trail.shift();
  } else if (ball.trail.length > 0) ball.trail.shift();
  return null;
}

function spawnConfetti(world, x, y, teamKey) {
  const colors = teamKey === 'blue'
    ? ['#2b6cff', '#7fb0ff', '#ffffff', '#ffd23e']
    : ['#e5383b', '#ff8a80', '#ffffff', '#ffd23e'];
  for (let i = 0; i < 130; i += 1) {
    world.particles.push({
      x: x + range(world.rng, -30, 30),
      y: y + range(world.rng, -40, 40),
      vx: range(world.rng, -260, 260),
      vy: range(world.rng, -420, -40),
      life: range(world.rng, 1.2, 2.4),
      maxLife: 2.4,
      color: colors[Math.floor(world.rng() * colors.length)],
      size: range(world.rng, 4, 8),
      spin: range(world.rng, -9, 9),
      rot: range(world.rng, 0, Math.PI * 2),
    });
  }
}

function onGoal(world, teamKey) {
  world.score[teamKey] += 1;
  world.lastScorer = teamKey;
  world.scorerName = TEAMS[teamKey].name;
  world.phase = PHASE_CELEBRATE;
  world.phaseT = 0;
  world.shake = 12;
  const gx = teamKey === 'blue' ? FIELD.x + FIELD.width : FIELD.x;
  spawnConfetti(world, gx, CENTER_Y, teamKey);
  emit(world, 'goal');
}

/** Re-pick the controlled blue outfield player: nearest to the ball. */
function updateControlled(world) {
  const { player, dist: d } = nearestOutfielder(world, 'blue');
  if (!player) return;
  const cur = world.players[world.controlled];
  const curD = cur ? dist(cur.x, cur.y, world.ball.x, world.ball.y) : Infinity;
  // Switch only when clearly closer (hysteresis), or the current one is a keeper.
  if (d < curD - 40 || !cur || cur.role !== 'out') {
    world.controlled = world.players.indexOf(player);
  }
}

/** Advance the match one fixed step. `input` is the human input state. */
export function stepWorld(world, input, dt = STEP) {
  world.phaseT += dt;
  // Particles and shake always animate.
  for (const pt of world.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 520 * dt;
    pt.rot += pt.spin * dt;
    pt.life -= dt;
  }
  world.particles = world.particles.filter((pt) => pt.life > 0);
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 22);

  if (world.phase === PHASE_COUNTDOWN) {
    if (world.phaseT >= MATCH.countdownSeconds) {
      world.phase = PHASE_PLAY;
      world.phaseT = 0;
      emit(world, 'whistle');
    }
    return;
  }
  if (world.phase === PHASE_CELEBRATE) {
    stepBall(world, dt);
    if (world.phaseT >= MATCH.goalCelebrateSeconds) {
      resetKickoff(world, world.lastScorer === 'blue' ? 'red' : 'blue');
      world.phase = PHASE_COUNTDOWN;
      world.phaseT = 0;
    }
    return;
  }
  if (world.phase === PHASE_FULLTIME) return;

  // PHASE_PLAY
  world.clock -= dt;
  if (world.clock <= 0) {
    world.clock = 0;
    world.phase = PHASE_FULLTIME;
    world.phaseT = 0;
    world.winner = world.score.blue > world.score.red ? 'blue' : world.score.red > world.score.blue ? 'red' : 'draw';
    world.over = true;
    emit(world, 'whistle');
    return;
  }

  for (const p of world.players) {
    if (p.kickCd > 0) p.kickCd -= dt;
    // Friction when nobody steers.
    p.vx *= PLAYER.friction;
    p.vy *= PLAYER.friction;
  }

  updateControlled(world);
  world.players.forEach((p, i) => {
    if (p.role === 'gk') aiKeeper(world, p, dt);
    else if (p.team === 'blue' && i === world.controlled) humanControl(world, p, input, dt);
    else aiOutfield(world, p, dt);
  });

  for (const p of world.players) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  separatePlayers(world);
  clampPlayers(world);

  const goal = stepBall(world, dt);
  if (goal) onGoal(world, goal);
}

/** Clock as "MM:SS" (the match counts 90:00 down to 00:00). */
export function clockText(world) {
  const total = Math.max(0, Math.ceil(world.clock));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** One-line summary for the full-time screen and the tests. */
export function resultText(world) {
  if (world.winner === 'draw') return 'DRAW';
  return world.winner === 'blue' ? 'AZURE WIN!' : 'CRIMSON WIN!';
}
