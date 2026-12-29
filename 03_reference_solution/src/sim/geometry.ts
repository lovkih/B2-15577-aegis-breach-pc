import type { CoverKind } from './config';

export interface AabbCover {
  id: string;
  kind: CoverKind;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  intact: boolean;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clampCircleToArena(
  x: number,
  z: number,
  radius: number,
  halfWidth: number,
  halfDepth: number,
): { x: number; z: number } {
  return {
    x: clamp(x, -halfWidth + radius, halfWidth - radius),
    z: clamp(z, -halfDepth + radius, halfDepth - radius),
  };
}

export function resolveCircleAabb(
  x: number,
  z: number,
  radius: number,
  box: AabbCover,
): { x: number; z: number; collided: boolean } {
  const minX = box.x - box.halfW;
  const maxX = box.x + box.halfW;
  const minZ = box.z - box.halfD;
  const maxZ = box.z + box.halfD;

  const closestX = clamp(x, minX, maxX);
  const closestZ = clamp(z, minZ, maxZ);
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z, collided: false };
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return {
      x: x + (dx / dist) * push,
      z: z + (dz / dist) * push,
      collided: true,
    };
  }

  // Circle center is inside the AABB: push out along nearest face.
  const penLeft = Math.abs(x - minX);
  const penRight = Math.abs(maxX - x);
  const penTop = Math.abs(z - minZ);
  const penBottom = Math.abs(maxZ - z);
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);

  if (minPen === penLeft) return { x: minX - radius, z, collided: true };
  if (minPen === penRight) return { x: maxX + radius, z, collided: true };
  if (minPen === penTop) return { x, z: minZ - radius, collided: true };
  return { x, z: maxZ + radius, collided: true };
}

/**
 * Slab ray-vs-AABB test for segment P(t) = A + t*(B-A), t in [0, 1].
 * Returns smallest entry t in [0, 1] or null if disjoint.
 */
export function segmentAabbHitT(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: AabbCover,
  inflate = 0,
): number | null {
  const dx = bx - ax;
  const dz = bz - az;
  const minX = box.x - box.halfW - inflate;
  const maxX = box.x + box.halfW + inflate;
  const minZ = box.z - box.halfD - inflate;
  const maxZ = box.z + box.halfD + inflate;

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-9) {
    if (ax < minX || ax > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ax) * inv;
    let t2 = (maxX - ax) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-9) {
    if (az < minZ || az > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - az) * inv;
    let t2 = (maxZ - az) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= 1 ? tMin : null;
}

/**
 * Returns smallest t in [0, 1] where segment A->B intersects circle (cx, cz, r), or null.
 * Guarantees 100% point-blank hit when A is already inside the circle (returns t = 0).
 */
export function segmentCircleHitT(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  r: number,
): number | null {
  const fx = ax - cx;
  const fz = az - cz;
  const rSq = r * r;
  if (fx * fx + fz * fz <= rSq) return 0;

  const dx = bx - ax;
  const dz = bz - az;
  const a = dx * dx + dz * dz;
  if (a < 1e-10) return null;

  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - rSq;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  const t2 = (-b + sqrtDisc) / (2 * a);
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

export function clipRayToArenaBounds(
  ox: number,
  oz: number,
  dirX: number,
  dirZ: number,
  maxDist: number,
  halfWidth: number,
  halfDepth: number,
): { endX: number; endZ: number; dist: number } {
  let tBest = maxDist;
  const eps = 0.08;
  const limX = halfWidth - eps;
  const limZ = halfDepth - eps;

  if (Math.abs(dirX) > 1e-8) {
    const tWall = dirX > 0 ? (limX - ox) / dirX : (-limX - ox) / dirX;
    if (tWall >= 0 && tWall < tBest) tBest = tWall;
  }
  if (Math.abs(dirZ) > 1e-8) {
    const tWall = dirZ > 0 ? (limZ - oz) / dirZ : (-limZ - oz) / dirZ;
    if (tWall >= 0 && tWall < tBest) tBest = tWall;
  }
  tBest = Math.max(0, tBest);
  return {
    endX: clamp(ox + dirX * tBest, -limX, limX),
    endZ: clamp(oz + dirZ * tBest, -limZ, limZ),
    dist: tBest,
  };
}

/**
 * Checks if segment A->B has clear line of sight (not blocked by intact concrete pillars or shield walls).
 * Fuel barrels do not block sniper LOS (low height).
 */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  covers: readonly AabbCover[],
): boolean {
  for (const c of covers) {
    if (!c.intact) continue;
    if (c.kind === 'fuel_barrel') continue;
    if (segmentAabbHitT(ax, az, bx, bz, c, 0.02) !== null) {
      return false;
    }
  }
  return true;
}

/**
 * Computes tangential steering around blocking covers so AI units never stall collinear behind pillars.
 */
export function computeAvoidanceDir(
  x: number,
  z: number,
  desiredX: number,
  desiredZ: number,
  radius: number,
  covers: readonly AabbCover[],
  sidePreference: number,
): { dx: number; dz: number } {
  const dLen = Math.hypot(desiredX, desiredZ);
  if (dLen < 1e-6) return { dx: 0, dz: 0 };
  const ux = desiredX / dLen;
  const uz = desiredZ / dLen;

  const lookAhead = radius + 2.4;
  const probeX = x + ux * lookAhead;
  const probeZ = z + uz * lookAhead;

  let hitCover: AabbCover | null = null;
  let bestT = Infinity;
  for (const c of covers) {
    if (!c.intact) continue;
    const t = segmentAabbHitT(x, z, probeX, probeZ, c, radius + 0.15);
    if (t !== null && t < bestT) {
      bestT = t;
      hitCover = c;
    }
  }

  if (!hitCover) {
    return { dx: ux, dz: uz };
  }

  // Tangential vectors perpendicular to desired direction
  const leftX = -uz;
  const leftZ = ux;
  const rightX = uz;
  const rightZ = -ux;

  // Choose tangent that steers away from cover center (with tie-breaking via sidePreference)
  const toCoverX = hitCover.x - x;
  const toCoverZ = hitCover.z - z;
  const leftDot = leftX * toCoverX + leftZ * toCoverZ;
  const rightDot = rightX * toCoverX + rightZ * toCoverZ;

  let chosenX: number;
  let chosenZ: number;
  if (Math.abs(leftDot - rightDot) < 0.35) {
    chosenX = sidePreference >= 0 ? leftX : rightX;
    chosenZ = sidePreference >= 0 ? leftZ : rightZ;
  } else if (leftDot < rightDot) {
    chosenX = leftX;
    chosenZ = leftZ;
  } else {
    chosenX = rightX;
    chosenZ = rightZ;
  }

  // Blend strong tangential slide with mild forward vector
  const bx = chosenX * 0.88 + ux * 0.32;
  const bz = chosenZ * 0.88 + uz * 0.32;
  const bLen = Math.hypot(bx, bz) || 1;
  return { dx: bx / bLen, dz: bz / bLen };
}
