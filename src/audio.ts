// Music and sound effects synthesised live with Web Audio: no samples, no copyright.

const BPM = 108;
const STEP = 60 / BPM / 4; // sixteenth note

// A minor → F → C → G: bright, danceable, owambe-friendly.
const CHORDS = [
  { root: 55, notes: [220, 261.6, 329.6] },
  { root: 43.65, notes: [174.6, 220, 261.6] },
  { root: 65.41, notes: [261.6, 329.6, 392] },
  { root: 49, notes: [196, 246.9, 293.7] },
];
const MELODY: Record<number, number> = { 0: 880, 3: 1046.5, 6: 1174.7, 8: 1318.5, 10: 1174.7, 14: 1046.5 };

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private next = 0;
  private step = 0;
  private timer = 0;
  private playing = false;
  muted = false;
  intensity = 0.6; // 0..1, more percussion as the round heats up

  /** Must be called from a user gesture (browsers block autoplay). */
  unlock() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.55;
    this.musicBus.connect(this.master);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  startMusic() {
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.next = this.ctx.currentTime + 0.05;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stopMusic() {
    this.playing = false;
    clearInterval(this.timer);
  }

  private schedule() {
    const ctx = this.ctx!;
    while (this.next < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.next);
      this.next += STEP;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(step: number, t: number) {
    const s = step % 16;
    const chord = CHORDS[Math.floor(step / 16)];
    if (s === 0 || s === 8 || (s === 11 && step >= 16)) this.kick(t);
    if (s === 4 || s === 12) this.rim(t, 0.35);
    if (s === 7 || s === 15) this.rim(t, 0.12);
    this.shaker(t, s % 4 === 2 ? 0.16 : 0.07);
    if (s === 3 || s === 6 || s === 10 || s === 13) this.logDrum(t, chord.root * (s === 10 ? 2 : 1));
    if (s === 2 || s === 10) this.stab(t, chord.notes, 0.05);
    if (s === 6 || s === 14) this.stab(t, chord.notes, 0.025);
    if (this.intensity > 0.75 && s % 2 === 1) this.shaker(t, 0.05);
    const m = MELODY[s];
    if (m && step >= 32) this.bell(t, m * (chord.root === 43.65 ? 0.89 : 1));
  }

  // ---- instruments --------------------------------------------------------------------------
  private env(t: number, peak: number, decay: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    return g;
  }

  private osc(type: OscillatorType, f0: number, f1: number, t: number, dur: number, peak: number, dest: AudioNode = this.musicBus) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    const g = this.env(t, peak, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseHit(t: number, type: BiquadFilterType, freq: number, peak: number, dur: number, dest: AudioNode = this.musicBus, q = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.env(t, peak, dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private kick(t: number) {
    this.osc('sine', 150, 42, t, 0.32, 0.9);
  }
  private rim(t: number, v: number) {
    this.noiseHit(t, 'bandpass', 1900, v, 0.09, this.musicBus, 2);
  }
  private shaker(t: number, v: number) {
    this.noiseHit(t, 'highpass', 7000, v, 0.05);
  }
  private logDrum(t: number, f: number) {
    this.osc('sine', f * 2.2, f * 2, t, 0.38, 0.5);
    this.osc('triangle', f * 4.4, f * 4, t, 0.12, 0.08);
  }
  private stab(t: number, notes: number[], v: number) {
    for (const n of notes) this.osc('triangle', n, n, t, 0.22, v);
  }
  private bell(t: number, f: number) {
    this.osc('sine', f, f, t, 0.35, 0.05);
    this.osc('sine', f * 2.01, f * 2.01, t, 0.15, 0.015);
  }

  // ---- sound effects ----------------------------------------------------------------------
  private get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }
  pickup() {
    if (!this.ctx) return;
    this.osc('sine', 520, 1040, this.now, 0.18, 0.35, this.master);
  }
  snack() {
    if (!this.ctx) return;
    const t = this.now;
    this.osc('sine', 880, 880, t, 0.08, 0.3, this.master);
    this.osc('sine', 1320, 1320, t + 0.07, 0.12, 0.3, this.master);
  }
  deliver() {
    if (!this.ctx) return;
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => this.osc('triangle', f, f, this.now + i * 0.08, 0.3, 0.3, this.master));
    this.noiseHit(this.now + 0.1, 'bandpass', 2500, 0.25, 0.6, this.master, 0.5); // crowd cheer-ish
  }
  spill() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = this.now;
    this.noiseHit(t, 'lowpass', 1400, 0.5, 0.35, this.master);
    // a crowd going "Ehhhn!": detuned voices sliding down through a vowel filter
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(700, t);
    f.frequency.linearRampToValueAtTime(420, t + 0.9);
    const g = this.env(t + 0.05, 0.25, 1.1);
    f.connect(g).connect(this.master);
    for (const d of [0, 7, -9, 13, -4]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(260 + d * 3, t);
      o.frequency.linearRampToValueAtTime(190 + d * 2, t + 1);
      o.connect(f);
      o.start(t);
      o.stop(t + 1.2);
    }
  }
  caught() {
    if (!this.ctx) return;
    const t = this.now;
    this.osc('triangle', 520, 520, t, 0.14, 0.35, this.master);
    this.osc('triangle', 720, 700, t + 0.14, 0.3, 0.35, this.master);
  }
  alert() {
    if (!this.ctx) return;
    this.osc('square', 990, 990, this.now, 0.07, 0.08, this.master);
  }
  spray() {
    if (!this.ctx) return;
    for (let i = 0; i < 3; i++) this.noiseHit(this.now + i * 0.04, 'bandpass', 3200, 0.18, 0.06, this.master, 1.5);
  }
  bump() {
    if (!this.ctx) return;
    this.osc('sine', 160, 70, this.now, 0.15, 0.4, this.master);
  }
  tick() {
    if (!this.ctx) return;
    this.osc('sine', 1200, 1200, this.now, 0.05, 0.2, this.master);
  }
  end() {
    if (!this.ctx) return;
    [784, 659.3, 523.3, 392].forEach((f, i) => this.osc('triangle', f, f, this.now + i * 0.12, 0.4, 0.3, this.master));
  }
}
