import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { computeBotInput, type BotProfile } from '../botStrategy';
import { TACTICAL_CONFIG } from '../config';
import { hasLineOfSight } from '../geometry';
import type { PlayerInput } from '../types';
import { TacticalWorld } from '../world';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IDLE: PlayerInput = {
  moveX: 0,
  moveZ: 0,
  aimRad: -Math.PI / 2,
  fire: false,
  roll: false,
  reload: false,
};

function runBotSession(seed: number, profile: BotProfile, maxSteps = 7200) {
  const w = new TacticalWorld(seed);
  w.startNewRun(seed);
  let step = 0;
  for (; step < maxSteps && w.mode === 'playing'; step++) {
    w.step(computeBotInput(w, profile, step));
  }
  return {
    seed,
    mode: w.mode,
    elapsedSec: w.elapsedSec,
    sector: w.sector,
    kills: w.kills,
    hp: w.player.hp,
    stats: { ...w.stats },
  };
}

describe('Aegis Breach — Deterministic Hard Tactical Shooter Core (30 Tests)', () => {
  it('#01 tactical_config.json matches runtime TACTICAL_CONFIG exactly', () => {
    const jsonPath = path.resolve(__dirname, '../../../../02_starter_and_assets/tactical_config.json');
    const disk = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    expect(disk.schemaVersion).toBe(TACTICAL_CONFIG.schemaVersion);
    expect(disk.arena.halfWidth).toBe(TACTICAL_CONFIG.arena.halfWidth);
    expect(disk.arena.halfDepth).toBe(TACTICAL_CONFIG.arena.halfDepth);
    expect(disk.player).toEqual(TACTICAL_CONFIG.player);
    expect(disk.coverRules).toEqual(TACTICAL_CONFIG.coverRules);
    expect(disk.covers).toEqual(TACTICAL_CONFIG.covers);
    expect(disk.sectors).toEqual(TACTICAL_CONFIG.sectors);
    expect(disk.weapons.carbine.magSize).toBe(TACTICAL_CONFIG.weapons.carbine.magSize);
    expect(disk.weapons.plasma.maxHeat).toBe(TACTICAL_CONFIG.weapons.plasma.maxHeat);
    expect(disk.weapons.railgun.pierceCount).toBe(TACTICAL_CONFIG.weapons.railgun.pierceCount);
    expect(disk.enemies.heavy.frontDamageReduction).toBe(0.75);
    expect(disk.enemies.sniper.telegraphSec).toBe(0.9);
    expect(disk.enemies.boss.phase2HpRatio).toBe(0.5);
  });

  it('#02 same seed and inputs produce bit-identical state over 600 fixed steps', () => {
    const a = new TacticalWorld(202701);
    const b = new TacticalWorld(202701);
    a.startNewRun(202701);
    b.startNewRun(202701);
    for (let i = 0; i < 600; i++) {
      const inp = computeBotInput(a, 'skilled', i);
      a.step(inp);
      b.step(inp);
    }
    expect(a.getSnapshot()).toEqual(b.getSnapshot());
  });

  it('#03 window snapshot is recursively deep-frozen (cannot be tampered)', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    const snap = w.getSnapshot();
    expect(Object.isFrozen(snap)).toBe(true);
    expect(Object.isFrozen(snap.player)).toBe(true);
    expect(Object.isFrozen(snap.covers)).toBe(true);
    expect(Object.isFrozen(snap.covers[0])).toBe(true);
    expect(Object.isFrozen(snap.stats)).toBe(true);
    expect(() => {
      (snap.player as { hp: number }).hp = 9999;
    }).toThrow();
  });

  it('#04 8-way normalized movement preserves exact moveSpeed', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.player.x = 0;
    w.player.z = 11.0;
    const x0 = w.player.x;
    const z0 = w.player.z;
    for (let i = 0; i < 30; i++) {
      w.step({ ...IDLE, moveX: 1, moveZ: 1 });
    }
    const moved = Math.hypot(w.player.x - x0, w.player.z - z0);
    expect(moved).toBeCloseTo(TACTICAL_CONFIG.player.moveSpeed * 0.5, 2);
  });

  it('#05 player cannot clip through arena boundaries or concrete pillars', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    // Push directly into mid-west concrete pillar (-5.8, 0.0, halfW 1.35)
    w.player.x = -5.8 - 2.5;
    w.player.z = 0;
    for (let i = 0; i < 90; i++) {
      w.step({ ...IDLE, moveX: 1, moveZ: 0 });
    }
    expect(w.player.x).toBeLessThanOrEqual(-5.8 - 1.35 - TACTICAL_CONFIG.player.radius + 0.02);

    // Push into east wall
    w.player.x = 22;
    w.player.z = 0;
    for (let i = 0; i < 90; i++) {
      w.step({ ...IDLE, moveX: 1, moveZ: 0 });
    }
    expect(w.player.x).toBeLessThanOrEqual(TACTICAL_CONFIG.arena.halfWidth - TACTICAL_CONFIG.player.radius + 0.001);
  });

  it('#06 point-blank swept collision guarantees 100% hit on adjacent enemy', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.player.x = 0;
    w.player.z = 10;
    w.enemies.push({
      id: 99,
      kind: 'flanker',
      x: 0,
      z: 10 - (TACTICAL_CONFIG.player.radius + 0.72 + 0.02),
      vx: 0,
      vz: 0,
      radius: 0.72,
      hp: 64,
      maxHp: 64,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true });
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: false });
    expect(w.enemies[0].hp).toBe(64 - TACTICAL_CONFIG.weapons.carbine.damage);
  });

  it('#07 concrete pillar blocks bullets, railgun beams, and line of sight and is indestructible', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    // Place enemy behind pillar_mid_w (-5.8, 0)
    w.player.x = -5.8;
    w.player.z = 5.0;
    w.enemies.push({
      id: 101,
      kind: 'flanker',
      x: -5.8,
      z: -4.0,
      vx: 0,
      vz: 0,
      radius: 0.72,
      hp: 64,
      maxHp: 64,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    expect(hasLineOfSight(-5.8, 5.0, -5.8, -4.0, w.covers)).toBe(false);
    // Fire railgun into pillar and verify beam stops at south face (z = +1.35) immediately without counting shotsHit
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'railgun' });
    expect(w.beams.length).toBe(1);
    expect(w.beams[0].z2).toBeGreaterThanOrEqual(1.25);
    expect(w.stats.shotsHit).toBe(0);
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'carbine' });
    for (let i = 0; i < 20; i++) w.step(IDLE);
    expect(w.enemies[0].hp).toBe(64);
    expect(w.stats.shotsHit).toBe(0);
    const pillar = w.covers.find((c) => c.id === 'pillar_mid_w')!;
    expect(pillar.intact).toBe(true);
  });

  it('#08 shield wall starts at 120 HP, breaks when depleted, and opens movement & LOS', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    const shield = w.covers.find((c) => c.id === 'shield_center')!;
    expect(shield.hp).toBe(120);
    expect(hasLineOfSight(0, 8, 0, -1, w.covers)).toBe(false);

    // Railgun does 68 * 1.5 = 102 damage to shield wall -> 18 HP left; second shot breaks it
    w.player.x = 0;
    w.player.z = 8;
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'railgun' });
    expect(shield.intact).toBe(true);
    expect(shield.hp).toBeCloseTo(18, 2);

    for (let i = 0; i < 45; i++) w.step(IDLE);
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true });
    expect(shield.intact).toBe(false);
    expect(w.stats.shieldWallsBroken).toBe(1);
    expect(hasLineOfSight(0, 8, 0, -1, w.covers)).toBe(true);
  });

  it('#09 fuel barrel detonates with 4.5u blast radius and chains to neighbor barrel', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    // barrel_1 (-2.4, -3.2) and barrel_2 (1.4, -3.2) are 3.8u apart (< 4.5u)
    const b1 = w.covers.find((c) => c.id === 'barrel_1')!;
    const b2 = w.covers.find((c) => c.id === 'barrel_2')!;
    expect(Math.hypot(b2.x - b1.x, b2.z - b1.z)).toBeLessThan(4.5);

    // Put an enemy inside barrel_2 blast radius (at x=5.0, z=-3.2 -> dist 3.6u from barrel_2)
    w.enemies.push({
      id: 201,
      kind: 'heavy',
      x: 5.0,
      z: -3.2,
      vx: 0,
      vz: 0,
      radius: 0.96,
      hp: 175,
      maxHp: 175,
      facingRad: Math.PI, // Facing barrel_2 directly!
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });

    // Shoot barrel_1 with railgun (instant 102 dmg > 30 HP)
    w.player.x = -2.4;
    w.player.z = 8.0;
    // Break shield_center out of the way or shoot from x=-2.4, z=1.5
    w.player.z = 1.5;
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'railgun' });
    expect(b1.intact).toBe(false);
    expect(b2.intact).toBe(true);
    expect(b2.detonateTimer).toBeGreaterThan(0);

    // Advance 0.2s for chain detonation
    for (let i = 0; i < 15; i++) w.step(IDLE);
    expect(b2.intact).toBe(false);
    expect(w.stats.barrelsDetonated).toBe(2);
    expect(w.stats.chainDetonations).toBe(1);
    // Heavy took full 115 true blast damage (ignores front shield!) -> 60 HP remaining
    expect(w.enemies[0].hp).toBe(175 - 115);
  });

  it('#10 carbine magazine depletes to 0, auto-reloads in 1.15s, and supports manual R reload', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    // Fire 3 shots then press manual reload
    for (let i = 0; i < 30; i++) {
      w.step({ ...IDLE, fire: true });
    }
    expect(w.player.ammo.carbine).toBeLessThan(24);
    w.step({ ...IDLE, reload: true });
    expect(w.player.reloading).toBe(true);
    for (let i = 0; i < 75; i++) w.step(IDLE);
    expect(w.player.reloading).toBe(false);
    expect(w.player.ammo.carbine).toBe(24);

    // Empty full magazine
    let ticks = 0;
    while (!w.player.reloading && ticks < 400) {
      w.step({ ...IDLE, fire: true });
      ticks++;
    }
    expect(w.player.ammo.carbine).toBe(0);
    expect(w.player.reloading).toBe(true);
  });

  it('#11 plasma cannon accumulates heat, locks on overheat, and cools passively', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.selectWeapon('plasma');
    let ticks = 0;
    while (!w.player.overheated && ticks < 300) {
      w.step({ ...IDLE, fire: true });
      ticks++;
    }
    expect(w.player.overheated).toBe(true);
    const shotsAtLock = w.stats.shotsFired;
    // Cannot fire while overheated
    w.step({ ...IDLE, fire: true });
    expect(w.stats.shotsFired).toBe(shotsAtLock);
    // Wait full 1.85s lock
    for (let i = 0; i < 120; i++) w.step(IDLE);
    expect(w.player.overheated).toBe(false);
    expect(w.player.heat).toBe(0);
  });

  it('#12 railgun pierces 2 enemies and clips beam strictly inside arena bounds', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.player.x = -10;
    w.player.z = 0;
    for (const [id, x] of [[301, -4], [302, 2], [303, 8]]) {
      w.enemies.push({
        id,
        kind: 'flanker',
        x,
        z: 0,
        vx: 0,
        vz: 0,
        radius: 0.72,
        hp: 100,
        maxHp: 100,
        facingRad: Math.PI,
        phase: 1,
        fireCooldown: 99,
        telegraphTimer: 0,
        telegraphMax: 0,
        telegraphTargetX: 0,
        telegraphTargetZ: 0,
        laserCooldown: 0,
        strafeSign: 1,
        hitFlash: 0,
        active: true,
      });
    }
    w.step({ ...IDLE, aimRad: 0, fire: true, switchWeapon: 'railgun' });
    // First 2 enemies hit, 3rd untouched (pierceCount = 2)
    expect(w.enemies[0].hp).toBe(100 - 68);
    expect(w.enemies[1].hp).toBe(100 - 68);
    expect(w.enemies[2].hp).toBe(100);
    // Beam clipped inside halfWidth = 24
    expect(w.beams[0].x2).toBeLessThanOrEqual(TACTICAL_CONFIG.arena.halfWidth);
  });

  it('#13 tactical roll consumes 40 stamina, grants 0.26s invulnerability, and regenerates stamina', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.step({ ...IDLE, moveX: 1, moveZ: 0, roll: true });
    expect(w.player.rolling).toBe(true);
    expect(w.player.stamina).toBeCloseTo(60, 1);
    expect(w.player.invulnTimer).toBeGreaterThan(0.2);

    // Damage during roll invuln must be ignored
    const damaged = w.applyDamageToPlayer(30);
    expect(damaged).toBe(false);
    expect(w.player.hp).toBe(100);

    // After roll completes, stamina regenerates back toward 100
    for (let i = 0; i < 120; i++) w.step(IDLE);
    expect(w.player.rolling).toBe(false);
    expect(w.player.stamina).toBeCloseTo(100, 1);
  });

  it('#14 weapon cycling Q/E wraps around all 3 weapons and cancels reload', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.player.ammo.carbine = 10;
    w.step({ ...IDLE, reload: true });
    expect(w.player.reloading).toBe(true);
    w.cycleWeapon(1);
    expect(w.player.weapon).toBe('plasma');
    expect(w.player.reloading).toBe(false);
    w.cycleWeapon(1);
    expect(w.player.weapon).toBe('railgun');
    w.cycleWeapon(1);
    expect(w.player.weapon).toBe('carbine');
    w.cycleWeapon(-1);
    expect(w.player.weapon).toBe('railgun');
  });

  it('#15 flanker steers tangentially around concrete pillar without stalling', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.player.x = -5.8;
    w.player.z = 8.0;
    w.enemies.push({
      id: 401,
      kind: 'flanker',
      x: -5.8,
      z: -6.0,
      vx: 0,
      vz: 0,
      radius: 0.72,
      hp: 64,
      maxHp: 64,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    for (let i = 0; i < 180; i++) w.step(IDLE);
    // Must have navigated around pillar_mid_w (-5.8, 0) and advanced significantly in +Z or laterally
    expect(Math.hypot(w.enemies[0].x - -5.8, w.enemies[0].z - -6.0)).toBeGreaterThan(3.5);
  });

  it('#16 sniper starts 0.90s telegraph on clear LOS and cancels immediately if cover blocks LOS', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.player.x = -13.0;
    w.player.z = 11.5;
    // Place sniper with clear LOS first (x=-9, z=-12)
    w.enemies.push({
      id: 501,
      kind: 'sniper',
      x: -13.0,
      z: 0.0,
      vx: 0,
      vz: 0,
      radius: 0.7,
      hp: 52,
      maxHp: 52,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 0,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    // Move player to x=-10 (clear LOS to (-13, 0) avoiding pillar_sw at (-13, 6.5))
    w.player.x = -9.5;
    w.player.z = 10.0;
    w.step(IDLE);
    expect(w.enemies[0].telegraphTimer).toBeCloseTo(0.9, 2);

    // Now place player directly behind pillar_sw (-13, 6.5) so LOS is blocked -> telegraph must cancel
    w.player.x = -13.0;
    w.player.z = 11.5;
    w.step(IDLE);
    expect(w.enemies[0].telegraphTimer).toBe(0);
  });

  it('#17 sniper fires high-speed shot after completing full 0.90s telegraph', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.player.x = 0;
    w.player.z = 10;
    w.enemies.push({
      id: 502,
      kind: 'sniper',
      x: 0,
      z: -8,
      vx: 0,
      vz: 0,
      radius: 0.7,
      hp: 52,
      maxHp: 52,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 0,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    w.step(IDLE);
    expect(w.enemies[0].telegraphTimer).toBeCloseTo(0.9, 2);
    // Advance ~1.4s -> sniper fires and hits stationary player for 34 dmg
    for (let i = 0; i < 85; i++) w.step(IDLE);
    expect(w.player.hp).toBe(100 - TACTICAL_CONFIG.enemies.sniper.damage);
  });

  it('#18 sapper arms fuse within 3.1u and explodes for 38 damage unless dodged', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.player.x = 0;
    w.player.z = 10;
    w.enemies.push({
      id: 601,
      kind: 'sapper',
      x: 0,
      z: 7.4,
      vx: 0,
      vz: 0,
      radius: 0.68,
      hp: 50,
      maxHp: 50,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 0,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    w.step(IDLE);
    expect(w.enemies[0].telegraphTimer).toBeCloseTo(TACTICAL_CONFIG.enemies.sapper.detonateFuseSec, 2);
    for (let i = 0; i < 40; i++) w.step(IDLE);
    expect(w.player.hp).toBe(100 - TACTICAL_CONFIG.enemies.sapper.damage);
    expect(w.enemies.length).toBe(0);
  });

  it('#19 heavy reduces frontal carbine damage by 75% but takes 100% full damage from behind', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.enemies.push({
      id: 701,
      kind: 'heavy',
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      radius: 0.96,
      hp: 175,
      maxHp: 175,
      facingRad: Math.PI / 2, // Facing south (+Z)
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });

    // Shoot from south (+Z) directly into heavy's front shield -> 22 * 0.25 = 5.5 dmg
    w.player.x = 0;
    w.player.z = 5;
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true });
    for (let i = 0; i < 15; i++) w.step(IDLE);
    expect(w.enemies[0].hp).toBeCloseTo(175 - 5.5, 2);

    // Move behind heavy (north, -Z) and shoot immediately before heavy turns around -> full 22 dmg
    w.enemies[0].facingRad = Math.PI / 2;
    w.player.x = 0;
    w.player.z = -5;
    w.step({ ...IDLE, aimRad: Math.PI / 2, fire: true });
    for (let i = 0; i < 15; i++) w.step(IDLE);
    expect(w.enemies[0].hp).toBeCloseTo(175 - 5.5 - 22, 2);
  });

  it('#20 heavy drops +22 HP medkit on kill; medkit is NOT wasted at full HP and heals when injured', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.enemies.push({
      id: 702,
      kind: 'heavy',
      x: 0,
      z: 5,
      vx: 0,
      vz: 0,
      radius: 0.96,
      hp: 5,
      maxHp: 175,
      facingRad: -Math.PI / 2,
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    w.player.x = 0;
    w.player.z = 8;
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'railgun' });
    expect(w.medkits.length).toBe(1);

    // Walk over medkit at full HP (100) -> must stay on ground
    w.player.x = 0;
    w.player.z = 5;
    w.step(IDLE);
    expect(w.medkits.length).toBe(1);
    expect(w.stats.medkitsCollected).toBe(0);

    // Take damage then step -> medkit consumed and heals +medkitHeal (22)
    w.player.hp = 60;
    w.step(IDLE);
    expect(w.medkits.length).toBe(0);
    expect(w.player.hp).toBe(60 + TACTICAL_CONFIG.enemies.heavy.medkitHeal);
    expect(w.stats.medkitsCollected).toBe(1);
  });

  it('#21 boss transitions to Phase 2 at <= 50% HP, emits shockwave, and summons 2 sappers', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.enemies.push({
      id: 801,
      kind: 'boss',
      x: 0,
      z: -6,
      vx: 0,
      vz: 0,
      radius: 1.55,
      hp: 330, // Just above 50% (320)
      maxHp: 640,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 99,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    w.player.x = 0;
    w.player.z = 6;
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'railgun' });
    expect(w.enemies[0].hp).toBe(330 - 68);
    expect(w.enemies[0].phase).toBe(2);
    expect(w.stats.bossPhase2Triggered).toBe(true);
    expect(w.pendingSpawns.filter((s) => s.kind === 'sapper').length).toBe(2);
    expect(w.explosions.some((ex) => ex.kind === 'boss_shockwave')).toBe(true);
  });

  it('#22 pause freezes simulation clock and entities completely', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    for (let i = 0; i < 30; i++) w.step(IDLE);
    w.togglePause(true);
    const snapBefore = w.getSnapshot();
    for (let i = 0; i < 60; i++) w.step({ ...IDLE, moveX: 1, fire: true });
    expect(w.getSnapshot()).toEqual(snapBefore);
    w.togglePause(false);
    expect(w.mode).toBe('playing');
  });

  it('#23 combo increases on kills and decays after 4.5s window', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.enemies.push({
      id: 901,
      kind: 'flanker',
      x: 0,
      z: 5,
      vx: 0,
      vz: 0,
      radius: 0.72,
      hp: 10,
      maxHp: 64,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    w.player.x = 0;
    w.player.z = 8;
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'railgun' });
    expect(w.combo).toBe(1.25);
    expect(w.comboTimer).toBeCloseTo(4.5, 2);
    for (let i = 0; i < 280; i++) w.step(IDLE);
    expect(w.combo).toBe(1.0);
    expect(w.comboTimer).toBe(0);
  });

  it('#24 sector spawns use 1.0s telegraph before active enemy materializes', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    expect(w.enemies.length).toBe(0);
    expect(w.pendingSpawns.length).toBe(TACTICAL_CONFIG.sectors[0].spawns.length);
    for (let i = 0; i < 45; i++) w.step(IDLE);
    expect(w.enemies.length).toBe(0); // Still inside 1.0s telegraph
    for (let i = 0; i < 25; i++) w.step(IDLE);
    expect(w.enemies.length).toBeGreaterThanOrEqual(2);
  });

  it('#25 gameover triggers at HP 0 and startNewRun resets all state cleanly', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    for (let i = 0; i < 6; i++) {
      w.player.invulnTimer = 0;
      w.applyDamageToPlayer(20);
    }
    expect(w.mode).toBe('gameover');
    expect(w.player.hp).toBe(0);

    w.startNewRun(202701);
    expect(w.mode).toBe('playing');
    expect(w.player.hp).toBe(100);
    expect(w.sector).toBe(1);
    expect(w.score).toBe(0);
    expect(w.kills).toBe(0);
    expect(w.covers.every((c) => c.intact)).toBe(true);
  });

  it('#26 plasma splash damages neighboring enemy and adjacent shield wall', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    // Keep shield_center (x=0, z=3.8, halfW=2.6, halfD=0.55) intact while clearing unrelated covers
    w.covers.forEach((c) => {
      c.intact = c.id === 'shield_center';
    });
    const shield = w.covers.find((c) => c.id === 'shield_center')!;
    expect(shield.hp).toBe(120);
    w.enemies.push(
      {
        id: 910,
        kind: 'flanker',
        x: 0,
        z: 2.2,
        vx: 0,
        vz: 0,
        radius: 0.72,
        hp: 64,
        maxHp: 64,
        facingRad: -Math.PI / 2,
        phase: 1,
        fireCooldown: 99,
        telegraphTimer: 0,
        telegraphMax: 0,
        telegraphTargetX: 0,
        telegraphTargetZ: 0,
        laserCooldown: 0,
        strafeSign: 1,
        hitFlash: 0,
        active: true,
      },
      {
        id: 911,
        kind: 'flanker',
        x: 1.4,
        z: 2.2,
        vx: 0,
        vz: 0,
        radius: 0.72,
        hp: 64,
        maxHp: 64,
        facingRad: -Math.PI / 2,
        phase: 1,
        fireCooldown: 99,
        telegraphTimer: 0,
        telegraphMax: 0,
        telegraphTargetX: 0,
        telegraphTargetZ: 0,
        laserCooldown: 0,
        strafeSign: 1,
        hitFlash: 0,
        active: true,
      },
    );
    w.player.x = 0;
    w.player.z = 0.8;
    w.step({ ...IDLE, aimRad: Math.PI / 2, fire: true, switchWeapon: 'plasma' });
    for (let i = 0; i < 6; i++) w.step(IDLE);
    expect(w.enemies[0].hp).toBe(64 - 48);
    expect(w.enemies[1].hp).toBeCloseTo(64 - 48 * 0.55, 2);
    expect(shield.hp).toBeLessThan(120);
    expect(shield.hp).toBeCloseTo(120 - 48 * 0.55, 2);
  });

  it('#27 railgun penetrates heavy front shield better than carbine (65% vs 25%)', () => {
    const w = new TacticalWorld(202701);
    w.startNewRun(202701);
    w.enemies = [];
    w.pendingSpawns = [];
    w.covers.forEach((c) => (c.intact = false));
    w.enemies.push({
      id: 920,
      kind: 'heavy',
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      radius: 0.96,
      hp: 175,
      maxHp: 175,
      facingRad: Math.PI / 2,
      phase: 1,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: 0,
      telegraphTargetZ: 0,
      laserCooldown: 0,
      strafeSign: 1,
      hitFlash: 0,
      active: true,
    });
    w.player.x = 0;
    w.player.z = 6;
    w.step({ ...IDLE, aimRad: -Math.PI / 2, fire: true, switchWeapon: 'railgun' });
    expect(w.enemies[0].hp).toBeCloseTo(175 - 68 * 0.65, 2);
  });

  it('#28 hard difficulty 10-seed skilled bot win rate falls inside [60%, 85%] (no cheats)', () => {
    const results = TACTICAL_CONFIG.balanceTargets.seeds.map((s) => runBotSession(s, 'skilled'));
    const wins = results.filter((r) => r.mode === 'victory').length;
    const rate = wins / results.length;
    expect(rate).toBeGreaterThanOrEqual(TACTICAL_CONFIG.balanceTargets.skilledWinRateMin);
    expect(rate).toBeLessThanOrEqual(TACTICAL_CONFIG.balanceTargets.skilledWinRateMax);
    expect(results.some((r) => r.stats.bossPhase2Triggered)).toBe(true);
  });

  it('#29 standstill baseline loses 100% of 10 seeds', () => {
    const results = TACTICAL_CONFIG.balanceTargets.seeds.map((s) => runBotSession(s, 'standstill'));
    const wins = results.filter((r) => r.mode === 'victory').length;
    expect(wins).toBe(0);
    expect(results.every((r) => r.mode === 'gameover')).toBe(true);
  });

  it('#30 stationary-fire baseline also loses 100% of 10 seeds (hard difficulty cannot be AFK-cleared)', () => {
    const results = TACTICAL_CONFIG.balanceTargets.seeds.map((s) => runBotSession(s, 'stationary_fire'));
    const wins = results.filter((r) => r.mode === 'victory').length;
    expect(wins).toBe(0);
  });
});
