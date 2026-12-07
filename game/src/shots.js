// The screenshot scenes behind ?shot=cover|start|goal|end. Each one plays
// the real rules forward from a fresh world for a fixed stretch, steered by
// a simple autopilot (chase the ball, dribble at the goal, shoot in range),
// so each frame is what a short game really looks like and the same seed
// always gives the same frame.

import { FIELD, PITCH, STEP } from './config.js';
import { PHASE_CELEBRATE, PHASE_OVER, PHASE_PLAY } from './world.js';
import { SCREEN_CELEBRATE, SCREEN_OVER, SCREEN_PLAY } from './render.js';

const COVER_PLAY_SECONDS = 29;
const GOAL_LIMIT_SECONDS = 85;
const END_LIMIT_SECONDS = 300;

/** The autopilot's input for the blue player the human would control:
 * chase the ball, dribble at the goal when close, shoot in range. */
function autopilot(state) {
  const player = state.players[state.controlled];
  const ball = state.ball;
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const dist = Math.hypot(dx, dy);
  const goalX = PITCH.right;
  const distGoal = Math.hypot(goalX - player.x, FIELD.height / 2 - player.y);
  if (dist < 42 && distGoal < 320) {
    return { mx: 0, my: 0, shoot: true, sprint: false };
  }
  if (dist < 42) {
    // Dribbling: carry the ball toward the goal.
    const gx = (goalX - player.x) / (distGoal || 1);
    const gy = (FIELD.height / 2 - player.y) / (distGoal || 1);
    return { mx: gx, my: gy, shoot: false, sprint: distGoal > 200 };
  }
  const len = dist || 1;
  return { mx: dx / len, my: dy / len, shoot: false, sprint: dist > 250 };
}

function runAutopilot(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, autopilot(world.state));
  }
}

/**
 * Set `world` to the named scene (cover, start, goal or end) and return the
 * screen to draw over it.
 */
export function stageShot(name, world) {
  if (name === 'start') {
    world.startMatch();
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    // Play until Azure scores (a Crimson goal is played through and the
    // search continues); if time nearly runs out, stage one instead.
    world.startMatch();
    const cap = Math.floor(GOAL_LIMIT_SECONDS / STEP);
    for (let i = 0; i < cap; i += 1) {
      if (world.state.phase === PHASE_OVER) world.startMatch();
      world.step(STEP, autopilot(world.state));
      if (world.state.phase === PHASE_CELEBRATE && world.state.celebrateScorer === 0) {
        return { screen: SCREEN_CELEBRATE };
      }
      if (world.state.phase === PHASE_PLAY && world.state.clock <= 5) {
        world.debugPlaceBall(PITCH.right + 12, FIELD.height / 2);
        world.step(STEP, { mx: 0, my: 0, shoot: false, sprint: false });
        return { screen: SCREEN_CELEBRATE };
      }
    }
    // Last resort: stage an Azure goal.
    if (world.state.phase === PHASE_OVER) world.startMatch();
    world.debugPlaceBall(PITCH.right + 12, FIELD.height / 2);
    world.step(STEP, { mx: 0, my: 0, shoot: false, sprint: false });
    return { screen: SCREEN_CELEBRATE };
  }
  if (name === 'end') {
    world.startMatch();
    const cap = Math.floor(END_LIMIT_SECONDS / STEP);
    for (let i = 0; i < cap; i += 1) {
      world.step(STEP, autopilot(world.state));
      if (world.state.phase === PHASE_OVER) return { screen: SCREEN_OVER };
    }
    return { screen: SCREEN_OVER };
  }
  // cover: live action about two-thirds through the first half of play.
  world.startMatch();
  const cap = Math.floor(90 / STEP);
  for (let i = 0; i < cap; i += 1) {
    world.step(STEP, autopilot(world.state));
    if (world.state.clock <= 90 - COVER_PLAY_SECONDS) break;
  }
  return { screen: world.state.phase === PHASE_CELEBRATE ? SCREEN_CELEBRATE : SCREEN_PLAY };
}
