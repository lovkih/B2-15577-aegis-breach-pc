export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
export type WeaponId = 'carbine' | 'plasma' | 'railgun';

export interface TacticalCoverStub {
  id: string;
  kind: 'concrete_pillar' | 'shield_wall' | 'fuel_barrel';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  maxHp: number;
}

export interface GameStateSnapshot {
  readonly mode: GameMode;
  readonly seed: number;
  readonly elapsedSec: number;
  readonly sector: number;
  readonly score: number;
  readonly combo: number;
  readonly comboTimer: number;
  readonly kills: number;
  readonly muted: boolean;
  readonly player: {
    readonly x: number;
    readonly z: number;
    readonly aimRad: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly stamina: number;
    readonly maxStamina: number;
    readonly weapon: WeaponId;
    readonly ammo: number;
    readonly maxAmmo: number;
    readonly reloading: boolean;
    readonly reloadTimer: number;
    readonly heat: number;
    readonly maxHeat: number;
    readonly overheated: boolean;
    readonly overheatTimer: number;
    readonly rolling: boolean;
    readonly rollTimer: number;
    readonly invulnTimer: number;
  };
  readonly covers: ReadonlyArray<{
    readonly id: string;
    readonly kind: TacticalCoverStub['kind'];
    readonly x: number;
    readonly z: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly intact: boolean;
    readonly detonating: boolean;
  }>;
  readonly enemies: ReadonlyArray<{
    readonly id: number;
    readonly kind: string;
    readonly x: number;
    readonly z: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly facingRad: number;
    readonly phase: number;
    readonly telegraphTimer: number;
    readonly active: boolean;
  }>;
  readonly boss: {
    readonly active: boolean;
    readonly hp: number;
    readonly maxHp: number;
    readonly phase: number;
    readonly x: number;
    readonly z: number;
  };
  readonly pendingSpawns: number;
  readonly enemyProjectiles: ReadonlyArray<{
    readonly x: number;
    readonly z: number;
    readonly vx: number;
    readonly vz: number;
  }>;
  readonly medkits: number;
  readonly medkitList: ReadonlyArray<{ readonly x: number; readonly z: number }>;
  readonly explosions: number;
  readonly beams: number;
  readonly stats: {
    readonly shieldWallsBroken: number;
    readonly barrelsDetonated: number;
    readonly chainDetonations: number;
    readonly bossPhase2Triggered: boolean;
    readonly medkitsCollected: number;
    readonly shotsFired: number;
    readonly shotsHit: number;
  };
}

export const STARTER_ARENA = {
  halfWidth: 24,
  halfDepth: 17,
  defaultSeed: 202701,
} as const;

export const STARTER_COVERS: readonly TacticalCoverStub[] = [
  { id: 'pillar_nw', kind: 'concrete_pillar', x: -13.0, z: -7.5, halfW: 1.6, halfD: 1.6, height: 3.4, maxHp: 0 },
  { id: 'pillar_ne', kind: 'concrete_pillar', x: 13.0, z: -7.5, halfW: 1.6, halfD: 1.6, height: 3.4, maxHp: 0 },
  { id: 'pillar_sw', kind: 'concrete_pillar', x: -13.0, z: 6.5, halfW: 1.6, halfD: 1.6, height: 3.4, maxHp: 0 },
  { id: 'pillar_se', kind: 'concrete_pillar', x: 13.0, z: 6.5, halfW: 1.6, halfD: 1.6, height: 3.4, maxHp: 0 },
  { id: 'shield_center', kind: 'shield_wall', x: 0.0, z: 3.8, halfW: 2.6, halfD: 0.55, height: 2.2, maxHp: 120 },
  { id: 'barrel_1', kind: 'fuel_barrel', x: -2.4, z: -3.2, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
  { id: 'barrel_2', kind: 'fuel_barrel', x: 1.4, z: -3.2, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
];

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}
