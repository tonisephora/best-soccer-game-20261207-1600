// Playwright end-to-end tests for Striker Showdown. Run from the entry
// root with `node tools/test-game.mjs` (or `npm test` in tools/). Serves
// game/ on a local port, drives the game in headless Chromium, takes the
// four screenshots into screenshots/, and runs the entry program twice to
// check the dossier is byte-identical. 20 checks; exits 1 on any failure.
import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
const PORT = 8901;
const BASE = `http://localhost:${PORT}`;
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';

const results = [];
function check(n, name, ok, detail = '') {
  results.push({ n, name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${String(n).padStart(2, '0')} ${name}${ok ? '' : ` — ${detail}`}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {
      // Not up yet.
    }
    await sleep(200);
  }
  throw new Error('serve.ts did not come up');
}

async function main() {
  const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: root, stdio: 'ignore' });
  try {
    await waitForServer();
    const browser = await chromium.launch({ executablePath: CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
      });
      page.on('pageerror', (err) => errors.push(`page: ${err.message}`));
      page.on('requestfailed', (req) => errors.push(`request: ${req.url()}`));

      const game = (expr) => page.evaluate(expr);
      const phase = () => game('window.__game.phase');
      const clock = () => game('window.__game.clock');

      await page.goto(BASE, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__game !== undefined, null, { timeout: 10000 });

      // 1. Page loads with no errors.
      check(1, 'page loads without console/page/request errors', errors.length === 0, errors.join(' | '));

      // 2. Title screen shows.
      check(2, 'title screen shows', (await phase()) === 'title', await phase());

      // 3. Enter starts the match.
      await page.keyboard.press('Enter');
      await sleep(300);
      check(3, 'Enter starts the match', (await phase()) === 'play', await phase());

      // 4. The clock counts down while playing.
      const c1 = await clock();
      await sleep(1200);
      const c2 = await clock();
      check(4, 'clock counts down while playing', c2 < c1, `${c1} -> ${c2}`);

      // 5. The controlled player is a blue outfield player.
      const controlled = await game('window.__game.controlled');
      check(5, 'controlled player is a blue outfield player', controlled.team === 0 && controlled.role === 'out', JSON.stringify(controlled));

      // 6. Holding D moves the player to the right.
      const x1 = (await game('window.__game.controlled')).x;
      await page.keyboard.down('KeyD');
      await sleep(500);
      await page.keyboard.up('KeyD');
      const x2 = (await game('window.__game.controlled')).x;
      check(6, 'holding D moves the player right', x2 - x1 > 30, `${x1} -> ${x2}`);

      // 7. Space shoots the ball hard toward the red goal. The ball may be
      // blocked just after the shot, so watch its peak speed, not the final one.
      const spot = await game('window.__game.controlled');
      await game(`window.__game.placeBall(${spot.x + 22}, ${spot.y})`);
      await page.keyboard.down('Space');
      let maxVx = -Infinity;
      for (let i = 0; i < 20; i += 1) {
        const v = await game('window.__game.ball');
        if (v.vx > maxVx) maxVx = v.vx;
        await sleep(20);
      }
      await page.keyboard.up('Space');
      check(7, 'Space shoots the ball hard toward the red goal', maxVx > 400, `peak vx=${Math.round(maxVx)}`);

      // 8. A ball placed in the right goal counts as a blue goal.
      await game('window.__game.placeBall(1225, 360)');
      await sleep(300);
      const phaseAfterGoal = await phase();
      const scoreAfterGoal = await game('window.__game.score');
      check(8, 'ball in the right goal counts as a blue goal', phaseAfterGoal === 'celebrate' && scoreAfterGoal[0] === 1, `${phaseAfterGoal} ${JSON.stringify(scoreAfterGoal)}`);

      // 20. Confetti is active during the celebration.
      const confetti = await game('window.__game.confetti');
      check(20, 'goal celebration shows confetti', confetti > 0, `confetti=${confetti}`);

      // Wait for the celebration to end and play to resume.
      for (let i = 0; i < 25; i += 1) {
        if ((await phase()) === 'play') break;
        await sleep(200);
      }

      // 9. Clock expiry shows the full-time screen.
      await game('window.__game.setClock(0.3)');
      await sleep(900);
      check(9, 'clock expiry shows the full-time screen', (await phase()) === 'over', await phase());

      // 10. R starts a new match.
      await page.keyboard.press('KeyR');
      await sleep(300);
      const scoreNew = await game('window.__game.score');
      const clockNew = await clock();
      check(10, 'R starts a new match (0-0, clock 90)', (await phase()) === 'play' && scoreNew[0] === 0 && scoreNew[1] === 0 && clockNew > 89, `${await phase()} ${JSON.stringify(scoreNew)} clock=${clockNew}`);

      // 11. M toggles mute on and off.
      const muteBefore = await game('window.__game.muted');
      await page.keyboard.press('KeyM');
      await sleep(200);
      const muteOn = await game('window.__game.muted');
      await page.keyboard.press('KeyM');
      await sleep(200);
      const muteOff = await game('window.__game.muted');
      check(11, 'M toggles mute on and off', muteBefore === false && muteOn === true && muteOff === false, `${muteBefore} -> ${muteOn} -> ${muteOff}`);

      // 12-15. The four screenshots are written, each at most 256 KiB.
      const shotDir = join(root, 'screenshots');
      mkdirSync(shotDir, { recursive: true });
      const shotErrors = [];
      for (let i = 0; i < shots.length; i += 1) {
        const shot = shots[i];
        const shotPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
        shotPage.on('console', (msg) => {
          if (msg.type() === 'error') shotErrors.push(`console: ${msg.text()}`);
        });
        shotPage.on('pageerror', (err) => shotErrors.push(`page: ${err.message}`));
        shotPage.on('requestfailed', (req) => shotErrors.push(`request: ${req.url()}`));
        await shotPage.goto(`${BASE}/${shot.query}`, { waitUntil: 'load' });
        await shotPage.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
        const path = join(shotDir, shot.name);
        await shotPage.screenshot({ path, type: 'jpeg', quality: 85 });
        await shotPage.close();
        const ok = existsSync(path) && statSync(path).size <= 262144;
        check(12 + i, `screenshot ${shot.name} written (<=256 KiB)`, ok, existsSync(path) ? `${statSync(path).size} bytes` : 'missing');
      }

      // 16. No errors during screenshot capture.
      check(16, 'no errors during screenshot capture', shotErrors.length === 0, shotErrors.join(' | '));

      // 17. The cover scene is deterministic across loads.
      const snapPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await snapPage.goto(`${BASE}/${shots[0].query}`, { waitUntil: 'load' });
      await snapPage.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
      const snap1 = await snapPage.evaluate(() => window.__game.snapshot());
      await snapPage.goto(`${BASE}/${shots[0].query}`, { waitUntil: 'load' });
      await snapPage.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
      const snap2 = await snapPage.evaluate(() => window.__game.snapshot());
      await snapPage.close();
      check(17, 'cover scene is deterministic across loads', JSON.stringify(snap1) === JSON.stringify(snap2), `${JSON.stringify(snap1)} vs ${JSON.stringify(snap2)}`);

      await browser.close();
    } catch (err) {
      console.error('test crashed:', err);
      try {
        await browser.close();
      } catch {
        // Already closed.
      }
      throw err;
    }

    // 18-19. The entry program twice: dossier.json exists in both outputs and is byte-identical.
    const out1 = '/tmp/out-soccer-r3-1';
    const out2 = '/tmp/out-soccer-r3-2';
    rmSync(out1, { recursive: true, force: true });
    rmSync(out2, { recursive: true, force: true });
    execFileSync('node', ['main.ts'], { cwd: root, env: { ...process.env, MAKEFUN_OUTPUT_DIR: out1 }, stdio: 'pipe' });
    execFileSync('node', ['main.ts'], { cwd: root, env: { ...process.env, MAKEFUN_OUTPUT_DIR: out2 }, stdio: 'pipe' });
    const d1 = join(out1, 'dossier.json');
    const d2 = join(out2, 'dossier.json');
    const bothExist = existsSync(d1) && existsSync(d2);
    check(19, 'dossier.json exists in both outputs', bothExist, `${existsSync(d1)} ${existsSync(d2)}`);
    const same = bothExist && readFileSync(d1).equals(readFileSync(d2));
    check(18, 'main.ts twice gives a byte-identical dossier.json', same, bothExist ? `${statSync(d1).size} bytes` : 'missing');
  } finally {
    server.kill();
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  if (passed !== results.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
