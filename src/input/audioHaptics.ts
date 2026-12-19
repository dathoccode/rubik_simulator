/**
 * Zero-latency synthesized speedcube tactile audio + mobile haptic feedback.
 * Uses Web Audio API (no external audio downloads, instant playback on input).
 */
export class AudioHaptics {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private soundEnabled = true;
  private hapticsEnabled = true;

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
  }

  public isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  public setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled;
  }

  public isHapticsEnabled(): boolean {
    return this.hapticsEnabled;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.035);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 2.4);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  /** Crisp magnetic speedcube plastic click (~25ms, subtle pitch variation) */
  public playTurnClick(isRotation = false): void {
    if (this.hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(isRotation ? 5 : 9);
      } catch {
        // Ignore vibrate restrictions
      }
    }

    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = isRotation ? 1250 : 2100;
    filter.frequency.setValueAtTime(baseFreq + (Math.random() - 0.5) * 280, now);
    filter.Q.setValueAtTime(1.8, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(isRotation ? 0.12 : 0.2, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const startPitch = isRotation ? 150 : 230 + (Math.random() - 0.5) * 35;
    osc.frequency.setValueAtTime(startPitch, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.026);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(isRotation ? 0.07 : 0.11, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Punchy plastic explosion + cascading scattered cubie clatter for "Đập Rubik" */
  public playSmashSound(): void {
    if (this.hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([40, 25, 20, 20, 14]);
      } catch {
        // ignore
      }
    }

    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Deep impact thud
    const boom = ctx.createOscillator();
    boom.type = 'sawtooth';
    boom.frequency.setValueAtTime(160, now);
    boom.frequency.exponentialRampToValueAtTime(36, now + 0.19);
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.28, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    boom.connect(boomGain);
    boomGain.connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.22);

    // 2. Cascading plastic cubies hitting floor
    for (let i = 0; i < 8; i++) {
      const t = now + 0.03 + i * 0.055 + Math.random() * 0.04;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400 + Math.random() * 1900, t);
      bp.Q.setValueAtTime(2.5, t);

      const g = ctx.createGain();
      const vol = 0.16 * (1 - i * 0.09);
      g.gain.setValueAtTime(Math.max(0.03, vol), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);

      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(t);
    }
  }

  /** Magnetic rising snap chord when reassembling cubies */
  public playReassembleSound(): void {
    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.36);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  /** Short low feedback buzz for wrong or locked tutorial move */
  public playWrongTone(): void {
    if (this.hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([22, 30, 22]);
      } catch {
        // ignore
      }
    }

    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.12);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Clean celebratory chord when cube is solved */
  public playSolvedChime(): void {
    if (this.hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([18, 45, 32]);
      } catch {
        // ignore
      }
    }

    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}
