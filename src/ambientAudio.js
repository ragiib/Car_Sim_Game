// Procedural ambient audio: surface-specific footsteps, shop bell, NPC mumble voices,
// morning birds, night crickets, and distant town chatter murmur.

export class AmbientAudio {
  constructor(audioEngine) {
    this.ae = audioEngine;
    this._birdTimer = 3.0;
    this._cricketTimer = 0.8;
  }

  _ready() {
    return Boolean(this.ae && this.ae.unlocked && this.ae.ctx && !this.ae.muted);
  }

  playFootstep(surface = 'road', sprinting = false) {
    if (!this._ready()) return;
    const ctx = this.ae.ctx;
    const now = ctx.currentTime;
    const vol = sprinting ? 0.14 : 0.085;

    const src = ctx.createBufferSource();
    src.buffer = this.ae._noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = surface === 'grass' ? 'highpass' : 'bandpass';
    const freqs = { road: 520, tile: 1450, wood: 320, dirt: 420, grass: 1850, sand: 1100 };
    f.frequency.value = (freqs[surface] || 520) * (0.9 + Math.random() * 0.22);
    f.Q.value = surface === 'tile' ? 3.5 : 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'grass' ? 0.11 : 0.075));
    src.connect(f); f.connect(g); g.connect(this.ae.sfxBus);
    src.start(now); src.stop(now + 0.12);
  }

  playDoorBell(isStore = true) {
    if (!this._ready()) return;
    const ctx = this.ae.ctx;
    const now = ctx.currentTime;
    const freqs = isStore ? [1046.5, 1318.5] : [320];
    freqs.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      osc.type = isStore ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(hz, now + i * 0.11);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.11);
      g.gain.linearRampToValueAtTime(isStore ? 0.11 : 0.05, now + i * 0.11 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + (isStore ? 0.55 : 0.18));
      osc.connect(g); g.connect(this.ae.sfxBus);
      osc.start(now + i * 0.11); osc.stop(now + i * 0.11 + 0.6);
    });
  }

  playNpcMumble(pitchScale = 1.0) {
    if (!this._ready()) return;
    const ctx = this.ae.ctx;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.085;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((165 + Math.random() * 115) * pitchScale, t);
      osc.frequency.exponentialRampToValueAtTime((140 + Math.random() * 90) * pitchScale, t + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.07, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(g); g.connect(this.ae.sfxBus);
      osc.start(t); osc.stop(t + 0.08);
    }
  }

  updateAmbient(dt, hour, rainAmount, inTown) {
    if (!this._ready()) return;
    const ctx = this.ae.ctx;
    const now = ctx.currentTime;
    const townFactor = inTown ? 1.0 : 0.25;

    // Morning birds (5:30–11:00, dry)
    if (hour >= 5.5 && hour <= 11 && rainAmount < 0.35) {
      this._birdTimer -= dt;
      if (this._birdTimer <= 0) {
        this._birdTimer = 2.5 + Math.random() * 4.5;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const base = 2200 + Math.random() * 1100;
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.25, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.16);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.025 * (1 - townFactor * 0.3), now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g); g.connect(this.ae.sfxBus);
        osc.start(now); osc.stop(now + 0.2);
      }
    }

    // Night crickets (20:30–5:00)
    if ((hour >= 20.5 || hour < 5) && rainAmount < 0.4) {
      this._cricketTimer -= dt;
      if (this._cricketTimer <= 0) {
        this._cricketTimer = 0.55 + Math.random() * 0.6;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = 3900 + Math.random() * 300;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.012, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(g); g.connect(this.ae.sfxBus);
        osc.start(now); osc.stop(now + 0.08);
      }
    }
  }
}
