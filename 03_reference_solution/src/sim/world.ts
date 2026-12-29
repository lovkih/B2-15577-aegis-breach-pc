import { TACTICAL_CONFIG, WEAPON_ORDER, type EnemyKind, type WeaponId } from './config';
import {
  clamp,
  clampCircleToArena,
  clipRayToArenaBounds,
  computeAvoidanceDir,
  hasLineOfSight,
  resolveCircleAabb,
  segmentAabbHitT,
  segmentCircleHitT,
} from './geometry';
import { angleDiff, deepFreeze, Mulberry32, normalizeAngle, rotateToward } from './prng';
import type {
  BeamEffect,
  CoverEntity,
  EnemyEntity,
  ExplosionEffect,
  GameMode,
  GameStateSnapshot,
  MedkitEntity,
  PendingSpawn,
  PlayerInput,
  ProjectileEntity,
  SimEvent,
} from './types';

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  aimRad: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  weapon: WeaponId;
  ammo: Record<'carbine' | 'railgun', number>;
  reloading: boolean;
  reloadTimer: number;
  heat: number;
  overheated: boolean;
  overheatTimer: number;
  fireCooldown: number;
  rolling: boolean;
  rollTimer: number;
  rollCooldown: number;
  rollDirX: number;
  rollDirZ: number;
  invulnTimer: number;
  hitFlash: number;
}

export class TacticalWorld {
  mode: GameMode = 'title';
  seed: number;
  rng: Mulberry32;
  elapsedSec = 0;
  sector = 1;
  score = 0;
  combo = 1.0;
  comboTimer = 0;
  kills = 0;
  muted = false;

  player!: PlayerState;
  covers: CoverEntity[] = [];
  enemies: EnemyEntity[] = [];
  pendingSpawns: PendingSpawn[] = [];
  projectiles: ProjectileEntity[] = [];
  beams: BeamEffect[] = [];
  explosions: ExplosionEffect[] = [];
  medkits: MedkitEntity[] = [];
  events: SimEvent[] = [];

  stats = {
    shieldWallsBroken: 0,
    barrelsDetonated: 0,
    chainDetonations: 0,
    bossPhase2Triggered: false,
    medkitsCollected: 0,
    shotsFired: 0,
    shotsHit: 0,
  };

  private nextId = 1;
  private sectorClearPause = 0;

  constructor(seed = TACTICAL_CONFIG.arena.defaultSeed) {
    this.seed = seed;
    this.rng = new Mulberry32(seed);
    this.resetToTitle(seed);
  }

  private allocId(): number {
    return this.nextId++;
  }

  private emit(type: SimEvent['type'], x: number, z: number, intensity = 1): void {
    this.events.push({ type, x, z, intensity });
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const copy = this.events.slice();
    this.events.length = 0;
    return copy;
  }

  resetToTitle(seed = this.seed): void {
    this.seed = seed;
    this.rng = new Mulberry32(seed);
    this.mode = 'title';
    this.initRunEntities();
  }

  startNewRun(seed = this.seed): void {
    this.seed = seed;
    this.rng = new Mulberry32(seed);
    this.mode = 'playing';
    this.initRunEntities();
    this.loadSector(1);
  }

  togglePause(forcePause?: boolean): void {
    if (this.mode === 'playing' && forcePause !== false) {
      this.mode = 'paused';
    } else if (this.mode === 'paused' && forcePause !== true) {
      this.mode = 'playing';
    }
  }

  cycleWeapon(delta: 1 | -1): void {
    if (this.mode !== 'playing') return;
    const idx = WEAPON_ORDER.indexOf(this.player.weapon);
    const next = WEAPON_ORDER[(idx + delta + WEAPON_ORDER.length) % WEAPON_ORDER.length];
    this.selectWeapon(next);
  }

  selectWeapon(weapon: WeaponId): void {
    if (this.player.weapon === weapon) return;
    this.player.weapon = weapon;
    // Cancel active reload when switching weapons
    if (this.player.reloading) {
      this.player.reloading = false;
      this.player.reloadTimer = 0;
    }
  }

  private initRunEntities(): void {
    this.nextId = 1;
    this.elapsedSec = 0;
    this.sector = 1;
    this.score = 0;
    this.combo = 1.0;
    this.comboTimer = 0;
    this.kills = 0;
    this.sectorClearPause = 0;

    const pCfg = TACTICAL_CONFIG.player;
    this.player = {
      x: pCfg.spawn.x,
      z: pCfg.spawn.z,
      vx: 0,
      vz: 0,
      aimRad: -Math.PI / 2,
      hp: pCfg.maxHp,
      maxHp: pCfg.maxHp,
      stamina: pCfg.maxStamina,
      maxStamina: pCfg.maxStamina,
      weapon: 'carbine',
      ammo: {
        carbine: TACTICAL_CONFIG.weapons.carbine.magSize!,
        railgun: TACTICAL_CONFIG.weapons.railgun.magSize!,
      },
      reloading: false,
      reloadTimer: 0,
      heat: 0,
      overheated: false,
      overheatTimer: 0,
      fireCooldown: 0,
      rolling: false,
      rollTimer: 0,
      rollCooldown: 0,
      rollDirX: 0,
      rollDirZ: -1,
      invulnTimer: 0,
      hitFlash: 0,
    };

    this.covers = TACTICAL_CONFIG.covers.map((c) => ({
      id: c.id,
      kind: c.kind,
      x: c.x,
      z: c.z,
      halfW: c.halfW,
      halfD: c.halfD,
      height: c.height,
      hp: c.maxHp ?? 0,
      maxHp: c.maxHp ?? 0,
      intact: true,
      detonateTimer: 0,
      chainSource: false,
      hitFlash: 0,
    }));

    this.enemies = [];
    this.pendingSpawns = [];
    this.projectiles = [];
    this.beams = [];
    this.explosions = [];
    this.medkits = [];
    this.events = [];
    this.stats = {
      shieldWallsBroken: 0,
      barrelsDetonated: 0,
      chainDetonations: 0,
      bossPhase2Triggered: false,
      medkitsCollected: 0,
      shotsFired: 0,
      shotsHit: 0,
    };
  }

  private loadSector(sectorNum: number): void {
    this.sector = sectorNum;
    const spec = TACTICAL_CONFIG.sectors.find((s) => s.sector === sectorNum);
    if (!spec) return;
    for (const sp of spec.spawns) {
      this.pendingSpawns.push({
        id: this.allocId(),
        kind: sp.kind,
        x: sp.x,
        z: sp.z,
        delayTimer: sp.delaySec,
        telegraphTimer: spec.spawnTelegraphSec,
        telegraphActive: sp.delaySec <= 0,
      });
    }
  }

  private spawnEnemyNow(kind: EnemyKind, x: number, z: number): EnemyEntity {
    const eCfg = TACTICAL_CONFIG.enemies;
    const id = this.allocId();
    const strafeSign = this.rng.next() < 0.5 ? -1 : 1;
    const facingRad = Math.atan2(this.player.z - z, this.player.x - x);

    let maxHp = 50;
    let radius = 0.72;
    let fireCooldown = 0.7;
    if (kind === 'flanker') {
      maxHp = eCfg.flanker.maxHp;
      radius = eCfg.flanker.radius;
      fireCooldown = 0.65 + this.rng.next() * 0.45;
    } else if (kind === 'sniper') {
      maxHp = eCfg.sniper.maxHp;
      radius = eCfg.sniper.radius;
      fireCooldown = 0.8 + this.rng.next() * 0.5;
    } else if (kind === 'sapper') {
      maxHp = eCfg.sapper.maxHp;
      radius = eCfg.sapper.radius;
      fireCooldown = 0;
    } else if (kind === 'heavy') {
      maxHp = eCfg.heavy.maxHp;
      radius = eCfg.heavy.radius;
      fireCooldown = 1.0 + this.rng.next() * 0.4;
    } else {
      maxHp = eCfg.boss.maxHp;
      radius = eCfg.boss.radius;
      fireCooldown = 1.1;
    }

    const enemy: EnemyEntity = {
      id,
      kind,
      x,
      z,
      vx: 0,
      vz: 0,
      radius,
      hp: maxHp,
      maxHp,
      facingRad,
      phase: 1,
      fireCooldown,
      telegraphTimer: 0,
      telegraphMax: 0,
      telegraphTargetX: this.player.x,
      telegraphTargetZ: this.player.z,
      laserCooldown: kind === 'boss' ? 3.2 : 0,
      strafeSign,
      hitFlash: 0,
      active: true,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  step(input: PlayerInput, dt = TACTICAL_CONFIG.arena.fixedDt): void {
    if (this.mode !== 'playing') return;

    this.elapsedSec += dt;
    this.updateTimersAndEffects(dt);
    this.updatePendingSpawns(dt);
    this.updatePlayer(input, dt);
    this.updateBarrelChains(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateMedkits();
    this.cleanupDeadAndCheckSector(dt);
  }

  private updateTimersAndEffects(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) {
        this.combo = 1.0;
      }
    }

    for (const c of this.covers) {
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].timer -= dt;
      if (this.beams[i].timer <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].timer -= dt;
      if (this.explosions[i].timer <= 0) this.explosions.splice(i, 1);
    }
  }

  private updatePendingSpawns(dt: number): void {
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const sp = this.pendingSpawns[i];
      if (!sp.telegraphActive) {
        sp.delayTimer -= dt;
        if (sp.delayTimer <= 0) {
          sp.telegraphActive = true;
        }
      } else {
        sp.telegraphTimer -= dt;
        if (sp.telegraphTimer <= 0) {
          this.spawnEnemyNow(sp.kind, sp.x, sp.z);
          this.pendingSpawns.splice(i, 1);
        }
      }
    }
  }

  private updatePlayer(input: PlayerInput, dt: number): void {
    const p = this.player;
    const pCfg = TACTICAL_CONFIG.player;

    if (input.switchWeapon) {
      this.selectWeapon(input.switchWeapon);
    }

    p.aimRad = normalizeAngle(input.aimRad);
    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (p.rollCooldown > 0) p.rollCooldown = Math.max(0, p.rollCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

    // Plasma cooling / overheat recovery always ticks regardless of selected weapon
    const plasmaSpec = TACTICAL_CONFIG.weapons.plasma;
    if (p.overheated) {
      p.overheatTimer = Math.max(0, p.overheatTimer - dt);
      p.heat = (p.overheatTimer / plasmaSpec.overheatLockSec!) * plasmaSpec.maxHeat!;
      if (p.overheatTimer <= 0) {
        p.overheated = false;
        p.heat = 0;
      }
    } else if (p.heat > 0) {
      p.heat = Math.max(0, p.heat - plasmaSpec.coolPerSec! * dt);
    }

    // Reload timer
    if (p.reloading) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        p.reloading = false;
        p.reloadTimer = 0;
        if (p.weapon === 'carbine' || p.weapon === 'railgun') {
          p.ammo[p.weapon] = TACTICAL_CONFIG.weapons[p.weapon].magSize!;
        }
        this.emit('reload_done', p.x, p.z);
      }
    } else if (input.reload && (p.weapon === 'carbine' || p.weapon === 'railgun')) {
      const spec = TACTICAL_CONFIG.weapons[p.weapon];
      if (p.ammo[p.weapon] < spec.magSize!) {
        p.reloading = true;
        p.reloadTimer = spec.reloadSec!;
        this.emit('reload_start', p.x, p.z);
      }
    }

    // Stamina regeneration when not rolling
    if (!p.rolling) {
      p.stamina = Math.min(pCfg.maxStamina, p.stamina + pCfg.staminaRegenPerSec * dt);
    }

    // Trigger tactical roll
    const moveLen = Math.hypot(input.moveX, input.moveZ);
    const moveDirX = moveLen > 1e-4 ? input.moveX / moveLen : 0;
    const moveDirZ = moveLen > 1e-4 ? input.moveZ / moveLen : 0;

    if (
      input.roll &&
      !p.rolling &&
      p.rollCooldown <= 0 &&
      p.stamina >= pCfg.rollStaminaCost
    ) {
      p.rolling = true;
      p.rollTimer = pCfg.rollDuration;
      p.rollCooldown = pCfg.rollCooldown;
      p.invulnTimer = Math.max(p.invulnTimer, pCfg.rollDuration);
      p.stamina -= pCfg.rollStaminaCost;
      if (moveLen > 1e-4) {
        p.rollDirX = moveDirX;
        p.rollDirZ = moveDirZ;
      } else {
        p.rollDirX = Math.cos(p.aimRad);
        p.rollDirZ = Math.sin(p.aimRad);
      }
      this.emit('roll', p.x, p.z);
    }

    // Movement integration
    if (p.rolling) {
      p.vx = p.rollDirX * pCfg.rollSpeed;
      p.vz = p.rollDirZ * pCfg.rollSpeed;
      p.rollTimer -= dt;
      if (p.rollTimer <= 0) {
        p.rolling = false;
        p.rollTimer = 0;
      }
    } else {
      p.vx = moveDirX * pCfg.moveSpeed;
      p.vz = moveDirZ * pCfg.moveSpeed;
    }

    let nx = p.x + p.vx * dt;
    let nz = p.z + p.vz * dt;

    // Resolve against intact covers
    for (const c of this.covers) {
      if (!c.intact) continue;
      const res = resolveCircleAabb(nx, nz, pCfg.radius, c);
      nx = res.x;
      nz = res.z;
    }

    // Rigid separation against enemies when not rolling (prevents overlap point-blank bugs)
    if (!p.rolling) {
      let pushed = false;
      for (const e of this.enemies) {
        if (!e.active) continue;
        const dx = nx - e.x;
        const dz = nz - e.z;
        const minD = pCfg.radius + e.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const ux = d > 1e-5 ? dx / d : 1;
          const uz = d > 1e-5 ? dz / d : 0;
          const push = minD - d;
          nx += ux * push;
          nz += uz * push;
          pushed = true;
        }
      }
      if (pushed) {
        for (const c of this.covers) {
          if (!c.intact) continue;
          const res = resolveCircleAabb(nx, nz, pCfg.radius, c);
          nx = res.x;
          nz = res.z;
        }
      }
    }

    const clamped = clampCircleToArena(
      nx,
      nz,
      pCfg.radius,
      TACTICAL_CONFIG.arena.halfWidth,
      TACTICAL_CONFIG.arena.halfDepth,
    );
    p.x = clamped.x;
    p.z = clamped.z;

    // Weapon firing
    if (input.fire && !p.rolling && !p.reloading && p.fireCooldown <= 0) {
      this.tryFirePlayerWeapon();
    }
  }

  private tryFirePlayerWeapon(): void {
    const p = this.player;
    const spec = TACTICAL_CONFIG.weapons[p.weapon];

    if (spec.mode === 'ammo') {
      const key = p.weapon as 'carbine' | 'railgun';
      if (p.ammo[key] <= 0) {
        p.reloading = true;
        p.reloadTimer = spec.reloadSec!;
        this.emit('reload_start', p.x, p.z);
        return;
      }
      p.ammo[key] -= 1;
      if (p.ammo[key] === 0) {
        // Auto-start reload immediately when magazine empties
        p.reloading = true;
        p.reloadTimer = spec.reloadSec!;
        this.emit('reload_start', p.x, p.z);
      }
    } else {
      if (p.overheated) return;
      p.heat += spec.heatPerShot!;
      if (p.heat >= spec.maxHeat!) {
        p.heat = spec.maxHeat!;
        p.overheated = true;
        p.overheatTimer = spec.overheatLockSec!;
        this.emit('overheat', p.x, p.z);
      }
    }

    p.fireCooldown = spec.fireInterval;
    this.stats.shotsFired += 1;

    const spread = spec.spreadRad > 0 ? this.rng.range(-spec.spreadRad, spec.spreadRad) : 0;
    const angle = p.aimRad + spread;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);

    if (p.weapon === 'railgun') {
      this.fireRailgunInstant(dirX, dirZ);
      this.emit('shot_railgun', p.x, p.z);
      return;
    }

    // Spawn from player center (guarantees 100% point-blank hit without muzzle clipping past enemies)
    this.projectiles.push({
      id: this.allocId(),
      owner: 'player',
      weapon: p.weapon,
      x: p.x,
      z: p.z,
      vx: dirX * spec.projectileSpeed,
      vz: dirZ * spec.projectileSpeed,
      radius: spec.projectileRadius,
      damage: spec.damage,
      shieldWallMult: spec.shieldWallMult,
      heavyFrontDamageMult: spec.heavyFrontDamageMult,
      splashRadius: spec.splashRadius,
      pierceLeft: spec.pierceCount,
      hitEnemyIds: [],
      distTraveled: 0,
      maxRange: spec.maxRange,
      colorKind: p.weapon === 'plasma' ? 'plasma' : 'carbine',
      active: true,
    });
    this.emit(p.weapon === 'plasma' ? 'shot_plasma' : 'shot_carbine', p.x, p.z);
  }

  private fireRailgunInstant(dirX: number, dirZ: number): void {
    const p = this.player;
    const spec = TACTICAL_CONFIG.weapons.railgun;
    const clipped = clipRayToArenaBounds(
      p.x,
      p.z,
      dirX,
      dirZ,
      spec.maxRange,
      TACTICAL_CONFIG.arena.halfWidth,
      TACTICAL_CONFIG.arena.halfDepth,
    );

    let endX = clipped.endX;
    let endZ = clipped.endZ;
    let maxT = 1.0;
    let hitCover: CoverEntity | null = null;

    // 1. Check first blocking cover along the clipped segment (concrete, shield wall, or barrel)
    for (const c of this.covers) {
      if (!c.intact) continue;
      const t = segmentAabbHitT(p.x, p.z, clipped.endX, clipped.endZ, c, 0.04);
      if (t !== null && t < maxT) {
        maxT = t;
        hitCover = c;
      }
    }

    if (hitCover) {
      endX = p.x + (clipped.endX - p.x) * maxT;
      endZ = p.z + (clipped.endZ - p.z) * maxT;
    }

    // 2. Collect enemy hits before cover impact, sorted near-to-far, up to pierceCount (2)
    const enemyHits: Array<{ enemy: EnemyEntity; t: number }> = [];
    for (const e of this.enemies) {
      if (!e.active) continue;
      const t = segmentCircleHitT(p.x, p.z, endX, endZ, e.x, e.z, e.radius + spec.projectileRadius);
      if (t !== null) {
        enemyHits.push({ enemy: e, t });
      }
    }
    enemyHits.sort((a, b) => a.t - b.t);

    let pierced = 0;
    let hitSomething = false;
    for (const item of enemyHits) {
      if (pierced >= spec.pierceCount) break;
      this.applyDamageToEnemy(item.enemy, spec.damage, dirX, dirZ, spec.heavyFrontDamageMult, false);
      pierced += 1;
      hitSomething = true;
    }

    // 3. Apply damage to destructible hit cover (indestructible concrete pillars stop the beam without counting as a hit)
    if (hitCover && hitCover.kind !== 'concrete_pillar') {
      this.applyDamageToCover(hitCover, spec.damage * spec.shieldWallMult);
      hitSomething = true;
    }

    if (hitSomething) {
      this.stats.shotsHit += 1;
    }

    this.beams.push({
      id: this.allocId(),
      kind: 'player_rail',
      x1: p.x,
      z1: p.z,
      x2: endX,
      z2: endZ,
      timer: spec.beamDuration ?? 0.34,
      maxTimer: spec.beamDuration ?? 0.34,
    });
  }

  applyDamageToCover(cover: CoverEntity, rawDamage: number): void {
    if (!cover.intact) return;
    if (cover.kind === 'concrete_pillar') return;

    cover.hp = Math.max(0, cover.hp - rawDamage);
    cover.hitFlash = 0.14;

    if (cover.kind === 'shield_wall') {
      this.emit('shield_hit', cover.x, cover.z);
      if (cover.hp <= 0) {
        cover.intact = false;
        this.stats.shieldWallsBroken += 1;
        this.explosions.push({
          id: this.allocId(),
          kind: 'shield_break',
          x: cover.x,
          z: cover.z,
          radius: 2.2,
          timer: 0.38,
          maxTimer: 0.38,
        });
        this.emit('shield_break', cover.x, cover.z);
      }
    } else if (cover.kind === 'fuel_barrel' && cover.hp <= 0) {
      this.detonateBarrel(cover, false);
    }
  }

  private detonateBarrel(barrel: CoverEntity, isChain: boolean): void {
    if (!barrel.intact) return;
    barrel.intact = false;
    barrel.hp = 0;
    barrel.detonateTimer = 0;
    this.stats.barrelsDetonated += 1;
    if (isChain) {
      this.stats.chainDetonations += 1;
    }

    const rules = TACTICAL_CONFIG.coverRules;
    const r = rules.fuelBarrelExplosionRadius;

    this.explosions.push({
      id: this.allocId(),
      kind: 'barrel',
      x: barrel.x,
      z: barrel.z,
      radius: r,
      timer: 0.55,
      maxTimer: 0.55,
    });
    this.emit('barrel_explode', barrel.x, barrel.z, 1.3);

    // Damage all enemies inside blast radius (ignores heavy front shield reduction!)
    for (const e of this.enemies) {
      if (!e.active) continue;
      const dist = Math.hypot(e.x - barrel.x, e.z - barrel.z);
      if (dist <= r + e.radius) {
        this.applyDamageToEnemy(e, rules.fuelBarrelEnemyDamage, 0, 0, 1.0, true);
      }
    }

    // Damage shield walls & queue chain detonation on nearby barrels within r (4.5u)
    for (const other of this.covers) {
      if (!other.intact || other.id === barrel.id) continue;
      const dist = Math.hypot(other.x - barrel.x, other.z - barrel.z);
      if (other.kind === 'shield_wall' && dist <= r + Math.max(other.halfW, other.halfD)) {
        this.applyDamageToCover(other, rules.fuelBarrelShieldWallDamage);
      } else if (other.kind === 'fuel_barrel' && dist <= r + other.halfW) {
        if (other.detonateTimer <= 0) {
          other.detonateTimer = rules.fuelBarrelChainDelay;
          other.chainSource = true;
        }
      }
    }

    // Damage player if inside blast radius and not invulnerable
    const pDist = Math.hypot(this.player.x - barrel.x, this.player.z - barrel.z);
    if (pDist <= r + TACTICAL_CONFIG.player.radius) {
      this.applyDamageToPlayer(rules.fuelBarrelPlayerDamage);
    }
  }

  private updateBarrelChains(dt: number): void {
    for (const c of this.covers) {
      if (c.intact && c.kind === 'fuel_barrel' && c.detonateTimer > 0) {
        c.detonateTimer -= dt;
        if (c.detonateTimer <= 0) {
          this.detonateBarrel(c, c.chainSource);
        }
      }
    }
  }

  private applyDamageToEnemy(
    enemy: EnemyEntity,
    rawDamage: number,
    hitDirX: number,
    hitDirZ: number,
    heavyFrontMult: number,
    ignoreShield: boolean,
  ): number {
    if (!enemy.active) return 0;

    let dmg = rawDamage;
    if (enemy.kind === 'heavy' && !ignoreShield) {
      // Incoming projectile travels along (hitDirX, hitDirZ); hits front if opposite to enemy facing
      const incomingFromAngle = Math.atan2(-hitDirZ, -hitDirX);
      const diff = Math.abs(angleDiff(enemy.facingRad, incomingFromAngle));
      if (diff <= TACTICAL_CONFIG.enemies.heavy.frontArcHalfRad) {
        dmg = rawDamage * heavyFrontMult;
        this.emit('heavy_block', enemy.x, enemy.z);
      }
    }

    enemy.hp -= dmg;
    enemy.hitFlash = 0.12;
    this.emit('enemy_hit', enemy.x, enemy.z);

    // Boss phase 2 transition at <= 50% HP
    if (
      enemy.kind === 'boss' &&
      enemy.phase === 1 &&
      enemy.hp > 0 &&
      enemy.hp <= enemy.maxHp * TACTICAL_CONFIG.enemies.boss.phase2HpRatio
    ) {
      this.triggerBossPhase2(enemy);
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    }
    return dmg;
  }

  private triggerBossPhase2(boss: EnemyEntity): void {
    boss.phase = 2;
    this.stats.bossPhase2Triggered = true;
    const bCfg = TACTICAL_CONFIG.enemies.boss;

    this.explosions.push({
      id: this.allocId(),
      kind: 'boss_shockwave',
      x: boss.x,
      z: boss.z,
      radius: bCfg.phase2ShockwaveRadius,
      timer: 0.65,
      maxTimer: 0.65,
    });
    this.emit('boss_phase2', boss.x, boss.z, 1.5);

    const pDist = Math.hypot(this.player.x - boss.x, this.player.z - boss.z);
    if (pDist <= bCfg.phase2ShockwaveRadius + TACTICAL_CONFIG.player.radius) {
      this.applyDamageToPlayer(bCfg.phase2ShockwaveDamage);
    }

    // Summon 2 sapper reinforcements with 1.0s telegraph
    const offsets = [
      { x: clamp(boss.x - 5.5, -20, 20), z: clamp(boss.z + 2.5, -14, 14) },
      { x: clamp(boss.x + 5.5, -20, 20), z: clamp(boss.z + 2.5, -14, 14) },
    ];
    for (const pos of offsets) {
      this.pendingSpawns.push({
        id: this.allocId(),
        kind: 'sapper',
        x: pos.x,
        z: pos.z,
        delayTimer: 0,
        telegraphTimer: 1.0,
        telegraphActive: true,
      });
    }
  }

  private killEnemy(enemy: EnemyEntity): void {
    if (!enemy.active) return;
    enemy.active = false;
    enemy.hp = 0;
    this.kills += 1;

    const eCfg = TACTICAL_CONFIG.enemies;
    const baseScore = eCfg[enemy.kind].score;
    this.score += Math.round(baseScore * this.combo);
    this.combo = Math.min(
      TACTICAL_CONFIG.combo.maxMultiplier,
      Number((this.combo + TACTICAL_CONFIG.combo.stepPerKill).toFixed(2)),
    );
    this.comboTimer = TACTICAL_CONFIG.combo.windowSec;
    this.emit('enemy_kill', enemy.x, enemy.z);

    // Heavy always drops medkit
    if (enemy.kind === 'heavy' && eCfg.heavy.dropsMedkit) {
      this.medkits.push({
        id: this.allocId(),
        x: enemy.x,
        z: enemy.z,
        heal: eCfg.heavy.medkitHeal,
        active: true,
      });
    }

    // Sapper death secondary splash harms nearby enemies
    if (enemy.kind === 'sapper') {
      const r = eCfg.sapper.deathSplashRadius;
      this.explosions.push({
        id: this.allocId(),
        kind: 'sapper',
        x: enemy.x,
        z: enemy.z,
        radius: r,
        timer: 0.36,
        maxTimer: 0.36,
      });
      for (const other of this.enemies) {
        if (!other.active || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.z - enemy.z) <= r + other.radius) {
          this.applyDamageToEnemy(other, eCfg.sapper.deathEnemyDamage, 0, 0, 1.0, true);
        }
      }
    }
  }

  applyDamageToPlayer(amount: number): boolean {
    const p = this.player;
    if (this.mode !== 'playing') return false;
    if (p.invulnTimer > 0 || p.rolling) return false;

    p.hp = Math.max(0, p.hp - amount);
    p.invulnTimer = TACTICAL_CONFIG.player.hitInvulnSec;
    p.hitFlash = 0.25;
    this.emit('player_hit', p.x, p.z);

    if (p.hp <= 0) {
      this.mode = 'gameover';
      this.emit('gameover', p.x, p.z);
    }
    return true;
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    const eCfg = TACTICAL_CONFIG.enemies;

    for (const e of this.enemies) {
      if (!e.active) continue;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      const toPlayerX = p.x - e.x;
      const toPlayerZ = p.z - e.z;
      const dist = Math.hypot(toPlayerX, toPlayerZ) || 1e-4;
      const dirToPlayerX = toPlayerX / dist;
      const dirToPlayerZ = toPlayerZ / dist;
      const angleToPlayer = Math.atan2(toPlayerZ, toPlayerX);
      const los = hasLineOfSight(e.x, e.z, p.x, p.z, this.covers);

      if (e.kind === 'flanker') {
        e.facingRad = angleToPlayer;
        const cfg = eCfg.flanker;
        // Actively flank around cover when LOS is blocked; otherwise strafe around preferredRange
        const radialWeight = !los
          ? 0.65
          : dist > cfg.preferredRange + 2.0
            ? 0.85
            : dist < cfg.preferredRange - 3.0
              ? -0.45
              : 0.15;
        const tangWeight = !los ? 0.95 : 0.72;
        const tangX = -dirToPlayerZ * e.strafeSign;
        const tangZ = dirToPlayerX * e.strafeSign;
        const desiredX = dirToPlayerX * radialWeight + tangX * tangWeight;
        const desiredZ = dirToPlayerZ * radialWeight + tangZ * tangWeight;
        const move = computeAvoidanceDir(e.x, e.z, desiredX, desiredZ, e.radius, this.covers, e.strafeSign);
        this.moveEnemy(e, move.dx * cfg.speed, move.dz * cfg.speed, dt);

        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && dist <= cfg.fireRange && los) {
          this.spawnEnemyBullet(e.x, e.z, angleToPlayer, cfg.projectileSpeed, cfg.damage, 0.2, 'enemy_std');
          e.fireCooldown = cfg.fireInterval;
        }
      } else if (e.kind === 'sniper') {
        const cfg = eCfg.sniper;
        if (e.telegraphTimer > 0) {
          // Interrupt and reset if cover breaks LOS during telegraph
          if (!los) {
            e.telegraphTimer = 0;
            e.fireCooldown = 0.65;
          } else {
            // Track player during initial 0.65s, then freeze lock for final 0.25s so player can roll!
            if (e.telegraphTimer > cfg.lockFreezeSec) {
              e.telegraphTargetX = p.x;
              e.telegraphTargetZ = p.z;
              e.facingRad = angleToPlayer;
            }
            e.telegraphTimer -= dt;
            if (e.telegraphTimer <= 0) {
              const lockAngle = Math.atan2(e.telegraphTargetZ - e.z, e.telegraphTargetX - e.x);
              this.spawnEnemyBullet(e.x, e.z, lockAngle, cfg.projectileSpeed, cfg.damage, 0.18, 'enemy_sniper');
              this.beams.push({
                id: this.allocId(),
                kind: 'sniper_laser',
                x1: e.x,
                z1: e.z,
                x2: e.telegraphTargetX,
                z2: e.telegraphTargetZ,
                timer: 0.16,
                maxTimer: 0.16,
              });
              this.emit('sniper_fire', e.x, e.z);
              e.fireCooldown = cfg.cooldownSec;
            }
          }
        } else {
          e.facingRad = angleToPlayer;
          // Reposition to keep distance & gain LOS
          let desX = 0;
          let desZ = 0;
          if (!los) {
            desX = -dirToPlayerZ * e.strafeSign + dirToPlayerX * 0.35;
            desZ = dirToPlayerX * e.strafeSign + dirToPlayerZ * 0.35;
          } else if (dist < cfg.preferredRange - 4.0) {
            desX = -dirToPlayerX;
            desZ = -dirToPlayerZ;
          } else if (dist > cfg.preferredRange + 5.0) {
            desX = dirToPlayerX;
            desZ = dirToPlayerZ;
          } else {
            desX = -dirToPlayerZ * e.strafeSign * 0.5;
            desZ = dirToPlayerX * e.strafeSign * 0.5;
          }
          const move = computeAvoidanceDir(e.x, e.z, desX, desZ, e.radius, this.covers, e.strafeSign);
          this.moveEnemy(e, move.dx * cfg.speed, move.dz * cfg.speed, dt);

          e.fireCooldown -= dt;
          if (e.fireCooldown <= 0 && dist <= cfg.fireRange && los) {
            e.telegraphTimer = cfg.telegraphSec;
            e.telegraphMax = cfg.telegraphSec;
            e.telegraphTargetX = p.x;
            e.telegraphTargetZ = p.z;
            this.emit('sniper_telegraph', e.x, e.z);
          }
        }
      } else if (e.kind === 'sapper') {
        const cfg = eCfg.sapper;
        e.facingRad = angleToPlayer;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          // Slow creep while fuse burns
          const move = computeAvoidanceDir(e.x, e.z, dirToPlayerX, dirToPlayerZ, e.radius, this.covers, e.strafeSign);
          this.moveEnemy(e, move.dx * cfg.speed * 0.35, move.dz * cfg.speed * 0.35, dt);
          if (e.telegraphTimer <= 0) {
            // Self-detonate
            this.explosions.push({
              id: this.allocId(),
              kind: 'sapper',
              x: e.x,
              z: e.z,
              radius: cfg.explosionRadius,
              timer: 0.45,
              maxTimer: 0.45,
            });
            this.emit('sapper_explode', e.x, e.z, 1.2);
            if (Math.hypot(p.x - e.x, p.z - e.z) <= cfg.explosionRadius + TACTICAL_CONFIG.player.radius) {
              this.applyDamageToPlayer(cfg.damage);
            }
            // Trigger barrels in blast range
            for (const c of this.covers) {
              if (c.intact && c.kind === 'fuel_barrel') {
                if (Math.hypot(c.x - e.x, c.z - e.z) <= cfg.explosionRadius + c.halfW) {
                  this.applyDamageToCover(c, 50);
                }
              }
            }
            e.active = false;
            e.hp = 0;
          }
        } else {
          const move = computeAvoidanceDir(e.x, e.z, dirToPlayerX, dirToPlayerZ, e.radius, this.covers, e.strafeSign);
          this.moveEnemy(e, move.dx * cfg.speed, move.dz * cfg.speed, dt);
          if (dist <= cfg.detonateTriggerRadius) {
            e.telegraphTimer = cfg.detonateFuseSec;
            e.telegraphMax = cfg.detonateFuseSec;
            this.emit('sapper_fuse', e.x, e.z);
          }
        }
      } else if (e.kind === 'heavy') {
        const cfg = eCfg.heavy;
        e.facingRad = rotateToward(e.facingRad, angleToPlayer, cfg.turnSpeedRad * dt);
        const move = computeAvoidanceDir(e.x, e.z, dirToPlayerX, dirToPlayerZ, e.radius, this.covers, e.strafeSign);
        if (dist > 6.5) {
          this.moveEnemy(e, move.dx * cfg.speed, move.dz * cfg.speed, dt);
        }
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && dist <= cfg.fireRange && los) {
          this.spawnEnemyBullet(e.x, e.z, e.facingRad, cfg.projectileSpeed, cfg.damage, 0.24, 'enemy_std');
          e.fireCooldown = cfg.fireInterval;
        }
      } else if (e.kind === 'boss') {
        const cfg = eCfg.boss;
        e.facingRad = angleToPlayer;
        const speed = e.phase === 2 ? cfg.phase2Speed : cfg.phase1Speed;
        const fireInterval = e.phase === 2 ? cfg.phase2FireInterval : cfg.phase1FireInterval;
        const volleyCount = e.phase === 2 ? cfg.phase2VolleyCount : cfg.phase1VolleyCount;

        // Boss orbits mid-north zone and pressures player in Phase 2
        const desiredDist = e.phase === 2 ? 9.5 : 13.5;
        const radial = dist > desiredDist + 1.5 ? 0.75 : dist < desiredDist - 2.5 ? -0.4 : 0.1;
        const tangX = -dirToPlayerZ * e.strafeSign;
        const tangZ = dirToPlayerX * e.strafeSign;
        const move = computeAvoidanceDir(
          e.x,
          e.z,
          dirToPlayerX * radial + tangX * 0.65,
          dirToPlayerZ * radial + tangZ * 0.65,
          e.radius,
          this.covers,
          e.strafeSign,
        );
        this.moveEnemy(e, move.dx * speed, move.dz * speed, dt);

        // Boss volley attack
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && los) {
          const halfSpread = e.phase === 2 ? 0.56 : 0.34;
          for (let i = 0; i < volleyCount; i++) {
            const frac = volleyCount === 1 ? 0 : i / (volleyCount - 1) - 0.5;
            const ang = angleToPlayer + frac * 2 * halfSpread;
            this.spawnEnemyBullet(e.x, e.z, ang, cfg.projectileSpeed, cfg.damage, 0.26, 'enemy_boss');
          }
          e.fireCooldown = fireInterval;
        }

        // Boss periodic 0.9s laser attack
        if (e.telegraphTimer > 0) {
          if (e.telegraphTimer > 0.28) {
            e.telegraphTargetX = p.x;
            e.telegraphTargetZ = p.z;
          }
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            const lAng = Math.atan2(e.telegraphTargetZ - e.z, e.telegraphTargetX - e.x);
            const lx = Math.cos(lAng);
            const lz = Math.sin(lAng);
            const clip = clipRayToArenaBounds(
              e.x,
              e.z,
              lx,
              lz,
              36,
              TACTICAL_CONFIG.arena.halfWidth,
              TACTICAL_CONFIG.arena.halfDepth,
            );
            let bestT = 1.0;
            for (const c of this.covers) {
              if (!c.intact || c.kind === 'fuel_barrel') continue;
              const t = segmentAabbHitT(e.x, e.z, clip.endX, clip.endZ, c, 0.04);
              if (t !== null && t < bestT) bestT = t;
            }
            const bx2 = e.x + (clip.endX - e.x) * bestT;
            const bz2 = e.z + (clip.endZ - e.z) * bestT;
            if (segmentCircleHitT(e.x, e.z, bx2, bz2, p.x, p.z, TACTICAL_CONFIG.player.radius + 0.28) !== null) {
              this.applyDamageToPlayer(cfg.laserDamage);
            }
            this.beams.push({
              id: this.allocId(),
              kind: 'boss_laser',
              x1: e.x,
              z1: e.z,
              x2: bx2,
              z2: bz2,
              timer: 0.28,
              maxTimer: 0.28,
            });
            this.emit('sniper_fire', e.x, e.z, 1.3);
            e.laserCooldown = e.phase === 2 ? cfg.laserInterval * 0.78 : cfg.laserInterval;
          }
        } else {
          e.laserCooldown -= dt;
          if (e.laserCooldown <= 0 && los) {
            e.telegraphTimer = cfg.laserTelegraphSec;
            e.telegraphMax = cfg.laserTelegraphSec;
            e.telegraphTargetX = p.x;
            e.telegraphTargetZ = p.z;
            this.emit('sniper_telegraph', e.x, e.z, 1.2);
          }
        }
      }
    }

    // Soft enemy-enemy separation followed by cover & arena clamp to prevent single-frame clipping
    let anyEnemyPushed = false;
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (!a.active) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (!b.active) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const minD = a.radius + b.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.5;
          const ux = dx / d;
          const uz = dz / d;
          a.x -= ux * push;
          a.z -= uz * push;
          b.x += ux * push;
          b.z += uz * push;
          anyEnemyPushed = true;
        }
      }
    }
    if (anyEnemyPushed) {
      for (const e of this.enemies) {
        if (!e.active) continue;
        let nx = e.x;
        let nz = e.z;
        for (const c of this.covers) {
          if (!c.intact) continue;
          const res = resolveCircleAabb(nx, nz, e.radius, c);
          nx = res.x;
          nz = res.z;
        }
        const clamped = clampCircleToArena(
          nx,
          nz,
          e.radius,
          TACTICAL_CONFIG.arena.halfWidth,
          TACTICAL_CONFIG.arena.halfDepth,
        );
        e.x = clamped.x;
        e.z = clamped.z;
      }
    }
  }

  private moveEnemy(e: EnemyEntity, vx: number, vz: number, dt: number): void {
    e.vx = vx;
    e.vz = vz;
    let nx = e.x + vx * dt;
    let nz = e.z + vz * dt;
    for (const c of this.covers) {
      if (!c.intact) continue;
      const res = resolveCircleAabb(nx, nz, e.radius, c);
      nx = res.x;
      nz = res.z;
    }
    const clamped = clampCircleToArena(
      nx,
      nz,
      e.radius,
      TACTICAL_CONFIG.arena.halfWidth,
      TACTICAL_CONFIG.arena.halfDepth,
    );
    e.x = clamped.x;
    e.z = clamped.z;
  }

  private spawnEnemyBullet(
    x: number,
    z: number,
    angle: number,
    speed: number,
    damage: number,
    radius: number,
    colorKind: ProjectileEntity['colorKind'],
  ): void {
    this.projectiles.push({
      id: this.allocId(),
      owner: 'enemy',
      x,
      z,
      vx: Math.cos(angle) * speed,
      vz: Math.sin(angle) * speed,
      radius,
      damage,
      shieldWallMult: 0.75,
      heavyFrontDamageMult: 1.0,
      splashRadius: 0,
      pierceLeft: 1,
      hitEnemyIds: [],
      distTraveled: 0,
      maxRange: 38,
      colorKind,
      active: true,
    });
  }

  private updateProjectiles(dt: number): void {
    const hw = TACTICAL_CONFIG.arena.halfWidth;
    const hd = TACTICAL_CONFIG.arena.halfDepth;

    for (const b of this.projectiles) {
      if (!b.active) continue;

      const prevX = b.x;
      const prevZ = b.z;
      const nextX = b.x + b.vx * dt;
      const nextZ = b.z + b.vz * dt;
      const stepDist = Math.hypot(nextX - prevX, nextZ - prevZ);
      const speed = Math.hypot(b.vx, b.vz) || 1;
      const dirX = b.vx / speed;
      const dirZ = b.vz / speed;

      // 1. Earliest intact cover hit along segment
      let coverHit: CoverEntity | null = null;
      let coverT = Infinity;
      for (const c of this.covers) {
        if (!c.intact) continue;
        const t = segmentAabbHitT(prevX, prevZ, nextX, nextZ, c, b.radius * 0.5);
        if (t !== null && t < coverT) {
          coverT = t;
          coverHit = c;
        }
      }

      if (b.owner === 'player') {
        // 2. Earliest enemy hit before cover
        let enemyHit: EnemyEntity | null = null;
        let enemyT = coverT;
        for (const e of this.enemies) {
          if (!e.active || b.hitEnemyIds.includes(e.id)) continue;
          const t = segmentCircleHitT(prevX, prevZ, nextX, nextZ, e.x, e.z, e.radius + b.radius);
          if (t !== null && t < enemyT) {
            enemyT = t;
            enemyHit = e;
          }
        }

        if (enemyHit) {
          const hitX = prevX + (nextX - prevX) * enemyT;
          const hitZ = prevZ + (nextZ - prevZ) * enemyT;
          this.applyDamageToEnemy(enemyHit, b.damage, dirX, dirZ, b.heavyFrontDamageMult, false);
          b.hitEnemyIds.push(enemyHit.id);
          this.stats.shotsHit += 1;
          if (b.splashRadius > 0) {
            this.applyPlasmaSplash(hitX, hitZ, b.splashRadius, b.damage * 0.55, enemyHit.id);
          }
          b.pierceLeft -= 1;
          if (b.pierceLeft <= 0) {
            b.active = false;
            continue;
          }
        } else if (coverHit) {
          const hitX = prevX + (nextX - prevX) * coverT;
          const hitZ = prevZ + (nextZ - prevZ) * coverT;
          this.applyDamageToCover(coverHit, b.damage * b.shieldWallMult);
          if (coverHit.kind !== 'concrete_pillar') {
            this.stats.shotsHit += 1;
          }
          if (b.splashRadius > 0) {
            this.applyPlasmaSplash(hitX, hitZ, b.splashRadius, b.damage * 0.55, -1);
          }
          b.active = false;
          continue;
        }
      } else {
        // Enemy bullet vs player (before cover)
        const pT = segmentCircleHitT(
          prevX,
          prevZ,
          nextX,
          nextZ,
          this.player.x,
          this.player.z,
          TACTICAL_CONFIG.player.radius + b.radius,
        );
        if (pT !== null && pT < coverT) {
          if (this.applyDamageToPlayer(b.damage)) {
            b.active = false;
            continue;
          }
        }
        if (coverHit) {
          this.applyDamageToCover(coverHit, b.damage * b.shieldWallMult);
          b.active = false;
          continue;
        }
      }

      b.x = nextX;
      b.z = nextZ;
      b.distTraveled += stepDist;
      if (b.distTraveled >= b.maxRange || Math.abs(b.x) > hw || Math.abs(b.z) > hd) {
        b.active = false;
      }
    }

    // Compact inactive projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (!this.projectiles[i].active) this.projectiles.splice(i, 1);
    }
  }

  private applyPlasmaSplash(x: number, z: number, radius: number, damage: number, excludeEnemyId: number): void {
    this.explosions.push({
      id: this.allocId(),
      kind: 'plasma',
      x,
      z,
      radius,
      timer: 0.24,
      maxTimer: 0.24,
    });
    for (const e of this.enemies) {
      if (!e.active || e.id === excludeEnemyId) continue;
      if (Math.hypot(e.x - x, e.z - z) <= radius + e.radius) {
        this.applyDamageToEnemy(e, damage, 0, 0, 1.0, true);
      }
    }
    for (const c of this.covers) {
      if (!c.intact || c.kind === 'concrete_pillar') continue;
      if (Math.hypot(c.x - x, c.z - z) <= radius + Math.max(c.halfW, c.halfD)) {
        this.applyDamageToCover(c, damage);
      }
    }
  }

  private updateMedkits(): void {
    const p = this.player;
    const pickupDist = TACTICAL_CONFIG.player.radius + 0.95;
    for (let i = this.medkits.length - 1; i >= 0; i--) {
      const m = this.medkits[i];
      if (!m.active) continue;
      if (Math.hypot(p.x - m.x, p.z - m.z) <= pickupDist) {
        // Do NOT waste medkit when player is already at full HP
        if (p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + m.heal);
          m.active = false;
          this.stats.medkitsCollected += 1;
          this.emit('medkit_pickup', m.x, m.z);
          this.medkits.splice(i, 1);
        }
      }
    }
  }

  private cleanupDeadAndCheckSector(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].active) this.enemies.splice(i, 1);
    }

    if (this.mode !== 'playing') return;

    if (this.enemies.length === 0 && this.pendingSpawns.length === 0) {
      if (this.sector < TACTICAL_CONFIG.sectors.length) {
        if (this.sectorClearPause <= 0) {
          this.sectorClearPause = 0.75;
          this.emit('sector_clear', this.player.x, this.player.z);
        } else {
          this.sectorClearPause -= dt;
          if (this.sectorClearPause <= 0) {
            this.loadSector(this.sector + 1);
          }
        }
      } else {
        this.mode = 'victory';
        this.emit('victory', this.player.x, this.player.z);
      }
    }
  }

  getSnapshot(
    projectScreen?: (x: number, y: number, z: number) => { sx: number; sy: number } | null,
  ): GameStateSnapshot {
    const p = this.player;
    const wSpec = TACTICAL_CONFIG.weapons[p.weapon];
    const currentAmmo = p.weapon === 'plasma' ? 0 : p.ammo[p.weapon];
    const maxAmmo = wSpec.magSize ?? 0;
    const bossEnt = this.enemies.find((e) => e.kind === 'boss' && e.active);

    return deepFreeze({
      mode: this.mode,
      seed: this.seed,
      elapsedSec: Number(this.elapsedSec.toFixed(3)),
      sector: this.sector,
      score: this.score,
      combo: Number(this.combo.toFixed(2)),
      comboTimer: Number(this.comboTimer.toFixed(3)),
      kills: this.kills,
      muted: this.muted,
      player: {
        x: Number(p.x.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        aimRad: Number(p.aimRad.toFixed(4)),
        hp: Number(p.hp.toFixed(2)),
        maxHp: p.maxHp,
        stamina: Number(p.stamina.toFixed(2)),
        maxStamina: p.maxStamina,
        weapon: p.weapon,
        ammo: currentAmmo,
        maxAmmo,
        reloading: p.reloading,
        reloadTimer: Number(p.reloadTimer.toFixed(3)),
        heat: Number(p.heat.toFixed(2)),
        maxHeat: TACTICAL_CONFIG.weapons.plasma.maxHeat!,
        overheated: p.overheated,
        overheatTimer: Number(p.overheatTimer.toFixed(3)),
        rolling: p.rolling,
        rollTimer: Number(p.rollTimer.toFixed(3)),
        invulnTimer: Number(p.invulnTimer.toFixed(3)),
      },
      covers: this.covers.map((c) => {
        const pt = projectScreen ? projectScreen(c.x, 0, c.z) : null;
        return {
          id: c.id,
          kind: c.kind,
          x: c.x,
          z: c.z,
          hp: Number(c.hp.toFixed(2)),
          maxHp: c.maxHp,
          intact: c.intact,
          detonating: c.detonateTimer > 0,
          ...(pt ? { sx: pt.sx, sy: pt.sy } : {}),
        };
      }),
      enemies: this.enemies.map((e) => {
        const pt = projectScreen ? projectScreen(e.x, 0, e.z) : null;
        return {
          id: e.id,
          kind: e.kind,
          x: Number(e.x.toFixed(3)),
          z: Number(e.z.toFixed(3)),
          hp: Number(e.hp.toFixed(2)),
          maxHp: e.maxHp,
          facingRad: Number(e.facingRad.toFixed(4)),
          phase: e.phase,
          telegraphTimer: Number(e.telegraphTimer.toFixed(3)),
          active: e.active,
          ...(pt ? { sx: pt.sx, sy: pt.sy } : {}),
        };
      }),
      boss: {
        active: Boolean(bossEnt),
        hp: bossEnt ? Number(bossEnt.hp.toFixed(2)) : 0,
        maxHp: TACTICAL_CONFIG.enemies.boss.maxHp,
        phase: bossEnt ? bossEnt.phase : this.stats.bossPhase2Triggered ? 2 : 1,
        x: bossEnt ? Number(bossEnt.x.toFixed(3)) : 0,
        z: bossEnt ? Number(bossEnt.z.toFixed(3)) : -11.5,
      },
      pendingSpawns: this.pendingSpawns.length,
      enemyProjectiles: this.projectiles
        .filter((b) => b.active && b.owner === 'enemy')
        .map((b) => ({
          x: Number(b.x.toFixed(2)),
          z: Number(b.z.toFixed(2)),
          vx: Number(b.vx.toFixed(2)),
          vz: Number(b.vz.toFixed(2)),
        })),
      medkits: this.medkits.length,
      medkitList: this.medkits.filter((m) => m.active).map((m) => ({ x: Number(m.x.toFixed(2)), z: Number(m.z.toFixed(2)) })),
      explosions: this.explosions.length,
      beams: this.beams.length,
      stats: { ...this.stats },
    });
  }
}
