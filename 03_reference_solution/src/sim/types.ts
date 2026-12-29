import type { CoverKind, EnemyKind, WeaponId } from './config';

export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  aimRad: number;
  fire: boolean;
  roll: boolean;
  reload: boolean;
  switchWeapon?: WeaponId | null;
}

export interface CoverEntity {
  id: string;
  kind: CoverKind;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  hp: number;
  maxHp: number;
  intact: boolean;
  detonateTimer: number; // >0 means queued for chain detonation
  chainSource: boolean;
  hitFlash: number;
}

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  facingRad: number;
  phase: number; // 1 or 2 for boss; 1 for regular enemies
  fireCooldown: number;
  telegraphTimer: number; // >0 for sniper/boss laser lock or sapper fuse
  telegraphMax: number;
  telegraphTargetX: number;
  telegraphTargetZ: number;
  laserCooldown: number; // boss laser cycle
  strafeSign: number;
  hitFlash: number;
  active: boolean;
}

export interface PendingSpawn {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  delayTimer: number;
  telegraphTimer: number;
  telegraphActive: boolean;
}

export interface ProjectileEntity {
  id: number;
  owner: 'player' | 'enemy';
  weapon?: WeaponId;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  shieldWallMult: number;
  heavyFrontDamageMult: number;
  splashRadius: number;
  pierceLeft: number;
  hitEnemyIds: number[];
  distTraveled: number;
  maxRange: number;
  colorKind: 'carbine' | 'plasma' | 'enemy_std' | 'enemy_sniper' | 'enemy_boss';
  active: boolean;
}

export interface BeamEffect {
  id: number;
  kind: 'player_rail' | 'sniper_laser' | 'boss_laser';
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  timer: number;
  maxTimer: number;
}

export interface ExplosionEffect {
  id: number;
  kind: 'barrel' | 'sapper' | 'plasma' | 'boss_shockwave' | 'shield_break';
  x: number;
  z: number;
  radius: number;
  timer: number;
  maxTimer: number;
}

export interface MedkitEntity {
  id: number;
  x: number;
  z: number;
  heal: number;
  active: boolean;
}

export type SimEventType =
  | 'shot_carbine'
  | 'shot_plasma'
  | 'shot_railgun'
  | 'reload_start'
  | 'reload_done'
  | 'overheat'
  | 'roll'
  | 'shield_hit'
  | 'shield_break'
  | 'barrel_explode'
  | 'sniper_telegraph'
  | 'sniper_fire'
  | 'sapper_fuse'
  | 'sapper_explode'
  | 'heavy_block'
  | 'enemy_hit'
  | 'enemy_kill'
  | 'medkit_pickup'
  | 'player_hit'
  | 'sector_clear'
  | 'boss_phase2'
  | 'victory'
  | 'gameover';

export interface SimEvent {
  type: SimEventType;
  x: number;
  z: number;
  intensity?: number;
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
    readonly kind: CoverKind;
    readonly x: number;
    readonly z: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly intact: boolean;
    readonly detonating: boolean;
    readonly sx?: number;
    readonly sy?: number;
  }>;
  readonly enemies: ReadonlyArray<{
    readonly id: number;
    readonly kind: EnemyKind;
    readonly x: number;
    readonly z: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly facingRad: number;
    readonly phase: number;
    readonly telegraphTimer: number;
    readonly active: boolean;
    readonly sx?: number;
    readonly sy?: number;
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
