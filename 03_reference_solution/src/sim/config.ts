export type WeaponId = 'carbine' | 'plasma' | 'railgun';
export type CoverKind = 'concrete_pillar' | 'shield_wall' | 'fuel_barrel';
export type EnemyKind = 'flanker' | 'sniper' | 'sapper' | 'heavy' | 'boss';

export interface WeaponSpec {
  slot: number;
  id: WeaponId;
  name: string;
  shortName: string;
  mode: 'ammo' | 'heat';
  magSize?: number;
  reloadSec?: number;
  maxHeat?: number;
  heatPerShot?: number;
  coolPerSec?: number;
  overheatLockSec?: number;
  fireInterval: number;
  damage: number;
  projectileSpeed: number;
  projectileRadius: number;
  maxRange: number;
  spreadRad: number;
  shieldWallMult: number;
  heavyFrontDamageMult: number;
  splashRadius: number;
  pierceCount: number;
  beamDuration?: number;
}

export interface CoverLayoutSpec {
  id: string;
  kind: CoverKind;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  maxHp?: number;
}

export interface SectorSpawnSpec {
  kind: EnemyKind;
  x: number;
  z: number;
  delaySec: number;
}

export interface SectorSpec {
  sector: number;
  codeName: string;
  spawnTelegraphSec: number;
  spawns: SectorSpawnSpec[];
}

export const TACTICAL_CONFIG = {
  schemaVersion: '1.0.0',
  gameId: 'aegis-breach',
  title: 'Aegis Breach',
  difficulty: 'hard',
  arena: {
    halfWidth: 24,
    halfDepth: 17,
    fixedDt: 1 / 60,
    defaultSeed: 202701,
  },
  player: {
    maxHp: 100,
    radius: 0.78,
    moveSpeed: 8.4,
    maxStamina: 100,
    staminaRegenPerSec: 24,
    rollStaminaCost: 40,
    rollDuration: 0.26,
    rollSpeed: 20.5,
    rollCooldown: 0.65,
    hitInvulnSec: 0.22,
    spawn: { x: 0, z: 12.5 },
  },
  weapons: {
    carbine: {
      slot: 1,
      id: 'carbine',
      name: 'MK-IV 动能卡宾',
      shortName: 'CARBINE',
      mode: 'ammo',
      magSize: 24,
      reloadSec: 1.15,
      fireInterval: 0.14,
      damage: 22,
      projectileSpeed: 42,
      projectileRadius: 0.18,
      maxRange: 34,
      spreadRad: 0.025,
      shieldWallMult: 1.0,
      heavyFrontDamageMult: 0.25,
      splashRadius: 0,
      pierceCount: 1,
    },
    plasma: {
      slot: 2,
      id: 'plasma',
      name: 'HELIOS 等离子重炮',
      shortName: 'PLASMA',
      mode: 'heat',
      maxHeat: 100,
      heatPerShot: 19,
      coolPerSec: 26,
      overheatLockSec: 1.85,
      fireInterval: 0.27,
      damage: 48,
      projectileSpeed: 30,
      projectileRadius: 0.30,
      maxRange: 28,
      spreadRad: 0.015,
      shieldWallMult: 1.25,
      heavyFrontDamageMult: 0.25,
      splashRadius: 1.8,
      pierceCount: 1,
    },
    railgun: {
      slot: 3,
      id: 'railgun',
      name: 'LANCE 破甲磁轨狙',
      shortName: 'RAILGUN',
      mode: 'ammo',
      magSize: 5,
      reloadSec: 1.45,
      fireInterval: 0.72,
      damage: 68,
      projectileSpeed: 95,
      projectileRadius: 0.20,
      maxRange: 42,
      spreadRad: 0,
      shieldWallMult: 1.5,
      heavyFrontDamageMult: 0.65,
      splashRadius: 0,
      pierceCount: 2,
      beamDuration: 0.34,
    },
  } as Record<WeaponId, WeaponSpec>,
  coverRules: {
    shieldWallMaxHp: 120,
    fuelBarrelMaxHp: 30,
    fuelBarrelExplosionRadius: 4.5,
    fuelBarrelEnemyDamage: 115,
    fuelBarrelShieldWallDamage: 80,
    fuelBarrelPlayerDamage: 24,
    fuelBarrelChainDelay: 0.14,
  },
  covers: [
    { id: 'pillar_nw', kind: 'concrete_pillar', x: -13.0, z: -7.5, halfW: 1.6, halfD: 1.6, height: 3.4 },
    { id: 'pillar_ne', kind: 'concrete_pillar', x: 13.0, z: -7.5, halfW: 1.6, halfD: 1.6, height: 3.4 },
    { id: 'pillar_sw', kind: 'concrete_pillar', x: -13.0, z: 6.5, halfW: 1.6, halfD: 1.6, height: 3.4 },
    { id: 'pillar_se', kind: 'concrete_pillar', x: 13.0, z: 6.5, halfW: 1.6, halfD: 1.6, height: 3.4 },
    { id: 'pillar_mid_w', kind: 'concrete_pillar', x: -5.8, z: 0.0, halfW: 1.35, halfD: 1.35, height: 3.2 },
    { id: 'pillar_mid_e', kind: 'concrete_pillar', x: 5.8, z: 0.0, halfW: 1.35, halfD: 1.35, height: 3.2 },

    { id: 'shield_north_w', kind: 'shield_wall', x: -6.0, z: -7.5, halfW: 2.4, halfD: 0.55, height: 2.2, maxHp: 120 },
    { id: 'shield_north_e', kind: 'shield_wall', x: 6.0, z: -7.5, halfW: 2.4, halfD: 0.55, height: 2.2, maxHp: 120 },
    { id: 'shield_center', kind: 'shield_wall', x: 0.0, z: 3.8, halfW: 2.6, halfD: 0.55, height: 2.2, maxHp: 120 },
    { id: 'shield_south_e', kind: 'shield_wall', x: 7.5, z: 9.2, halfW: 2.2, halfD: 0.55, height: 2.2, maxHp: 120 },

    { id: 'barrel_1', kind: 'fuel_barrel', x: -2.4, z: -3.2, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
    { id: 'barrel_2', kind: 'fuel_barrel', x: 1.4, z: -3.2, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
    { id: 'barrel_3', kind: 'fuel_barrel', x: -9.5, z: -2.5, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
    { id: 'barrel_4', kind: 'fuel_barrel', x: 9.5, z: -2.5, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
    { id: 'barrel_5', kind: 'fuel_barrel', x: -8.5, z: 6.2, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
    { id: 'barrel_6', kind: 'fuel_barrel', x: 8.5, z: 3.5, halfW: 0.65, halfD: 0.65, height: 1.6, maxHp: 30 },
  ] as CoverLayoutSpec[],
  enemies: {
    flanker: {
      maxHp: 64,
      radius: 0.72,
      speed: 6.4,
      preferredRange: 10.5,
      fireRange: 24.0,
      fireInterval: 0.72,
      projectileSpeed: 26.0,
      damage: 16,
      score: 120,
    },
    sniper: {
      maxHp: 52,
      radius: 0.70,
      speed: 3.5,
      preferredRange: 20.0,
      fireRange: 34.0,
      telegraphSec: 0.90,
      lockFreezeSec: 0.25,
      cooldownSec: 1.35,
      projectileSpeed: 64.0,
      damage: 34,
      score: 180,
    },
    sapper: {
      maxHp: 50,
      radius: 0.68,
      speed: 8.8,
      detonateTriggerRadius: 3.1,
      detonateFuseSec: 0.50,
      explosionRadius: 3.5,
      damage: 38,
      deathSplashRadius: 2.8,
      deathEnemyDamage: 42,
      score: 150,
    },
    heavy: {
      maxHp: 175,
      radius: 0.96,
      speed: 3.5,
      turnSpeedRad: 2.45,
      frontArcHalfRad: Math.PI / 3,
      frontDamageReduction: 0.75,
      fireRange: 22.0,
      fireInterval: 1.05,
      projectileSpeed: 22.0,
      damage: 20,
      dropsMedkit: true,
      medkitHeal: 22,
      score: 260,
    },
    boss: {
      name: 'WARDEN-IX 指挥机甲',
      maxHp: 640,
      phase2HpRatio: 0.50,
      radius: 1.55,
      phase1Speed: 3.8,
      phase2Speed: 5.4,
      phase1FireInterval: 0.88,
      phase2FireInterval: 0.56,
      phase1VolleyCount: 3,
      phase2VolleyCount: 5,
      projectileSpeed: 25.0,
      damage: 20,
      laserInterval: 3.8,
      laserTelegraphSec: 0.90,
      laserDamage: 34,
      phase2ShockwaveRadius: 6.5,
      phase2ShockwaveDamage: 26,
      score: 1000,
    },
  },
  sectors: [
    {
      sector: 1,
      codeName: 'SECTOR 01 // PERIMETER BREACH',
      spawnTelegraphSec: 1.0,
      spawns: [
        { kind: 'flanker', x: -16.5, z: -12.5, delaySec: 0.0 },
        { kind: 'flanker', x: 16.5, z: -12.5, delaySec: 0.0 },
        { kind: 'sniper', x: 0.0, z: -13.5, delaySec: 0.2 },
        { kind: 'sapper', x: -4.0, z: -11.5, delaySec: 0.8 },
        { kind: 'flanker', x: -18.5, z: -2.5, delaySec: 3.4 },
        { kind: 'flanker', x: 18.5, z: -2.5, delaySec: 3.4 },
        { kind: 'sniper', x: 16.0, z: -13.5, delaySec: 4.0 },
        { kind: 'sapper', x: 4.0, z: -11.5, delaySec: 4.5 },
      ],
    },
    {
      sector: 2,
      codeName: 'SECTOR 02 // AEGIS PHALANX',
      spawnTelegraphSec: 1.0,
      spawns: [
        { kind: 'heavy', x: -5.5, z: -11.8, delaySec: 0.0 },
        { kind: 'heavy', x: 5.5, z: -11.8, delaySec: 0.0 },
        { kind: 'sniper', x: -17.5, z: -13.2, delaySec: 0.4 },
        { kind: 'flanker', x: 17.5, z: -10.5, delaySec: 0.6 },
        { kind: 'sapper', x: 0.0, z: -13.0, delaySec: 1.2 },
        { kind: 'flanker', x: -18.0, z: -1.0, delaySec: 4.2 },
        { kind: 'flanker', x: 18.0, z: -1.0, delaySec: 4.2 },
        { kind: 'sniper', x: 17.5, z: -13.2, delaySec: 4.6 },
        { kind: 'sapper', x: -10.0, z: -12.0, delaySec: 5.0 },
      ],
    },
    {
      sector: 3,
      codeName: 'SECTOR 03 // WARDEN CITADEL',
      spawnTelegraphSec: 1.0,
      spawns: [
        { kind: 'boss', x: 0.0, z: -11.5, delaySec: 0.0 },
        { kind: 'flanker', x: -15.5, z: -11.5, delaySec: 0.6 },
        { kind: 'flanker', x: 15.5, z: -11.5, delaySec: 0.6 },
        { kind: 'sniper', x: 16.5, z: -13.5, delaySec: 2.4 },
        { kind: 'sapper', x: -8.0, z: -13.2, delaySec: 3.2 },
      ],
    },
  ] as SectorSpec[],
  combo: {
    windowSec: 4.5,
    stepPerKill: 0.25,
    maxMultiplier: 3.0,
  },
  balanceTargets: {
    seeds: [202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708, 202709, 202710],
    extendedSeeds: [
      202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708, 202709, 202710,
      202711, 202712, 202713, 202714, 202715, 202716, 202717, 202718, 202719, 202720,
    ],
    skilledWinRateMin: 0.60,
    skilledWinRateMax: 0.85,
    baselineMaxWinRate: 0.0,
  },
};

export const WEAPON_ORDER: readonly WeaponId[] = ['carbine', 'plasma', 'railgun'];
