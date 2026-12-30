export class HighwayAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private brakeGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private initialized = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.72,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.initialized) {
      this.setupContinuousGraph();
      this.initialized = true;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupContinuousGraph(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.noiseBuffer = this.createNoiseBuffer(ctx);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(ctx.destination);

    // Multi-oscillator sports car V8/inline-6 synth
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 340;
    this.engineFilter.Q.value = 3.2;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0001;

    this.oscPrimary = ctx.createOscillator();
    this.oscPrimary.type = 'sawtooth';
    this.oscPrimary.frequency.value = 68;

    this.oscHarmonic = ctx.createOscillator();
    this.oscHarmonic.type = 'triangle';
    this.oscHarmonic.frequency.value = 136;

    this.oscSub = ctx.createOscillator();
    this.oscSub.type = 'sawtooth';
    this.oscSub.frequency.value = 34;

    const primaryMix = ctx.createGain();
    primaryMix.gain.value = 0.24;
    const harmonicMix = ctx.createGain();
    harmonicMix.gain.value = 0.22;
    const subMix = ctx.createGain();
    subMix.gain.value = 0.2;

    this.oscPrimary.connect(primaryMix).connect(this.engineFilter);
    this.oscHarmonic.connect(harmonicMix).connect(this.engineFilter);
    this.oscSub.connect(subMix).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.masterGain);

    this.oscPrimary.start();
    this.oscHarmonic.start();
    this.oscSub.start();

    // Aerodynamic road/wind rush
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.7;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0001;

    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);
    windSrc.start();

    // Brake pad / tire scrub noise
    const brakeSrc = ctx.createBufferSource();
    brakeSrc.buffer = this.noiseBuffer;
    brakeSrc.loop = true;

    const brakeFilter = ctx.createBiquadFilter();
    brakeFilter.type = 'bandpass';
    brakeFilter.frequency.value = 1150;
    brakeFilter.Q.value = 2.4;

    this.brakeGain = ctx.createGain();
    this.brakeGain.gain.value = 0.0001;

    brakeSrc.connect(brakeFilter).connect(this.brakeGain).connect(this.masterGain);
    brakeSrc.start();
  }

  public updateDriving(
    active: boolean,
    rpmRatio: number,
    speedRatio: number,
    accelerating: boolean,
    braking: boolean,
    onRumble: boolean,
  ): void {
    if (!this.ctx || !this.initialized || !this.engineGain) return;
    const t = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0001, t, 0.08);
      this.windGain?.gain.setTargetAtTime(0.0001, t, 0.08);
      this.brakeGain?.gain.setTargetAtTime(0.0001, t, 0.06);
      return;
    }

    const baseFreq = 58 + rpmRatio * 145 + (accelerating ? 16 : 0);
    this.oscPrimary?.frequency.setTargetAtTime(baseFreq, t, 0.045);
    this.oscHarmonic?.frequency.setTargetAtTime(baseFreq * 1.995, t, 0.045);
    this.oscSub?.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.05);

    const filterCutoff = 260 + rpmRatio * 1250 + (accelerating ? 420 : 0);
    this.engineFilter?.frequency.setTargetAtTime(filterCutoff, t, 0.06);

    const targetEngineVol = 0.14 + rpmRatio * 0.1 + (accelerating ? 0.08 : 0);
    this.engineGain.gain.setTargetAtTime(targetEngineVol, t, 0.06);

    const windVol = 0.02 + speedRatio * 0.11;
    this.windGain?.gain.setTargetAtTime(windVol, t, 0.08);
    this.windFilter?.frequency.setTargetAtTime(300 + speedRatio * 950, t, 0.1);

    const scrub = (braking && speedRatio > 0.2 ? 0.085 : 0) + (onRumble ? 0.06 : 0);
    this.brakeGain?.gain.setTargetAtTime(scrub, t, 0.05);
  }

  public playNearMiss(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(1600, t);
    filter.frequency.exponentialRampToValueAtTime(240, t + 0.28);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.32);
  }

  public playCollision(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;

    // Deep impact thud
    const thudOsc = this.ctx.createOscillator();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(150, t);
    thudOsc.frequency.exponentialRampToValueAtTime(34, t + 0.32);

    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.85, t);
    thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    thudOsc.connect(thudGain).connect(this.masterGain);
    thudOsc.start(t);
    thudOsc.stop(t + 0.45);

    // Metallic crunch burst
    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;

    const crunchFilter = this.ctx.createBiquadFilter();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.setValueAtTime(920, t);
    crunchFilter.frequency.exponentialRampToValueAtTime(260, t + 0.55);
    crunchFilter.Q.value = 0.85;

    const crunchGain = this.ctx.createGain();
    crunchGain.gain.setValueAtTime(0.75, t);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

    crunch.connect(crunchFilter).connect(crunchGain).connect(this.masterGain);
    crunch.start(t);
    crunch.stop(t + 0.68);

    // High glass / metal ring
    const ping = this.ctx.createOscillator();
    ping.type = 'square';
    ping.frequency.setValueAtTime(2150, t);
    ping.frequency.exponentialRampToValueAtTime(780, t + 0.18);

    const pingGain = this.ctx.createGain();
    pingGain.gain.setValueAtTime(0.14, t);
    pingGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    ping.connect(pingGain).connect(this.masterGain);
    ping.start(t);
    ping.stop(t + 0.24);
  }

  public playUiClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(780, t + 0.05);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
