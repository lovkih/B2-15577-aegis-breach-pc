import * as pc from 'playcanvas';
import { TACTICAL_CONFIG, type EnemyKind, type WeaponId } from '../sim/config';
import { segmentAabbHitT } from '../sim/geometry';
import type { CoverEntity, EnemyEntity, SimEvent } from '../sim/types';
import type { TacticalWorld } from '../sim/world';

interface EnemyVisual {
  root: pc.Entity;
  body: pc.Entity;
  coreMat: pc.StandardMaterial;
  ownedMats: pc.StandardMaterial[];
  shieldNode?: pc.Entity;
  p2Ring?: pc.Entity;
  telegraphBeam?: pc.Entity;
  fuseRing?: pc.Entity;
}

interface CoverVisual {
  root: pc.Entity;
  mainMat: pc.StandardMaterial;
  baseColor: pc.Color;
  baseEmissive: pc.Color;
}

export interface ScreenBarProjection {
  id: string;
  screenX: number;
  screenY: number;
  ratio: number;
  variant: 'enemy' | 'heavy' | 'shield';
}

export class TacticalArena3D {
  readonly app: pc.Application;
  readonly camera: pc.Entity;

  private readonly playerRoot: pc.Entity;
  private readonly playerTurret: pc.Entity;
  private readonly barrelMat: pc.StandardMaterial;
  private readonly rollShieldRoot: pc.Entity;
  private readonly crosshairRoot: pc.Entity;

  private readonly coverVisuals = new Map<string, CoverVisual>();
  private readonly enemyVisuals = new Map<number, EnemyVisual>();
  private readonly bulletVisuals = new Map<number, pc.Entity>();
  private readonly beamVisuals = new Map<number, pc.Entity>();
  private readonly explosionVisuals = new Map<
    number,
    { ent: pc.Entity; ring: pc.Entity; core: pc.Entity; mat: pc.StandardMaterial; coreMat: pc.StandardMaterial }
  >();
  private readonly medkitVisuals = new Map<number, pc.Entity>();
  private readonly spawnRingVisuals = new Map<number, pc.Entity>();

  private readonly matBulletCarbine: pc.StandardMaterial;
  private readonly matBulletPlasma: pc.StandardMaterial;
  private readonly matBulletEnemy: pc.StandardMaterial;
  private readonly matBulletSniper: pc.StandardMaterial;
  private readonly matBulletBoss: pc.StandardMaterial;
  private readonly matBeamPlayer: pc.StandardMaterial;
  private readonly matBeamSniper: pc.StandardMaterial;
  private readonly matBeamBoss: pc.StandardMaterial;
  private readonly matMedkit: pc.StandardMaterial;
  private readonly matMedkitHalo: pc.StandardMaterial;
  private readonly matSpawnRing: pc.StandardMaterial;

  private shakeTimer = 0;
  private shakeStrength = 0;
  private camX = 0;
  private camZ = 14;
  private animClock = 0;

  constructor(canvas: HTMLCanvasElement, preserveDrawingBuffer: boolean) {
    this.app = new pc.Application(canvas, {
      graphicsDeviceOptions: {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer,
      },
    });
    this.app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.app.scene.ambientLight = new pc.Color(0.24, 0.28, 0.34);

    // Overhead tactical camera
    this.camera = new pc.Entity('TacticalCamera');
    this.camera.addComponent('camera', {
      clearColor: new pc.Color(0.055, 0.075, 0.105),
      fov: 40,
      nearClip: 0.5,
      farClip: 120,
    });
    this.camera.setPosition(0, 31, 24);
    this.camera.lookAt(0, 0, 2);
    this.app.root.addChild(this.camera);

    // Steep key directional light with crisp soft shadows (1024 PCF3 keeps sharp visuals while 4x faster on CPU SwiftShader)
    const sun = new pc.Entity('KeySun');
    sun.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.98, 0.96, 0.92),
      intensity: 1.25,
      castShadows: true,
      shadowResolution: 1024,
      shadowDistance: 68,
      shadowType: pc.SHADOW_PCF3,
      shadowBias: 0.28,
      normalOffsetBias: 0.04,
      shadowIntensity: 0.55,
    });
    sun.setEulerAngles(72, 22, 0);
    this.app.root.addChild(sun);

    // Subtle cool industrial rim fill
    const fill = new pc.Entity('RimFill');
    fill.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.45, 0.62, 0.85),
      intensity: 0.35,
      castShadows: false,
    });
    fill.setEulerAngles(48, -145, 0);
    this.app.root.addChild(fill);

    // Shared projectile & effect materials
    this.matBulletCarbine = this.makeMat(0.98, 0.78, 0.22, 0.95, 0.65, 0.1);
    this.matBulletPlasma = this.makeMat(0.18, 0.86, 1.0, 0.12, 0.78, 1.0);
    this.matBulletEnemy = this.makeMat(1.0, 0.35, 0.18, 0.9, 0.22, 0.08);
    this.matBulletSniper = this.makeMat(1.0, 0.15, 0.45, 1.0, 0.12, 0.35);
    this.matBulletBoss = this.makeMat(1.0, 0.45, 0.05, 1.0, 0.3, 0.02);
    this.matBeamPlayer = this.makeMat(0.45, 0.96, 1.0, 0.4, 0.92, 1.0);
    this.matBeamSniper = this.makeMat(1.0, 0.14, 0.22, 1.0, 0.12, 0.18);
    this.matBeamBoss = this.makeMat(1.0, 0.24, 0.08, 1.0, 0.2, 0.05);
    this.matMedkit = this.makeMat(0.16, 0.92, 0.48, 0.08, 0.65, 0.28);
    this.matMedkitHalo = this.makeMat(0.22, 0.98, 0.56, 0.15, 0.85, 0.42, 0.75);
    this.matSpawnRing = this.makeMat(0.95, 0.22, 0.22, 0.85, 0.14, 0.14, 0.68);

    this.buildStaticFortress();

    // Player heavy tactical mech (multi-part silhouette: armored chassis, shoulder pauldrons, reactor core, turret & muzzle)
    this.playerRoot = new pc.Entity('PlayerRoot');
    const chassisMat = this.makeMat(0.14, 0.58, 0.46, 0.03, 0.16, 0.12);
    const chassis = new pc.Entity('PlayerChassis');
    chassis.addComponent('render', {
      type: 'box',
      material: chassisMat,
      castShadows: true,
    });
    chassis.setLocalScale(1.38, 0.88, 1.38);
    chassis.setLocalPosition(0, 0.5, 0);
    this.playerRoot.addChild(chassis);

    const pauldronMat = this.makeMat(0.24, 0.3, 0.38, 0.04, 0.06, 0.09);
    for (const side of [-1, 1]) {
      const pauldron = new pc.Entity(`PlayerPauldron_${side}`);
      pauldron.addComponent('render', { type: 'box', material: pauldronMat, castShadows: true });
      pauldron.setLocalScale(0.76, 0.54, 0.42);
      pauldron.setLocalPosition(-0.1, 0.78, side * 0.78);
      this.playerRoot.addChild(pauldron);
    }

    const reactor = new pc.Entity('PlayerReactorCore');
    reactor.addComponent('render', {
      type: 'sphere',
      material: this.makeMat(0.22, 0.96, 0.86, 0.18, 0.88, 0.78),
      castShadows: false,
    });
    reactor.setLocalScale(0.5, 0.28, 0.5);
    reactor.setLocalPosition(0, 1.36, 0);

    this.playerTurret = new pc.Entity('PlayerTurret');
    this.playerTurret.setLocalPosition(0, 1.08, 0);
    const dome = new pc.Entity('TurretDome');
    dome.addComponent('render', {
      type: 'cylinder',
      material: this.makeMat(0.76, 0.83, 0.9, 0.08, 0.13, 0.18),
      castShadows: true,
    });
    dome.setLocalScale(1.02, 0.42, 1.02);
    this.playerTurret.addChild(dome);
    this.playerTurret.addChild(reactor);

    this.barrelMat = this.makeMat(0.96, 0.68, 0.16, 0.4, 0.24, 0.04);
    const barrel = new pc.Entity('TurretBarrel');
    barrel.addComponent('render', { type: 'box', material: this.barrelMat, castShadows: true });
    barrel.setLocalScale(1.28, 0.24, 0.3);
    barrel.setLocalPosition(0.74, 0.02, 0);
    this.playerTurret.addChild(barrel);

    const muzzle = new pc.Entity('TurretMuzzle');
    muzzle.addComponent('render', { type: 'box', material: pauldronMat, castShadows: false });
    muzzle.setLocalScale(0.26, 0.34, 0.42);
    muzzle.setLocalPosition(1.32, 0.02, 0);
    this.playerTurret.addChild(muzzle);
    this.playerRoot.addChild(this.playerTurret);

    // Bright cyan dual-ring roll invulnerability shield
    this.rollShieldRoot = new pc.Entity('RollShield');
    const ringMat = this.makeMat(0.18, 0.95, 1.0, 0.22, 0.92, 1.0, 0.62);
    const ringOuter = new pc.Entity('RollRingOuter');
    ringOuter.addComponent('render', { type: 'torus', material: ringMat, castShadows: false });
    ringOuter.setLocalScale(2.35, 2.35, 2.35);
    ringOuter.setLocalPosition(0, 0.78, 0);
    this.rollShieldRoot.addChild(ringOuter);

    const ringInner = new pc.Entity('RollRingInner');
    ringInner.addComponent('render', { type: 'sphere', material: this.makeMat(0.2, 0.9, 1.0, 0.12, 0.65, 0.82, 0.28), castShadows: false });
    ringInner.setLocalScale(2.1, 2.1, 2.1);
    ringInner.setLocalPosition(0, 0.8, 0);
    this.rollShieldRoot.addChild(ringInner);
    this.rollShieldRoot.enabled = false;
    this.playerRoot.addChild(this.rollShieldRoot);

    this.app.root.addChild(this.playerRoot);

    // 3D Ground Tactical Crosshair
    this.crosshairRoot = new pc.Entity('GroundCrosshair');
    const crossMat = this.makeMat(0.98, 0.78, 0.18, 0.95, 0.72, 0.12);
    const chH = new pc.Entity('CrossH');
    chH.addComponent('render', { type: 'box', material: crossMat, castShadows: false });
    chH.setLocalScale(1.3, 0.05, 0.12);
    this.crosshairRoot.addChild(chH);
    const chV = new pc.Entity('CrossV');
    chV.addComponent('render', { type: 'box', material: crossMat, castShadows: false });
    chV.setLocalScale(0.12, 0.05, 1.3);
    this.crosshairRoot.addChild(chV);
    this.crosshairRoot.setPosition(0, 0.08, 6);
    this.app.root.addChild(this.crosshairRoot);

    this.app.start();
  }

  private makeMat(
    r: number,
    g: number,
    b: number,
    emR = 0,
    emG = 0,
    emB = 0,
    opacity = 1,
  ): pc.StandardMaterial {
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(r, g, b);
    mat.emissive = new pc.Color(emR, emG, emB);
    if (opacity < 1) {
      mat.opacity = opacity;
      mat.blendType = pc.BLEND_NORMAL;
      mat.depthWrite = false;
    }
    mat.update();
    return mat;
  }

  private buildStaticFortress(): void {
    const hw = TACTICAL_CONFIG.arena.halfWidth;
    const hd = TACTICAL_CONFIG.arena.halfDepth;

    // Industrial steel deck floor
    const floor = new pc.Entity('IndustrialDeck');
    floor.addComponent('render', {
      type: 'box',
      material: this.makeMat(0.115, 0.145, 0.185),
      receiveShadows: true,
      castShadows: false,
    });
    floor.setLocalScale(hw * 2, 0.24, hd * 2);
    floor.setPosition(0, -0.12, 0);
    this.app.root.addChild(floor);

    // Subtle tactical grid lines
    const gridMat = this.makeMat(0.22, 0.28, 0.35, 0.08, 0.11, 0.15);
    for (let x = -hw + 4; x < hw; x += 4) {
      const line = new pc.Entity(`GridX_${x}`);
      line.addComponent('render', { type: 'box', material: gridMat, castShadows: false });
      line.setLocalScale(0.06, 0.02, hd * 2);
      line.setPosition(x, 0.012, 0);
      this.app.root.addChild(line);
    }
    for (let z = -hd + 4; z < hd; z += 4) {
      const line = new pc.Entity(`GridZ_${z}`);
      line.addComponent('render', { type: 'box', material: gridMat, castShadows: false });
      line.setLocalScale(hw * 2, 0.02, 0.06);
      line.setPosition(0, 0.012, z);
      this.app.root.addChild(line);
    }

    // North red deployment caution line
    const cautionMat = this.makeMat(0.85, 0.35, 0.1, 0.45, 0.16, 0.04);
    const northLine = new pc.Entity('NorthCautionLine');
    northLine.addComponent('render', { type: 'box', material: cautionMat, castShadows: false });
    northLine.setLocalScale(hw * 2 - 2, 0.03, 0.22);
    northLine.setPosition(0, 0.018, -9.8);
    this.app.root.addChild(northLine);

    // Outer armored perimeter walls
    const wallMat = this.makeMat(0.24, 0.28, 0.34, 0.03, 0.04, 0.05);
    const trimMat = this.makeMat(0.92, 0.58, 0.08, 0.45, 0.26, 0.02);
    const walls = [
      { pos: [0, 0.9, -hd - 0.5], scale: [hw * 2 + 2, 1.8, 1] },
      { pos: [0, 0.9, hd + 0.5], scale: [hw * 2 + 2, 1.8, 1] },
      { pos: [-hw - 0.5, 0.9, 0], scale: [1, 1.8, hd * 2] },
      { pos: [hw + 0.5, 0.9, 0], scale: [1, 1.8, hd * 2] },
    ];
    for (const [idx, w] of walls.entries()) {
      const ent = new pc.Entity(`Wall_${idx}`);
      ent.addComponent('render', { type: 'box', material: wallMat, castShadows: true });
      ent.setPosition(w.pos[0], w.pos[1], w.pos[2]);
      ent.setLocalScale(w.scale[0], w.scale[1], w.scale[2]);
      this.app.root.addChild(ent);

      const trim = new pc.Entity(`WallTrim_${idx}`);
      trim.addComponent('render', { type: 'box', material: trimMat, castShadows: false });
      trim.setPosition(w.pos[0], 1.84, w.pos[2]);
      trim.setLocalScale(w.scale[0], 0.1, w.scale[2]);
      this.app.root.addChild(trim);
    }
  }

  private ensureCoverVisual(c: CoverEntity): CoverVisual {
    const existing = this.coverVisuals.get(c.id);
    if (existing) return existing;

    const root = new pc.Entity(`Cover_${c.id}`);
    let mainMat: pc.StandardMaterial;
    let baseColor: pc.Color;
    let baseEmissive: pc.Color;

    if (c.kind === 'concrete_pillar') {
      baseColor = new pc.Color(0.32, 0.37, 0.44);
      baseEmissive = new pc.Color(0.03, 0.04, 0.05);
      mainMat = this.makeMat(baseColor.r, baseColor.g, baseColor.b, baseEmissive.r, baseEmissive.g, baseEmissive.b);
      const body = new pc.Entity('PillarBody');
      body.addComponent('render', { type: 'box', material: mainMat, castShadows: true });
      body.setLocalScale(c.halfW * 2, c.height, c.halfD * 2);
      body.setLocalPosition(0, c.height * 0.5, 0);
      root.addChild(body);

      // Sleek dark graphite armor cap with thin amber tactical bevel trim (reduces oversized flat yellow top)
      const trim = new pc.Entity('PillarAmberTrim');
      trim.addComponent('render', { type: 'box', material: this.makeMat(0.92, 0.6, 0.12, 0.32, 0.18, 0.02), castShadows: false });
      trim.setLocalScale(c.halfW * 2 + 0.08, 0.1, c.halfD * 2 + 0.08);
      trim.setLocalPosition(0, c.height + 0.05, 0);
      root.addChild(trim);

      const cap = new pc.Entity('PillarArmorCap');
      cap.addComponent('render', { type: 'box', material: this.makeMat(0.19, 0.23, 0.29, 0.02, 0.03, 0.04), castShadows: false });
      cap.setLocalScale(c.halfW * 1.72, 0.14, c.halfD * 1.72);
      cap.setLocalPosition(0, c.height + 0.12, 0);
      root.addChild(cap);
    } else if (c.kind === 'shield_wall') {
      baseColor = new pc.Color(0.08, 0.68, 0.96);
      baseEmissive = new pc.Color(0.05, 0.36, 0.62);
      mainMat = this.makeMat(baseColor.r, baseColor.g, baseColor.b, baseEmissive.r, baseEmissive.g, baseEmissive.b, 0.72);
      const pane = new pc.Entity('ShieldPane');
      pane.addComponent('render', { type: 'box', material: mainMat, castShadows: false });
      pane.setLocalScale(c.halfW * 2, c.height, c.halfD * 2);
      pane.setLocalPosition(0, c.height * 0.5, 0);
      root.addChild(pane);

      const postMat = this.makeMat(0.25, 0.32, 0.42);
      for (const side of [-1, 1]) {
        const post = new pc.Entity(`Post_${side}`);
        post.addComponent('render', { type: 'box', material: postMat, castShadows: true });
        post.setLocalScale(0.36, c.height + 0.18, c.halfD * 2 + 0.18);
        post.setLocalPosition(side * (c.halfW - 0.12), (c.height + 0.18) * 0.5, 0);
        root.addChild(post);
      }
    } else {
      baseColor = new pc.Color(0.86, 0.16, 0.12);
      baseEmissive = new pc.Color(0.28, 0.05, 0.02);
      mainMat = this.makeMat(baseColor.r, baseColor.g, baseColor.b, baseEmissive.r, baseEmissive.g, baseEmissive.b);
      const drum = new pc.Entity('BarrelDrum');
      drum.addComponent('render', { type: 'cylinder', material: mainMat, castShadows: true });
      drum.setLocalScale(c.halfW * 2, c.height, c.halfD * 2);
      drum.setLocalPosition(0, c.height * 0.5, 0);
      root.addChild(drum);

      const stripe = new pc.Entity('HazardStripe');
      stripe.addComponent('render', { type: 'cylinder', material: this.makeMat(0.98, 0.82, 0.12, 0.45, 0.34, 0.02), castShadows: false });
      stripe.setLocalScale(c.halfW * 2.08, 0.28, c.halfD * 2.08);
      stripe.setLocalPosition(0, c.height * 0.55, 0);
      root.addChild(stripe);
    }

    root.setPosition(c.x, 0, c.z);
    this.app.root.addChild(root);
    const visual: CoverVisual = { root, mainMat, baseColor, baseEmissive };
    this.coverVisuals.set(c.id, visual);
    return visual;
  }

  private createEnemyVisual(e: EnemyEntity): EnemyVisual {
    const root = new pc.Entity(`Enemy_${e.id}`);
    let body: pc.Entity;
    let coreMat: pc.StandardMaterial;
    const ownedMats: pc.StandardMaterial[] = [];
    let shieldNode: pc.Entity | undefined;
    let p2Ring: pc.Entity | undefined;
    let telegraphBeam: pc.Entity | undefined;
    let fuseRing: pc.Entity | undefined;

    if (e.kind === 'flanker') {
      coreMat = this.makeMat(0.94, 0.36, 0.16, 0.26, 0.08, 0.03);
      ownedMats.push(coreMat);
      body = new pc.Entity('FlankerBody');
      body.addComponent('render', { type: 'box', material: coreMat, castShadows: true });
      body.setLocalScale(1.15, 1.15, 1.15);
      body.setLocalPosition(0, 0.62, 0);
      root.addChild(body);
    } else if (e.kind === 'sniper') {
      coreMat = this.makeMat(0.76, 0.18, 0.88, 0.32, 0.06, 0.42);
      ownedMats.push(coreMat);
      body = new pc.Entity('SniperBody');
      body.addComponent('render', { type: 'cone', material: coreMat, castShadows: true });
      body.setLocalScale(1.15, 1.45, 1.15);
      body.setLocalPosition(0, 0.72, 0);
      root.addChild(body);

      const teleMat = this.makeMat(1.0, 0.1, 0.18, 1.0, 0.08, 0.15, 0.85);
      ownedMats.push(teleMat);
      telegraphBeam = new pc.Entity('SniperTelegraph');
      telegraphBeam.addComponent('render', {
        type: 'box',
        material: teleMat,
        castShadows: false,
      });
      telegraphBeam.enabled = false;
      this.app.root.addChild(telegraphBeam);
    } else if (e.kind === 'sapper') {
      coreMat = this.makeMat(0.98, 0.76, 0.08, 0.48, 0.32, 0.02);
      ownedMats.push(coreMat);
      body = new pc.Entity('SapperBody');
      body.addComponent('render', { type: 'sphere', material: coreMat, castShadows: true });
      body.setLocalScale(1.18, 1.18, 1.18);
      body.setLocalPosition(0, 0.62, 0);
      root.addChild(body);

      const fuseMat = this.makeMat(1.0, 0.16, 0.12, 0.95, 0.1, 0.08, 0.35);
      ownedMats.push(fuseMat);
      fuseRing = new pc.Entity('SapperFuseRing');
      fuseRing.addComponent('render', {
        type: 'cylinder',
        material: fuseMat,
        castShadows: false,
      });
      const d = TACTICAL_CONFIG.enemies.sapper.explosionRadius * 2;
      fuseRing.setLocalScale(d, 0.06, d);
      fuseRing.setLocalPosition(0, 0.05, 0);
      fuseRing.enabled = false;
      root.addChild(fuseRing);
    } else if (e.kind === 'heavy') {
      coreMat = this.makeMat(0.22, 0.38, 0.64, 0.06, 0.14, 0.28);
      ownedMats.push(coreMat);
      body = new pc.Entity('HeavyBody');
      body.addComponent('render', { type: 'box', material: coreMat, castShadows: true });
      body.setLocalScale(1.65, 1.65, 1.65);
      body.setLocalPosition(0, 0.85, 0);
      root.addChild(body);

      // Prominent frontal ballistic energy shield (visually marks ±60° 75% damage reduction arc)
      const shieldMat = this.makeMat(0.22, 0.88, 1.0, 0.16, 0.68, 0.92, 0.82);
      ownedMats.push(shieldMat);
      shieldNode = new pc.Entity('HeavyFrontShield');
      shieldNode.addComponent('render', {
        type: 'box',
        material: shieldMat,
        castShadows: false,
      });
      shieldNode.setLocalScale(0.24, 1.6, 2.05);
      shieldNode.setLocalPosition(1.12, 0.85, 0);
      root.addChild(shieldNode);
    } else {
      // WARDEN-IX Dual-Phase Boss
      coreMat = this.makeMat(0.95, 0.68, 0.12, 0.65, 0.42, 0.06);
      ownedMats.push(coreMat);
      body = new pc.Entity('BossCore');
      body.addComponent('render', { type: 'box', material: coreMat, castShadows: true });
      body.setLocalScale(2.6, 2.2, 2.6);
      body.setLocalPosition(0, 1.15, 0);
      root.addChild(body);

      const turretMat = this.makeMat(0.2, 0.24, 0.3, 0.05, 0.06, 0.08);
      ownedMats.push(turretMat);
      for (const side of [-1, 1]) {
        const pod = new pc.Entity(`BossPod_${side}`);
        pod.addComponent('render', { type: 'box', material: turretMat, castShadows: true });
        pod.setLocalScale(1.1, 0.75, 0.75);
        pod.setLocalPosition(0.9, 1.65, side * 1.45);
        root.addChild(pod);
      }

      // Overdrive crimson ring shown in Phase 2
      const p2Mat = this.makeMat(1.0, 0.14, 0.2, 1.0, 0.12, 0.16, 0.85);
      ownedMats.push(p2Mat);
      p2Ring = new pc.Entity('BossPhase2Ring');
      p2Ring.addComponent('render', {
        type: 'torus',
        material: p2Mat,
        castShadows: false,
      });
      p2Ring.setLocalScale(4.2, 4.2, 4.2);
      p2Ring.setLocalPosition(0, 1.1, 0);
      p2Ring.enabled = false;
      root.addChild(p2Ring);

      const bossTeleMat = this.makeMat(1.0, 0.22, 0.08, 1.0, 0.18, 0.06, 0.85);
      ownedMats.push(bossTeleMat);
      telegraphBeam = new pc.Entity('BossTelegraph');
      telegraphBeam.addComponent('render', {
        type: 'box',
        material: bossTeleMat,
        castShadows: false,
      });
      telegraphBeam.enabled = false;
      this.app.root.addChild(telegraphBeam);
    }

    this.app.root.addChild(root);
    return { root, body, coreMat, ownedMats, shieldNode, p2Ring, telegraphBeam, fuseRing };
  }

  private destroyEnemyVisual(v: EnemyVisual): void {
    v.telegraphBeam?.destroy();
    v.root.destroy();
    for (const m of v.ownedMats) m.destroy();
  }

  resetDynamicVisuals(): void {
    for (const v of this.enemyVisuals.values()) {
      this.destroyEnemyVisual(v);
    }
    this.enemyVisuals.clear();

    for (const ent of this.bulletVisuals.values()) ent.destroy();
    this.bulletVisuals.clear();

    for (const ent of this.beamVisuals.values()) ent.destroy();
    this.beamVisuals.clear();

    for (const ex of this.explosionVisuals.values()) {
      ex.ent.destroy();
      ex.mat.destroy();
      ex.coreMat.destroy();
    }
    this.explosionVisuals.clear();

    for (const ent of this.medkitVisuals.values()) ent.destroy();
    this.medkitVisuals.clear();

    for (const ent of this.spawnRingVisuals.values()) ent.destroy();
    this.spawnRingVisuals.clear();

    this.shakeTimer = 0;
    this.shakeStrength = 0;
    this.camX = 0;
    this.camZ = 14;
  }

  triggerEvents(events: readonly SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'barrel_explode' || ev.type === 'boss_phase2' || ev.type === 'sapper_explode') {
        this.shakeTimer = 0.26;
        this.shakeStrength = Math.max(this.shakeStrength, 0.45 * (ev.intensity ?? 1));
      } else if (ev.type === 'player_hit' || ev.type === 'shot_railgun') {
        this.shakeTimer = Math.max(this.shakeTimer, 0.12);
        this.shakeStrength = Math.max(this.shakeStrength, 0.22);
      }
    }
  }

  projectWorldToScreen(x: number, y: number, z: number): { sx: number; sy: number } | null {
    const camComp = this.camera.camera;
    if (!camComp) return null;
    const sp = camComp.worldToScreen(new pc.Vec3(x, y, z));
    if (sp.z <= 0) return null;
    return { sx: Number(sp.x.toFixed(1)), sy: Number(sp.y.toFixed(1)) };
  }

  screenToGround(screenX: number, screenY: number): { x: number; z: number } | null {
    const camComp = this.camera.camera;
    if (!camComp) return null;
    const from = camComp.screenToWorld(screenX, screenY, camComp.nearClip);
    const to = camComp.screenToWorld(screenX, screenY, camComp.farClip);
    const dir = new pc.Vec3().sub2(to, from);
    if (Math.abs(dir.y) < 1e-5) return null;
    const t = -from.y / dir.y;
    if (t < 0) return null;
    return {
      x: from.x + dir.x * t,
      z: from.z + dir.z * t,
    };
  }

  private setWeaponColor(weapon: WeaponId): void {
    if (weapon === 'carbine') {
      this.barrelMat.diffuse.set(0.96, 0.68, 0.16);
      this.barrelMat.emissive.set(0.4, 0.24, 0.04);
    } else if (weapon === 'plasma') {
      this.barrelMat.diffuse.set(0.18, 0.82, 1.0);
      this.barrelMat.emissive.set(0.1, 0.52, 0.72);
    } else {
      this.barrelMat.diffuse.set(0.58, 0.96, 1.0);
      this.barrelMat.emissive.set(0.28, 0.72, 0.85);
    }
    this.barrelMat.update();
  }

  sync(world: TacticalWorld, dt: number, aimWorldX: number, aimWorldZ: number): ScreenBarProjection[] {
    this.animClock += dt;
    const p = world.player;

    // 1. Player & turret
    this.playerRoot.setPosition(p.x, 0, p.z);
    const yawDeg = (-p.aimRad * 180) / Math.PI;
    this.playerTurret.setLocalEulerAngles(0, yawDeg, 0);
    this.setWeaponColor(p.weapon);

    this.rollShieldRoot.enabled = p.rolling;
    if (this.rollShieldRoot.enabled) {
      this.rollShieldRoot.setLocalEulerAngles(0, this.animClock * 420, 0);
    }

    this.crosshairRoot.setPosition(aimWorldX, 0.08, aimWorldZ);
    this.crosshairRoot.setLocalEulerAngles(0, this.animClock * 90, 0);

    // 2. Camera smooth follow with look-ahead & high framing clearance
    const lookAheadX = Math.cos(p.aimRad) * 1.8;
    const lookAheadZ = Math.sin(p.aimRad) * 1.4;
    const targetCamX = Math.max(-10, Math.min(10, p.x * 0.55 + lookAheadX));
    const targetCamZ = Math.max(-2, Math.min(18, p.z * 0.52 + 12.2 + lookAheadZ));
    const smooth = 1 - Math.exp(-dt * 6.5);
    this.camX += (targetCamX - this.camX) * smooth;
    this.camZ += (targetCamZ - this.camZ) * smooth;

    let sx = 0;
    let sz = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      sx = Math.sin(this.animClock * 70) * this.shakeStrength * (this.shakeTimer / 0.26);
      sz = Math.cos(this.animClock * 85) * this.shakeStrength * (this.shakeTimer / 0.26);
    }
    this.camera.setPosition(this.camX + sx, 30.5, this.camZ + 11.8 + sz);
    this.camera.lookAt(this.camX * 0.72, 0, this.camZ - 9.2);

    // 3. Tactical Covers
    const bars: ScreenBarProjection[] = [];
    const camComp = this.camera.camera!;
    const canvasW = this.app.graphicsDevice.canvas.clientWidth || 1280;
    const canvasH = this.app.graphicsDevice.canvas.clientHeight || 720;
    const bossActive = world.enemies.some((e) => e.active && e.kind === 'boss');
    const isWorldBarClear = (sx: number, sy: number): boolean => {
      if (sx < 40 || sx > canvasW - 40 || sy < 64 || sy > canvasH - 86) return false;
      // Keep projected world bars clear of top-left / top-right / boss glass HUD panels
      if (sx <= 278 && sy <= 178) return false;
      if (sx >= canvasW - 292 && sy <= 136) return false;
      if (bossActive && sx >= canvasW * 0.5 - 202 && sx <= canvasW * 0.5 + 202 && sy <= 94) return false;
      return true;
    };

    for (const c of world.covers) {
      const vis = this.ensureCoverVisual(c);
      vis.root.enabled = c.intact;
      if (!c.intact) continue;

      if (c.kind === 'shield_wall') {
        const ratio = c.maxHp > 0 ? c.hp / c.maxHp : 1;
        if (c.hitFlash > 0) {
          vis.mainMat.emissive.set(0.85, 0.95, 1.0);
        } else {
          vis.mainMat.diffuse.set(0.08 + (1 - ratio) * 0.85, 0.68 * ratio + 0.12, 0.96 * ratio + 0.1);
          vis.mainMat.emissive.set(0.05 + (1 - ratio) * 0.55, 0.36 * ratio, 0.62 * ratio);
        }
        vis.mainMat.update();

        if (ratio < 0.999) {
          const sp = camComp.worldToScreen(new pc.Vec3(c.x, c.height + 0.45, c.z));
          if (sp.z > 0 && isWorldBarClear(sp.x, sp.y)) {
            bars.push({ id: `cov_${c.id}`, screenX: sp.x, screenY: sp.y, ratio, variant: 'shield' });
          }
        }
      } else if (c.kind === 'fuel_barrel') {
        if (c.detonateTimer > 0 || c.hitFlash > 0) {
          const pulse = Math.sin(this.animClock * 50) > 0 ? 1.0 : 0.35;
          vis.mainMat.emissive.set(pulse, pulse * 0.45, 0.05);
        } else {
          vis.mainMat.emissive.copy(vis.baseEmissive);
        }
        vis.mainMat.update();
      }
    }

    // 4. Enemies
    const aliveEnemyIds = new Set<number>();
    for (const e of world.enemies) {
      if (!e.active) continue;
      aliveEnemyIds.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        vis = this.createEnemyVisual(e);
        this.enemyVisuals.set(e.id, vis);
      }
      vis.root.setPosition(e.x, 0, e.z);
      vis.root.setLocalEulerAngles(0, (-e.facingRad * 180) / Math.PI, 0);

      // Boss Phase 2 overdrive material + ring
      if (e.kind === 'boss') {
        if (e.phase === 2) {
          vis.coreMat.diffuse.set(1.0, 0.14, 0.18);
          vis.coreMat.emissive.set(0.95, 0.12, 0.14);
          if (vis.p2Ring) {
            vis.p2Ring.enabled = true;
            vis.p2Ring.setLocalEulerAngles(25, this.animClock * 240, 0);
          }
        } else {
          vis.coreMat.diffuse.set(0.95, 0.68, 0.12);
          vis.coreMat.emissive.set(0.55, 0.35, 0.05);
        }
        if (e.hitFlash > 0) vis.coreMat.emissive.set(1.0, 0.95, 0.9);
        vis.coreMat.update();
      } else if (e.hitFlash > 0) {
        vis.coreMat.emissive.set(1.0, 0.95, 0.85);
        vis.coreMat.update();
      } else {
        this.restoreEnemyEmissive(e.kind, vis.coreMat);
      }

      // Sniper / Boss red warning laser line during 0.9s telegraph (clipped strictly against solid covers)
      if (vis.telegraphBeam) {
        if (e.telegraphTimer > 0) {
          vis.telegraphBeam.enabled = true;
          let bestT = 1.0;
          for (const c of world.covers) {
            if (!c.intact || c.kind === 'fuel_barrel') continue;
            const t = segmentAabbHitT(e.x, e.z, e.telegraphTargetX, e.telegraphTargetZ, c, 0.04);
            if (t !== null && t < bestT) bestT = t;
          }
          const tx = e.x + (e.telegraphTargetX - e.x) * bestT;
          const tz = e.z + (e.telegraphTargetZ - e.z) * bestT;
          const dx = tx - e.x;
          const dz = tz - e.z;
          const len = Math.max(0.2, Math.hypot(dx, dz));
          const angDeg = (-Math.atan2(dz, dx) * 180) / Math.PI;
          const thickness = e.telegraphTimer < 0.25 ? 0.16 : 0.09;
          vis.telegraphBeam.setPosition(e.x + dx * 0.5, 0.95, e.z + dz * 0.5);
          vis.telegraphBeam.setEulerAngles(0, angDeg, 0);
          vis.telegraphBeam.setLocalScale(len, thickness, thickness);
        } else {
          vis.telegraphBeam.enabled = false;
        }
      }

      // Sapper pulsing red detonation radius ring
      if (vis.fuseRing) {
        vis.fuseRing.enabled = e.telegraphTimer > 0;
        if (vis.fuseRing.enabled) {
          const pulse = 0.88 + 0.16 * Math.sin(this.animClock * 36);
          const d = TACTICAL_CONFIG.enemies.sapper.explosionRadius * 2 * pulse;
          vis.fuseRing.setLocalScale(d, 0.07, d);
        }
      }

      // Project world HP bar for non-boss enemies
      if (e.kind !== 'boss') {
        const yOff = e.kind === 'heavy' ? 2.25 : 1.75;
        const sp = camComp.worldToScreen(new pc.Vec3(e.x, yOff, e.z));
        if (sp.z > 0 && isWorldBarClear(sp.x, sp.y)) {
          bars.push({
            id: `en_${e.id}`,
            screenX: sp.x,
            screenY: sp.y,
            ratio: Math.max(0, e.hp / e.maxHp),
            variant: e.kind === 'heavy' ? 'heavy' : 'enemy',
          });
        }
      }
    }

    for (const [id, vis] of this.enemyVisuals.entries()) {
      if (!aliveEnemyIds.has(id)) {
        this.destroyEnemyVisual(vis);
        this.enemyVisuals.delete(id);
      }
    }

    // 5. Projectiles
    const aliveBullets = new Set<number>();
    for (const b of world.projectiles) {
      if (!b.active) continue;
      aliveBullets.add(b.id);
      let ent = this.bulletVisuals.get(b.id);
      if (!ent) {
        ent = new pc.Entity(`Bullet_${b.id}`);
        const mat =
          b.colorKind === 'carbine'
            ? this.matBulletCarbine
            : b.colorKind === 'plasma'
              ? this.matBulletPlasma
              : b.colorKind === 'enemy_sniper'
                ? this.matBulletSniper
                : b.colorKind === 'enemy_boss'
                  ? this.matBulletBoss
                  : this.matBulletEnemy;
        ent.addComponent('render', { type: 'sphere', material: mat, castShadows: false });
        const s = b.radius * 2.5;
        ent.setLocalScale(s, s, s);
        this.app.root.addChild(ent);
        this.bulletVisuals.set(b.id, ent);
      }
      ent.setPosition(b.x, 0.85, b.z);
    }
    for (const [id, ent] of this.bulletVisuals.entries()) {
      if (!aliveBullets.has(id)) {
        ent.destroy();
        this.bulletVisuals.delete(id);
      }
    }

    // 6. Instant Beams (Player Railgun / Sniper / Boss Laser)
    const aliveBeams = new Set<number>();
    for (const bm of world.beams) {
      aliveBeams.add(bm.id);
      let ent = this.beamVisuals.get(bm.id);
      if (!ent) {
        ent = new pc.Entity(`Beam_${bm.id}`);
        const mat =
          bm.kind === 'player_rail'
            ? this.matBeamPlayer
            : bm.kind === 'boss_laser'
              ? this.matBeamBoss
              : this.matBeamSniper;
        ent.addComponent('render', { type: 'box', material: mat, castShadows: false });
        this.app.root.addChild(ent);
        this.beamVisuals.set(bm.id, ent);
      }
      let vx2 = bm.x2;
      let vz2 = bm.z2;
      if (bm.kind === 'player_rail') {
        // Keep rendered railgun beam strictly inset inside visible viewport edges (0px canvas edge overflow)
        const margin = 14;
        const inViewport = (wx: number, wz: number): boolean => {
          const sp = camComp.worldToScreen(new pc.Vec3(wx, 0.96, wz));
          return sp.z > 0 && sp.x >= margin && sp.x <= canvasW - margin && sp.y >= margin && sp.y <= canvasH - margin;
        };
        if (!inViewport(vx2, vz2) && inViewport(bm.x1, bm.z1)) {
          let lo = 0;
          let hi = 1;
          for (let k = 0; k < 12; k++) {
            const mid = (lo + hi) * 0.5;
            const mx = bm.x1 + (bm.x2 - bm.x1) * mid;
            const mz = bm.z1 + (bm.z2 - bm.z1) * mid;
            if (inViewport(mx, mz)) lo = mid;
            else hi = mid;
          }
          vx2 = bm.x1 + (bm.x2 - bm.x1) * lo;
          vz2 = bm.z1 + (bm.z2 - bm.z1) * lo;
        }
      }
      const dx = vx2 - bm.x1;
      const dz = vz2 - bm.z1;
      const len = Math.max(0.1, Math.hypot(dx, dz));
      const angDeg = (-Math.atan2(dz, dx) * 180) / Math.PI;
      const fade = Math.max(0.25, bm.timer / bm.maxTimer);
      const thick = (bm.kind === 'player_rail' ? 0.34 : 0.28) * fade;
      ent.setPosition(bm.x1 + dx * 0.5, 0.96, bm.z1 + dz * 0.5);
      ent.setEulerAngles(0, angDeg, 0);
      ent.setLocalScale(len, thick, thick);
    }
    for (const [id, ent] of this.beamVisuals.entries()) {
      if (!aliveBeams.has(id)) {
        ent.destroy();
        this.beamVisuals.delete(id);
      }
    }

    // 7. Explosions (Volumetric core fireball + expanding ground shockwave ring)
    const aliveExp = new Set<number>();
    for (const ex of world.explosions) {
      aliveExp.add(ex.id);
      let item = this.explosionVisuals.get(ex.id);
      if (!item) {
        const ent = new pc.Entity(`Exp_${ex.id}`);
        const mat =
          ex.kind === 'shield_break'
            ? this.makeMat(0.25, 0.85, 1.0, 0.2, 0.8, 1.0, 0.72)
            : ex.kind === 'plasma'
              ? this.makeMat(0.15, 0.82, 1.0, 0.12, 0.72, 1.0, 0.6)
              : ex.kind === 'boss_shockwave'
                ? this.makeMat(1.0, 0.18, 0.24, 1.0, 0.12, 0.18, 0.68)
                : this.makeMat(1.0, 0.42, 0.08, 1.0, 0.34, 0.04, 0.75);
        const coreMat =
          ex.kind === 'shield_break' || ex.kind === 'plasma'
            ? this.makeMat(0.55, 0.96, 1.0, 0.45, 0.92, 1.0, 0.82)
            : ex.kind === 'boss_shockwave'
              ? this.makeMat(1.0, 0.35, 0.25, 1.0, 0.22, 0.15, 0.82)
              : this.makeMat(1.0, 0.76, 0.16, 1.0, 0.62, 0.1, 0.86);

        const disc = new pc.Entity('ExpDisc');
        disc.addComponent('render', { type: 'cylinder', material: mat, castShadows: false });
        ent.addChild(disc);

        const ring = new pc.Entity('ExpRing');
        ring.addComponent('render', { type: 'torus', material: coreMat, castShadows: false });
        ring.setLocalPosition(0, 0.28, 0);
        ent.addChild(ring);

        const core = new pc.Entity('ExpCore');
        core.addComponent('render', { type: 'sphere', material: coreMat, castShadows: false });
        core.setLocalPosition(0, 0.72, 0);
        ent.addChild(core);

        this.app.root.addChild(ent);
        item = { ent, ring, core, mat, coreMat };
        this.explosionVisuals.set(ex.id, item);
      }
      const progress = 1 - ex.timer / ex.maxTimer;
      const curR = ex.radius * (0.38 + 0.62 * progress);
      item.ent.setPosition(ex.x, 0.12, ex.z);
      const disc = item.ent.children[0] as pc.Entity;
      disc.setLocalScale(curR * 2, 0.2 * (1 - progress * 0.45), curR * 2);
      item.ring.setLocalScale(curR * 1.92, curR * 1.92, curR * 1.92);
      const coreScale = ex.radius * (0.68 - 0.36 * progress);
      item.core.setLocalScale(coreScale, coreScale * 0.85, coreScale);
      item.mat.opacity = Math.max(0.12, (1 - progress) * 0.72);
      item.mat.update();
      item.coreMat.opacity = Math.max(0.14, (1 - progress) * 0.88);
      item.coreMat.update();
    }
    for (const [id, item] of this.explosionVisuals.entries()) {
      if (!aliveExp.has(id)) {
        item.ent.destroy();
        item.mat.destroy();
        item.coreMat.destroy();
        this.explosionVisuals.delete(id);
      }
    }

    // 8. Medkits
    const aliveMed = new Set<number>();
    for (const m of world.medkits) {
      if (!m.active) continue;
      aliveMed.add(m.id);
      let ent = this.medkitVisuals.get(m.id);
      if (!ent) {
        ent = new pc.Entity(`Medkit_${m.id}`);
        const box = new pc.Entity('MedBox');
        box.addComponent('render', { type: 'box', material: this.matMedkit, castShadows: false });
        box.setLocalScale(0.9, 0.55, 0.9);
        ent.addChild(box);
        const halo = new pc.Entity('MedHalo');
        halo.addComponent('render', {
          type: 'torus',
          material: this.matMedkitHalo,
          castShadows: false,
        });
        halo.setLocalScale(1.45, 1.45, 1.45);
        ent.addChild(halo);
        this.app.root.addChild(ent);
        this.medkitVisuals.set(m.id, ent);
      }
      ent.setPosition(m.x, 0.45 + Math.sin(this.animClock * 4.5) * 0.12, m.z);
      ent.setEulerAngles(0, this.animClock * 110, 0);
    }
    for (const [id, ent] of this.medkitVisuals.entries()) {
      if (!aliveMed.has(id)) {
        ent.destroy();
        this.medkitVisuals.delete(id);
      }
    }

    // 9. Spawn Warning Rings
    const aliveSpawns = new Set<number>();
    for (const sp of world.pendingSpawns) {
      if (!sp.telegraphActive) continue;
      aliveSpawns.add(sp.id);
      let ent = this.spawnRingVisuals.get(sp.id);
      if (!ent) {
        ent = new pc.Entity(`SpawnRing_${sp.id}`);
        ent.addComponent('render', { type: 'torus', material: this.matSpawnRing, castShadows: false });
        this.app.root.addChild(ent);
        this.spawnRingVisuals.set(sp.id, ent);
      }
      const scale = sp.kind === 'boss' ? 3.2 : 1.7;
      const pulse = 0.8 + 0.25 * Math.sin(this.animClock * 18);
      ent.setPosition(sp.x, 0.08, sp.z);
      ent.setLocalScale(scale * pulse, scale * pulse, scale * pulse);
    }
    for (const [id, ent] of this.spawnRingVisuals.entries()) {
      if (!aliveSpawns.has(id)) {
        ent.destroy();
        this.spawnRingVisuals.delete(id);
      }
    }

    return bars;
  }

  private restoreEnemyEmissive(kind: EnemyKind, mat: pc.StandardMaterial): void {
    if (kind === 'flanker') mat.emissive.set(0.26, 0.08, 0.03);
    else if (kind === 'sniper') mat.emissive.set(0.32, 0.06, 0.42);
    else if (kind === 'sapper') mat.emissive.set(0.48, 0.32, 0.02);
    else if (kind === 'heavy') mat.emissive.set(0.06, 0.14, 0.28);
    mat.update();
  }
}
