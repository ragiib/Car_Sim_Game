// DOM HUD, Start/Continue screen, Pause/Graphics/Controls menu, on-foot needs, and fuel gauge.

const ARC_CIRCUMFERENCE = 310;

export class HudController {
  constructor(settings, callbacks, hasExistingSave = false) {
    this.settings = settings;
    this.callbacks = callbacks;
    this.toastTimer = 0;

    this.el = {
      startScreen: document.getElementById('start-screen'),
      startBtn: document.getElementById('start-btn'),
      continueBtn: document.getElementById('continue-btn'),
      pauseMenu: document.getElementById('pause-menu'),
      resumeBtn: document.getElementById('resume-btn'),
      saveBtn: document.getElementById('save-btn'),
      respawnBtn: document.getElementById('respawn-btn'),
      resetSaveBtn: document.getElementById('reset-save-btn'),
      mapOverlay: document.getElementById('full-map-overlay'),
      closeMapBtn: document.getElementById('close-map-btn'),
      hud: document.getElementById('hud'),

      qualitySelect: document.getElementById('quality-select'),
      flagInputs: Array.from(document.querySelectorAll('#gfx-toggles input[data-flag]')),
      toggleFps: document.getElementById('toggle-fps'),
      toggleInvertY: document.getElementById('toggle-inverty'),
      toggleMouseSteer: document.getElementById('toggle-mousesteer'),
      mouseSens: document.getElementById('mouse-sens'),
      mouseSensVal: document.getElementById('mouse-sens-val'),
      timeSlider: document.getElementById('time-slider'),
      timeSliderVal: document.getElementById('time-slider-val'),
      volMaster: document.getElementById('vol-master'),
      volMasterVal: document.getElementById('vol-master-val'),
      volEngine: document.getElementById('vol-engine'),
      volEngineVal: document.getElementById('vol-engine-val'),
      volSfx: document.getElementById('vol-sfx'),
      volSfxVal: document.getElementById('vol-sfx-val'),

      carHud: document.getElementById('car-hud'),
      onfootHud: document.getElementById('onfoot-hud'),
      hotbar: document.getElementById('hotbar'),
      crosshair: document.getElementById('crosshair'),
      prompt: document.getElementById('interact-prompt'),
      hpBar: document.getElementById('hud-hp-bar'),
      stamBar: document.getElementById('hud-stam-bar'),
      hungBar: document.getElementById('hud-hung-bar'),
      fuelBar: document.getElementById('hud-fuel-bar'),

      speed: document.getElementById('hud-speed'),
      gear: document.getElementById('hud-gear'),
      rpmArc: document.getElementById('hud-rpm-arc'),
      rpmBar: document.getElementById('hud-rpm-bar'),
      nitroBar: document.getElementById('hud-nitro-bar'),
      clock: document.getElementById('hud-clock'),
      surface: document.getElementById('hud-surface'),
      fps: document.getElementById('hud-fps'),
      pillLights: document.getElementById('pill-lights'),
      pillRain: document.getElementById('pill-rain'),
      pillFog: document.getElementById('pill-fog'),
      pillCam: document.getElementById('pill-cam'),
      score: document.getElementById('hud-score'),
      cpDist: document.getElementById('hud-cp-dist'),
      cpTimer: document.getElementById('hud-cp-timer'),
      cpCount: document.getElementById('hud-cp-count'),
      toast: document.getElementById('hud-toast'),
    };

    if (hasExistingSave) this.el.continueBtn.classList.remove('hidden');
    this.syncControlsFromSettings();
    this._bindEvents();
  }

  syncControlsFromSettings() {
    const s = this.settings;
    this.el.qualitySelect.value = s.quality;
    for (const inp of this.el.flagInputs) {
      inp.checked = Boolean(s.flags && s.flags[inp.dataset.flag]);
    }
    this.el.toggleFps.checked = s.showFps;
    this.el.toggleInvertY.checked = Boolean(s.invertY);
    this.el.toggleMouseSteer.checked = Boolean(s.mouseSteer);
    this.el.mouseSens.value = s.mouseSens ?? 1.0;
    this.el.mouseSensVal.textContent = `${(s.mouseSens ?? 1.0).toFixed(1)}x`;
    this.el.fps.classList.toggle('hidden', !s.showFps);

    this.el.volMaster.value = s.masterVolume;
    this.el.volMasterVal.textContent = `${Math.round(s.masterVolume * 100)}%`;
    this.el.volEngine.value = s.engineVolume;
    this.el.volEngineVal.textContent = `${Math.round(s.engineVolume * 100)}%`;
    this.el.volSfx.value = s.sfxVolume;
    this.el.volSfxVal.textContent = `${Math.round(s.sfxVolume * 100)}%`;
  }

  _bindEvents() {
    const cb = this.callbacks;
    this.el.startBtn.addEventListener('click', () => cb.onStart(false));
    this.el.continueBtn.addEventListener('click', () => cb.onStart(true));
    this.el.resumeBtn.addEventListener('click', () => cb.onResume());
    this.el.saveBtn.addEventListener('click', () => cb.onSave());
    this.el.respawnBtn.addEventListener('click', () => cb.onRespawn());
    this.el.resetSaveBtn.addEventListener('click', () => cb.onResetSave());
    this.el.closeMapBtn.addEventListener('click', () => cb.onCloseMap());

    this.el.qualitySelect.addEventListener('change', (e) => cb.onQuality(e.target.value));
    for (const inp of this.el.flagInputs) {
      inp.addEventListener('change', (e) => cb.onFlag(e.target.dataset.flag, e.target.checked));
    }
    this.el.toggleFps.addEventListener('change', (e) => {
      this.el.fps.classList.toggle('hidden', !e.target.checked);
      cb.onSetting('showFps', e.target.checked);
    });
    this.el.toggleInvertY.addEventListener('change', (e) => cb.onSetting('invertY', e.target.checked));
    this.el.toggleMouseSteer.addEventListener('change', (e) => cb.onSetting('mouseSteer', e.target.checked));
    this.el.mouseSens.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.el.mouseSensVal.textContent = `${v.toFixed(1)}x`;
      cb.onSetting('mouseSens', v);
    });
    this.el.timeSlider.addEventListener('input', (e) => cb.onTimeChange(parseFloat(e.target.value)));

    const bindVol = (input, label, key) => {
      input.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        label.textContent = `${Math.round(v * 100)}%`;
        cb.onVolume(key, v);
      });
    };
    bindVol(this.el.volMaster, this.el.volMasterVal, 'masterVolume');
    bindVol(this.el.volEngine, this.el.volEngineVal, 'engineVolume');
    bindVol(this.el.volSfx, this.el.volSfxVal, 'sfxVolume');
  }

  setMode(mode, timeStr = '09:30', timeFrac = 0.3958) {
    this.el.startScreen.classList.toggle('hidden', mode !== 'title');
    this.el.pauseMenu.classList.toggle('hidden', mode !== 'pause');
    this.el.mapOverlay.classList.toggle('hidden', mode !== 'map');
    this.el.hud.classList.toggle('hidden', mode === 'title');
    if (mode === 'pause') {
      this.el.timeSlider.value = timeFrac.toFixed(3);
      this.el.timeSliderVal.textContent = timeStr;
      this.syncControlsFromSettings();
    }
  }

  setFpsVisible(show) {
    this.el.toggleFps.checked = show;
    this.el.fps.classList.toggle('hidden', !show);
  }

  setTimeSliderDisplay(timeStr) {
    this.el.timeSliderVal.textContent = timeStr;
  }

  showToast(text, duration = 2.0) {
    this.el.toast.textContent = text;
    this.el.toast.classList.remove('hidden');
    this.toastTimer = duration;
  }

  update(dt, data) {
    const onFoot = Boolean(data.onFoot);
    this.el.carHud.classList.toggle('hidden', onFoot);
    this.el.onfootHud.classList.toggle('hidden', !onFoot);
    this.el.hotbar.classList.toggle('hidden', !onFoot);
    this.el.crosshair.classList.toggle('hidden', !onFoot || data.uiOpen);

    if (onFoot) {
      this.el.hpBar.style.width = `${data.health}%`;
      this.el.stamBar.style.width = `${data.stamina}%`;
      this.el.hungBar.style.width = `${data.hunger}%`;
    } else {
      this.el.speed.textContent = String(Math.round(data.speedKmh));
      this.el.gear.textContent = data.isReverse ? 'R' : String(data.gear);
      const rpmPct = Math.max(0, Math.min(1, data.rpmNorm));
      this.el.rpmBar.style.width = `${rpmPct * 100}%`;
      this.el.rpmArc.style.strokeDashoffset = `${ARC_CIRCUMFERENCE * (1 - rpmPct)}`;
      this.el.rpmArc.style.stroke = rpmPct > 0.85 ? '#f43f5e' : rpmPct > 0.65 ? '#facc15' : '#ff7a2f';
      this.el.nitroBar.style.width = `${Math.max(0, Math.min(100, data.nitro * 100))}%`;
      this.el.fuelBar.style.width = `${Math.max(0, Math.min(100, data.fuel * 100))}%`;
    }

    const showPrompt = Boolean(data.prompt && !data.uiOpen);
    this.el.prompt.classList.toggle('hidden', !showPrompt);
    if (showPrompt) this.el.prompt.textContent = data.prompt;
    this.el.crosshair.classList.toggle('active', showPrompt);

    this.el.clock.textContent = data.clock;
    this.el.surface.textContent = data.surface.toUpperCase();
    this.el.pillLights.classList.toggle('active', data.headlightsOn);
    this.el.pillRain.classList.toggle('active', data.rainOn);
    if (this.el.pillFog) this.el.pillFog.classList.toggle('active', data.fogOn);
    this.el.pillCam.textContent = onFoot ? (data.firstPerson ? '1ST PERSON' : '3RD PERSON') : data.cameraMode;

    this.el.score.textContent = `${data.score} PTS`;
    this.el.cpDist.textContent = `${Math.round(data.cpDist)} m`;
    this.el.cpTimer.textContent = `${Math.max(0, data.cpTimer).toFixed(1)}s`;
    this.el.cpCount.textContent = String(data.cpCount);

    if (this.settings.showFps) {
      this.el.fps.textContent = `${data.fps} FPS · ${Math.round(data.renderScale * 100)}% · ${data.drawCalls} calls`;
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.classList.add('hidden');
    }
  }
}
