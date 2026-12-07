// test-game.mjs — local end-to-end test for Striker Showdown (post-opening
// rebuild). Serves game/ on :8080, drives it in Playwright Chromium (headless
// shell), checks the rules work, takes the 4 submission screenshots, and
// checks main.ts is deterministic.
// Usage: node test-game.mjs [--shots-only]
// Writes screenshots to ../screenshots/ as JPEG (quality 82).
// NOTE: playwright-core lives in tools/node_modules while testing; the folder
// is deleted before the kit check (its lines are not the entry's own).

import { chromium } from 'playwright-core';
import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const shotsDir = join(root, 'screenshots');
mkdirSync(shotsDir, { recursive: true });

const shotsOnly = process.argv.includes('--shots-only');
const exe = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell';

const server = spawn('node', ['serve.ts', '--port', '8080'], { cwd: root, stdio: 'pipe' });
await new Promise((r) => setTimeout(r, 1200));

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures.push(name);
};

let browser;
try {
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('request failed: ' + r.url()));

  if (!shotsOnly) {
    // --- 1. Title screen loads with no errors -----------------------------
    await page.goto('http://localhost:8080/', { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    check('page loads without console/page/request errors', errors.length === 0, errors.join(' | '));
    check('title screen shows', (await page.evaluate(() => window.__game.screen)) === 'title');

    // --- 2. Enter starts the match -----------------------------------------
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    check('Enter starts the match', (await page.evaluate(() => window.__game.screen)) === 'play');
    // Countdown lasts 3 s; wait it out, then the clock must run.
    await page.waitForTimeout(3200);
    const clock1 = await page.evaluate(() => window.__game.clock);
    await page.waitForTimeout(1500);
    const clock2 = await page.evaluate(() => window.__game.clock);
    check('clock counts down during play', clock2 < clock1, `${clock1.toFixed(1)} -> ${clock2.toFixed(1)}`);

    // --- 3. Movement ---------------------------------------------------------
    // Put the ball far to the right and everyone in formation, so the
    // striker (nearest to it) stays controlled while he runs at it.
    await page.evaluate(() => {
      const g = window.__game;
      for (const p of g.players) { p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0; }
      g.ball.x = 1050; g.ball.y = 150; g.ball.vx = 0; g.ball.vy = 0;
    });
    await page.waitForTimeout(150);
    const controlledIdx = await page.evaluate(() => window.__game.controlled);
    const before = await page.evaluate((idx) => {
      const p = window.__game.players[idx];
      return { x: p.x, y: p.y, team: p.team, role: p.role };
    }, controlledIdx);
    check('controlled player is a blue outfield player', before.team === 'blue' && before.role === 'out', JSON.stringify(before));
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyD');
    const after = await page.evaluate((idx) => {
      const p = window.__game.players[idx];
      return { x: p.x, y: p.y };
    }, controlledIdx);
    check('holding D moves the controlled player right', after.x - before.x > 40, `dx=${(after.x - before.x).toFixed(0)}`);

    // --- 4. Shooting -----------------------------------------------------------
    // Put the ball beside the controlled player in open space, away from the
    // red defence, so the shot flies free.
    await page.evaluate(() => {
      const g = window.__game;
      const p = g.players[g.controlled];
      p.x = 300; p.y = 360; p.vx = 0; p.vy = 0; p.kickCd = 0;
      g.ball.x = p.x + 20;
      g.ball.y = p.y;
      g.ball.vx = 0; g.ball.vy = 0;
    });
    await page.waitForTimeout(200);
    const shotsBefore = await page.evaluate(() => window.__game.world.stats.shotsBlue);
    // Hold Space (a quick press can fall between two 60 fps frames).
    await page.keyboard.down('Space');
    await page.waitForTimeout(150);
    await page.keyboard.up('Space');
    const shot = await page.evaluate(() => ({
      shots: window.__game.world.stats.shotsBlue,
      speed: Math.hypot(window.__game.ball.vx, window.__game.ball.vy),
      vx: window.__game.ball.vx,
    }));
    check('Space shoots the ball hard toward the red goal', shot.shots >= shotsBefore + 1 && shot.speed > 500 && shot.vx > 0, JSON.stringify(shot));

    // --- 5. A goal is scored and celebrated -----------------------------------
    // Aim at the top corner: the keeper stands in the middle of the mouth
    // and would block a straight central shot.
    await page.evaluate(() => {
      const g = window.__game;
      g.ball.x = 1150; g.ball.y = 300; g.ball.vx = 500; g.ball.vy = 0;
    });
    await page.waitForTimeout(1200);
    const goal = await page.evaluate(() => ({
      score: window.__game.score, phase: window.__game.world.phase,
    }));
    check('ball in the right net scores for blue', goal.score.blue === 1 && goal.phase === 'celebrate', JSON.stringify(goal));

    // --- 6. Full time ends the match ------------------------------------------
    // The goal celebration (2.6 s) and the kickoff countdown (3 s) run first:
    // wait until play resumes, then wind the clock down.
    await page.waitForFunction(() => window.__game.world.phase === 'play', { timeout: 15000 });
    await page.evaluate(() => { window.__game.world.clock = 1.5; });
    await page.waitForTimeout(2500);
    const end = await page.evaluate(() => ({ screen: window.__game.screen, phase: window.__game.world.phase }));
    check('clock hitting zero shows the full-time screen', end.screen === 'over' && end.phase === 'fulltime', JSON.stringify(end));
    await page.screenshot({ path: '/tmp/playtest-fulltime.png' });

    // --- 7. Restart -------------------------------------------------------------
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(500);
    const again = await page.evaluate(() => ({
      screen: window.__game.screen, score: window.__game.score, clock: window.__game.clock,
    }));
    check('R restarts a fresh match', again.screen === 'play' && again.score.blue === 0 && again.score.red === 0 && again.clock > 85, JSON.stringify(again));

    // --- 7b. Mute toggle (new in the rebuild: M was specified but unwired) -----
    await page.keyboard.press('KeyM');
    await page.waitForTimeout(200);
    const mutedOn = await page.evaluate(() => window.__game.muted);
    await page.keyboard.press('KeyM');
    await page.waitForTimeout(200);
    const mutedOff = await page.evaluate(() => window.__game.muted);
    check('M toggles mute on and off', mutedOn === true && mutedOff === false, `on=${mutedOn} off=${mutedOff}`);
  }

  // --- 8. Submission screenshots (deterministic ?shot= states) ---------------
  const shots = [
    ['1-cover.jpg', 'cover'],
    ['2-start.jpg', 'start'],
    ['3-goal.jpg', 'goal'],
    ['4-end.jpg', 'end'],
  ];
  for (const [file, shot] of shots) {
    await page.goto(`http://localhost:8080/?shot=${shot}&seed=7`, { waitUntil: 'load' });
    await page.waitForTimeout(900);
    const path = join(shotsDir, file);
    await page.screenshot({ path, type: 'jpeg', quality: 82 });
    const size = statSync(path).size;
    check(`screenshot ${file} written (<=256KiB)`, size <= 262144, `${size} bytes`);
  }
  check('no errors during screenshot runs', errors.length === 0, errors.join(' | '));

  // --- 9. Determinism of the shot scenes ---------------------------------------
  await page.goto('http://localhost:8080/?shot=cover&seed=7', { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const stateA = await page.evaluate(() => JSON.stringify({
    score: window.__game.score, clock: Math.round(window.__game.clock * 100),
    ball: [Math.round(window.__game.ball.x), Math.round(window.__game.ball.y)],
  }));
  await page.goto('http://localhost:8080/?shot=cover&seed=7', { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const stateB = await page.evaluate(() => JSON.stringify({
    score: window.__game.score, clock: Math.round(window.__game.clock * 100),
    ball: [Math.round(window.__game.ball.x), Math.round(window.__game.ball.y)],
  }));
  check('cover scene is deterministic across loads', stateA === stateB, `${stateA} vs ${stateB}`);
} finally {
  if (browser) await browser.close();
  server.kill();
}

// --- 10. main.ts runs and is deterministic -------------------------------------
if (failures.length === 0) {
  try {
    execSync('rm -rf /tmp/out-a /tmp/out-b && mkdir -p /tmp/out-a /tmp/out-b', { stdio: 'pipe' });
    execSync('MAKEFUN_OUTPUT_DIR=/tmp/out-a node main.ts', { cwd: root, stdio: 'pipe' });
    execSync('MAKEFUN_OUTPUT_DIR=/tmp/out-b node main.ts', { cwd: root, stdio: 'pipe' });
    const a = readFileSync('/tmp/out-a/dossier.json');
    const b = readFileSync('/tmp/out-b/dossier.json');
    const same = a.equals(b);
    check('main.ts runs twice to byte-identical dossier.json', same, `${a.length} bytes`);
    check('dossier.json exists in both outputs', existsSync('/tmp/out-a/dossier.json') && existsSync('/tmp/out-b/dossier.json'));
  } catch (e) {
    check('main.ts runs twice to byte-identical dossier.json', false, String(e.message || e).slice(0, 200));
  }
}

console.log(failures.length === 0 ? '\nALL CHECKS PASSED' : `\n${failures.length} CHECK(S) FAILED: ${failures.join(', ')}`);
process.exit(failures.length === 0 ? 0 : 1);
