// The match itself: state, physics, AI, goals and the clock. No drawing and
// no browser in here: step() advances one fixed step and returns what
// happened as bit flags, so the caller can react (sounds, screens) without
// the world knowing about them. All randomness comes from the seeded
// generator passed in, so the same seed always plays the same match.

import {
  BALL, CELEBRATE_SECONDS, FIELD, GOAL, MATCH_SECONDS, NUMBERS, PITCH, PLAYER, STEP, TEAMS,
} from './config.js';

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_CELEBRATE = 'celebrate';
export const PHASE_OVER = 'over';

export const EVENT_GOAL = 1;
export const EVENT_SHOT = 2;
export const EVENT_POST = 4;
export const EVENT_OVER = 8;
export const EVENT_SAVE = 16;

const CONFETTI_COUNT = 130;

/** Kickoff spots: goalkeeper, two defenders, one forward (the forward takes the kickoff). */
function formationSpots(team, kicksOff) {
  const left = team === 0;
  const gx = left ? PITCH.left + 35 : PITCH.right - 35;
  const dx = left ? PITCH.left + 280 : PITCH.right - 280;
  const fx = kicksOff ? FIELD.width / 2 + (left ? -28 : 28) : FIELD.width / 2 + (left ? -105 : 105);
  return [
    { x: gx, y: FIELD.height / 2 },
    { x: dx, y: 210 },
    { x: dx, y: 510 },
    { x: fx, y: FIELD.height / 2 },
  ];
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let slot = 0; slot < 4; slot += 1) {
      players.push({
        team,
        num: NUMBERS[team][slot],
        role: slot === 0 ? 'gk' : 'out',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        hx: 0,
        hy: 0,
        stamina: PLAYER.staminaMax,
        cooldown: 0,
        facing: team === 0 ? 1 : -1,
      });
    }
  }
  const ball = { x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0, shotGrace: 0 };
  const state = {
    phase: PHASE_TITLE,
    clock: MATCH_SECONDS,
    score: [0, 0],
    shots: [0, 0],
    players,
    ball,
    confetti: [],
    celebrateTimer: 0,
    celebrateScorer: -1,
    lastGoalTeam: 0,
    kickoffTeam: 0,
    controlled: 3,
    elapsed: 0,
    muted: false,
  };

  function placeFormation(kickoffTeam) {
    for (let team = 0; team < 2; team += 1) {
      const spots = formationSpots(team, team === kickoffTeam);
      for (let slot = 0; slot < 4; slot += 1) {
        const p = players[team * 4 + slot];
        p.x = spots[slot].x;
        p.y = spots[slot].y;
        p.hx = spots[slot].x;
        p.hy = spots[slot].y;
        p.vx = 0;
        p.vy = 0;
        p.stamina = PLAYER.staminaMax;
        p.cooldown = 0;
        p.facing = team === 0 ? 1 : -1;
      }
    }
    ball.x = FIELD.width / 2;
    ball.y = FIELD.height / 2;
    ball.vx = 0;
    ball.vy = 0;
    ball.shotGrace = 0;
  }

  function reset() {
    state.phase = PHASE_TITLE;
    state.clock = MATCH_SECONDS;
    state.score = [0, 0];
    state.shots = [0, 0];
    state.confetti = [];
    state.celebrateTimer = 0;
    state.celebrateScorer = -1;
    state.kickoffTeam = 0;
    state.controlled = 3;
    state.elapsed = 0;
    placeFormation(0);
  }

  function startMatch() {
    reset();
    state.phase = PHASE_PLAY;
  }

  function kickoff(team) {
    state.kickoffTeam = team;
    placeFormation(team);
    state.phase = PHASE_PLAY;
  }

  /** The goal the team attacks: team 0 attacks the right goal, team 1 the left. */
  function attackGoalX(team) {
    return team === 0 ? PITCH.right : PITCH.left;
  }

  /** Where a shot is aimed: one of the two corners of the mouth, with a
   * little wobble, so a shot beats the keeper when he is caught the
   * wrong side — a shot straight down the middle is a gift to him. */
  function goalMouthY() {
    const corner = random() < 0.5 ? GOAL.mouthTop + 22 : GOAL.mouthBottom - 22;
    return corner + (random() - 0.5) * 40;
  }

  /** Strike the ball from a player toward a point: the ball is placed just
   * outside the player's radius first, so a dribble never swallows a shot. */
  function strike(player, aimX, aimY, speed, countShot) {
    const dx = aimX - player.x;
    const dy = aimY - player.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const radius = (player.role === 'gk' ? PLAYER.keeperRadius : PLAYER.radius) + BALL.radius + 2;
    ball.x = player.x + ux * radius;
    ball.y = player.y + uy * radius;
    ball.vx = ux * speed;
    ball.vy = uy * speed;
    // A struck ball gets a brief grace: it passes through outfield players
    // for a few frames, so a defender standing on the shooter cannot smother
    // every shot point-blank. Goalkeepers can still save.
    ball.shotGrace = 0.08;
    player.cooldown = PLAYER.shotCooldown;
    player.facing = ux >= 0 ? 1 : -1;
    if (countShot) state.shots[player.team] += 1;
    return EVENT_SHOT;
  }

  function nearestToBall(team, outfieldOnly) {
    let best = null;
    let bestDist = Infinity;
    for (const p of players) {
      if (p.team !== team) continue;
      if (outfieldOnly && p.role !== 'out') continue;
      const d = distance(p.x, p.y, ball.x, ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return { player: best, dist: bestDist };
  }

  function teamHasBall(team) {
    return nearestToBall(team, false).dist < PLAYER.touchDistance;
  }

  function movePlayer(player, mx, my, sprint, dt) {
    const speedBase = player.role === 'gk' ? PLAYER.keeperSpeed : PLAYER.walkSpeed;
    const sprinting = sprint && player.stamina > 0 && (mx !== 0 || my !== 0);
    if (sprinting) player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    else player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
    let speed = speedBase;
    if (sprinting) speed = PLAYER.sprintSpeed;
    if (player.role === 'gk' && player.diving) speed = PLAYER.diveSpeed;
    if (player.stamina < PLAYER.tiredBelow) speed *= PLAYER.tiredFactor;
    const len = Math.hypot(mx, my);
    const wantX = len > 0 ? (mx / len) * speed : 0;
    const wantY = len > 0 ? (my / len) * speed : 0;
    const blend = Math.min(1, 12 * dt);
    player.vx += (wantX - player.vx) * blend;
    player.vy += (wantY - player.vy) * blend;
    player.x = clamp(player.x + player.vx * dt, PITCH.left, PITCH.right);
    player.y = clamp(player.y + player.vy * dt, PITCH.top, PITCH.bottom);
    if (mx !== 0) player.facing = mx > 0 ? 1 : -1;
  }

  function steerToward(player, tx, ty, sprint, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const len = Math.hypot(dx, dy);
    if (len < 6) {
      movePlayer(player, 0, 0, false, dt);
      return;
    }
    movePlayer(player, dx / len, dy / len, sprint, dt);
  }

  /** One AI-controlled player: chase, support, dribble, pass or shoot. */
  function aiControl(player, dt) {
    const goalX = attackGoalX(player.team);
    const goalY = FIELD.height / 2;
    const myBall = nearestToBall(player.team, false);
    const carrying = myBall.player === player && myBall.dist < PLAYER.touchDistance;
    const weHaveIt = teamHasBall(player.team);

    if (player.role === 'gk') {
      // The keeper holds a guard spot a little way toward the ball from the
      // centre of the goal — he never commits fully to the ball's height,
      // so a shot to the far corner can beat him.
      const guardY = clamp(FIELD.height / 2 + (ball.y - FIELD.height / 2) * 0.5, 330, 390);
      const guardX = player.team === 0 ? PITCH.left + 18 : PITCH.right - 18;
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      // A shot is a fast ball heading at this keeper's goal. The keeper
      // freezes for a beat when the shot starts (reaction time), then dives
      // at where the ball will cross the line — recomputed every step so a
      // deflection mid-flight does not leave him diving at thin air.
      if (player.prevBallSpeed === undefined) player.prevBallSpeed = 0;
      if (player.freeze === undefined) player.freeze = 0;
      if (player.diving === undefined) player.diving = false;
      if (player.diveTarget === undefined) player.diveTarget = FIELD.height / 2;
      const towardGoal = player.team === 0 ? ball.vx < -100 : ball.vx > 100;
      const ballNear = player.team === 0 ? ball.x < PITCH.left + 600 : ball.x > PITCH.right - 600;
      if (ballSpeed > 400 && towardGoal && ballNear) {
        if (!player.diving) player.freeze = 0.1;
        player.diving = true;
        const goalX = player.team === 0 ? PITCH.left : PITCH.right;
        const timeToGoal = ball.vx !== 0 ? (goalX - ball.x) / ball.vx : 0;
        player.diveTarget = clamp(
          ball.y + ball.vy * Math.max(0, timeToGoal),
          GOAL.mouthTop + 10,
          GOAL.mouthBottom - 10,
        );
      } else {
        player.diving = false;
      }
      player.prevBallSpeed = ballSpeed;
      if (player.freeze > 0) {
        player.freeze -= dt;
        return { mx: 0, my: 0, shoot: false, sprint: false };
      }
      if (player.diving) {
        const dy = player.diveTarget - player.y;
        return { mx: 0, my: Math.abs(dy) > 4 ? Math.sign(dy) : 0, shoot: false, sprint: false };
      }
      // A loose slow ball right in front of the goal: rush out and smother
      // it — but never when an attacker is standing over the ball, or the
      // keeper ends up camped on top of the shooter and smothers every shot.
      let foeNearBall = Infinity;
      for (const foe of players) {
        if (foe.team === player.team) continue;
        foeNearBall = Math.min(foeNearBall, distance(foe.x, foe.y, ball.x, ball.y));
      }
      const looseNearGoal = ballSpeed < 260 && foeNearBall > 70 && distance(ball.x, ball.y, guardX, guardY) < 120;
      if (looseNearGoal) {
        return { mx: (ball.x - player.x) / 200, my: (ball.y - player.y) / 200, shoot: false, sprint: true };
      }
      // Otherwise hold the guard spot on the line, drifting back to it.
      const dxg = guardX - player.x;
      const dyg = guardY - player.y;
      return {
        mx: Math.abs(dxg) > 6 ? Math.sign(dxg) : 0,
        my: Math.abs(dyg) > 8 ? Math.sign(dyg) : 0,
        shoot: false,
        sprint: false,
      };
    }

    if (carrying) {
      const distGoal = distance(player.x, player.y, goalX, goalY);
      // A marker breathing down the carrier's neck: pass to the most open teammate.
      let nearestFoe = Infinity;
      for (const foe of players) {
        if (foe.team === player.team) continue;
        nearestFoe = Math.min(nearestFoe, distance(player.x, player.y, foe.x, foe.y));
      }
      if (nearestFoe < 55) {
        let bestMate = null;
        let bestRoom = -1;
        for (const mate of players) {
          if (mate.team !== player.team || mate === player || mate.role === 'gk') continue;
          let foeNear = Infinity;
          for (const foe of players) {
            if (foe.team === player.team) continue;
            foeNear = Math.min(foeNear, distance(mate.x, mate.y, foe.x, foe.y));
          }
          const upfield = player.team === 0 ? mate.x : FIELD.width - mate.x;
          const room = foeNear + upfield * 0.4;
          if (room > bestRoom) {
            bestRoom = room;
            bestMate = mate;
          }
        }
        if (bestMate !== null) {
          return { mx: 0, my: 0, shoot: false, sprint: false, passTo: bestMate };
        }
      }
      // Close enough to shoot: pick a corner and let fly. From further out
      // the keeper has time to get set, so hold the ball and dribble in.
      if (distGoal < 360 && player.cooldown <= 0) {
        // Only shoot with a real angle at the goal: from right on the goal
        // line the shot would run along it, not into the net.
        const lineGap = Math.abs(player.x - goalX);
        if (lineGap > 100) {
          const corner = random() < 0.5 ? GOAL.mouthTop + 22 : GOAL.mouthBottom - 22;
          const aimY = corner + (random() - 0.5) * 40;
          return { mx: 0, my: 0, shoot: true, sprint: false, aimX: goalX, aimY };
        }
      }
      // Dribble at the goal, veering away from the nearest defender.
      let mx = (goalX - player.x) / distGoal;
      let my = (goalY - player.y) / distGoal;
      let closestFoe = null;
      let closestDist = Infinity;
      for (const foe of players) {
        if (foe.team === player.team) continue;
        const d = distance(player.x, player.y, foe.x, foe.y);
        if (d < closestDist) {
          closestDist = d;
          closestFoe = foe;
        }
      }
      if (closestFoe !== null && closestDist < 70) {
        const away = Math.sign(player.y - closestFoe.y) || (random() < 0.5 ? -1 : 1);
        my += away * 0.7;
        const l = Math.hypot(mx, my) || 1;
        mx /= l;
        my /= l;
      }
      return { mx, my, shoot: false, sprint: closestDist > 120 };
    }

    if (weHaveIt) {
      // Support: push upfield and wide while a teammate carries the ball.
      const upfield = player.team === 0 ? 1 : -1;
      const tx = clamp(player.hx + upfield * 150, PITCH.left + 40, PITCH.right - 40);
      const ty = clamp(player.hy + (player.num % 2 === 0 ? -60 : 60), PITCH.top + 40, PITCH.bottom - 40);
      const dx = tx - player.x;
      const dy = ty - player.y;
      const len = Math.hypot(dx, dy) || 1;
      return { mx: dx / len, my: dy / len, shoot: false, sprint: false };
    }

    // Opponents have it: the nearest presses the carrier, the rest drop back.
    const foeBall = nearestToBall(1 - player.team, false);
    if (foeBall.player !== null && myBall.player === player && myBall.dist < 320) {
      const dx = ball.x - player.x;
      const dy = ball.y - player.y;
      const len = Math.hypot(dx, dy) || 1;
      return { mx: dx / len, my: dy / len, shoot: false, sprint: true };
    }
    const backX = player.team === 0 ? player.hx - 60 : player.hx + 60;
    const tx = clamp(backX, PITCH.left + 30, PITCH.right - 30);
    const ty = clamp(player.hy + (ball.y - FIELD.height / 2) * 0.25, PITCH.top + 30, PITCH.bottom - 30);
    const dx = tx - player.x;
    const dy = ty - player.y;
    const len = Math.hypot(dx, dy) || 1;
    if (len < 8) return { mx: 0, my: 0, shoot: false, sprint: false };
    return { mx: dx / len, my: dy / len, shoot: false, sprint: false };
  }

  function applyControl(player, control, dt) {
    if (control.passTo) {
      const mate = control.passTo;
      const leadX = mate.x + mate.vx * 0.25;
      const leadY = mate.y + mate.vy * 0.25;
      return strike(player, leadX, leadY, BALL.passSpeed, false);
    }
    if (control.shoot && player.cooldown <= 0) {
      const aimX = control.aimX !== undefined ? control.aimX : attackGoalX(player.team);
      const aimY = control.aimY !== undefined ? control.aimY : goalMouthY();
      return strike(player, aimX, aimY, BALL.shotSpeed, true);
    }
    movePlayer(player, control.mx || 0, control.my || 0, control.sprint || false, dt);
    return 0;
  }

  function spawnConfetti(x, y) {
    state.confetti = [];
    const colours = ['#ffd60a', '#ff5d8f', '#4cc9f0', '#80ed99', '#f72585', '#ffffff'];
    for (let i = 0; i < CONFETTI_COUNT; i += 1) {
      state.confetti.push({
        x: x + (random() - 0.5) * 90,
        y: y + (random() - 0.5) * 70,
        vx: (random() - 0.5) * 420,
        vy: -80 - random() * 320,
        size: 4 + random() * 6,
        colour: colours[Math.floor(random() * colours.length)],
        rot: random() * Math.PI * 2,
        spin: (random() - 0.5) * 12,
        life: 1.6 + random() * 1.2,
      });
    }
  }

  function updateConfetti(dt) {
    for (const c of state.confetti) {
      c.vy += 520 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
      c.life -= dt;
    }
    state.confetti = state.confetti.filter((c) => c.life > 0 && c.y < FIELD.height + 30);
  }

  function ballStep(dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.shotGrace > 0) ball.shotGrace = Math.max(0, ball.shotGrace - dt);
    const damp = Math.pow(BALL.friction, dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (Math.abs(ball.vx) < 2) ball.vx = 0;
    if (Math.abs(ball.vy) < 2) ball.vy = 0;
  }

  function wallStep() {
    let events = 0;
    const inMouth = ball.y > GOAL.mouthTop && ball.y < GOAL.mouthBottom;
    // Top and bottom walls always bounce.
    if (ball.y - BALL.radius < PITCH.top) {
      ball.y = PITCH.top + BALL.radius;
      ball.vy = Math.abs(ball.vy) * BALL.wallBounce;
      if (Math.abs(ball.vy) > 200) events |= EVENT_POST;
    } else if (ball.y + BALL.radius > PITCH.bottom) {
      ball.y = PITCH.bottom - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * BALL.wallBounce;
      if (Math.abs(ball.vy) > 200) events |= EVENT_POST;
    }
    // The goal mouths are open: crossing the line inside the mouth is a goal.
    // The scoring team is recorded on the state for the caller to read.
    if (inMouth && ball.x > PITCH.right) {
      state.lastGoalTeam = 0;
      return EVENT_GOAL;
    }
    if (inMouth && ball.x < PITCH.left) {
      state.lastGoalTeam = 1;
      return EVENT_GOAL;
    }
    // The side walls bounce — but not inside the goal mouths, which are open.
    if (ball.x - BALL.radius < PITCH.left && !inMouth) {
      ball.x = PITCH.left + BALL.radius;
      ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
      if (Math.abs(ball.vx) > 200) events |= EVENT_POST;
    } else if (ball.x + BALL.radius > PITCH.right && !inMouth) {
      ball.x = PITCH.right - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
      if (Math.abs(ball.vx) > 200) events |= EVENT_POST;
    }
    // The posts: small circles at the four mouth corners.
    const posts = [
      { x: PITCH.left, y: GOAL.mouthTop },
      { x: PITCH.left, y: GOAL.mouthBottom },
      { x: PITCH.right, y: GOAL.mouthTop },
      { x: PITCH.right, y: GOAL.mouthBottom },
    ];
    for (const post of posts) {
      const dx = ball.x - post.x;
      const dy = ball.y - post.y;
      const dist = Math.hypot(dx, dy);
      const min = BALL.radius + GOAL.postRadius;
      if (dist > 0 && dist < min) {
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = post.x + nx * min;
        ball.y = post.y + ny * min;
        const into = ball.vx * nx + ball.vy * ny;
        if (into < 0) {
          ball.vx -= 1.8 * into * nx;
          ball.vy -= 1.8 * into * ny;
          if (Math.abs(into) > 150) events |= EVENT_POST;
        }
      }
    }
    return events;
  }

  function playerBallStep() {
    // The closest player to a slow ball traps it and dribbles; a fast ball
    // is deflected by whoever it hits.
    let owner = null;
    let ownerDist = Infinity;
    for (const p of players) {
      const d = distance(p.x, p.y, ball.x, ball.y);
      if (d < ownerDist) {
        ownerDist = d;
        owner = p;
      }
    }
    if (owner === null) return;
    // During a shot's grace, the ball passes through outfield players
    // (goalkeepers can still save it).
    if (ball.shotGrace > 0 && owner.role !== 'gk') return;
    const pr = owner.role === 'gk' ? PLAYER.keeperRadius : PLAYER.radius;
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    // A fast ball (a shot) only counts as saved when it truly touches the
    // keeper; a slow ball is trapped with a friendlier reach so dribbling
    // stays glued to the carrier's feet.
    const reach = ballSpeed >= 300 && owner.role === 'gk' ? pr + BALL.radius : pr + BALL.radius + 6;
    if (ownerDist < reach) {
      if (ballSpeed < 170) {
        const fx = owner.vx !== 0 || owner.vy !== 0 ? owner.vx : owner.facing * 10;
        const fy = owner.vy !== 0 ? owner.vy : 0;
        const fl = Math.hypot(fx, fy) || 1;
        ball.x = owner.x + (fx / fl) * (pr + BALL.radius + 1);
        ball.y = owner.y + (fy / fl) * (pr + BALL.radius + 1);
        ball.vx = owner.vx * 0.95;
        ball.vy = owner.vy * 0.95;
      } else {
        const dx = ball.x - owner.x;
        const dy = ball.y - owner.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = dx / len;
        const ny = dy / len;
        ball.x = owner.x + nx * (pr + BALL.radius + 1);
        ball.y = owner.y + ny * (pr + BALL.radius + 1);
        const into = ball.vx * nx + ball.vy * ny;
        if (into < 0) {
          ball.vx -= 1.6 * into * nx;
          ball.vy -= 1.6 * into * ny;
          ball.vx += owner.vx * 0.35;
          ball.vy += owner.vy * 0.35;
        }
        // A keeper parries a hard shot away from his goal instead of
        // dropping it at his feet for a tap-in: a strong clearance up the
        // field, so a saved shot does not become a rebound goal.
        if (owner.role === 'gk' && ballSpeed >= 300) {
          const clearX = owner.team === 0 ? 1 : -1;
          ball.vx = clearX * (550 + random() * 150);
          ball.vy = (random() - 0.5) * 320;
        }
      }
    }
  }

  function updateControlled() {
    const current = players[state.controlled];
    const challenger = nearestToBall(0, true);
    if (challenger.player === null) return;
    const currentDist = distance(current.x, current.y, ball.x, ball.y);
    const challengerIndex = players.indexOf(challenger.player);
    if (challengerIndex !== state.controlled && challenger.dist < currentDist - 25) {
      state.controlled = challengerIndex;
    }
  }

  function scoreGoal(scoringTeam) {
    state.score[scoringTeam] += 1;
    state.celebrateScorer = scoringTeam;
    state.celebrateTimer = CELEBRATE_SECONDS;
    state.phase = PHASE_CELEBRATE;
    const gx = scoringTeam === 0 ? PITCH.right : PITCH.left;
    spawnConfetti(gx, FIELD.height / 2);
  }

  /**
   * One fixed step. `human` is the controlled player's input
   * ({ mx, my, shoot, sprint }) or null, which runs the title attract mode.
   * Returns event flags: goal, shot, post, over, save.
   */
  function step(dt, human) {
    let events = 0;
    state.elapsed += dt;

    if (state.phase === PHASE_TITLE) {
      for (const p of players) steerToward(p, p.hx, p.hy, false, dt);
      return 0;
    }

    if (state.phase === PHASE_CELEBRATE) {
      updateConfetti(dt);
      state.celebrateTimer -= dt;
      if (state.celebrateTimer <= 0) {
        kickoff(1 - state.celebrateScorer);
      }
      return 0;
    }

    if (state.phase === PHASE_OVER) {
      updateConfetti(dt);
      return 0;
    }

    // Play: the clock only runs while the ball is live.
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = PHASE_OVER;
      return EVENT_OVER;
    }

    for (const p of players) {
      if (p.cooldown > 0) p.cooldown = Math.max(0, p.cooldown - dt);
    }

    updateControlled();
    const controlledPlayer = players[state.controlled];

    for (const p of players) {
      if (p === controlledPlayer) continue;
      events |= applyControl(p, aiControl(p, dt), dt);
    }
    if (human !== null && human !== undefined) {
      if (human.shoot && controlledPlayer.cooldown <= 0 && distance(controlledPlayer.x, controlledPlayer.y, ball.x, ball.y) < PLAYER.touchDistance + 14) {
        events |= strike(controlledPlayer, attackGoalX(0), goalMouthY(), BALL.shotSpeed, true);
      } else {
        movePlayer(controlledPlayer, human.mx || 0, human.my || 0, human.sprint || false, dt);
      }
    }

    ballStep(dt);
    playerBallStep();
    const wall = wallStep();
    if (wall & EVENT_GOAL) {
      scoreGoal(state.lastGoalTeam);
      events |= EVENT_GOAL;
    } else {
      events |= wall;
    }
    return events;
  }

  reset();
  return {
    state,
    reset,
    startMatch,
    kickoff,
    step,
    /** Test hooks: place the ball (velocity zeroed) or set the clock. */
    debugPlaceBall(x, y) {
      ball.x = x;
      ball.y = y;
      ball.vx = 0;
      ball.vy = 0;
      ball.shotGrace = 0;
    },
    debugSetClock(seconds) {
      state.clock = seconds;
    },
  };
}
