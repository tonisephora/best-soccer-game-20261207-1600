// Every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule
// below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match, in seconds of play (the clock pauses during celebrations). */
export const MATCH_SECONDS = 90;

/** How long a goal celebration lasts, in seconds, before the next kickoff. */
export const CELEBRATE_SECONDS = 2.5;

/** The pitch: the white lines that bound play. Goals sit on the left/right edges. */
export const PITCH = { left: 70, top: 90, right: 1210, bottom: 630 };
export const GOAL = { mouthTop: 290, mouthBottom: 430, depth: 36, postRadius: 5 };

export const BALL = { radius: 9, shotSpeed: 820, passSpeed: 540, friction: 0.32, wallBounce: 0.72 };

export const PLAYER = {
  radius: 16,
  keeperRadius: 17,
  walkSpeed: 235,
  sprintSpeed: 335,
  keeperSpeed: 100,
  diveSpeed: 450,
  /** Seconds a player must wait between shots. */
  shotCooldown: 0.35,
  /** How close the ball must be for a player to shoot or dribble it. */
  touchDistance: 30,
  /** Stamina: sprint drains, rest restores; tired players slow down. */
  staminaMax: 100,
  staminaDrain: 30,
  staminaRegen: 15,
  tiredBelow: 25,
  tiredFactor: 0.75,
};

/** Team 0 (Azure, blue) attacks the right goal; team 1 (Crimson, red) the left. */
export const TEAMS = [
  { name: 'Azure', short: 'AZU', kit: '#2563eb', kitDark: '#1e40af', keeperKit: '#0284c7', text: '#ffffff' },
  { name: 'Crimson', short: 'CRI', kit: '#dc2626', kitDark: '#991b1b', keeperKit: '#ea580c', text: '#ffffff' },
];

/** Shirt numbers: goalkeeper first, then the three outfield players. */
export const NUMBERS = [
  [1, 3, 4, 7],
  [1, 8, 9, 10],
];

export const PALETTE = {
  backdrop: '#0d1f14',
  stripeA: '#2f9e4f',
  stripeB: '#2a8f47',
  line: '#f4f8f4',
  panel: '#101a13',
  panelEdge: '#2c4636',
  text: '#f2f7f2',
  muted: '#9db8a6',
  gold: '#f2c94c',
  controlRing: '#ffd60a',
  ball: '#ffffff',
  ballMark: '#1f2937',
  confetti: ['#ffd60a', '#ff5d8f', '#4cc9f0', '#80ed99', '#f72585', '#ffffff'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The seed the screenshot scenes and the autopilot use, so they repeat. */
export const SHOT_SEED = 7;
