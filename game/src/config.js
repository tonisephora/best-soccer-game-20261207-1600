// config.js — every tuning number for Striker Showdown lives here, so the
// match can be re-balanced without touching the simulation code.
export const VIEW = { width: 1280, height: 720 };

// The pitch, in world coordinates. The camera never moves: world == canvas.
export const FIELD = {
  x: 60,
  y: 80,
  width: 1160,
  height: 560,
  goalMouth: 170, // vertical opening in each end wall, centred on the pitch
  goalDepth: 26, // how far the net sticks out beyond the goal line
};

// Match rules.
export const MATCH = {
  lengthSeconds: 90, // the clock counts 90:00 down to 00:00
  goalCelebrateSeconds: 2.6, // play freezes while the GOAL banner is up
  countdownSeconds: 3, // 3-2-1 before each kickoff
  kickoffPauseSeconds: 0.9, // not used by the sim; kept for the render beat
};

// Players: 4 a side — one goalkeeper and three outfield players. The human
// drives the blue outfield player closest to the ball (yellow ring).
export const PLAYER = {
  radius: 15,
  keeperRadius: 16,
  outSpeed: 265, // px per second, outfield
  keeperSpeed: 225,
  accel: 2400, // px per second squared
  friction: 0.86, // velocity kept per 1/60 s step with no input
  kickCooldown: 0.45, // seconds between kicks for one player
  shootPower: 780, // ball speed (px/s) from a shot
  passPower: 420, // ball speed (px/s) from an AI pass
  dribblePush: 0.55, // how much of the carrier's velocity the ball takes
};

export const BALL = {
  radius: 9,
  friction: 0.35, // per-second exponential damping of ball velocity
  wallBounce: 0.62, // velocity kept after a wall bounce
  maxSpeed: 1150,
  trail: 10, // trail points drawn behind a fast ball
};

// Teams. Blue attacks the right-hand goal, red attacks the left-hand goal.
export const TEAMS = {
  blue: { name: 'AZURE', color: '#2b6cff', dark: '#1748b5', kit: '#2b6cff', trim: '#ffffff', attack: 1 },
  red: { name: 'CRIMSON', color: '#e5383b', dark: '#a11d20', kit: '#e5383b', trim: '#ffffff', attack: -1 },
};

// The simulation advances in fixed steps, so a scripted run is reproducible.
export const STEP = 1 / 60;
