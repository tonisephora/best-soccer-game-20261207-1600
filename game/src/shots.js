// shots.js — the screenshot scenes behind ?shot=cover|start|goal|end.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot (the controlled player runs
// at the ball and shoots when in range), so every frame is what a short game
// really looks like — and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { createWorld, stepWorld, PHASE_PLAY, PHASE_CELEBRATE, PHASE_FULLTIME } from './world.js';

const CENTER_X = FIELD.x + FIELD.width / 2;
const CENTER_Y = FIELD.y + FIELD.height / 2;

/** Autopilot input for the human slot: chase the ball, shoot in range. */
function autopilotInput(world) {
  const p = world.players[world.controlled];
  const ball = world.ball;
  const input = { up: false, down: false, left: false, right: false, shoot: false, sprint: false };
  if (!p) return input;
  const dx = ball.x - p.x;
  const dy = ball.y - p.y;
  if (dx > 12) input.right = true;
  if (dx < -12) input.left = true;
  if (dy > 12) input.down = true;
  if (dy < -12) input.up = true;
  const goalX = FIELD.x + FIELD.width;
  const dGoal = Math.hypot(ball.x - goalX, ball.y - CENTER_Y);
  const dBall = Math.hypot(dx, dy);
  if (dBall < 42 && dGoal < 340) input.shoot = true;
  return input;
}

/** Step the world `seconds` forward with the autopilot driving the human. */
function playForward(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(world, autopilotInput(world), STEP);
    if (world.phase === PHASE_FULLTIME) break;
  }
  return world;
}

/**
 * Build the world for a named shot. Returns { world, screen } where screen is
 * 'play' or 'over' (the title screen is never a shot — the cover is action).
 */
export function worldForShot(name, seed) {
  if (name === 'start') {
    // Kickoff formation, clock at 90:00, just as the whistle is about to go.
    const world = createWorld(seed);
    world.phase = PHASE_PLAY;
    world.phaseT = 0;
    world.clock = 90;
    return { world, screen: 'play' };
  }
  if (name === 'goal') {
    // Play until someone scores, then freeze mid-celebration.
    const world = createWorld(seed);
    world.phase = PHASE_PLAY;
    world.phaseT = 0;
    for (let i = 0; i < 60 * 120; i += 1) {
      stepWorld(world, autopilotInput(world), STEP);
      if (world.phase === PHASE_CELEBRATE) break;
      if (world.phase === PHASE_FULLTIME) break;
    }
    if (world.phase !== PHASE_CELEBRATE) {
      // Fallback: force a blue goal at the right net so the shot still shows
      // a real celebration (same code path, ball placed by hand).
      world.score.blue += 1;
      world.lastScorer = 'blue';
      world.scorerName = 'AZURE';
      world.phase = PHASE_CELEBRATE;
      world.phaseT = 1.2;
      world.ball.x = FIELD.x + FIELD.width - 30;
      world.ball.y = CENTER_Y;
    }
    return { world, screen: 'play' };
  }
  if (name === 'end') {
    // A full 90-second match, played out at full speed, then the whistle.
    const world = createWorld(seed);
    world.phase = PHASE_PLAY;
    world.phaseT = 0;
    playForward(world, 200);
    if (world.phase !== PHASE_FULLTIME) {
      world.phase = PHASE_FULLTIME;
      world.phaseT = 0;
      world.winner = world.score.blue > world.score.red ? 'blue' : world.score.red > world.score.blue ? 'red' : 'draw';
      world.over = true;
    }
    return { world, screen: 'over' };
  }
  // 'cover' (and any unknown name): mid-match action, ~35 seconds in, with
  // the ball near the red goal and the scoreboard alive.
  const world = createWorld(seed);
  world.phase = PHASE_PLAY;
  world.phaseT = 0;
  playForward(world, 35);
  return { world, screen: 'play' };
}
