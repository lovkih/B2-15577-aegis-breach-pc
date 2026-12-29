import type { SimEvent } from '../sim/types';

/**
 * Pure procedural Web Audio synthesizer (zero external audio files).
 * Safely stays silent in headless/no-audio browsers without throwing errors.
 */
export class AudioSynth {
  private ctx: AudioContext | null = null;
  muted = false;

  unlock(): void {
    if (this.muted) return;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) this.unlock();
    return this.muted;
  }

  playEvents(events: readonly SimEvent[]): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    for (const ev of events) {
      this.playOne(ev);
    }
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType,
    gainPeak: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch {
      // Ignore audio hardware failures
    }
  }

  private playOne(ev: SimEvent): void {
    switch (ev.type) {
      case 'shot_carbine':
        this.tone(420, 140, 0.07, 'square', 0.06);
        break;
      case 'shot_plasma':
        this.tone(310, 95, 0.14, 'sawtooth', 0.09);
        break;
      case 'shot_railgun':
        this.tone(1100, 180, 0.22, 'sawtooth', 0.12);
        break;
      case 'reload_start':
        this.tone(240, 320, 0.09, 'triangle', 0.06);
        break;
      case 'reload_done':
        this.tone(440, 660, 0.1, 'triangle', 0.07);
        break;
      case 'overheat':
        this.tone(620, 210, 0.28, 'sawtooth', 0.1);
        break;
      case 'roll':
        this.tone(180, 420, 0.15, 'sine', 0.08);
        break;
      case 'shield_hit':
        this.tone(540, 380, 0.07, 'sine', 0.06);
        break;
      case 'shield_break':
        this.tone(720, 120, 0.28, 'sawtooth', 0.12);
        break;
      case 'barrel_explode':
      case 'sapper_explode':
        this.tone(140, 38, 0.36, 'sawtooth', 0.16);
        break;
      case 'sniper_telegraph':
        this.tone(860, 1080, 0.12, 'sine', 0.05);
        break;
      case 'sniper_fire':
        this.tone(940, 190, 0.18, 'square', 0.11);
        break;
      case 'sapper_fuse':
        this.tone(680, 880, 0.1, 'square', 0.07);
        break;
      case 'heavy_block':
        this.tone(260, 220, 0.06, 'triangle', 0.07);
        break;
      case 'enemy_hit':
        this.tone(340, 260, 0.05, 'triangle', 0.04);
        break;
      case 'enemy_kill':
        this.tone(290, 580, 0.14, 'triangle', 0.08);
        break;
      case 'medkit_pickup':
        this.tone(480, 880, 0.18, 'sine', 0.09);
        break;
      case 'player_hit':
        this.tone(170, 75, 0.18, 'sawtooth', 0.13);
        break;
      case 'sector_clear':
        this.tone(440, 740, 0.26, 'triangle', 0.1);
        break;
      case 'boss_phase2':
        this.tone(180, 520, 0.42, 'sawtooth', 0.15);
        break;
      case 'victory':
        this.tone(520, 980, 0.45, 'triangle', 0.12);
        break;
      case 'gameover':
        this.tone(240, 70, 0.45, 'sawtooth', 0.12);
        break;
    }
  }
}
