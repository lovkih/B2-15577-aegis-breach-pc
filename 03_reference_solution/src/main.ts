import { AudioSynth } from './audio/AudioSynth';
import { TacticalArena3D, type ScreenBarProjection } from './pc/TacticalArena3D';
import { TACTICAL_CONFIG, type WeaponId } from './sim/config';
import type { GameStateSnapshot, PlayerInput } from './sim/types';
import { TacticalWorld } from './sim/world';
import { Hud } from './ui/Hud';

declare global {
  interface Window {
    readonly __GAME_STATE__?: GameStateSnapshot;
  }
}

const params = new URLSearchParams(window.location.search);
const parsedSeed = Number(params.get('seed'));
const initialSeed = Number.isFinite(parsedSeed) && parsedSeed > 0 ? Math.floor(parsedSeed) : TACTICAL_CONFIG.arena.defaultSeed;
const preserveDrawingBuffer = params.get('capture') === '1' || params.get('e2e') === '1';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const world = new TacticalWorld(initialSeed);
const audio = new AudioSynth();

let currentSnapshot: GameStateSnapshot = world.getSnapshot();
Object.defineProperty(window, '__GAME_STATE__', {
  get: () => currentSnapshot,
  enumerable: true,
  configurable: false,
});

let arena: TacticalArena3D | null = null;
let hud!: Hud;
let lastWorldBars: ScreenBarProjection[] = [];

const keys = new Set<string>();
let pointerScreenX = window.innerWidth * 0.5;
let pointerScreenY = window.innerHeight * 0.35;
let pointerMoved = false;
let mouseDown = false;
let rollQueued = false;
let reloadQueued = false;
let switchQueued: WeaponId | null = null;

function startGame(): void {
  audio.unlock();
  keys.clear();
  mouseDown = false;
  rollQueued = false;
  reloadQueued = false;
  switchQueued = null;
  world.startNewRun(initialSeed);
  arena?.resetDynamicVisuals();
  hud.reset();
  publishSnapshot();
}

function publishSnapshot(syncHud = false): void {
  currentSnapshot = world.getSnapshot(
    arena ? (x, y, z) => arena!.projectWorldToScreen(x, y, z) : undefined,
  );
  if (syncHud && hud) {
    hud.render(currentSnapshot, lastWorldBars);
  }
}

hud = new Hud({
  onStart: startGame,
  onResume: () => {
    audio.unlock();
    world.togglePause(false);
    publishSnapshot();
  },
  onRestart: startGame,
  onTogglePause: () => {
    world.togglePause();
    publishSnapshot();
  },
  onToggleMute: () => {
    world.muted = audio.toggleMute();
    publishSnapshot();
  },
  onSelectWeapon: (w) => {
    if (world.mode === 'playing') {
      world.selectWeapon(w);
      publishSnapshot(true);
    }
  },
});

try {
  arena = new TacticalArena3D(canvas, preserveDrawingBuffer);
  hud.hideLoading();
} catch (err) {
  hud.showFatalError(err instanceof Error ? err.message : 'Unable to initialize PlayCanvas WebGL context.');
  publishSnapshot();
}

if (arena) {
  const resizeObserver = new ResizeObserver(() => {
    arena?.app.resizeCanvas();
  });
  resizeObserver.observe(document.body);
  window.addEventListener('resize', () => arena?.app.resizeCanvas());

  // Window-level pointer tracking so HUD panels never block aiming
  window.addEventListener('pointermove', (e) => {
    pointerScreenX = e.clientX;
    pointerScreenY = e.clientY;
    pointerMoved = true;
  });

  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const target = e.target;
    if (target instanceof Element && target.closest('button')) return;
    audio.unlock();
    pointerScreenX = e.clientX;
    pointerScreenY = e.clientY;
    pointerMoved = true;
    mouseDown = true;
  });

  window.addEventListener('pointerup', (e) => {
    if (e.button === 0) mouseDown = false;
  });

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (world.mode === 'playing' || world.mode === 'paused') {
        world.togglePause();
        publishSnapshot();
      }
      return;
    }

    if (e.code === 'KeyR') {
      if (world.mode === 'victory' || world.mode === 'gameover') {
        startGame();
      } else if (world.mode === 'playing') {
        reloadQueued = true;
      }
      return;
    }

    if (world.mode !== 'playing') return;

    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      rollQueued = true;
    } else if (e.code === 'Digit1') {
      world.selectWeapon('carbine');
      publishSnapshot(true);
    } else if (e.code === 'Digit2') {
      world.selectWeapon('plasma');
      publishSnapshot(true);
    } else if (e.code === 'Digit3') {
      world.selectWeapon('railgun');
      publishSnapshot(true);
    } else if (e.code === 'KeyQ') {
      world.cycleWeapon(-1);
      publishSnapshot(true);
    } else if (e.code === 'KeyE') {
      world.cycleWeapon(1);
      publishSnapshot(true);
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  // Auto-pause on blur or tab switch to prevent unfair deaths
  window.addEventListener('blur', () => {
    keys.clear();
    mouseDown = false;
    if (world.mode === 'playing') {
      world.togglePause(true);
      publishSnapshot();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && world.mode === 'playing') {
      keys.clear();
      mouseDown = false;
      world.togglePause(true);
      publishSnapshot();
    }
  });

  let accumulator = 0;
  const fixedDt = TACTICAL_CONFIG.arena.fixedDt;

  arena.app.on('update', (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    const ground = pointerMoved
      ? arena!.screenToGround(pointerScreenX, pointerScreenY)
      : { x: world.player.x, z: world.player.z - 8 };
    const aimWorldX = ground ? ground.x : world.player.x;
    const aimWorldZ = ground ? ground.z : world.player.z - 8;
    const aimRad = Math.atan2(aimWorldZ - world.player.z, aimWorldX - world.player.x);

    if (world.mode === 'playing') {
      accumulator += dt;
      while (accumulator >= fixedDt) {
        let moveX = 0;
        let moveZ = 0;
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;

        const input: PlayerInput = {
          moveX,
          moveZ,
          aimRad,
          fire: mouseDown,
          roll: rollQueued,
          reload: reloadQueued,
          switchWeapon: switchQueued,
        };
        rollQueued = false;
        reloadQueued = false;
        switchQueued = null;

        world.step(input, fixedDt);
        accumulator -= fixedDt;
      }

      const events = world.drainEvents();
      if (events.length > 0) {
        audio.playEvents(events);
        arena!.triggerEvents(events);
        if (events.some((ev) => ev.type === 'player_hit')) {
          hud.triggerHitFlash();
        }
      }
    }

    const bars = arena!.sync(world, dt, aimWorldX, aimWorldZ);
    lastWorldBars = bars;
    const snap = world.getSnapshot((x, y, z) => arena!.projectWorldToScreen(x, y, z));
    currentSnapshot = snap;
    hud.render(snap, bars);
  });

  publishSnapshot();
}
