// main.js — the game loop: screens, fixed-step simulation, rendering.
// Exposes window.__game so the end-to-end test can drive and inspect it.
import { VIEW, STEP } from './config.js';
import { createWorld, stepWorld, resetKickoff, PHASE_PLAY, PHASE_FULLTIME } from './world.js';
import { createInput, attachInput } from './input.js';
import { createAudio, playSound } from './audio.js';
import { render, SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER } from './render.js';
import { worldForShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '7');

const input = createInput();
const audio = createAudio();
attachInput(input, canvas);

let world;
let screen;

if (shotName) {
  // Deterministic screenshot mode: no loop, one fixed world, one frame.
  const built = worldForShot(shotName, seed);
  world = built.world;
  screen = built.screen;
  render(ctx, world, screen);
} else {
  world = createWorld(7);
  screen = SCREEN_TITLE;
  world.onEvent = (name) => playSound(audio, name);
}

function startMatch() {
  world = createWorld(7);
  world.onEvent = (name) => playSound(audio, name);
  screen = SCREEN_PLAY;
  playSound(audio, 'click');
}

function inButton(x, y, bx, by, bw, bh) {
  return x >= bx && x <= bx + bw && y >= by && y <= by + bh;
}

let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  // Mute toggle (M) works on every screen.
  if (input.pressedMute) audio.enabled = !audio.enabled;

  // Screen transitions.
  if (screen === SCREEN_TITLE && (input.pressedEnter || input.clicked)) {
    const clickedStart = input.clicked && inButton(input.mouseX, input.mouseY, (VIEW.width - 260) / 2, 440, 260, 64);
    if (input.pressedEnter || clickedStart) startMatch();
  }
  if (screen === SCREEN_PLAY && world.phase === PHASE_FULLTIME) {
    screen = SCREEN_OVER;
  }
  if (screen === SCREEN_OVER && (input.pressedRestart || input.clicked)) {
    const clickedAgain = input.clicked && inButton(input.mouseX, input.mouseY, (VIEW.width - 300) / 2, 460, 300, 62);
    if (input.pressedRestart || clickedAgain) startMatch();
  }
  input.pressedEnter = false;
  input.pressedRestart = false;
  input.pressedMute = false;
  input.clicked = false;

  if (screen === SCREEN_PLAY) {
    acc += dt;
    while (acc >= STEP) {
      stepWorld(world, input, STEP);
      acc -= STEP;
    }
  }

  render(ctx, world, screen, !audio.enabled);
  requestAnimationFrame(frame);
}

if (!shotName) requestAnimationFrame(frame);

// Test hook: the whole live state, read-only for the test's assertions.
window.__game = {
  get screen() { return screen; },
  get world() { return world; },
  get clock() { return world.clock; },
  get score() { return world.score; },
  get players() { return world.players; },
  get ball() { return world.ball; },
  get controlled() { return world.controlled; },
  get muted() { return !audio.enabled; },
  startMatch,
  resetKickoff: (team) => resetKickoff(world, team),
};
