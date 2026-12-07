// render.js — everything the player sees: the pitch, the players, the ball,
// the scoreboard, and the title / goal / full-time screens.
import { VIEW, FIELD, MATCH, TEAMS } from './config.js';
import { clockText, resultText, PHASE_COUNTDOWN, PHASE_CELEBRATE, PHASE_FULLTIME } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

const GOAL_Y0 = FIELD.y + (FIELD.height - FIELD.goalMouth) / 2;
const GOAL_Y1 = GOAL_Y0 + FIELD.goalMouth;
const CENTER_X = FIELD.x + FIELD.width / 2;
const CENTER_Y = FIELD.y + FIELD.height / 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx) {
  // Surround, then the pitch itself with mowed stripes.
  ctx.fillStyle = '#237032';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const stripes = 12;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2b8f3e';
    ctx.fillRect(FIELD.x + (i * FIELD.width) / stripes, FIELD.y, FIELD.width / stripes + 1, FIELD.height);
  }
  // Lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD.x, FIELD.y, FIELD.width, FIELD.height);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(CENTER_X, FIELD.y);
  ctx.lineTo(CENTER_X, FIELD.y + FIELD.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTER_X, CENTER_Y, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(CENTER_X, CENTER_Y, 5, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes + goal areas + spots, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? FIELD.x : FIELD.x + FIELD.width;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + dir * 168), CENTER_Y - 138, 168, 276);
    ctx.strokeRect(Math.min(x0, x0 + dir * 62), CENTER_Y - 78, 62, 156);
    ctx.beginPath();
    ctx.arc(x0 + dir * 118, CENTER_Y, 4, 0, Math.PI * 2);
    ctx.fill();
    // Corner arcs: quarter circles that stay inside the field.
    for (const cy of [FIELD.y, FIELD.y + FIELD.height]) {
      const top = cy === FIELD.y;
      const left = side === 0;
      const start = top ? (left ? 0 : Math.PI / 2) : left ? -Math.PI / 2 : Math.PI;
      const end = top ? (left ? Math.PI / 2 : Math.PI) : left ? 0 : (3 * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(side === 0 ? FIELD.x : FIELD.x + FIELD.width, cy, 18, start, end);
      ctx.stroke();
    }
  }
}

function drawGoal(ctx, side) {
  const x = side === 0 ? FIELD.x : FIELD.x + FIELD.width;
  const dir = side === 0 ? -1 : 1;
  // Net: a white grid box sticking out past the goal line.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(Math.min(x, x + dir * FIELD.goalDepth), GOAL_Y0, FIELD.goalDepth, FIELD.goalMouth);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const nx = x + dir * (FIELD.goalDepth * i) / 4;
    ctx.beginPath(); ctx.moveTo(nx, GOAL_Y0); ctx.lineTo(nx, GOAL_Y1); ctx.stroke();
  }
  for (let i = 0; i <= 6; i += 1) {
    const ny = GOAL_Y0 + (FIELD.goalMouth * i) / 6;
    ctx.beginPath(); ctx.moveTo(x, ny); ctx.lineTo(x + dir * FIELD.goalDepth, ny); ctx.stroke();
  }
  // Posts.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 4, GOAL_Y0 - 4, 8, 8);
  ctx.fillRect(x - 4, GOAL_Y1 - 4, 8, 8);
}

function drawBall(ctx, ball) {
  // Trail.
  for (let i = 0; i < ball.trail.length; i += 1) {
    const t = ball.trail[i];
    ctx.fillStyle = `rgba(255,255,255,${0.10 + 0.16 * (i / ball.trail.length)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 4, ball.y + 8, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ball: white with black patches.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.beginPath();
  ctx.arc(ball.x - 2, ball.y - 2, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ball.x + 4, ball.y + 3, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer(ctx, p, isControlled) {
  const team = TEAMS[p.team];
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 11, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring + arrow.
  if (isControlled) {
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 21, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 28);
    ctx.lineTo(p.x - 6, p.y - 38);
    ctx.lineTo(p.x + 6, p.y - 38);
    ctx.closePath();
    ctx.fill();
  }
  // Body: kit colour with a darker ring, white trim. Keepers wear yellow.
  ctx.fillStyle = p.role === 'gk' ? '#ffd23e' : team.color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = p.role === 'gk' ? '#b78a00' : team.dark;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Shirt number.
  ctx.fillStyle = p.role === 'gk' ? '#3a2c00' : '#ffffff';
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x, p.y + 0.5);
}

function drawParticles(ctx, particles) {
  for (const pt of particles) {
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot);
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size * 0.6);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, world) {
  const w = 430;
  const h = 52;
  const x = (VIEW.width - w) / 2;
  const y = 10;
  ctx.fillStyle = 'rgba(10,18,32,0.88)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Team names.
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillStyle = '#7fb0ff';
  ctx.fillText('AZURE', x + 78, y + h / 2);
  ctx.fillStyle = '#ff8a80';
  ctx.fillText('CRIMSON', x + w - 78, y + h / 2);
  // Score.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillText(`${world.score.blue} - ${world.score.red}`, x + w / 2, y + h / 2 - 1);
  // Clock under the score.
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(clockText(world), x + w / 2, y + h - 12);
  // Shot counts, small, at the ends.
  ctx.font = '11px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText(`shots ${world.stats.shotsBlue}`, x + 78, y + h - 12);
  ctx.fillText(`shots ${world.stats.shotsRed}`, x + w - 78, y + h - 12);
}

function banner(ctx, title, sub, color) {
  const w = 560;
  const h = 110;
  const x = (VIEW.width - w) / 2;
  const y = 250;
  ctx.fillStyle = 'rgba(10,18,32,0.86)';
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.font = 'bold 52px Arial, sans-serif';
  ctx.fillText(title, VIEW.width / 2, y + 42);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px Arial, sans-serif';
  ctx.fillText(sub, VIEW.width / 2, y + 84);
}

function drawTitle(ctx) {
  ctx.fillStyle = 'rgba(6,12,24,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 74px Arial, sans-serif';
  ctx.fillText('STRIKER SHOWDOWN', VIEW.width / 2, 220);
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px Arial, sans-serif';
  ctx.fillText('90 seconds. One ball. Beat Crimson FC.', VIEW.width / 2, 292);
  ctx.font = '20px Arial, sans-serif';
  ctx.fillStyle = '#cfe0ff';
  ctx.fillText('Move: WASD or Arrow keys   •   Shoot: SPACE   •   Sprint: SHIFT', VIEW.width / 2, 352);
  ctx.fillText('You control the ringed Azure player — nearest to the ball.', VIEW.width / 2, 384);
  ctx.fillText('M: mute   •   R: play again after full time', VIEW.width / 2, 412);
  // Start button.
  const bw = 260;
  const bh = 64;
  const bx = (VIEW.width - bw) / 2;
  const by = 440;
  ctx.fillStyle = '#2b6cff';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText('KICK OFF  ▶', VIEW.width / 2, by + bh / 2 + 1);
  ctx.font = '16px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('or press ENTER', VIEW.width / 2, by + bh + 30);
}

function drawFullTime(ctx, world) {
  ctx.fillStyle = 'rgba(6,12,24,0.78)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const win = world.winner === 'blue';
  const draw = world.winner === 'draw';
  ctx.fillStyle = win ? '#ffd23e' : draw ? '#ffffff' : '#ff8a80';
  ctx.font = 'bold 68px Arial, sans-serif';
  ctx.fillText(resultText(world), VIEW.width / 2, 230);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px Arial, sans-serif';
  ctx.fillText(`AZURE ${world.score.blue}  —  ${world.score.red} CRIMSON`, VIEW.width / 2, 310);
  ctx.font = '20px Arial, sans-serif';
  ctx.fillStyle = '#cfe0ff';
  ctx.fillText(`Shots: Azure ${world.stats.shotsBlue}  •  Crimson ${world.stats.shotsRed}`, VIEW.width / 2, 372);
  ctx.fillText(win ? 'The crowd goes wild. Champions of the 90 seconds!' : draw ? 'Dead even — a rematch is the only answer.' : 'Crimson take this one. Run it back!', VIEW.width / 2, 408);
  // Play-again button.
  const bw = 300;
  const bh = 62;
  const bx = (VIEW.width - bw) / 2;
  const by = 460;
  ctx.fillStyle = '#2b6cff';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('PLAY AGAIN  (R)', VIEW.width / 2, by + bh / 2 + 1);
}

/** Draw one frame. `screen` is the UI screen; the world carries the match. */
export function render(ctx, world, screen, muted = false) {
  ctx.save();
  if (world.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
  }
  drawPitch(ctx);
  drawGoal(ctx, 0);
  drawGoal(ctx, 1);
  // Players, goalkeepers last so they sit on top near the goal.
  const outfield = world.players.filter((p) => p.role !== 'gk');
  const keepers = world.players.filter((p) => p.role === 'gk');
  for (const p of outfield) {
    const idx = world.players.indexOf(p);
    drawPlayer(ctx, p, screen === SCREEN_PLAY && idx === world.controlled);
  }
  for (const p of keepers) drawPlayer(ctx, p, false);
  drawBall(ctx, world.ball);
  drawParticles(ctx, world.particles);
  ctx.restore();

  drawScoreboard(ctx, world);

  if (muted) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText('MUTED  (M)', VIEW.width - 18, 36);
  }

  if (screen === SCREEN_TITLE) drawTitle(ctx);
  if (world.phase === PHASE_COUNTDOWN && screen === SCREEN_PLAY) {
    const n = Math.ceil(MATCH.countdownSeconds - world.phaseT);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 96px Arial, sans-serif';
    ctx.fillText(n > 0 ? String(n) : 'GO!', VIEW.width / 2, 330);
  }
  if (world.phase === PHASE_CELEBRATE) {
    banner(ctx, 'GOAL!', `${world.scorerName} scores — ${world.score.blue} : ${world.score.red}`, world.lastScorer === 'blue' ? '#7fb0ff' : '#ff8a80');
  }
  if (screen === SCREEN_OVER || world.phase === PHASE_FULLTIME) drawFullTime(ctx, world);
}
