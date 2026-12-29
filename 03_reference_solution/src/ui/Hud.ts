import type { ScreenBarProjection } from '../pc/TacticalArena3D';
import { TACTICAL_CONFIG, type WeaponId } from '../sim/config';
import type { GameStateSnapshot } from '../sim/types';

export interface HudCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onSelectWeapon: (w: WeaponId) => void;
}

export class Hud {
  private readonly hudRoot = document.getElementById('hud-root')!;
  private readonly worldBars = document.getElementById('world-bars')!;
  private readonly hitVignette = document.getElementById('hit-vignette')!;
  private readonly overlayLoading = document.getElementById('overlay-loading')!;
  private readonly loadingTitle = document.getElementById('loading-title')!;
  private readonly loadingMsg = document.getElementById('loading-msg')!;
  private readonly overlayTitle = document.getElementById('overlay-title')!;
  private readonly overlayPause = document.getElementById('overlay-pause')!;
  private readonly overlayResult = document.getElementById('overlay-result')!;

  private readonly hpText = document.getElementById('hud-hp')!;
  private readonly critBadge = document.getElementById('hud-critical')!;
  private readonly barHp = document.getElementById('bar-hp')!;
  private readonly staminaText = document.getElementById('hud-stamina')!;
  private readonly barStamina = document.getElementById('bar-stamina')!;
  private readonly resLabel = document.getElementById('hud-resource-label')!;
  private readonly ammoText = document.getElementById('hud-ammo')!;
  private readonly barResource = document.getElementById('bar-resource')!;

  private readonly bossBox = document.getElementById('hud-boss-bar')!;
  private readonly bossPhaseTag = document.getElementById('boss-phase-tag')!;
  private readonly barBoss = document.getElementById('bar-boss')!;

  private readonly sectorText = document.getElementById('hud-sector')!;
  private readonly scoreText = document.getElementById('hud-score')!;
  private readonly comboText = document.getElementById('hud-combo')!;
  private readonly hostilesText = document.getElementById('hud-hostiles')!;
  private readonly barCombo = document.getElementById('bar-combo')!;
  private readonly btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private readonly btnPause = document.getElementById('btn-pause') as HTMLButtonElement;

  private readonly resultBadge = document.getElementById('result-badge')!;
  private readonly resultTitle = document.getElementById('result-title')!;
  private readonly resultDesc = document.getElementById('result-desc')!;
  private readonly resultStats = document.getElementById('result-stats')!;

  private readonly weaponButtons: Record<WeaponId, HTMLButtonElement> = {
    carbine: document.getElementById('btn-w-carbine') as HTMLButtonElement,
    plasma: document.getElementById('btn-w-plasma') as HTMLButtonElement,
    railgun: document.getElementById('btn-w-railgun') as HTMLButtonElement,
  };

  private readonly barPool = new Map<string, HTMLDivElement>();
  private hitFlashTimer: number | null = null;
  private lastMode = '';

  constructor(callbacks: HudCallbacks) {
    const bindBtn = (id: string, fn: () => void) => {
      const btn = document.getElementById(id) as HTMLButtonElement;
      btn.addEventListener('click', () => {
        btn.blur();
        fn();
      });
    };
    bindBtn('btn-start', callbacks.onStart);
    bindBtn('btn-resume', callbacks.onResume);
    bindBtn('btn-restart', callbacks.onRestart);
    bindBtn('btn-pause-restart', callbacks.onRestart);
    bindBtn('btn-pause', callbacks.onTogglePause);
    bindBtn('btn-mute', callbacks.onToggleMute);

    for (const w of ['carbine', 'plasma', 'railgun'] as const) {
      const btn = this.weaponButtons[w];
      btn.addEventListener('click', () => {
        btn.blur();
        callbacks.onSelectWeapon(w);
      });
    }
  }

  hideLoading(): void {
    this.overlayLoading.classList.add('hidden');
  }

  showFatalError(message: string): void {
    this.overlayLoading.classList.remove('hidden');
    this.loadingTitle.textContent = 'WEBGL INITIALIZATION FAILED';
    this.loadingMsg.textContent = message;
  }

  reset(): void {
    for (const el of this.barPool.values()) el.remove();
    this.barPool.clear();
    if (this.hitFlashTimer !== null) {
      window.clearTimeout(this.hitFlashTimer);
      this.hitFlashTimer = null;
    }
    this.hitVignette.classList.remove('flash');
    this.lastMode = '';
  }

  triggerHitFlash(): void {
    if (this.hitFlashTimer !== null) {
      window.clearTimeout(this.hitFlashTimer);
    }
    this.hitVignette.classList.add('flash');
    this.hitFlashTimer = window.setTimeout(() => {
      this.hitVignette.classList.remove('flash');
      this.hitFlashTimer = null;
    }, 180);
  }

  render(snap: GameStateSnapshot, worldBars: readonly ScreenBarProjection[]): void {
    const inHud = snap.mode === 'playing' || snap.mode === 'paused';
    this.hudRoot.classList.toggle('hud-hidden', !inHud);
    this.overlayTitle.classList.toggle('hidden', snap.mode !== 'title');
    this.overlayPause.classList.toggle('hidden', snap.mode !== 'paused');
    this.overlayResult.classList.toggle('hidden', snap.mode !== 'victory' && snap.mode !== 'gameover');

    const p = snap.player;
    const hpRatio = Math.max(0, Math.min(1, p.hp / p.maxHp));
    this.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    this.barHp.style.width = `${(hpRatio * 100).toFixed(1)}%`;
    this.barHp.classList.toggle('low', p.hp <= 30);
    this.critBadge.classList.toggle('hidden', p.hp > 30);

    const stamRatio = Math.max(0, Math.min(1, p.stamina / p.maxStamina));
    this.staminaText.textContent = `${Math.floor(p.stamina)}`;
    this.barStamina.style.width = `${(stamRatio * 100).toFixed(1)}%`;

    if (p.weapon === 'plasma') {
      this.resLabel.textContent = p.overheated ? 'OVERHEATED!' : 'PLASMA HEAT';
      this.ammoText.textContent = p.overheated
        ? `LOCK ${p.overheatTimer.toFixed(1)}s`
        : `${Math.round(p.heat)}%`;
      this.barResource.className = 'bar-fill bar-heat';
      this.barResource.style.width = `${Math.min(100, (p.heat / p.maxHeat) * 100).toFixed(1)}%`;
    } else {
      this.resLabel.textContent = p.reloading ? 'RELOADING...' : 'MAGAZINE';
      this.ammoText.textContent = p.reloading
        ? `${p.reloadTimer.toFixed(1)}s`
        : `${p.ammo} / ${p.maxAmmo}`;
      this.barResource.className = 'bar-fill bar-ammo';
      const r = p.maxAmmo > 0 ? (p.ammo / p.maxAmmo) * 100 : 0;
      this.barResource.style.width = `${r.toFixed(1)}%`;
    }

    this.sectorText.textContent = `SECTOR ${snap.sector} / ${TACTICAL_CONFIG.sectors.length}`;
    this.scoreText.textContent = String(snap.score);
    this.comboText.textContent = `${snap.combo.toFixed(2)}x`;
    this.hostilesText.textContent = String(snap.enemies.length + snap.pendingSpawns);
    this.barCombo.style.width = `${((snap.comboTimer / TACTICAL_CONFIG.combo.windowSec) * 100).toFixed(1)}%`;
    this.btnMute.textContent = snap.muted ? 'SFX OFF' : 'SFX ON';
    this.btnPause.textContent = snap.mode === 'paused' ? 'RESUME' : 'PAUSE';

    for (const w of ['carbine', 'plasma', 'railgun'] as const) {
      this.weaponButtons[w].classList.toggle('active', p.weapon === w);
    }

    // Boss bar
    this.bossBox.classList.toggle('hidden', !snap.boss.active);
    if (snap.boss.active) {
      const bRatio = Math.max(0, Math.min(1, snap.boss.hp / snap.boss.maxHp));
      this.barBoss.style.width = `${(bRatio * 100).toFixed(1)}%`;
      this.barBoss.className = `bar-fill ${snap.boss.phase === 2 ? 'bar-boss-p2' : 'bar-boss-p1'}`;
      this.bossPhaseTag.textContent = snap.boss.phase === 2 ? 'PHASE 2 // OVERDRIVE' : 'PHASE 1';
      this.bossPhaseTag.classList.toggle('phase-2', snap.boss.phase === 2);
    }

    // Update result screen once upon entering victory / gameover
    if ((snap.mode === 'victory' || snap.mode === 'gameover') && this.lastMode !== snap.mode) {
      const win = snap.mode === 'victory';
      this.resultBadge.textContent = win ? 'CITADEL CLEARED // VICTORY' : 'ARMOR DESTROYED // KIA';
      this.resultTitle.textContent = win ? '清剿胜利 MISSION COMPLETE' : '机体损毁 MISSION FAILED';
      this.resultDesc.textContent = win
        ? 'WARDEN-IX 指挥机甲已摧毁，三个战术扇区全部肃清。'
        : `在 Sector ${snap.sector} 遭遇敌军交叉火力击毁，按 R 或点击下方重新部署。`;
      this.resultStats.innerHTML = `
        <div class="stat-box"><span>SCORE</span><strong>${snap.score}</strong></div>
        <div class="stat-box"><span>KILLS</span><strong>${snap.kills}</strong></div>
        <div class="stat-box"><span>TIME</span><strong>${snap.elapsedSec.toFixed(1)}s</strong></div>
        <div class="stat-box"><span>SHIELDS BROKEN</span><strong>${snap.stats.shieldWallsBroken}</strong></div>
        <div class="stat-box"><span>BARREL BLASTS</span><strong>${snap.stats.barrelsDetonated} (链${snap.stats.chainDetonations})</strong></div>
        <div class="stat-box"><span>BOSS PHASE 2</span><strong>${snap.stats.bossPhase2Triggered ? 'YES' : 'NO'}</strong></div>
      `;
    }
    this.lastMode = snap.mode;

    // World projected HP bars (only during active play)
    const activeIds = new Set<string>();
    if (snap.mode === 'playing') {
      for (const b of worldBars) {
        activeIds.add(b.id);
        let el = this.barPool.get(b.id);
        if (!el) {
          el = document.createElement('div');
          el.className = `world-bar world-bar-${b.variant}`;
          const fill = document.createElement('div');
          fill.className = 'world-bar-fill';
          el.appendChild(fill);
          this.worldBars.appendChild(el);
          this.barPool.set(b.id, el);
        }
        el.style.left = `${b.screenX.toFixed(1)}px`;
        el.style.top = `${b.screenY.toFixed(1)}px`;
        (el.firstElementChild as HTMLDivElement).style.width = `${(b.ratio * 100).toFixed(1)}%`;
      }
    }
    for (const [id, el] of this.barPool.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.barPool.delete(id);
      }
    }
  }
}
