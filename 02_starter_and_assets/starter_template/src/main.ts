import * as pc from 'playcanvas';
import { deepFreeze, STARTER_ARENA, STARTER_COVERS, type GameMode, type GameStateSnapshot } from './contract';

declare global {
  interface Window {
    __GAME_STATE__?: GameStateSnapshot;
  }
}

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const app = new pc.Application(canvas, {
  graphicsDeviceOptions: {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: false,
  },
});

app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

const camera = new pc.Entity('Camera');
camera.addComponent('camera', {
  clearColor: new pc.Color(0.06, 0.08, 0.11),
  fov: 42,
});
camera.setPosition(0, 29, 24);
camera.lookAt(0, 0, 2);
app.root.addChild(camera);

const light = new pc.Entity('Sun');
light.addComponent('light', {
  type: 'directional',
  color: new pc.Color(0.95, 0.96, 1.0),
  intensity: 1.15,
});
light.setEulerAngles(68, 25, 0);
app.root.addChild(light);

function makeMat(r: number, g: number, b: number, emR = 0, emG = 0, emB = 0): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(r, g, b);
  mat.emissive = new pc.Color(emR, emG, emB);
  mat.update();
  return mat;
}

// Floor
const floor = new pc.Entity('Floor');
floor.addComponent('render', { type: 'box', material: makeMat(0.11, 0.14, 0.18) });
floor.setLocalScale(STARTER_ARENA.halfWidth * 2, 0.2, STARTER_ARENA.halfDepth * 2);
floor.setPosition(0, -0.1, 0);
app.root.addChild(floor);

// Placeholder tactical covers
for (const c of STARTER_COVERS) {
  const ent = new pc.Entity(c.id);
  const isBarrel = c.kind === 'fuel_barrel';
  const mat =
    c.kind === 'concrete_pillar'
      ? makeMat(0.32, 0.37, 0.44)
      : c.kind === 'shield_wall'
        ? makeMat(0.08, 0.55, 0.82, 0.04, 0.22, 0.36)
        : makeMat(0.78, 0.16, 0.14, 0.2, 0.05, 0.02);
  ent.addComponent('render', { type: isBarrel ? 'cylinder' : 'box', material: mat });
  ent.setLocalScale(c.halfW * 2, c.height, c.halfD * 2);
  ent.setPosition(c.x, c.height * 0.5, c.z);
  app.root.addChild(ent);
}

// Placeholder player entity
const player = new pc.Entity('Player');
player.addComponent('render', { type: 'box', material: makeMat(0.12, 0.78, 0.55, 0.02, 0.18, 0.12) });
player.setLocalScale(1.4, 1.5, 1.4);
player.setPosition(0, 0.75, 12.5);
app.root.addChild(player);

let mode: GameMode = 'title';
let px = 0;
let pz = 12.5;
let elapsed = 0;
const keys = new Set<string>();

window.addEventListener('keydown', (e) => keys.add(e.code));
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('resize', () => app.resizeCanvas());

const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
startBtn.addEventListener('click', () => {
  mode = 'playing';
  startBtn.blur();
  startBtn.style.display = 'none';
});

function publishSnapshot(): void {
  const snap: GameStateSnapshot = {
    mode,
    seed: STARTER_ARENA.defaultSeed,
    elapsedSec: Number(elapsed.toFixed(3)),
    sector: 1,
    score: 0,
    combo: 1,
    comboTimer: 0,
    kills: 0,
    muted: false,
    player: {
      x: Number(px.toFixed(3)),
      z: Number(pz.toFixed(3)),
      aimRad: -Math.PI / 2,
      hp: 100,
      maxHp: 100,
      stamina: 100,
      maxStamina: 100,
      weapon: 'carbine',
      ammo: 24,
      maxAmmo: 24,
      reloading: false,
      reloadTimer: 0,
      heat: 0,
      maxHeat: 100,
      overheated: false,
      overheatTimer: 0,
      rolling: false,
      rollTimer: 0,
      invulnTimer: 0,
    },
    covers: STARTER_COVERS.map((c) => ({
      id: c.id,
      kind: c.kind,
      x: c.x,
      z: c.z,
      hp: c.maxHp,
      maxHp: c.maxHp,
      intact: true,
      detonating: false,
    })),
    enemies: [],
    boss: { active: false, hp: 0, maxHp: 640, phase: 1, x: 0, z: -11.5 },
    pendingSpawns: 0,
    enemyProjectiles: [],
    medkits: 0,
    medkitList: [],
    explosions: 0,
    beams: 0,
    stats: {
      shieldWallsBroken: 0,
      barrelsDetonated: 0,
      chainDetonations: 0,
      bossPhase2Triggered: false,
      medkitsCollected: 0,
      shotsFired: 0,
      shotsHit: 0,
    },
  };
  window.__GAME_STATE__ = deepFreeze(snap);
}

app.on('update', (dt: number) => {
  if (mode === 'playing') {
    elapsed += Math.min(dt, 0.05);
    let dx = 0;
    let dz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) dz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) dz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      px = Math.max(-22.5, Math.min(22.5, px + (dx / len) * 8.4 * Math.min(dt, 0.05)));
      pz = Math.max(-15.5, Math.min(15.5, pz + (dz / len) * 8.4 * Math.min(dt, 0.05)));
      player.setPosition(px, 0.75, pz);
    }
  }
  publishSnapshot();
});

app.start();
publishSnapshot();
