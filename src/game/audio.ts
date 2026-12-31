/**
 * Procedural Web Audio synthesizer for Iron Waist: Sector 04.
 * Zero external audio files — 100% Web Audio API synthesis with pitch variation.
 */
export class MechAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private outNode: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    const master = this.ctx.createGain();
    master.gain.value = 1.95; // Heavy punchy volume boost across all weapons & explosions
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
    compressor.knee.setValueAtTime(14, this.ctx.currentTime);
    compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
    compressor.release.setValueAtTime(0.18, this.ctx.currentTime);
    master.connect(compressor);
    compressor.connect(this.ctx.destination);
    this.masterGain = master;
    this.outNode = master;

    const len = Math.floor(this.ctx.sampleRate * 1.8);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : 1.95;
    }
    return this.muted;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private get out(): AudioNode {
    return this.outNode ?? this.ctx!.destination;
  }

  public playFootstep(elevationFactor = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const pitchVar = 0.92 + Math.random() * 0.16 + elevationFactor * 0.08;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(76 * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.19);
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.22);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420 * pitchVar, now);
    filter.Q.setValueAtTime(2.8, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.055, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.09);
  }

  public playAutocannon(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const pv = 0.94 + Math.random() * 0.14;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165 * pv, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.11);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.08);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.2, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.1);
  }

  public playVanguardChaingun(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const pv = 0.93 + Math.random() * 0.15;

    // Punchy 20mm hammering bolt thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195 * pv, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.085);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.1);

    // Muzzle blast crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600 * pv, now);
    filter.Q.setValueAtTime(1.1, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.19, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.08);

    // Subtle metallic brass casing clink
    const clink = ctx.createOscillator();
    const cGain = ctx.createGain();
    clink.type = 'triangle';
    clink.frequency.setValueAtTime(4200 + Math.random() * 1400, now + 0.05);
    cGain.gain.setValueAtTime(0.025, now + 0.05);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    clink.connect(cGain);
    cGain.connect(this.out);
    clink.start(now + 0.05);
    clink.stop(now + 0.095);
  }

  public playLegionRotary(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const pv = 0.94 + Math.random() * 0.12;

    // Chainsaw rotary roar + turbine whine
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(132 * pv, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.065);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.075);

    const turbine = ctx.createOscillator();
    const tGain = ctx.createGain();
    turbine.type = 'sine';
    turbine.frequency.setValueAtTime(980 * pv, now);
    turbine.frequency.linearRampToValueAtTime(1180 * pv, now + 0.06);
    tGain.gain.setValueAtTime(0.032, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    turbine.connect(tGain);
    tGain.connect(this.out);
    turbine.start(now);
    turbine.stop(now + 0.07);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.06);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.07);
  }

  public playIonSplitter(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pv = 0.95 + Math.random() * 0.1;

    // Synthetic cyan energy thwip
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480 * pv, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.12);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.135);

    const hum = ctx.createOscillator();
    const hGain = ctx.createGain();
    hum.type = 'sine';
    hum.frequency.setValueAtTime(2150 * pv, now);
    hum.frequency.exponentialRampToValueAtTime(640, now + 0.09);
    hGain.gain.setValueAtTime(0.075, now);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    hum.connect(hGain);
    hGain.connect(this.out);
    hum.start(now);
    hum.stop(now + 0.105);
  }

  public playRoninShotgun(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Chest-thumping wide scattergun BOOM
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(142, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.28);
    sGain.gain.setValueAtTime(0.36, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    sub.connect(sGain);
    sGain.connect(this.out);
    sub.start(now);
    sub.stop(now + 0.32);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.24);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.34, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.28);

    // Pneumatic steam hiss after shell ejection
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const hFilter = ctx.createBiquadFilter();
    hFilter.type = 'highpass';
    hFilter.frequency.setValueAtTime(3200, now + 0.12);
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.09, now + 0.12);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    hiss.connect(hFilter);
    hFilter.connect(hGain);
    hGain.connect(this.out);
    hiss.start(now + 0.12);
    hiss.stop(now + 0.28);
  }

  public playScorchThermite(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Deep hollow explosive THOOMP mortar launch
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.32);
    sGain.gain.setValueAtTime(0.34, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(sGain);
    sGain.connect(this.out);
    sub.start(now);
    sub.stop(now + 0.36);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.28);
    filter.Q.setValueAtTime(1.5, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.32);
  }

  public playNorthstarRailgun(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Sharp supersonic CRACK-KRRR whip-crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(4400, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.28);
    filter.Q.setValueAtTime(0.9, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.36, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.32);

    // Electromagnetic rail discharge zing
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2800, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.34);
    oGain.gain.setValueAtTime(0.18, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(oGain);
    oGain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.38);

    // Coolant steam vent hiss
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const hFilter = ctx.createBiquadFilter();
    hFilter.type = 'highpass';
    hFilter.frequency.setValueAtTime(2600, now + 0.08);
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.1, now + 0.08);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    hiss.connect(hFilter);
    hFilter.connect(hGain);
    hGain.connect(this.out);
    hiss.start(now + 0.08);
    hiss.stop(now + 0.34);
  }

  public playPlasma(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.36);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.4);

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.32);
    sGain.gain.setValueAtTime(0.26, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(sGain);
    sGain.connect(this.out);
    sub.start(now);
    sub.stop(now + 0.36);
  }

  public playExplosion(scale = 1.0): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dur = Math.min(1.45, 0.72 * scale);

    // Wide low-pass explosion roar
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(68, now + dur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(Math.min(0.62, 0.42 * scale), now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now);
    noise.stop(now + dur + 0.05);

    // Crisp initial detonation transient crack
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const cFilter = ctx.createBiquadFilter();
    cFilter.type = 'bandpass';
    cFilter.frequency.setValueAtTime(2400, now);
    cFilter.Q.setValueAtTime(0.7, now);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(Math.min(0.45, 0.34 * scale), now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    crack.connect(cFilter);
    cFilter.connect(cGain);
    cGain.connect(this.out);
    crack.start(now);
    crack.stop(now + 0.16);

    // Heavy low boom sub-bass punch
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(112, now);
    sub.frequency.exponentialRampToValueAtTime(19, now + dur * 0.85);
    sGain.gain.setValueAtTime(Math.min(0.55, 0.42 * scale), now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
    sub.connect(sGain);
    sGain.connect(this.out);
    sub.start(now);
    sub.stop(now + dur);

    // Secondary rumble / falling debris tail
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    const rFilter = ctx.createBiquadFilter();
    rFilter.type = 'bandpass';
    rFilter.frequency.setValueAtTime(280, now + 0.08);
    rFilter.Q.setValueAtTime(1.1, now + 0.08);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(Math.min(0.28, 0.18 * scale), now + 0.08);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 1.15);
    rumble.connect(rFilter);
    rFilter.connect(rGain);
    rGain.connect(this.out);
    rumble.start(now + 0.08);
    rumble.stop(now + dur * 1.2);
  }

  public playFractureShatter(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Sharp crystalline / concrete cracking bursts
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.045;
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1200 + i * 450, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14 - i * 0.03, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      noise.start(t);
      noise.stop(t + 0.1);
    }
  }

  public playCryoHiss(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.55);
    filter.Q.setValueAtTime(1.8, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    noise.start(now);
    noise.stop(now + 0.62);
  }

  public playHit(isKill = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isKill ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(isKill ? 1280 : 940, now);
    osc.frequency.exponentialRampToValueAtTime(isKill ? 520 : 390, now + (isKill ? 0.11 : 0.045));
    gain.gain.setValueAtTime(isKill ? 0.11 : 0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isKill ? 0.12 : 0.05));
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playTelegraph(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.28);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playPickup(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659, 784].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  public playRelayDown(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.72);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.78);
  }

  public playBossHorn(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [82, 123].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(360, now);
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.94, now + 1.1);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      osc.start(now);
      osc.stop(now + 1.3);
    });
  }

  public playVictory(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 494, 587, 784].forEach((freq, i) => {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  public playDefeat(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [294, 247, 196].forEach((freq, i) => {
      const t = now + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, t);
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }
}
