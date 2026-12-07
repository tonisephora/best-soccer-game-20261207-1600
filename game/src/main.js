// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four phases:
// title, play, goal celebration and full time.
//
// ?seed=N fixes the randomness. ?shot=cover|start|goal|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. window.__game exposes the state
// the end-to-end tests read.
import { SHOT_SEED, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_GOAL, EVENT_OVER, EVENT_POST, EVENT_SHOT,
  PHASE_CELEBRATE, PHASE_OVER, PHASE_PLAY, PHASE_TITLE, createWorld,
} from './world.js';
import { ACTION_MUTE, ACTION_RESTART, ACTION_START, createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  SCREEN_CELEBRATE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, createRenderer,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : SHOT_SEED;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
const input = createInput(canvas);

function screenForPhase(phase) {
  if (phase === PHASE_TITLE) return SCREEN_TITLE;
  if (phase === PHASE_CELEBRATE) return SCREEN_CELEBRATE;
  if (phase === PHASE_OVER) return SCREEN_OVER;
  return SCREEN_PLAY;
}

/** The handle the tests use: state, the mute flag, and two debug hooks. */
window.__game = {
  get phase() {
    return world.state.phase;
  },
  get clock() {
    return world.state.clock;
  },
  get score() {
    return [world.state.score[0], world.state.score[1]];
  },
  get shots() {
    return [world.state.shots[0], world.state.shots[1]];
  },
  get muted() {
    return world.state.muted === true;
  },
  get controlled() {
    const p = world.state.players[world.state.controlled];
    return { team: p.team, role: p.role, num: p.num, x: p.x, y: p.y };
  },
  get ball() {
    const b = world.state.ball;
    return { x: b.x, y: b.y, vx: b.vx, vy: b.vy };
  },
  get confetti() {
    return world.state.confetti.length;
  },
  placeBall(x, y) {
    world.debugPlaceBall(x, y);
  },
  setClock(seconds) {
    world.debugSetClock(seconds);
  },
  /** A small deterministic snapshot, for the cover-repeat check. */
  snapshot() {
    return {
      phase: world.state.phase,
      clock: Math.round(world.state.clock * 1000) / 1000,
      score: [world.state.score[0], world.state.score[1]],
      ball: {
        x: Math.round(world.state.ball.x * 100) / 100,
        y: Math.round(world.state.ball.y * 100) / 100,
      },
    };
  },
};

function playSounds(events) {
  if (events & EVENT_GOAL) {
    audio.goal();
    audio.whistle(2);
  }
  if (events & EVENT_OVER) audio.whistle(1);
  if (events & EVENT_SHOT) audio.kick();
  if (events & EVENT_POST) audio.tick();
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    world.state.muted = !audio.enabled;
    renderer.draw(world.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    audio.unlock();

    const actions = input.takeActions();
    const phase = world.state.phase;
    if (actions & ACTION_MUTE) {
      audio.setEnabled(!audio.enabled);
      world.state.muted = !audio.enabled;
    }
    if ((actions & ACTION_START) && (phase === PHASE_TITLE || phase === PHASE_OVER)) {
      world.startMatch();
      audio.click();
      announce('Playing. Azure kicks off.');
    } else if ((actions & ACTION_RESTART) && phase === PHASE_OVER) {
      world.startMatch();
      audio.click();
      announce('Playing. Azure kicks off.');
    }

    const move = input.move();
    const human = { mx: move.x, my: move.y, shoot: input.shootHeld(), sprint: input.sprintHeld() };
    while (accumulator >= STEP) {
      const current = world.state.phase;
      const events = world.step(STEP, current === PHASE_PLAY ? human : null);
      playSounds(events);
      if (events & EVENT_OVER) {
        announce(`Full time. Azure ${world.state.score[0]} - ${world.state.score[1]} Crimson.`);
      }
      accumulator -= STEP;
    }

    world.state.muted = !audio.enabled;
    renderer.draw(world.state, screenForPhase(world.state.phase));
  }

  announce('Striker Showdown. Press Enter to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
