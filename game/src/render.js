// Drawing only: the world's state and the current screen in, pixels out.
// The 1280x720 playfield is scaled to fit the window and centred, the
// margin filled with the backdrop colour. Flat shapes and canvas text;
// the only unseeded randomness here is the one-frame screen shake while
// a goal is celebrated, which never touches the simulation.

import { BALL, FIELD, FONT, GOAL, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_CELEBRATE = 'celebrate';
export const SCREEN_OVER = 'over';

function fmtClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, baseline = 'alphabetic') {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function drawPitch() {
    // Mowing stripes, then the surround.
    const stripeWidth = (PITCH.right - PITCH.left) / 12;
    for (let i = 0; i < 12; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.stripeA : PALETTE.stripeB;
      context.fillRect(PITCH.left + i * stripeWidth, PITCH.top, stripeWidth + 1, PITCH.bottom - PITCH.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    // Boundary.
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(FIELD.width / 2, PITCH.top);
    context.lineTo(FIELD.width / 2, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(FIELD.width / 2, FIELD.height / 2, 80, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(FIELD.width / 2, FIELD.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const edge = side === 0 ? PITCH.left : PITCH.right;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(edge, edge + dir * 150), FIELD.height / 2 - 150, 150, 300);
      context.strokeRect(Math.min(edge, edge + dir * 60), FIELD.height / 2 - 90, 60, 180);
      context.beginPath();
      context.arc(edge + dir * 105, FIELD.height / 2, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Corner arcs: quarter circles that stay inside the pitch.
    const corners = [
      [PITCH.left, PITCH.top, 0],
      [PITCH.right, PITCH.top, Math.PI / 2],
      [PITCH.right, PITCH.bottom, Math.PI],
      [PITCH.left, PITCH.bottom, -Math.PI / 2],
    ];
    for (const [cx, cy, start] of corners) {
      context.beginPath();
      context.arc(cx, cy, 25, start, start + Math.PI / 2);
      context.stroke();
    }
    // Goals: nets drawn outside the pitch, on the goal line.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.left - GOAL.depth : PITCH.right;
      context.strokeStyle = PALETTE.line;
      context.lineWidth = 3;
      context.strokeRect(gx, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
      context.strokeStyle = 'rgba(244, 248, 244, 0.45)';
      context.lineWidth = 1;
      for (let y = GOAL.mouthTop + 14; y < GOAL.mouthBottom; y += 14) {
        context.beginPath();
        context.moveTo(gx, y);
        context.lineTo(gx + GOAL.depth, y);
        context.stroke();
      }
      for (let x = gx + 12; x < gx + GOAL.depth; x += 12) {
        context.beginPath();
        context.moveTo(x, GOAL.mouthTop);
        context.lineTo(x, GOAL.mouthBottom);
        context.stroke();
      }
    }
  }

  function drawPlayer(p, controlled) {
    const team = TEAMS[p.team];
    const radius = p.role === 'gk' ? PLAYER.keeperRadius : PLAYER.radius;
    const kit = p.role === 'gk' ? team.keeperKit : team.kit;
    if (controlled) {
      context.strokeStyle = PALETTE.controlRing;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, radius + 7, 0, Math.PI * 2);
      context.stroke();
      // A small arrow above the player you control.
      context.fillStyle = PALETTE.controlRing;
      context.beginPath();
      context.moveTo(p.x, p.y - radius - 16);
      context.lineTo(p.x - 8, p.y - radius - 26);
      context.lineTo(p.x + 8, p.y - radius - 26);
      context.closePath();
      context.fill();
    }
    context.fillStyle = kit;
    context.beginPath();
    context.arc(p.x, p.y, radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = team.kitDark;
    context.lineWidth = 2;
    context.stroke();
    text(String(p.num), p.x, p.y, 15, team.text, 'center', 'middle');
    if (controlled && p.stamina < PLAYER.tiredBelow) {
      // A tired player shows a short stamina bar.
      const w = 34;
      context.fillStyle = 'rgba(0,0,0,0.55)';
      context.fillRect(p.x - w / 2, p.y + radius + 6, w, 5);
      context.fillStyle = p.stamina > 12 ? PALETTE.gold : '#e5534b';
      context.fillRect(p.x - w / 2, p.y + radius + 6, (w * p.stamina) / PLAYER.staminaMax, 5);
    }
  }

  function drawBall(state) {
    const b = state.ball;
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(b.x + 3, b.y + 4, BALL.radius, BALL.radius * 0.6, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(b.x, b.y, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ballMark;
    context.beginPath();
    context.arc(b.x - 2, b.y - 2, 3, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(b.x + 3, b.y + 3, 2, 0, Math.PI * 2);
    context.fill();
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      context.save();
      context.translate(c.x, c.y);
      context.rotate(c.rot);
      context.globalAlpha = Math.max(0, Math.min(1, c.life));
      context.fillStyle = c.colour;
      context.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawScoreboard(state) {
    const cx = FIELD.width / 2;
    const w = 430;
    const h = 52;
    const x = cx - w / 2;
    const y = 14;
    context.fillStyle = 'rgba(13, 26, 19, 0.85)';
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, w, h);
    text('AZU', cx - 150, y + 33, 22, '#7db4ff', 'center');
    text(String(state.score[0]), cx - 105, y + 33, 26, PALETTE.text, 'center');
    text(fmtClock(state.clock), cx, y + 33, 26, PALETTE.text, 'center');
    text(String(state.score[1]), cx + 105, y + 33, 26, PALETTE.text, 'center');
    text('CRI', cx + 150, y + 33, 22, '#ff8a8a', 'center');
    text(`SHOTS ${state.shots[0]} - ${state.shots[1]}`, cx, y + h + 18, 14, PALETTE.muted, 'center');
    if (state.muted) {
      text('MUTED (M)', FIELD.width - 24, y + 33, 18, PALETTE.gold, 'right');
    }
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(13, 26, 19, 0.92)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 66, 44, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 112 + i * 32, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 22, PALETTE.gold, 'center');
  }

  /** Paint one frame: the pitch, the players, the ball, the scoreboard,
   * and a panel for the screen the game is on. */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // One frame of shake while a goal is celebrated (render only).
    const shake = screen === SCREEN_CELEBRATE ? 9 : 0;
    const ox = shake ? (Math.random() - 0.5) * shake : 0;
    const oy = shake ? (Math.random() - 0.5) * shake : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + ox * view.scale, view.y + oy * view.scale);
    drawPitch();
    for (let i = 0; i < state.players.length; i += 1) {
      drawPlayer(state.players[i], screen === SCREEN_PLAY && i === state.controlled);
    }
    drawBall(state);
    if (screen === SCREEN_CELEBRATE) drawConfetti(state);
    drawScoreboard(state);

    if (screen === SCREEN_TITLE) {
      drawPanel('STRIKER SHOWDOWN', [
        'You are Azure FC against Crimson FC — 90 seconds, 4-a-side.',
        'Move with WASD or the arrow keys. Space shoots, Shift sprints.',
        'Control passes to the blue player nearest the ball. M mutes.',
      ], 'Press Enter to kick off');
    } else if (screen === SCREEN_CELEBRATE) {
      const scorer = state.celebrateScorer === 0 ? 'AZURE' : 'CRIMSON';
      text('GOAL!', FIELD.width / 2, FIELD.height / 2 - 40, 92, PALETTE.gold, 'center');
      text(`${scorer} scores — ${state.score[0]} : ${state.score[1]}`, FIELD.width / 2, FIELD.height / 2 + 24, 28, PALETTE.text, 'center');
    } else if (screen === SCREEN_OVER) {
      const won = state.score[0] > state.score[1];
      const lost = state.score[0] < state.score[1];
      const result = won ? 'YOU WIN!' : lost ? 'YOU LOSE' : 'DRAW';
      drawPanel(result, [
        `Full time: Azure ${state.score[0]} - ${state.score[1]} Crimson`,
        `Shots: ${state.shots[0]} - ${state.shots[1]}`,
        won ? 'Champions of the 90 seconds.' : lost ? 'Crimson take this one — run it back.' : 'Dead even. One more match?',
      ], 'Press R to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
