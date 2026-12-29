import { TACTICAL_CONFIG, type WeaponId } from './config';
import { hasLineOfSight } from './geometry';
import type { PlayerInput } from './types';
import type { TacticalWorld } from './world';

export type BotProfile = 'skilled' | 'standstill' | 'stationary_fire' | 'no_roll';

/**
 * Pure input-only bot controller for deterministic difficulty calibration.
 * Never mutates world state directly; reads only observable combat entities and emits PlayerInput.
 */
export function computeBotInput(world: TacticalWorld, profile: BotProfile, stepIndex: number): PlayerInput {
  const p = world.player;

  if (profile === 'standstill') {
    return {
      moveX: 0,
      moveZ: 0,
      aimRad: -Math.PI / 2,
      fire: false,
      roll: false,
      reload: false,
    };
  }

  // Pick highest-priority target: detonating sapper > close sapper > barrel near enemies > sniper telegraphing > nearest enemy
  let targetX = 0;
  let targetZ = -10;
  let hasTarget = false;
  let preferredWeapon: WeaponId = 'carbine';
  let bestScore = -Infinity;

  // Check tactical fuel barrel opportunity when enemies cluster within 4.5u
  for (const c of world.covers) {
    if (!c.intact || c.kind !== 'fuel_barrel') continue;
    const distToPlayer = Math.hypot(c.x - p.x, c.z - p.z);
    if (distToPlayer < 5.0) continue; // Don't blow ourselves up
    if (!hasLineOfSight(p.x, p.z, c.x, c.z, world.covers)) continue;
    let nearbyEnemies = 0;
    for (const e of world.enemies) {
      if (!e.active) continue;
      if (Math.hypot(e.x - c.x, e.z - c.z) <= TACTICAL_CONFIG.coverRules.fuelBarrelExplosionRadius) {
        nearbyEnemies += e.kind === 'heavy' || e.kind === 'boss' ? 2 : 1;
      }
    }
    if (nearbyEnemies >= 1) {
      const score = 140 + nearbyEnemies * 40 - distToPlayer;
      if (score > bestScore) {
        bestScore = score;
        targetX = c.x;
        targetZ = c.z;
        hasTarget = true;
        preferredWeapon = 'carbine';
      }
    }
  }

  for (const e of world.enemies) {
    if (!e.active) continue;
    const dist = Math.hypot(e.x - p.x, e.z - p.z);
    const los = hasLineOfSight(p.x, p.z, e.x, e.z, world.covers);
    let prio = 50 - dist * 1.4 + (los ? 35 : -25);
    if (e.kind === 'sapper') prio += dist < 8 ? 85 : 30;
    if (e.kind === 'sniper' && e.telegraphTimer > 0) prio += 65;
    if (e.kind === 'heavy') prio += 22;
    if (e.kind === 'boss') prio += 28;

    if (prio > bestScore) {
      bestScore = prio;
      targetX = e.x;
      targetZ = e.z;
      hasTarget = true;
      if (e.kind === 'heavy' || e.kind === 'boss') {
        preferredWeapon = p.ammo.railgun > 0 ? 'railgun' : !p.overheated && p.heat < 72 ? 'plasma' : 'carbine';
      } else if (e.kind === 'sapper' && dist < 11) {
        preferredWeapon = !p.overheated && p.heat < 75 ? 'plasma' : 'carbine';
      } else {
        preferredWeapon = p.ammo.carbine > 0 ? 'carbine' : !p.overheated && p.heat < 70 ? 'plasma' : 'carbine';
      }
    }
  }

  const aimRad = Math.atan2(targetZ - p.z, targetX - p.x);

  if (profile === 'stationary_fire') {
    return {
      moveX: 0,
      moveZ: 0,
      aimRad,
      fire: hasTarget,
      roll: false,
      reload: false,
    };
  }

  // Movement: dodge incoming bullets/sniper/sapper + kite + seek medkit when hurt
  let moveX = 0;
  let moveZ = 0;
  let wantRoll = false;

  // 1. Urgent threat avoidance from enemy projectiles (human-like reaction window)
  const dodgeCheckRadius = profile === 'skilled' ? 7.8 : 4.6;
  for (const b of world.projectiles) {
    if (!b.active || b.owner !== 'enemy') continue;
    const rx = p.x - b.x;
    const rz = p.z - b.z;
    const dist = Math.hypot(rx, rz);
    if (dist > dodgeCheckRadius) continue;
    const bSpeed = Math.hypot(b.vx, b.vz) || 1;
    const ux = b.vx / bSpeed;
    const uz = b.vz / bSpeed;
    const along = rx * ux + rz * uz;
    if (along < -0.5 || along > dodgeCheckRadius) continue;
    const perpX = -uz;
    const perpZ = ux;
    const lateral = rx * perpX + rz * perpZ;
    if (Math.abs(lateral) < 2.0) {
      const sign = lateral >= 0 ? 1 : -1;
      const weight = (dodgeCheckRadius + 1.0 - dist) * 1.25;
      moveX += perpX * sign * weight;
      moveZ += perpZ * sign * weight;
      if (profile === 'skilled' && dist < 4.5 && Math.abs(lateral) < 1.35) {
        wantRoll = true;
      }
    }
  }

  // 2. Dodge sniper or boss laser right before lock completes
  for (const e of world.enemies) {
    if (!e.active) continue;
    if ((e.kind === 'sniper' || e.kind === 'boss') && e.telegraphTimer > 0 && e.telegraphTimer < 0.24) {
      const lx = e.telegraphTargetX - e.x;
      const lz = e.telegraphTargetZ - e.z;
      const lLen = Math.hypot(lx, lz) || 1;
      const perpX = -lz / lLen;
      const perpZ = lx / lLen;
      const sign = (stepIndex % 2 === 0 ? 1 : -1);
      moveX += perpX * sign * 8;
      moveZ += perpZ * sign * 8;
      if (profile === 'skilled') {
        wantRoll = true;
      }
    }
    // Keep away from sappers and close enemies
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    const safeDist = e.kind === 'sapper' ? 8.0 : e.kind === 'boss' ? 10.5 : 7.5;
    if (dist < safeDist) {
      const w = (safeDist - dist) * (e.kind === 'sapper' ? 2.4 : 1.2);
      moveX += (dx / dist) * w;
      moveZ += (dz / dist) * w;
      if (profile === 'skilled' && e.kind === 'sapper' && e.telegraphTimer > 0 && dist < 4.8) {
        wantRoll = true;
      }
    }
  }

  // 3. Medkit pickup when injured
  if (p.hp < 75 && world.medkits.length > 0) {
    const mk = world.medkits[0];
    const dx = mk.x - p.x;
    const dz = mk.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    moveX += (dx / d) * 3.2;
    moveZ += (dz / d) * 3.2;
  }

  // 4. Orbital strafing to flank heavies & avoid arena corners
  const orbitPhase = (stepIndex / 140) * Math.PI * 2;
  const patrolX = Math.cos(orbitPhase) * 14.5;
  const patrolZ = 3.5 + Math.sin(orbitPhase) * 8.5;
  moveX += (patrolX - p.x) * 0.22;
  moveZ += (patrolZ - p.z) * 0.22;

  // Soft boundary push away from edges
  if (Math.abs(p.x) > 19.5) moveX -= Math.sign(p.x) * 4.5;
  if (Math.abs(p.z) > 13.5) moveZ -= Math.sign(p.z) * 4.5;

  // Avoid running straight into intact covers
  for (const c of world.covers) {
    if (!c.intact) continue;
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const d = Math.hypot(dx, dz);
    const pad = Math.max(c.halfW, c.halfD) + 1.5;
    if (d < pad && d > 1e-4) {
      moveX += (dx / d) * 3.5;
      moveZ += (dz / d) * 3.5;
    }
  }

  const mLen = Math.hypot(moveX, moveZ);
  if (mLen > 1e-4) {
    moveX /= mLen;
    moveZ /= mLen;
  }

  const switchWeapon = profile === 'skilled' && preferredWeapon !== p.weapon && !p.reloading ? preferredWeapon : null;

  return {
    moveX,
    moveZ,
    aimRad,
    fire: hasTarget,
    roll: profile === 'skilled' ? wantRoll : false,
    reload: false,
    switchWeapon,
  };
}
