// ─────────────────────────────────────────────────────────────
// Web Audio API 프로시저럴 효과음(SFX) 엔진 (외부 오디오 파일 불필요)
// ─────────────────────────────────────────────────────────────

class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.08
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playHit(isCrit = false): void {
    this.playTone(isCrit ? 520 : 280, isCrit ? 140 : 90, isCrit ? 0.14 : 0.08, isCrit ? 'sawtooth' : 'triangle', isCrit ? 0.1 : 0.06);
  }

  playShield(): void {
    this.playTone(360, 620, 0.16, 'sine', 0.07);
  }

  playHeal(): void {
    this.playTone(440, 740, 0.18, 'sine', 0.06);
  }

  playBossWarn(): void {
    this.playTone(180, 110, 0.25, 'sawtooth', 0.07);
  }

  playBossImpact(): void {
    this.playTone(130, 45, 0.28, 'sawtooth', 0.12);
  }

  playMasterwork(): void {
    this.playTone(523, 784, 0.18, 'triangle', 0.09);
    setTimeout(() => this.playTone(784, 1046, 0.25, 'triangle', 0.09), 110);
  }

  playVictory(): void {
    const notes = [440, 554, 659, 880];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n * 1.02, 0.22, 'triangle', 0.08), i * 90);
    });
  }

  playDefeat(): void {
    const notes = [320, 260, 195];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n * 0.9, 0.28, 'sawtooth', 0.07), i * 130);
    });
  }
}

export const sfx = new SoundEngine();
