// Procedural Web Audio API sound engine (no external audio assets).

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.unlocked = false;
    this.muted = false;
    this.nodes = {};
    this._noiseBuffer = null;
    this._lastImpactTime = 0;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this._noiseBuffer = this._createNoiseBuffer(2.0);

    // Master & category buses
    this.masterGain = this.ctx.createGain();
    this.engineBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.engineBus.connect(this.masterGain);
    this.sfxBus.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
    this.applyVolumes();

    // --- Engine synth (sawtooth + triangle + sub + lowpass filter) ---
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 340;
    engFilter.Q.value = 2.2;

    const engGain = this.ctx.createGain();
    engGain.gain.value = 0.08;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 60;

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 120;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 30;

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.35;

    osc1.connect(engFilter);
    osc2.connect(engFilter);
    sub.connect(subGain);
    subGain.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(this.engineBus);
    osc1.start();
    osc2.start();
    sub.start();

    // --- Tire screech loop (bandpass noise) ---
    const screechSrc = this._makeLoopNoise();
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1650;
    screechFilter.Q.value = 7.5;
    const screechGain = this.ctx.createGain();
    screechGain.gain.value = 0;
    screechSrc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(this.sfxBus);
    screechSrc.start();

    // --- Wind / road speed noise ---
    const windSrc = this._makeLoopNoise();
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 320;
    windFilter.Q.value = 0.65;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.03;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.sfxBus);
    windSrc.start();

    // --- Rain noise ---
    const rainSrc = this._makeLoopNoise();
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1200;
    const rainGain = this.ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.sfxBus);
    rainSrc.start();

    // --- Nitro hiss ---
    const nitroSrc = this._makeLoopNoise();
    const nitroFilter = this.ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 950;
    nitroFilter.Q.value = 1.2;
    const nitroGain = this.ctx.createGain();
    nitroGain.gain.value = 0;
    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroGain.connect(this.sfxBus);
    nitroSrc.start();

    // --- Dual-tone horn ---
    const hornGain = this.ctx.createGain();
    hornGain.gain.value = 0;
    const h1 = this.ctx.createOscillator();
    const h2 = this.ctx.createOscillator();
    h1.type = 'sawtooth';
    h2.type = 'sawtooth';
    h1.frequency.value = 392; // G4
    h2.frequency.value = 493.88; // B4
    const hFilter = this.ctx.createBiquadFilter();
    hFilter.type = 'lowpass';
    hFilter.frequency.value = 1400;
    h1.connect(hFilter);
    h2.connect(hFilter);
    hFilter.connect(hornGain);
    hornGain.connect(this.sfxBus);
    h1.start();
    h2.start();

    this.nodes = {
      osc1, osc2, sub, engFilter, engGain,
      screechGain, screechFilter,
      windGain, windFilter,
      rainGain, nitroGain, hornGain,
    };
    this.unlocked = true;
  }

  _createNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _makeLoopNoise() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    return src;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const master = this.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.engineBus.gain.setTargetAtTime(this.settings.engineVolume, now, 0.04);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.04);
  }

  setPaused(paused) {
    this.muted = paused;
    this.applyVolumes();
  }

  update({ rpmNorm, throttle, speedKmh, slip, horn, nitroActive, raining }) {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    const n = this.nodes;

    // Engine pitch & tone follow RPM + load
    const baseHz = 44 + rpmNorm * 145;
    n.osc1.frequency.setTargetAtTime(baseHz, now, 0.04);
    n.osc2.frequency.setTargetAtTime(baseHz * 1.995, now, 0.04);
    n.sub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.04);
    n.engFilter.frequency.setTargetAtTime(220 + rpmNorm * 950 + throttle * 450, now, 0.05);
    n.engGain.gain.setTargetAtTime(0.055 + throttle * 0.095 + rpmNorm * 0.06, now, 0.05);

    // Tire screech when drifting / hard braking
    const screech = Math.min(1, Math.max(0, slip));
    n.screechGain.gain.setTargetAtTime(screech * 0.16, now, 0.04);
    n.screechFilter.frequency.setTargetAtTime(1400 + screech * 500, now, 0.05);

    // Ambient breeze + speed-scaled wind noise
    const speedNorm = Math.min(1, speedKmh / 220);
    n.windGain.gain.setTargetAtTime(0.025 + speedNorm * speedNorm * 0.24, now, 0.08);
    n.windFilter.frequency.setTargetAtTime(260 + speedNorm * 900, now, 0.08);

    // Rain sound
    n.rainGain.gain.setTargetAtTime(raining ? 0.16 : 0, now, 0.25);

    // Nitro boost
    n.nitroGain.gain.setTargetAtTime(nitroActive ? 0.2 : 0, now, 0.05);

    // Horn
    n.hornGain.gain.setTargetAtTime(horn ? 0.11 : 0, now, 0.02);
  }

  playImpact(strength = 0.5) {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this._lastImpactTime < 0.18) return;
    this._lastImpactTime = now;

    const s = Math.min(1, Math.max(0.15, strength));
    // Low thud oscillator
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110 + s * 40, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.18);
    g.gain.setValueAtTime(s * 0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.25);

    // Crunch noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600 + s * 900;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(s * 0.25, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(f);
    f.connect(ng);
    ng.connect(this.sfxBus);
    src.start(now);
    src.stop(now + 0.16);
  }

  playThunder() {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime + 0.35; // brief light-before-sound delay
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(190, now);
    lp.frequency.exponentialRampToValueAtTime(48, now + 2.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    src.connect(lp); lp.connect(g); g.connect(this.sfxBus);
    src.start(now); src.stop(now + 2.7);
  }

  playCheckpoint() {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
