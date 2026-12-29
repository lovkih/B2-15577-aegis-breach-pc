import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const refDistDir = path.join(repoRoot, '03_reference_solution', 'dist');
const shotDir = path.join(__dirname, 'screenshots');

function parseArgs(argv) {
  const out = { url: null, serve: false, runs: 2, port: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) out.url = argv[++i];
    else if (a === '--serve') out.serve = true;
    else if (a === '--runs' && argv[i + 1]) out.runs = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--port' && argv[i + 1]) out.port = Number(argv[++i]) || 0;
  }
  return out;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function startStaticServer(distDir, port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      const rel = reqUrl === '/' ? 'index.html' : reqUrl.replace(/^\/+/, '');
      const full = path.resolve(distDir, rel);
      if (!full.startsWith(distDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && port !== 0) {
        server.listen(0, '127.0.0.1');
      } else {
        reject(err);
      }
    });
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        url: `http://127.0.0.1:${actualPort}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

// Pure Node PNG decoder (RGBA) for hard pixel-level assertions without native deps
function decodePngRgba(filePath) {
  const buf = fs.readFileSync(filePath);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format bitDepth=${bitDepth} colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const idats = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'IDAT') idats.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
    if (type === 'IEND') break;
  }
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * bpp;
  const pixels = new Uint8Array(width * height * 4);
  const prevRow = new Uint8Array(stride);
  const curRow = new Uint8Array(stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const x = raw[rowStart + i];
      const a = i >= bpp ? curRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 255;
      else if (filter === 2) val = (x + b) & 255;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (x + pr) & 255;
      }
      curRow[i] = val;
    }
    for (let x = 0; x < width; x++) {
      const dst = (y * width + x) * 4;
      const src = x * bpp;
      pixels[dst] = curRow[src];
      pixels[dst + 1] = curRow[src + 1];
      pixels[dst + 2] = curRow[src + 2];
      pixels[dst + 3] = bpp === 4 ? curRow[src + 3] : 255;
    }
    prevRow.set(curRow);
  }
  return { width, height, pixels };
}

function analyzePngMetrics(filePath) {
  const { width, height, pixels } = decodePngRgba(filePath);
  const quantizedColors = new Set();
  let orangeBlastPx = 0;
  let cyanBeamOrShieldPx = 0;
  let crimsonBossPx = 0;
  let purpleSniperPx = 0;
  let redLaserArenaPx = 0;
  let edgeCyanOverflowPx = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      if ((x & 3) === 0 && (y & 3) === 0) {
        quantizedColors.add(((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5));
      }
      if (r > 195 && g > 75 && g < 180 && b < 85) orangeBlastPx++;
      if (b > 170 && g > 140 && r < 140) {
        cyanBeamOrShieldPx++;
        if (x < 3 || x >= width - 3 || y < 3 || y >= height - 3) edgeCyanOverflowPx++;
      }
      if (r > 185 && g < 75 && b < 95) crimsonBossPx++;
      if (r >= 115 && b >= 145 && g <= 115 && b - g >= 50) purpleSniperPx++;
      if (
        y >= 115 &&
        y <= height - 85 &&
        x >= 70 &&
        x <= width - 70 &&
        r >= 205 &&
        g <= 75 &&
        b <= 90
      ) {
        redLaserArenaPx++;
      }
    }
  }
  return {
    width,
    height,
    quantizedColorCount: quantizedColors.size,
    orangeBlastPx,
    cyanBeamOrShieldPx,
    crimsonBossPx,
    purpleSniperPx,
    redLaserArenaPx,
    edgeCyanOverflowPx,
  };
}

function computeFrameDiffRatio(fileA, fileB) {
  const a = decodePngRgba(fileA);
  const b = decodePngRgba(fileB);
  const total = a.width * a.height;
  let changed = 0;
  for (let i = 0; i < total * 4; i += 4) {
    const diff =
      Math.abs(a.pixels[i] - b.pixels[i]) +
      Math.abs(a.pixels[i + 1] - b.pixels[i + 1]) +
      Math.abs(a.pixels[i + 2] - b.pixels[i + 2]);
    if (diff > 24) changed++;
  }
  return Number(((changed / total) * 100).toFixed(2));
}

function rectsOverlap(a, b) {
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

// Compute screen point in canvas matching a target world coordinate relative to current player & camera framing
function aimScreenForWorld(playerX, playerZ, targetX, targetZ, vw = 1280, vh = 720) {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const ang = Math.atan2(dz, dx);
  const radius = 210;
  return {
    x: Math.max(80, Math.min(vw - 80, vw * 0.5 + Math.cos(ang) * radius)),
    y: Math.max(90, Math.min(vh - 90, vh * 0.56 + Math.sin(ang) * radius * 0.72)),
  };
}

async function waitMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Game-clock adaptive wait: guarantees deterministic simulation advance even on 1-2 FPS CPU SwiftShader
async function waitForGameClock(page, deltaSimSec, maxWallMs = 30000) {
  const startT = await page.evaluate(() => window.__GAME_STATE__?.elapsedSec ?? 0);
  await page.waitForFunction(
    ({ t0, dt }) => {
      const s = window.__GAME_STATE__;
      return Boolean(s && (s.mode !== 'playing' || s.elapsedSec >= t0 + dt));
    },
    { t0: startT, dt: deltaSimSec },
    { timeout: maxWallMs },
  );
}

async function runSinglePass(baseUrl, runIdx, saveScreenshots) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const checks = [];
  const trajectory = [];
  const metrics = {};
  const activeShotDir = saveScreenshots ? shotDir : fs.mkdtempSync(path.join(os.tmpdir(), `aegis-e2e-r${runIdx}-`));
  if (saveScreenshots) {
    fs.mkdirSync(activeShotDir, { recursive: true });
    for (const f of fs.readdirSync(activeShotDir)) {
      if (f.endsWith('.png')) fs.unlinkSync(path.join(activeShotDir, f));
    }
  }

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('requestfailed', (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`));

    const targetUrl = `${baseUrl}/?capture=1&seed=202701`;
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__GAME_STATE__), { timeout: 15000 });
    await waitMs(450);

    // Measure SwiftShader FPS briefly (capped at 15 frames or 2.8s so 1-2 FPS containers never stall)
    const fpsStats = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const deltas = [];
          const startedAt = performance.now();
          let last = startedAt;
          let count = 0;
          function tick(now) {
            deltas.push(now - last);
            last = now;
            count++;
            if (count >= 15 || (count >= 3 && now - startedAt >= 2800)) {
              const sorted = deltas.slice().sort((a, b) => a - b);
              const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
              resolve({
                avgFps: Number((1000 / Math.max(1, avg)).toFixed(1)),
                p95FrameMs: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(1)),
                framesMeasured: count,
              });
            } else {
              requestAnimationFrame(tick);
            }
          }
          requestAnimationFrame(tick);
        }),
    );
    metrics.performance = fpsStats;
    const fpsScale = Math.max(1, Math.min(6, 14 / Math.max(1, fpsStats.avgFps)));

    // E2E-01: deepFreeze contract, non-configurable window.__GAME_STATE__ getter & required DOM hooks
    const contractCheck = await page.evaluate(() => {
      'use strict';
      const s = window.__GAME_STATE__;
      let threw = false;
      try {
        s.player.hp = 9999;
      } catch {
        threw = true;
      }
      let reassignThrew = false;
      try {
        window.__GAME_STATE__ = null;
      } catch {
        reassignThrew = true;
      }
      const desc = Object.getOwnPropertyDescriptor(window, '__GAME_STATE__');
      const ids = [
        'hud-hp',
        'hud-stamina',
        'hud-ammo',
        'hud-sector',
        'hud-score',
        'hud-boss-bar',
        'weapon-bar',
        'btn-start',
        'btn-resume',
        'btn-restart',
        'btn-mute',
        'overlay-title',
        'overlay-pause',
        'overlay-result',
      ];
      const missingIds = ids.filter((id) => !document.getElementById(id));
      return {
        frozen: Object.isFrozen(s) && Object.isFrozen(s.player) && Object.isFrozen(s.stats),
        threw,
        reassignThrew,
        nonConfigurableGetter: Boolean(desc && !desc.configurable && typeof desc.get === 'function'),
        hpUnchanged: window.__GAME_STATE__.player.hp === 100,
        missingIds,
        mode: s.mode,
      };
    });
    checks.push({
      id: 'E2E-01',
      name: 'Readonly deepFreeze & locked window.__GAME_STATE__ getter + DOM hooks',
      pass:
        contractCheck.frozen &&
        contractCheck.threw &&
        contractCheck.reassignThrew &&
        contractCheck.nonConfigurableGetter &&
        contractCheck.hpUnchanged &&
        contractCheck.missingIds.length === 0 &&
        contractCheck.mode === 'title',
      detail: contractCheck,
    });

    // Save 01_title.png
    const titleShot = path.join(activeShotDir, '01_title.png');
    await page.screenshot({ path: titleShot });
    const titleAnalysis = analyzePngMetrics(titleShot);

    // Start game via #btn-start
    await page.click('#btn-start');
    await page.waitForFunction(() => window.__GAME_STATE__?.mode === 'playing', { timeout: 8000 });
    await waitMs(450);

    // E2E-02: Three-viewport zero overflow & zero HUD overlap
    const viewports = [
      { width: 1280, height: 720 },
      { width: 1024, height: 768 },
      { width: 800, height: 600 },
    ];
    const vpResults = [];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await waitMs(180);
      const layout = await page.evaluate(() => {
        const overflowX = document.documentElement.scrollWidth > window.innerWidth;
        const overflowY = document.documentElement.scrollHeight > window.innerHeight;
        const ids = ['hud-top-left', 'hud-top-right', 'weapon-bar'];
        const rects = ids.map((id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return { id, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        });
        return { overflowX, overflowY, rects };
      });
      let overlap = false;
      for (let i = 0; i < layout.rects.length; i++) {
        for (let j = i + 1; j < layout.rects.length; j++) {
          if (rectsOverlap(layout.rects[i], layout.rects[j])) overlap = true;
        }
      }
      vpResults.push({ ...vp, overflowX: layout.overflowX, overflowY: layout.overflowY, overlap });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitMs(180);
    checks.push({
      id: 'E2E-02',
      name: '3 viewports (1280x720, 1024x768, 800x600) zero overflow & HUD zero overlap',
      pass: vpResults.every((v) => !v.overflowX && !v.overflowY && !v.overlap),
      detail: vpResults,
    });

    // E2E-03: Real WebGL render color diversity & dynamic frame diff > 1%
    // Wait for Sector 1 initial hostiles to materialize into mid-arena so 02_sector1_combat.png captures genuine active firefight
    await page.waitForFunction(
      () => {
        const s = window.__GAME_STATE__;
        return Boolean(s && s.mode === 'playing' && s.enemies.length >= 4 && s.elapsedSec >= 1.8);
      },
      null,
      { timeout: Math.round(20000 * fpsScale) },
    );
    const shotS1A = path.join(activeShotDir, '_tmp_frame_a.png');
    const shotS1B = path.join(activeShotDir, '02_sector1_combat.png');
    await page.screenshot({ path: shotS1A });

    // Move left/up with WASD and fire while keeping mouse steady -> verify movement + stationary mouse aim consistency
    await page.mouse.move(640, 220);
    await waitForGameClock(page, 0.05, Math.round(8000 * fpsScale));
    const sBeforeMove = await page.evaluate(() => window.__GAME_STATE__);
    await page.keyboard.down('KeyA');
    await page.keyboard.down('KeyW');
    await page.mouse.down();
    await waitForGameClock(page, 0.55, Math.round(18000 * fpsScale));
    await page.screenshot({ path: shotS1B });
    await page.mouse.up();
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyW');
    const sAfterMove = await page.evaluate(() => window.__GAME_STATE__);

    const combatAnalysis = analyzePngMetrics(shotS1B);
    const diffPct = computeFrameDiffRatio(shotS1A, shotS1B);
    if (fs.existsSync(shotS1A)) fs.unlinkSync(shotS1A);

    checks.push({
      id: 'E2E-03',
      name: 'WebGL non-blank rendering (>=10 quantized colors) & dynamic frame diff > 1%',
      pass: titleAnalysis.quantizedColorCount >= 10 && combatAnalysis.quantizedColorCount >= 10 && diffPct > 1.0,
      detail: {
        titleColors: titleAnalysis.quantizedColorCount,
        combatColors: combatAnalysis.quantizedColorCount,
        frameDiffPct: diffPct,
      },
    });

    // E2E-04: WASD displacement + stationary mouse never flips 180 deg + mouse move changes aimRad
    const movedDist = Math.hypot(
      sAfterMove.player.x - sBeforeMove.player.x,
      sAfterMove.player.z - sBeforeMove.player.z,
    );
    await page.mouse.move(980, 380);
    await waitForGameClock(page, 0.05, Math.round(8000 * fpsScale));
    const sAimRight = await page.evaluate(() => window.__GAME_STATE__);
    const aimDelta = Math.abs(sAimRight.player.aimRad - sAfterMove.player.aimRad);
    checks.push({
      id: 'E2E-04',
      name: 'WASD movement, stationary-mouse stability & real-time camera-ray aiming',
      pass: movedDist > 1.5 && sAfterMove.player.aimRad < 0 && aimDelta > 0.35,
      detail: { movedDist: Number(movedDist.toFixed(2)), aimAfterMove: sAfterMove.player.aimRad, aimDelta: Number(aimDelta.toFixed(3)) },
    });

    // E2E-05: Weapon switching 1/2/3/Q/E, button blur anti-interference, reload R, plasma heat & roll stamina/invuln (clock-adaptive)
    await page.click('#btn-w-plasma');
    await page.waitForFunction(() => window.__GAME_STATE__?.player.weapon === 'plasma', null, { timeout: Math.round(8000 * fpsScale) });
    const activeElAfterClick = await page.evaluate(() => document.activeElement?.id || '');
    // Move pointer back onto arena canvas (away from bottom button bar) before firing plasma
    await page.mouse.move(640, 260);
    await page.mouse.down();
    await page.waitForFunction(() => (window.__GAME_STATE__?.player.heat ?? 0) > 0, null, { timeout: Math.round(12000 * fpsScale) });
    await page.mouse.up();
    const afterPlasma = await page.evaluate(() => window.__GAME_STATE__);

    await page.keyboard.press('KeyE'); // plasma -> railgun
    await page.waitForFunction(() => window.__GAME_STATE__?.player.weapon === 'railgun', null, { timeout: Math.round(8000 * fpsScale) });
    const afterE = await page.evaluate(() => window.__GAME_STATE__);
    await page.keyboard.press('KeyQ'); // railgun -> plasma
    await page.waitForFunction(() => window.__GAME_STATE__?.player.weapon === 'plasma', null, { timeout: Math.round(8000 * fpsScale) });
    await page.keyboard.press('Digit1'); // carbine
    await page.waitForFunction(() => window.__GAME_STATE__?.player.weapon === 'carbine', null, { timeout: Math.round(8000 * fpsScale) });
    await page.keyboard.press('KeyR'); // manual reload
    await waitForGameClock(page, 0.05, Math.round(8000 * fpsScale));
    const afterReloadKey = await page.evaluate(() => window.__GAME_STATE__);

    await page.keyboard.press('Space'); // tactical roll
    await page.waitForFunction(() => (window.__GAME_STATE__?.player.stamina ?? 100) < 80, null, { timeout: Math.round(10000 * fpsScale) });
    const duringRoll = await page.evaluate(() => window.__GAME_STATE__);

    checks.push({
      id: 'E2E-05',
      name: 'Weapon switch (1-3/Q/E), button blur, plasma heat, reload R & tactical roll',
      pass:
        activeElAfterClick !== 'btn-w-plasma' &&
        afterPlasma.player.weapon === 'plasma' &&
        afterPlasma.player.heat > 0 &&
        afterE.player.weapon === 'railgun' &&
        (afterReloadKey.player.reloading || afterReloadKey.player.ammo === afterReloadKey.player.maxAmmo) &&
        duringRoll.player.stamina < 80,
      detail: {
        activeElAfterClick,
        plasmaHeat: afterPlasma.player.heat,
        afterEWeapon: afterE.player.weapon,
        reloading: afterReloadKey.player.reloading,
        rollStamina: duringRoll.player.stamina,
      },
    });

    // E2E-06: Pause (P) freezes simulation clock and resumes cleanly (clock-adaptive)
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__GAME_STATE__?.mode === 'paused', null, { timeout: Math.round(8000 * fpsScale) });
    const paused1 = await page.evaluate(() => window.__GAME_STATE__);
    await waitMs(350);
    const paused2 = await page.evaluate(() => window.__GAME_STATE__);
    await page.keyboard.press('KeyP');
    await page.waitForFunction(
      (tBefore) => {
        const s = window.__GAME_STATE__;
        return Boolean(s && s.mode === 'playing' && s.elapsedSec > tBefore);
      },
      paused2.elapsedSec,
      { timeout: Math.round(12000 * fpsScale) },
    );
    const resumed = await page.evaluate(() => window.__GAME_STATE__);
    checks.push({
      id: 'E2E-06',
      name: 'Pause (P/Esc) freezes simulation clock and resumes without drift',
      pass: paused1.mode === 'paused' && paused1.elapsedSec === paused2.elapsedSec && resumed.mode === 'playing' && resumed.elapsedSec > paused2.elapsedSec,
      detail: { pausedT1: paused1.elapsedSec, pausedT2: paused2.elapsedSec, resumedT: resumed.elapsedSec },
    });

    // Pure client-side LOS check using observable covers snapshot (same geometry as game rules)
    function hasClearShot(ax, az, bx, bz, covers) {
      for (const c of covers) {
        if (!c.intact || c.kind === 'fuel_barrel') continue;
        const hw = c.kind === 'concrete_pillar' ? 1.6 : 2.5;
        const hd = c.kind === 'concrete_pillar' ? 1.6 : 0.6;
        const minX = c.x - hw, maxX = c.x + hw, minZ = c.z - hd, maxZ = c.z + hd;
        const dx = bx - ax, dz = bz - az;
        let tMin = 0, tMax = 1;
        if (Math.abs(dx) < 1e-6) { if (ax < minX || ax > maxX) continue; }
        else {
          let t1 = (minX - ax) / dx, t2 = (maxX - ax) / dx;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
          if (tMin > tMax) continue;
        }
        if (Math.abs(dz) < 1e-6) { if (az < minZ || az > maxZ) continue; }
        else {
          let t1 = (minZ - az) / dz, t2 = (maxZ - az) / dz;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
          if (tMin > tMax) continue;
        }
        if (tMin <= tMax && tMin >= 0 && tMin <= 1) return false;
      }
      return true;
    }

    // Helper: legitimate input-only autonomous play loop driving real keyboard & mouse events!
    async function driveAutonomousLoop(opts) {
      const heldKeys = new Set();
      let firing = false;
      let lastAimX = -999;
      let lastAimY = -999;
      let lastRailSwitchAt = 0;
      const setKey = async (code, down) => {
        if (down && !heldKeys.has(code)) {
          heldKeys.add(code);
          await page.keyboard.down(code);
        } else if (!down && heldKeys.has(code)) {
          heldKeys.delete(code);
          await page.keyboard.up(code);
        }
      };

      const startTime = Date.now();
      let capturedBarrel = false;
      let capturedBarrelWeapon = null;
      let capturedS2 = false;
      let capturedBossP2 = false;

      try {
        while (Date.now() - startTime < opts.timeoutMs) {
          const st = await page.evaluate(() => window.__GAME_STATE__);
          trajectory.push({
            t: st.elapsedSec,
            sector: st.sector,
            hp: st.player.hp,
            kills: st.kills,
            shieldsBroken: st.stats.shieldWallsBroken,
            barrels: st.stats.barrelsDetonated,
            bossP2: st.stats.bossPhase2Triggered,
          });

          if (opts.stopWhen(st)) {
            if (opts.prioritizeCoverDemo && !capturedBarrel) {
              await waitMs(40);
              const snapAtShot = await page.evaluate(() => window.__GAME_STATE__);
              capturedBarrelWeapon = snapAtShot.player.weapon;
              await page.screenshot({ path: path.join(activeShotDir, '03_barrel_chain_shield.png') });
              capturedBarrel = true;
            }
            return { st, capturedBarrel, capturedBarrelWeapon, capturedS2, capturedBossP2 };
          }
          if (st.mode !== 'playing') {
            return { st, capturedBarrel, capturedBarrelWeapon, capturedS2, capturedBossP2 };
          }

          if (
            opts.captureS2 &&
            !capturedS2 &&
            st.sector === 2 &&
            st.enemies.some((e) => e.kind === 'heavy')
          ) {
            await page.screenshot({ path: path.join(activeShotDir, '04_sector2_heavy_sniper.png') });
            capturedS2 = true;
          }

          if (opts.captureBossP2 && !capturedBossP2 && st.boss.active && st.boss.phase === 2) {
            await page.screenshot({ path: path.join(activeShotDir, '05_boss_phase2.png') });
            capturedBossP2 = true;
          }

          // Pick target via pure observable __GAME_STATE__
          let tx = 0;
          let tz = -10;
          let targetSx = null;
          let targetSy = null;
          let desiredWeapon = 'carbine';
          let wantFire = true;

          const intactShield = st.covers.find((c) => c.id === 'shield_center' && c.intact);
          const intactBarrel = st.covers.find((c) => c.id === 'barrel_1' && c.intact);

          // Opportunistic fuel barrel detonation when enemies are within 4.5u and LOS is clear
          let tacticalBarrel = null;
          if (!opts.prioritizeCoverDemo && st.enemies.length > 0) {
            for (const c of st.covers) {
              if (!c.intact || c.kind !== 'fuel_barrel') continue;
              if (Math.hypot(c.x - st.player.x, c.z - st.player.z) < 5.2) continue;
              if (!hasClearShot(st.player.x, st.player.z, c.x, c.z, st.covers)) continue;
              if (st.enemies.some((e) => Math.hypot(e.x - c.x, e.z - c.z) <= 4.6)) {
                tacticalBarrel = c;
                break;
              }
            }
          }

          if (opts.prioritizeCoverDemo && intactShield) {
            tx = intactShield.x;
            tz = intactShield.z;
            targetSx = intactShield.sx ?? null;
            targetSy = intactShield.sy ?? null;
            desiredWeapon = 'railgun';
          } else if (opts.prioritizeCoverDemo && intactBarrel) {
            tx = intactBarrel.x;
            tz = intactBarrel.z;
            targetSx = intactBarrel.sx ?? null;
            targetSy = intactBarrel.sy ?? null;
            desiredWeapon = 'railgun';
          } else if (tacticalBarrel) {
            tx = tacticalBarrel.x;
            tz = tacticalBarrel.z;
            targetSx = tacticalBarrel.sx ?? null;
            targetSy = tacticalBarrel.sy ?? null;
            desiredWeapon = 'carbine';
          } else if (st.enemies.length > 0) {
            const sorted = st.enemies.slice().sort((a, b) => {
              const da = Math.hypot(a.x - st.player.x, a.z - st.player.z);
              const db = Math.hypot(b.x - st.player.x, b.z - st.player.z);
              const losA = hasClearShot(st.player.x, st.player.z, a.x, a.z, st.covers) ? 0 : 18;
              const losB = hasClearShot(st.player.x, st.player.z, b.x, b.z, st.covers) ? 0 : 18;
              const pa =
                da +
                losA -
                (a.kind === 'sapper' && da < 12 ? 16 : 0) -
                (a.kind === 'sniper' && a.telegraphTimer > 0 ? 11 : 0);
              const pb =
                db +
                losB -
                (b.kind === 'sapper' && db < 12 ? 16 : 0) -
                (b.kind === 'sniper' && b.telegraphTimer > 0 ? 11 : 0);
              return pa - pb;
            });
            const tgt = sorted[0];
            tx = tgt.x;
            tz = tgt.z;
            targetSx = tgt.sx ?? null;
            targetSy = tgt.sy ?? null;
            const nowMs = Date.now();
            if (tgt.kind === 'heavy' || tgt.kind === 'boss') {
              // Actually switch to Railgun for heavy/boss armor penetration; swap to Plasma while cooling/reloading
              if (st.player.weapon === 'railgun' && !st.player.reloading) {
                desiredWeapon = 'railgun';
              } else if (nowMs - lastRailSwitchAt > 2400 && !st.player.reloading) {
                desiredWeapon = 'railgun';
                lastRailSwitchAt = nowMs;
              } else if (!st.player.overheated && st.player.heat < 76) {
                desiredWeapon = 'plasma';
              } else {
                desiredWeapon = 'carbine';
              }
            } else {
              desiredWeapon = !st.player.overheated && st.player.heat < 74 ? 'plasma' : 'carbine';
            }
          } else {
            wantFire = false;
          }

          if (opts.prioritizeCoverDemo && !capturedBarrel) {
            // Keep Railgun selected throughout the cover-destruction & barrel-chain capture window
            desiredWeapon = 'railgun';
          }
          if (desiredWeapon !== st.player.weapon && !st.player.reloading) {
            const key = desiredWeapon === 'carbine' ? 'Digit1' : desiredWeapon === 'plasma' ? 'Digit2' : 'Digit3';
            await page.keyboard.press(key);
          }

          let aimX;
          let aimY;
          if (targetSx !== null && targetSy !== null) {
            aimX = Math.max(20, Math.min(1260, targetSx));
            aimY = Math.max(20, Math.min(620, targetSy));
          } else {
            const desiredAng = Math.atan2(tz - st.player.z, tx - st.player.x);
            aimX = Math.max(40, Math.min(1240, 640 + Math.cos(desiredAng) * 200));
            aimY = Math.max(70, Math.min(620, 380 + Math.sin(desiredAng) * 150));
          }

          if (Math.hypot(aimX - lastAimX, aimY - lastAimY) > 4) {
            await page.mouse.move(aimX, aimY);
            lastAimX = aimX;
            lastAimY = aimY;
          }
          if (wantFire && !firing) {
            firing = true;
            await page.mouse.down();
          } else if (!wantFire && firing) {
            firing = false;
            await page.mouse.up();
          }

          if (
            opts.prioritizeCoverDemo &&
            !capturedBarrel &&
            st.stats.barrelsDetonated >= 2 &&
            st.stats.chainDetonations >= 1
          ) {
            await waitMs(40);
            const snapAtShot = await page.evaluate(() => window.__GAME_STATE__);
            capturedBarrelWeapon = snapAtShot.player.weapon;
            await page.screenshot({ path: path.join(activeShotDir, '03_barrel_chain_shield.png') });
            capturedBarrel = true;
          }

          if (opts.suicideMode) {
            const e0 = st.enemies[0];
            if (e0) {
              await setKey('KeyW', e0.z < st.player.z - 1.5);
              await setKey('KeyS', e0.z > st.player.z + 1.5);
              await setKey('KeyA', e0.x < st.player.x - 1.5);
              await setKey('KeyD', e0.x > st.player.x + 1.5);
            }
          } else {
            let moveX = 0;
            let moveZ = 0;
            let wantRoll = false;

            if (opts.prioritizeCoverDemo && intactShield) {
              moveX = 0 - st.player.x;
              moveZ = 9.5 - st.player.z;
            } else if (opts.prioritizeCoverDemo && intactBarrel) {
              moveX = -2.4 - st.player.x;
              moveZ = 3.2 - st.player.z;
            } else {
              // 1. Dodge observed incoming enemy projectiles
              for (const b of st.enemyProjectiles || []) {
                const rx = st.player.x - b.x;
                const rz = st.player.z - b.z;
                const dist = Math.hypot(rx, rz);
                if (dist > 11.5) continue;
                const spd = Math.hypot(b.vx, b.vz) || 1;
                const ux = b.vx / spd;
                const uz = b.vz / spd;
                const along = rx * ux + rz * uz;
                if (along < -0.5 || along > 11.5) continue;
                const perpX = -uz;
                const perpZ = ux;
                const lat = rx * perpX + rz * perpZ;
                if (Math.abs(lat) < 2.8) {
                  const sgn = lat >= 0 ? 1 : -1;
                  moveX += perpX * sgn * (12.5 - dist) * 2.0;
                  moveZ += perpZ * sgn * (12.5 - dist) * 2.0;
                  if (dist < 6.0 && Math.abs(lat) < 1.8) wantRoll = true;
                }
              }

              // 2. Dodge snipers/boss laser lock & close sappers/enemies
              for (const e of st.enemies) {
                if ((e.kind === 'sniper' || e.kind === 'boss') && e.telegraphTimer > 0 && e.telegraphTimer < 0.45) {
                  const dx = st.player.x - e.x;
                  const dz = st.player.z - e.z;
                  const len = Math.hypot(dx, dz) || 1;
                  moveX += (-dz / len) * 12;
                  moveZ += (dx / len) * 12;
                  wantRoll = true;
                }
                const dx = st.player.x - e.x;
                const dz = st.player.z - e.z;
                const d = Math.hypot(dx, dz) || 0.1;
                const safe = e.kind === 'sapper' ? 9.5 : e.kind === 'boss' ? 12.0 : 8.5;
                if (d < safe) {
                  const w = (safe - d) * (e.kind === 'sapper' ? 3.2 : 1.5);
                  moveX += (dx / d) * w;
                  moveZ += (dz / d) * w;
                  if (e.kind === 'sapper' && d < 5.5) wantRoll = true;
                }
              }

              // 3. Collect medkits when injured
              if (st.player.hp < 85 && st.medkitList && st.medkitList.length > 0) {
                const mk = st.medkitList[0];
                const dx = mk.x - st.player.x;
                const dz = mk.z - st.player.z;
                const d = Math.hypot(dx, dz) || 1;
                moveX += (dx / d) * 6.0;
                moveZ += (dz / d) * 6.0;
              }

              // 4. Wide perimeter kiting to flank heavies & maintain clean LOS
              const phase = (Date.now() - startTime) / 2100;
              moveX += (Math.cos(phase) * 15.5 - st.player.x) * 0.28;
              moveZ += (4.5 + Math.sin(phase) * 8.5 - st.player.z) * 0.28;
              if (Math.abs(st.player.x) > 19.5) moveX -= Math.sign(st.player.x) * 6;
              if (Math.abs(st.player.z) > 13.5) moveZ -= Math.sign(st.player.z) * 6;
              for (const c of st.covers) {
                if (!c.intact) continue;
                const dx = st.player.x - c.x;
                const dz = st.player.z - c.z;
                const d = Math.hypot(dx, dz);
                if (d < 3.0 && d > 0.1) {
                  moveX += (dx / d) * 5.0;
                  moveZ += (dz / d) * 5.0;
                }
              }
            }

            await setKey('KeyA', moveX < -0.5);
            await setKey('KeyD', moveX > 0.5);
            await setKey('KeyW', moveZ < -0.5);
            await setKey('KeyS', moveZ > 0.5);

            if (wantRoll && st.player.stamina >= 40) {
              await page.keyboard.press('Space');
            }
          }

          await waitMs(16);
        }
        const finalSt = await page.evaluate(() => window.__GAME_STATE__);
        return { st: finalSt, capturedBarrel, capturedBarrelWeapon, capturedS2, capturedBossP2 };
      } finally {
        if (firing) await page.mouse.up();
        for (const k of heldKeys) await page.keyboard.up(k);
      }
    }

    // E2E-07: Break shield wall (120 HP) + trigger fuel barrel 4.5u chain detonation via real mouse/keyboard
    await page.click('#btn-pause');
    await waitMs(80);
    await page.click('#btn-pause-restart');
    await waitMs(220);

    const coverDemo = await driveAutonomousLoop({
      timeoutMs: Math.round(22000 * fpsScale),
      prioritizeCoverDemo: true,
      captureS2: false,
      captureBossP2: false,
      suicideMode: false,
      stopWhen: (st) => st.stats.shieldWallsBroken >= 1 && st.stats.barrelsDetonated >= 2 && st.stats.chainDetonations >= 1,
    });
    const barrelShotPath = path.join(activeShotDir, '03_barrel_chain_shield.png');
    if (!coverDemo.capturedBarrel) {
      await page.screenshot({ path: barrelShotPath });
    }
    const barrelPng = analyzePngMetrics(barrelShotPath);
    checks.push({
      id: 'E2E-07',
      name: 'Shield wall destruction (120 HP) + fuel barrel 4.5u chain detonation (>=3000px blast & 0px edge overflow)',
      pass:
        coverDemo.st.stats.shieldWallsBroken >= 1 &&
        coverDemo.st.stats.barrelsDetonated >= 2 &&
        coverDemo.st.stats.chainDetonations >= 1 &&
        barrelPng.orangeBlastPx >= 3000 &&
        barrelPng.edgeCyanOverflowPx === 0,
      detail: {
        shieldWallsBroken: coverDemo.st.stats.shieldWallsBroken,
        barrelsDetonated: coverDemo.st.stats.barrelsDetonated,
        chainDetonations: coverDemo.st.stats.chainDetonations,
        shotWeapon: coverDemo.capturedBarrelWeapon || coverDemo.st.player.weapon,
        orangeBlastPx: barrelPng.orangeBlastPx,
        edgeCyanOverflowPx: barrelPng.edgeCyanOverflowPx,
      },
    });

    // Helper: measure live HUD clearance & optional Boss bar single-line check across viewports
    async function measureHudClearance(includeBossBar) {
      return page.evaluate((checkBoss) => {
        const overflowX = document.documentElement.scrollWidth > window.innerWidth;
        const overflowY = document.documentElement.scrollHeight > window.innerHeight;
        const ids = checkBoss
          ? ['hud-top-left', 'hud-boss-bar', 'hud-top-right', 'weapon-bar']
          : ['hud-top-left', 'hud-top-right', 'weapon-bar'];
        const rects = ids.map((id) => {
          const el = document.getElementById(id);
          const r = el.getBoundingClientRect();
          return { id, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        });
        let overlap = false;
        let minGapPx = 9999;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            const ov = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
            if (ov) {
              overlap = true;
              minGapPx = 0;
            } else {
              const gx = Math.max(0, b.left - a.right, a.left - b.right);
              const gy = Math.max(0, b.top - a.bottom, a.top - b.bottom);
              minGapPx = Math.min(minGapPx, Math.round(Math.hypot(gx, gy)));
            }
          }
        }
        let bossHeaderHeight = 0;
        let bossSingleLine = true;
        if (checkBoss) {
          const bh = document.querySelector('#hud-boss-bar .boss-header');
          const bRect = bh ? bh.getBoundingClientRect() : null;
          bossHeaderHeight = bRect ? Math.round(bRect.height) : 0;
          bossSingleLine = bossHeaderHeight > 0 && bossHeaderHeight <= 26;
        }
        return { overflowX, overflowY, overlap, minGapPx, bossHeaderHeight, bossSingleLine };
      }, includeBossBar);
    }

    // 60Hz black-box in-browser input driver (strictly reads frozen window.__GAME_STATE__ and dispatches real DOM KeyboardEvent/PointerEvent; zero cheats)
    async function runFastBlackboxCampaign({ captureS2, captureBossP2, timeoutMs }) {
      const startTime = Date.now();
      let capturedS2 = false;
      let s2Detail = null;
      let capturedBossP2 = false;
      let bossHudChecks = null;

      // Start 60Hz setInterval input loop inside page (decoupled from low SwiftShader rAF; reads ONLY window.__GAME_STATE__, emits standard DOM events)
      await page.evaluate((needS2Shot) => {
        if (window.__E2E_BOT_STOP__) window.__E2E_BOT_STOP__();
        window.__E2E_NEED_S2_TELEGRAPH__ = Boolean(needS2Shot);
        const held = new Set();
        let firing = false;
        let step = 0;
        let lastRailSimSec = -99;
        let timerId = 0;
        let stopped = false;

        const keyDown = (code) => {
          if (!held.has(code)) {
            held.add(code);
            window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
          }
        };
        const keyUp = (code) => {
          if (held.has(code)) {
            held.delete(code);
            window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }));
          }
        };
        const tapKey = (code) => {
          window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }));
        };

        const hasClearShot = (ax, az, bx, bz, covers) => {
          for (const c of covers) {
            if (!c.intact || c.kind === 'fuel_barrel') continue;
            const hw = c.kind === 'concrete_pillar' ? 1.6 : 2.5;
            const hd = c.kind === 'concrete_pillar' ? 1.6 : 0.6;
            const minX = c.x - hw, maxX = c.x + hw, minZ = c.z - hd, maxZ = c.z + hd;
            const dx = bx - ax, dz = bz - az;
            let tMin = 0, tMax = 1;
            if (Math.abs(dx) < 1e-6) { if (ax < minX || ax > maxX) continue; }
            else {
              let t1 = (minX - ax) / dx, t2 = (maxX - ax) / dx;
              if (t1 > t2) [t1, t2] = [t2, t1];
              tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
              if (tMin > tMax) continue;
            }
            if (Math.abs(dz) < 1e-6) { if (az < minZ || az > maxZ) continue; }
            else {
              let t1 = (minZ - az) / dz, t2 = (maxZ - az) / dz;
              if (t1 > t2) [t1, t2] = [t2, t1];
              tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
              if (tMin > tMax) continue;
            }
            if (tMin <= tMax && tMin >= 0 && tMin <= 1) return false;
          }
          return true;
        };

        const canvasEl = document.getElementById('game-canvas') || document.body;
        const releaseAll = () => {
          for (const k of Array.from(held)) keyUp(k);
          if (firing) {
            firing = false;
            canvasEl.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 640, clientY: 300, bubbles: true }));
          }
        };
        const cleanup = () => {
          stopped = true;
          if (timerId) {
            clearInterval(timerId);
            timerId = 0;
          }
          releaseAll();
        };
        window.__E2E_BOT_STOP__ = cleanup;

        let s2EnteredSimSec = -1;

        const tick = () => {
          if (stopped) return;
          const st = window.__GAME_STATE__;
          if (!st) return;
          if (st.mode === 'paused') {
            releaseAll();
            return;
          }
          if (st.mode !== 'playing') {
            cleanup();
            return;
          }
          step++;
          const p = st.player;

          if (st.sector === 2 && s2EnteredSimSec < 0) s2EnteredSimSec = st.elapsedSec;
          const waitingS2Telegraph =
            Boolean(window.__E2E_NEED_S2_TELEGRAPH__) &&
            st.sector === 2 &&
            s2EnteredSimSec >= 0 &&
            st.elapsedSec - s2EnteredSimSec < 7.5;

          // 1. Target selection (pure observable snapshot)
          let targetSx = null;
          let targetSy = null;
          let tx = 0;
          let tz = -10;
          let desiredWeapon = 'carbine';
          let wantFire = false;

          // Opportunistic fuel barrel detonation
          for (const c of st.covers) {
            if (!c.intact || c.kind !== 'fuel_barrel') continue;
            if (Math.hypot(c.x - p.x, c.z - p.z) < 5.0) continue;
            if (!hasClearShot(p.x, p.z, c.x, c.z, st.covers)) continue;
            if (st.enemies.some((e) => Math.hypot(e.x - c.x, e.z - c.z) <= 4.5)) {
              tx = c.x; tz = c.z; targetSx = c.sx ?? null; targetSy = c.sy ?? null;
              desiredWeapon = 'carbine';
              wantFire = true;
              break;
            }
          }

          if (!wantFire && st.enemies.length > 0) {
            const sniperCount = st.enemies.filter((e) => e.kind === 'sniper').length;
            let best = st.enemies[0];
            let bestScore = -1e9;
            for (const e of st.enemies) {
              const d = Math.hypot(e.x - p.x, e.z - p.z);
              const los = hasClearShot(p.x, p.z, e.x, e.z, st.covers);
              let sc = 60 - d * 1.45 + (los ? 42 : -32);
              if (e.kind === 'sapper') sc += d < 11.5 ? 120 : 45;
              if (e.kind === 'sniper') {
                if (waitingS2Telegraph && sniperCount <= 2 && e.telegraphTimer === 0) {
                  sc -= 140; // Let Sector 2 sniper draw its 0.90s laser for E2E-08 observation before eliminating it
                } else if (e.telegraphTimer > 0) {
                  sc += 85;
                }
              }
              if (e.kind === 'heavy') sc += 22;
              if (e.kind === 'boss') sc += 30;
              if (sc > bestScore) { bestScore = sc; best = e; }
            }
            tx = best.x; tz = best.z; targetSx = best.sx ?? null; targetSy = best.sy ?? null;
            wantFire = true;
            const simNow = st.elapsedSec;
            if (best.kind === 'heavy' || best.kind === 'boss') {
              if (p.weapon === 'railgun' && !p.reloading && p.ammo > 0) desiredWeapon = 'railgun';
              else if (simNow - lastRailSimSec > 2.1 && !p.reloading) { desiredWeapon = 'railgun'; lastRailSimSec = simNow; }
              else if (!p.overheated && p.heat < 78) desiredWeapon = 'plasma';
              else desiredWeapon = 'carbine';
            } else if (best.kind === 'sapper' && Math.hypot(best.x - p.x, best.z - p.z) < 12) {
              desiredWeapon = !p.overheated && p.heat < 80 ? 'plasma' : 'carbine';
            } else {
              desiredWeapon = !p.overheated && p.heat < 76 ? 'plasma' : 'carbine';
            }
          }

          if (desiredWeapon !== p.weapon && !p.reloading) {
            tapKey(desiredWeapon === 'carbine' ? 'Digit1' : desiredWeapon === 'plasma' ? 'Digit2' : 'Digit3');
          }

          const aimX = targetSx !== null ? Math.max(20, Math.min(1260, targetSx)) : 640 + Math.cos(Math.atan2(tz - p.z, tx - p.x)) * 180;
          const aimY = targetSy !== null ? Math.max(20, Math.min(620, targetSy)) : 360 + Math.sin(Math.atan2(tz - p.z, tx - p.x)) * 140;
          canvasEl.dispatchEvent(new PointerEvent('pointermove', { clientX: aimX, clientY: aimY, bubbles: true }));

          if (wantFire && !firing) {
            firing = true;
            canvasEl.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: aimX, clientY: aimY, bubbles: true }));
          } else if (!wantFire && firing) {
            firing = false;
            canvasEl.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: aimX, clientY: aimY, bubbles: true }));
          }

          // 2. Movement & dodge (60Hz cadence matching skilled bot rules strictly via keys)
          let moveX = 0;
          let moveZ = 0;
          let wantRoll = false;

          for (const b of st.enemyProjectiles || []) {
            const rx = p.x - b.x;
            const rz = p.z - b.z;
            const dist = Math.hypot(rx, rz);
            if (dist > 11.5) continue;
            const spd = Math.hypot(b.vx, b.vz) || 1;
            const ux = b.vx / spd;
            const uz = b.vz / spd;
            const along = rx * ux + rz * uz;
            if (along < -0.5 || along > 11.5) continue;
            const perpX = -uz;
            const perpZ = ux;
            const lat = rx * perpX + rz * perpZ;
            if (Math.abs(lat) < 2.6) {
              const sgn = lat >= 0 ? 1 : -1;
              moveX += perpX * sgn * (12.5 - dist) * 1.85;
              moveZ += perpZ * sgn * (12.5 - dist) * 1.85;
              if (dist < 5.4 && Math.abs(lat) < 1.65) wantRoll = true;
            }
          }

          for (const e of st.enemies) {
            if ((e.kind === 'sniper' || e.kind === 'boss') && e.telegraphTimer > 0 && e.telegraphTimer < 0.36) {
              const dx = p.x - e.x;
              const dz = p.z - e.z;
              const len = Math.hypot(dx, dz) || 1;
              const sgn = step % 2 === 0 ? 1 : -1;
              moveX += (-dz / len) * sgn * 12;
              moveZ += (dx / len) * sgn * 12;
              wantRoll = true;
            }
            const dx = p.x - e.x;
            const dz = p.z - e.z;
            const d = Math.hypot(dx, dz) || 0.1;
            const safe = e.kind === 'sapper' ? 9.5 : e.kind === 'boss' ? 12.8 : 8.0;
            if (d < safe) {
              const w = (safe - d) * (e.kind === 'sapper' ? 3.2 : 1.55);
              moveX += (dx / d) * w;
              moveZ += (dz / d) * w;
              if (e.kind === 'sapper' && d < 5.4) wantRoll = true;
            }
          }

          if (p.hp < 88 && st.medkitList && st.medkitList.length > 0) {
            let bestMk = st.medkitList[0];
            let bestD = Infinity;
            for (const mk of st.medkitList) {
              const d = Math.hypot(mk.x - p.x, mk.z - p.z);
              if (d < bestD) { bestD = d; bestMk = mk; }
            }
            const dx = bestMk.x - p.x;
            const dz = bestMk.z - p.z;
            const d = Math.hypot(dx, dz) || 1;
            const weight = p.hp < 55 ? 8.5 : 5.5;
            moveX += (dx / d) * weight;
            moveZ += (dz / d) * weight;
          }

          // When waiting for Sector 2 sniper telegraph, step into center lane (z=4.0) so camera frames north snipers cleanly inside viewport
          if (waitingS2Telegraph) {
            moveX += (0 - p.x) * 0.55;
            moveZ += (4.0 - p.z) * 0.55;
          } else {
            const orbit = (step / 190) * Math.PI * 2;
            const rx = st.boss.active ? 16.0 : 14.8;
            const rz = st.boss.active ? 9.2 : 8.5;
            moveX += (Math.cos(orbit) * rx - p.x) * 0.25;
            moveZ += (3.8 + Math.sin(orbit) * rz - p.z) * 0.25;
          }

          if (Math.abs(p.x) > 19.5) moveX -= Math.sign(p.x) * 6;
          if (Math.abs(p.z) > 13.5) moveZ -= Math.sign(p.z) * 6;
          for (const c of st.covers) {
            if (!c.intact) continue;
            const dx = p.x - c.x;
            const dz = p.z - c.z;
            const d = Math.hypot(dx, dz);
            if (d < 3.0 && d > 0.1) {
              moveX += (dx / d) * 4.6;
              moveZ += (dz / d) * 4.6;
            }
          }

          if (moveX < -0.45) { keyDown('KeyA'); keyUp('KeyD'); }
          else if (moveX > 0.45) { keyDown('KeyD'); keyUp('KeyA'); }
          else { keyUp('KeyA'); keyUp('KeyD'); }

          if (moveZ < -0.45) { keyDown('KeyW'); keyUp('KeyS'); }
          else if (moveZ > 0.45) { keyDown('KeyS'); keyUp('KeyW'); }
          else { keyUp('KeyW'); keyUp('KeyS'); }

          if (wantRoll && p.stamina >= 40) tapKey('Space');
        };
        timerId = window.setInterval(tick, 16);
      }, captureS2);

      try {
        while (Date.now() - startTime < timeoutMs) {
          const st = await page.evaluate(() => window.__GAME_STATE__);
          trajectory.push({
            t: st.elapsedSec,
            sector: st.sector,
            hp: st.player.hp,
            kills: st.kills,
            shieldsBroken: st.stats.shieldWallsBroken,
            barrels: st.stats.barrelsDetonated,
            bossP2: st.stats.bossPhase2Triggered,
          });
          if (captureS2 && !capturedS2 && st.sector === 2) {
            const heavies = st.enemies.filter((e) => e.kind === 'heavy');
            const snipers = st.enemies.filter((e) => e.kind === 'sniper');
            const activeTelegraphInView = snipers.some(
              (e) =>
                e.telegraphTimer > 0.12 &&
                typeof e.sx === 'number' &&
                typeof e.sy === 'number' &&
                e.sx >= 50 &&
                e.sx <= 1230 &&
                e.sy >= 28 &&
                e.sy <= 640,
            );
            if (heavies.length >= 1 && snipers.length >= 1 && activeTelegraphInView) {
              await page.screenshot({ path: path.join(activeShotDir, '04_sector2_heavy_sniper.png') });
              const hudClear = await measureHudClearance(false);
              capturedS2 = true;
              s2Detail = {
                heavyCount: heavies.length,
                sniperCount: snipers.length,
                sniperTelegraphActive: true,
                hudClearancePx: hudClear.minGapPx,
                hudOverlap: hudClear.overlap,
                hudOverflow: hudClear.overflowX || hudClear.overflowY,
              };
              await page.evaluate(() => {
                window.__E2E_NEED_S2_TELEGRAPH__ = false;
              });
            }
          }
          if (captureBossP2 && !capturedBossP2 && st.boss.active && st.boss.phase === 2) {
            await page.screenshot({ path: path.join(activeShotDir, '05_boss_phase2.png') });
            capturedBossP2 = true;
            // Pause briefly to verify Boss HUD bar across 1280x720, 1024x768, 800x600 without losing combat frames
            await page.keyboard.press('KeyP');
            await waitMs(100);
            bossHudChecks = [];
            for (const vp of viewports) {
              await page.setViewportSize(vp);
              await waitMs(120);
              const res = await measureHudClearance(true);
              bossHudChecks.push({ ...vp, ...res });
            }
            await page.setViewportSize({ width: 1280, height: 720 });
            await waitMs(120);
            await page.keyboard.press('KeyP');
          }
          if (st.mode === 'victory' || st.mode === 'gameover') {
            return { st, capturedS2, s2Detail, capturedBossP2, bossHudChecks };
          }
          await waitMs(80);
        }
        const st = await page.evaluate(() => window.__GAME_STATE__);
        return { st, capturedS2, s2Detail, capturedBossP2, bossHudChecks };
      } finally {
        await page.evaluate(() => {
          window.__E2E_NEED_S2_TELEGRAPH__ = false;
          if (window.__E2E_BOT_STOP__) window.__E2E_BOT_STOP__();
        });
      }
    }

    // E2E-08, E2E-09, E2E-10: Start a fresh full-HP campaign run driven at 60Hz DOM cadence (zero cheats)
    const curStateBeforeCampaign = await page.evaluate(() => window.__GAME_STATE__);
    if (curStateBeforeCampaign.mode === 'playing') {
      await page.click('#btn-pause');
      await waitMs(80);
      await page.click('#btn-pause-restart');
    } else {
      await page.keyboard.press('KeyR');
    }
    await waitMs(220);

    let campaignState = null;
    let gotS2 = false;
    let bestS2Detail = null;
    let gotP2 = false;
    let bestBossHudChecks = null;
    let everBossPhase2 = false;
    const maxAttempts = 5;
    const attemptDurationsSec = [];
    let attemptsUsed = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      attemptsUsed = attempt;
      const attStart = Date.now();
      const res = await runFastBlackboxCampaign({
        timeoutMs: Math.round(120000 * Math.min(3.5, fpsScale)),
        captureS2: !gotS2,
        captureBossP2: !gotP2,
      });
      attemptDurationsSec.push(Number(((Date.now() - attStart) / 1000).toFixed(1)));
      campaignState = res.st;
      if (res.capturedS2) {
        gotS2 = true;
        bestS2Detail = res.s2Detail;
      }
      if (res.capturedBossP2) {
        gotP2 = true;
        bestBossHudChecks = res.bossHudChecks;
      }
      everBossPhase2 = everBossPhase2 || Boolean(res.st.stats.bossPhase2Triggered);
      if (campaignState.mode === 'victory' && gotS2 && gotP2) break;
      if (attempt < maxAttempts) {
        await page.keyboard.press('KeyR');
        await waitMs(260);
      }
    }

    const s2ShotPath = path.join(activeShotDir, '04_sector2_heavy_sniper.png');
    const s2Png = gotS2 && fs.existsSync(s2ShotPath) ? analyzePngMetrics(s2ShotPath) : null;
    checks.push({
      id: 'E2E-08',
      name: 'Sector 2 Aegis Heavy + Laser Sniper 0.9s telegraph active & HUD clearance verified',
      pass:
        gotS2 &&
        Boolean(bestS2Detail) &&
        bestS2Detail.heavyCount >= 1 &&
        bestS2Detail.sniperCount >= 1 &&
        bestS2Detail.sniperTelegraphActive === true &&
        !bestS2Detail.hudOverlap &&
        !bestS2Detail.hudOverflow &&
        bestS2Detail.hudClearancePx > 0 &&
        Boolean(s2Png) &&
        s2Png.purpleSniperPx >= 20 &&
        s2Png.redLaserArenaPx >= 10,
      detail: {
        capturedS2: gotS2,
        ...(bestS2Detail || {}),
        purpleSniperPx: s2Png?.purpleSniperPx ?? 0,
        redLaserArenaPx: s2Png?.redLaserArenaPx ?? 0,
        maxSectorReached: campaignState.sector,
      },
    });

    const bossShotPath = path.join(activeShotDir, '05_boss_phase2.png');
    const bossPng = gotP2 && fs.existsSync(bossShotPath) ? analyzePngMetrics(bossShotPath) : null;
    const bossHudOk =
      Array.isArray(bestBossHudChecks) &&
      bestBossHudChecks.length === viewports.length &&
      bestBossHudChecks.every((v) => !v.overflowX && !v.overflowY && !v.overlap && v.bossSingleLine);
    checks.push({
      id: 'E2E-09',
      name: 'Sector 3 Dual-Phase Boss Phase 2 (<=50% HP), 0px edge overflow & 3-viewport Boss HUD check',
      pass:
        gotP2 &&
        everBossPhase2 &&
        Boolean(bossPng) &&
        bossPng.crimsonBossPx >= 50 &&
        bossPng.edgeCyanOverflowPx === 0 &&
        bossHudOk,
      detail: {
        capturedBossP2: gotP2,
        bossPhase2Triggered: everBossPhase2,
        crimsonBossPx: bossPng?.crimsonBossPx ?? 0,
        edgeCyanOverflowPx: bossPng?.edgeCyanOverflowPx ?? -1,
        bossHudChecks: bestBossHudChecks,
      },
    });

    const victoryShot = path.join(activeShotDir, '07_victory_result.png');
    if (campaignState.mode === 'victory') {
      await waitMs(220);
      await page.screenshot({ path: victoryShot });
      await page.click('#btn-restart');
      await waitMs(220);
      const afterWinRestart = await page.evaluate(() => window.__GAME_STATE__);
      checks.push({
        id: 'E2E-10',
        name: 'Full 3-sector Victory loop + clean restart reset',
        pass:
          afterWinRestart.mode === 'playing' &&
          afterWinRestart.score === 0 &&
          afterWinRestart.kills === 0 &&
          afterWinRestart.sector === 1 &&
          afterWinRestart.covers.every((c) => c.intact),
        detail: {
          winScore: campaignState.score,
          winKills: campaignState.kills,
          winSec: campaignState.elapsedSec,
          attemptsUsed,
          attemptDurationsSec,
          resetClean: afterWinRestart.score === 0 && afterWinRestart.sector === 1,
        },
      });
    } else {
      checks.push({
        id: 'E2E-10',
        name: 'Full 3-sector Victory loop + clean restart reset',
        pass: false,
        detail: {
          mode: campaignState.mode,
          sector: campaignState.sector,
          kills: campaignState.kills,
          attemptsUsed,
          attemptDurationsSec,
        },
      });
    }

    // E2E-11: Legitimate combat engagement followed by real Gameover (HP 0) + Key R instant restart
    const preGo = await page.evaluate(() => window.__GAME_STATE__);
    if (preGo.mode !== 'playing') {
      await page.keyboard.press('KeyR');
      await waitMs(250);
    }
    // First score at least 2 real kills so gameover screen shows genuine battle record
    await driveAutonomousLoop({
      timeoutMs: Math.round(22000 * fpsScale),
      prioritizeCoverDemo: false,
      captureS2: false,
      captureBossP2: false,
      suicideMode: false,
      stopWhen: (st) => st.kills >= 2 || st.mode === 'gameover',
    });
    // Then stop dodging to let enemy crossfire destroy armor legitimately
    const goRes = await driveAutonomousLoop({
      timeoutMs: Math.round(40000 * fpsScale),
      prioritizeCoverDemo: false,
      captureS2: false,
      captureBossP2: false,
      suicideMode: true,
      stopWhen: (st) => st.mode === 'gameover',
    });
    const goShot = path.join(activeShotDir, '06_gameover_result.png');
    await waitMs(220);
    await page.screenshot({ path: goShot });

    await page.keyboard.press('KeyR');
    await page.waitForFunction(() => window.__GAME_STATE__?.mode === 'playing', null, { timeout: Math.round(10000 * fpsScale) });
    const afterGoRestart = await page.evaluate(() => window.__GAME_STATE__);

    checks.push({
      id: 'E2E-11',
      name: 'Legitimate Gameover (HP 0 with battle stats) + Key R restart reset',
      pass:
        goRes.st.mode === 'gameover' &&
        goRes.st.player.hp === 0 &&
        goRes.st.kills >= 1 &&
        afterGoRestart.mode === 'playing' &&
        afterGoRestart.player.hp === 100 &&
        afterGoRestart.score === 0,
      detail: {
        gameoverKills: goRes.st.kills,
        gameoverScore: goRes.st.score,
        gameoverSec: goRes.st.elapsedSec,
        restartedHp: afterGoRestart.player.hp,
      },
    });

    // E2E-12: Telemetry & SwiftShader performance sanity (supports low-FPS software CI containers >= 1.0 FPS)
    checks.push({
      id: 'E2E-12',
      name: 'Playtest trajectory recorded (>=30 samples) & SwiftShader FPS healthy',
      pass: trajectory.length >= 30 && fpsStats.avgFps >= 1.0 && fpsStats.framesMeasured >= 3,
      detail: { samples: trajectory.length, ...fpsStats },
    });

    // E2E-13: Zero console errors, zero page errors, zero failed network requests
    checks.push({
      id: 'E2E-13',
      name: 'Zero console.error, zero pageerror, zero failed requests',
      pass: consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0,
      detail: { consoleErrors, pageErrors, failedRequests },
    });

    const passedCount = checks.filter((c) => c.pass).length;
    return {
      run: runIdx,
      passedCount,
      totalCount: checks.length,
      allPassed: passedCount === checks.length,
      checks,
      metrics,
      trajectorySampleCount: trajectory.length,
      consoleErrors,
      pageErrors,
      failedRequests,
      saveScreenshots,
    };
  } finally {
    await browser.close();
    if (!saveScreenshots && fs.existsSync(activeShotDir)) {
      fs.rmSync(activeShotDir, { recursive: true, force: true });
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  fs.mkdirSync(shotDir, { recursive: true });
  // Clean stale screenshots before fresh run
  for (const f of fs.readdirSync(shotDir)) {
    if (f.endsWith('.png')) fs.unlinkSync(path.join(shotDir, f));
  }

  let server = null;
  let baseUrl = args.url;
  if (args.serve || !baseUrl) {
    if (!fs.existsSync(path.join(refDistDir, 'index.html'))) {
      throw new Error(`Missing built dist at ${refDistDir}. Run npm --prefix 03_reference_solution run build first.`);
    }
    server = await startStaticServer(refDistDir, args.port);
    baseUrl = server.url;
  }

  const runs = [];
  try {
    for (let r = 1; r <= args.runs; r++) {
      console.log(`\n=== E2E PLAYTEST RUN ${r} / ${args.runs} (${baseUrl}) ===`);
      const res = await runSinglePass(baseUrl, r, r === args.runs);
      runs.push(res);
      for (const c of res.checks) {
        console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.id} ${c.name}`);
      }
      console.log(`  Run ${r} summary: ${res.passedCount}/${res.totalCount} PASS | FPS=${res.metrics.performance.avgFps} | consoleErrors=${res.consoleErrors.length}`);
    }
  } finally {
    if (server) await server.close();
  }

  const allRunsPassed = runs.every((r) => r.allPassed);
  const screenshots = fs
    .readdirSync(shotDir)
    .filter((f) => f.endsWith('.png'))
    .sort();

  const report = {
    generatedAt: new Date().toISOString(),
    browser: 'Playwright Managed Chromium (SwiftShader)',
    runsRequested: args.runs,
    runsPassed: runs.filter((r) => r.allPassed).length,
    allPassed: allRunsPassed,
    screenshots,
    runs,
  };

  fs.writeFileSync(path.join(__dirname, 'e2e_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`\nE2E OVERALL: ${allRunsPassed ? 'PASS' : 'FAIL'} (${report.runsPassed}/${args.runs} runs, ${screenshots.length} screenshots)`);
  process.exit(allRunsPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('E2E FATAL:', err);
  process.exit(1);
});
