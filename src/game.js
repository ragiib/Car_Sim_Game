// Main game coordinator: driving + on-foot player, shops, NPCs, dialogue, jobs, economy & save.

import * as THREE from 'three';
import { loadSettings, saveSettings, getPreset } from './settings.js';
import { DynamicResScaler, safeRun } from './graphics.js';
import { PostFXPipeline } from './postfx.js';
import { InputManager } from './input.js';
import { AudioEngine } from './audio.js';
import { AmbientAudio } from './ambientAudio.js';
import { RoadNetwork } from './roads.js';
import { WorldManager } from './world.js';
import { SkySystem } from './sky.js';
import { EffectsManager } from './effects.js';
import { PlayerCar } from './car.js';
import { PlayerController } from './player.js';
import { ShopWorldManager } from './shopBuildings.js';
import { NPCManager } from './npcManager.js';
import { DialogueSystem } from './dialogue.js';
import { JobManager, COLLECTIBLE_SPOTS } from './jobs.js';
import { EconomyState } from './economy.js';
import { hasSave, saveGame, loadGame, clearSave } from './save.js';
import { UIPanels } from './uiPanels.js';
import { CameraController } from './camera.js';
import { MinimapRenderer } from './minimap.js';
import { HudController } from './hud.js';
import { createCheckpointBeacon } from './town.js';
import { getHeightAt } from './terrain.js';
import { findNearestInteractable, getSafeExitSpot, tryRefuel, callCarToPlayer } from './gameExtras.js';

const FIXED_DT = 1 / 60;

export class Game {
  constructor(canvas, RAPIER) {
    this.canvas = canvas;
    this.RAPIER = RAPIER;
    this.settings = loadSettings();
    this.preset = getPreset(this.settings.quality);
    this.resScaler = new DynamicResScaler();

    this.mode = 'title'; // 'title' | 'playing' | 'pause' | 'map'
    this.onFoot = false;
    this.rafId = null;
    this.elapsed = 0; this.accumulator = 0; this.lastTime = 0;
    this._fpsFrames = 0; this._fpsTimer = 0; this.fps = 60;
    this._autosaveTimer = 0;
    this.currentTarget = null;
    this.score = 0; this.cpCount = 0; this.cpIndex = 0; this.cpTimer = 45;

    this.economy = new EconomyState();
    this._initRenderer();
    this._initScene();
    this._initSystems();
    this._bindResize();
    this._startLoop();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this._applyRenderSize(1.0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  _applyRenderSize(scale = 1.0) {
    const baseDpr = Math.min(window.devicePixelRatio || 1, this.preset.pixelRatioCap);
    this.renderer.setPixelRatio(baseDpr * scale);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    if (this.postfx) this.postfx.setSize(window.innerWidth, window.innerHeight);
    if (this.world?.water) this.world.water.setSize(window.innerWidth, window.innerHeight);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 2200);
    this.physics = new this.RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.physics.timestep = FIXED_DT;
  }

  _initSystems() {
    this.input = new InputManager(this.canvas);
    this.audio = new AudioEngine(this.settings);
    this.ambient = new AmbientAudio(this.audio);
    this.sky = new SkySystem(this.scene, this.renderer, this.camera, this.preset);

    this.roads = new RoadNetwork(this.sky.csm);
    this.scene.add(this.roads.group);
    this.world = new WorldManager(this.scene, this.physics, this.RAPIER, this.roads, this.preset, this.sky.csm);
    this.effects = new EffectsManager(this.scene, this.preset.rainCount);
    this.car = new PlayerCar(this.scene, this.physics, this.RAPIER, { x: -2.8, z: -24, yaw: 0 }, this.settings.paintIndex, this.sky.csm);
    this.player = new PlayerController(this.scene, this.physics, this.RAPIER, this.economy.outfit, this.sky.csm);
    this.shopWorld = safeRun('shops', () => new ShopWorldManager(this.scene, this.physics, this.RAPIER, this.sky.csm), { interactables: [], shops: [], isInsideAnyShop: () => null, update: () => {}, getShop: () => null });
    this.npcMgr = safeRun('npcs', () => new NPCManager(this.scene, this.shopWorld, this.settings.quality, this.sky.csm), { npcs: [], update: () => {}, setQuality: () => {}, findNearestNpc: () => null });
    this.jobs = new JobManager(this.scene, this.economy, (msg) => this.hud?.showToast(msg, 2.4));
    this.camCtrl = new CameraController(this.camera);
    this.postfx = new PostFXPipeline(this.renderer, this.scene, this.camera);
    this.postfx.sync(this.settings.flags);

    this.checkpoints = this.roads.getRoadPointsForCheckpoints();
    this.beacon = createCheckpointBeacon();
    this.scene.add(this.beacon);
    this._placeCheckpoint(0, false);

    this.dialogue = new DialogueSystem(this.economy, (act, val) => this._handleDialogueAction(act, val), (p) => this.ambient.playNpcMumble(p));
    this.uiPanels = new UIPanels(this.economy, this.jobs, {
      onClose: () => { if (this.mode === 'playing' && this.onFoot) this.input.requestPointerLock(); },
      onToast: (m) => this.hud.showToast(m, 1.8),
      onOutfit: (o) => this.player.applyOutfit(o),
      onRefuel: (amt) => { this.economy.fuel = Math.min(1, this.economy.fuel + amt); },
      onCarUpgrade: (carDef) => this.car.applyUpgrades(this.economy.computeCarMultipliers(), carDef || null),
      onOpenMap: () => this._setMode('map'),
      onCallCar: () => callCarToPlayer(this.car, this.onFoot ? this.player.pos : this.car.renderPos, this.roads, this.economy, (m) => this.hud.showToast(m, 1.8)),
      onToggleRain: () => { this.effects.rainEnabled = !this.effects.rainEnabled; this.hud.showToast(this.effects.rainEnabled ? 'RAIN ON' : 'RAIN OFF', 1.3); },
      onToggleFog: () => { this.effects.fogEnabled = !this.effects.fogEnabled; this.hud.showToast(this.effects.fogEnabled ? 'DENSE FOG ON' : 'DENSE FOG OFF', 1.3); },
    });

    this.minimap = new MinimapRenderer(
      document.getElementById('minimap-canvas'), document.getElementById('full-map-canvas'),
      this.roads, this.world.town.blockData,
      (wp) => { this.jobs.customWaypoint = wp; this.hud.showToast('WAYPOINT SET', 1.4); this._renderFullMap(); }
    );

    this.hud = new HudController(this.settings, {
      onStart: (cont) => {
        this.audio.unlock();
        if (cont) this._loadSaveData();
        this.mode = 'playing';
        this.audio.setPaused(false);
        this.input.clearJustPressed();
        this.hud.setMode('playing');
        this.hud.showToast(cont ? 'SAVE LOADED' : 'PRESS E TO EXIT CAR · N FOR PHONE', 2.6);
      },
      onResume: () => this._setMode('playing'),
      onSave: () => { this._saveNow(); this.hud.showToast('GAME SAVED', 1.4); },
      onRespawn: () => { this.onFoot = false; this.player.setVisible(false); this.car.respawn(); this._setMode('playing'); this.hud.showToast('RESPAWNED AT TOWN', 1.6); },
      onResetSave: () => { clearSave(); location.reload(); },
      onCloseMap: () => this._setMode('playing'),
      onQuality: (q) => this._applyQuality(q),
      onFlag: (flag, val) => {
        this.settings.flags[flag] = val; saveSettings(this.settings);
        this.postfx.sync(this.settings.flags);
        if (flag === 'ibl') this.sky.refreshIBL(val);
        if (flag === 'dynRes' && !val) this._applyRenderSize(1.0);
      },
      onSetting: (key, val) => { this.settings[key] = val; saveSettings(this.settings); },
      onTimeChange: (frac) => { this.sky.setTimeOfDay(frac); this.hud.setTimeSliderDisplay(this.sky.getFormattedTime()); },
      onVolume: (key, val) => { this.settings[key] = val; saveSettings(this.settings); this.audio.applyVolumes(); },
    }, hasSave());
    this.hud.setMode('title');
  }

  _uiBusy() {
    return this.uiPanels.isOpen || this.dialogue.isOpen;
  }

  _renderFullMap() {
    const rem = COLLECTIBLE_SPOTS.filter((c) => !this.economy.collectedIds.includes(c.id));
    this.minimap.renderFullMap(this.car, this.checkpoints[this.cpIndex], this.jobs.getWaypoint(), rem, this.economy.flags.hasMapUpgrade);
  }

  _saveNow() {
    saveGame({
      economy: this.economy.toJSON(),
      jobs: this.jobs.toJSON(),
      car: { x: this.car.currPos.x, y: this.car.currPos.y, z: this.car.currPos.z, paint: this.car.paintIndex },
      timeOfDay: this.sky.timeOfDay,
      score: this.score, cpCount: this.cpCount,
    });
  }

  _loadSaveData() {
    const d = loadGame();
    if (!d) return;
    this.economy.fromJSON(d.economy);
    this.jobs.fromJSON(d.jobs);
    if (Number.isFinite(d.timeOfDay)) this.sky.setTimeOfDay(d.timeOfDay);
    if (Number.isFinite(d.score)) this.score = d.score;
    if (Number.isFinite(d.cpCount)) this.cpCount = d.cpCount;
    if (d.car) {
      this.car.paintIndex = d.car.paint || 0;
      this.car.model.setPaint(this.car.paintIndex);
      this.car.body.setTranslation({ x: d.car.x, y: Math.max(d.car.y, getHeightAt(d.car.x, d.car.z) + 0.8), z: d.car.z }, true);
      this.car.syncTransformsImmediate();
    }
    this.car.applyUpgrades(this.economy.computeCarMultipliers(), this.economy.getActiveCarDef());
    this.player.applyOutfit(this.economy.outfit);
    this.uiPanels.renderHotbar();
  }

  _handleDialogueAction(action, val) {
    if (action === 'toast') this.hud.showToast(val, 2.0);
    else if (action === 'open_shop') { this.input.releasePointerLock(); this.uiPanels.openShop(val); }
    else if (action === 'offer_job') { this.jobs.startRandomJob(val); }
    else if (action === 'start_taxi') { this.jobs.startTaxi(val); }
    else if (action === 'dialogue_closed' && this.mode === 'playing' && this.onFoot && !this.uiPanels.isOpen) {
      this.input.requestPointerLock();
    }
  }

  _setMode(mode) {
    this.mode = mode;
    if (mode !== 'playing') this.input.releasePointerLock();
    this.audio.setPaused(mode === 'pause');
    this.hud.setMode(mode, this.sky.getFormattedTime(), this.sky.timeOfDay);
    if (mode === 'map') this._renderFullMap();
    this.input.clearJustPressed();
  }

  _applyQuality(q) {
    this.settings.quality = q; this.preset = getPreset(q);
    this.settings.flags = { ...this.preset.flags }; saveSettings(this.settings);
    this.resScaler.reset(); this._applyRenderSize(1.0);
    this.sky.setShadowResolution(this.preset.shadowSize);
    this.effects.setRainCount(this.preset.rainCount);
    this.world.setPreset(this.preset);
    this.npcMgr.setQuality(q);
    this.sky.refreshIBL(this.settings.flags.ibl);
    this.postfx.sync(this.settings.flags);
    this.hud.syncControlsFromSettings();
    this.hud.showToast(`QUALITY: ${this.preset.label.toUpperCase()}`, 1.4);
  }

  _placeCheckpoint(idx, withBonus = true) {
    this.cpIndex = idx % this.checkpoints.length;
    const cp = this.checkpoints[this.cpIndex];
    this.beacon.position.set(cp.x, cp.y, cp.z);
    this.cpTimer = withBonus ? Math.max(30, Math.min(90, 22 + Math.hypot(cp.x - this.car.currPos.x, cp.z - this.car.currPos.z) * 0.14)) : 45;
  }

  _triggerInteract() {
    if (!this.onFoot) {
      // In car near fuel pump -> refuel; otherwise exit if slow enough
      if (Math.hypot(this.car.renderPos.x + 18, this.car.renderPos.z + 90) < 9.0) {
        tryRefuel(this.economy, (m) => this.hud.showToast(m, 1.8));
        return;
      }
      if (this.car.speedKmh > 5.5) { this.hud.showToast('SLOW DOWN TO EXIT CAR', 1.4); return; }
      const spot = getSafeExitSpot(this.car);
      if (!spot) { this.hud.showToast('CANNOT EXIT INTO WATER', 1.5); return; }
      this.onFoot = true;
      this.player.spawnAt(spot.x, spot.y, spot.z, 0);
      this.player.setVisible(true);
      this.input.requestPointerLock();
      this.hud.showToast('ON FOOT · CLICK OR E TO INTERACT', 1.8);
      return;
    }

    const t = this.currentTarget;
    if (!t) return;
    if (t.type === 'car') {
      this.onFoot = false; this.player.setVisible(false);
      this.input.releasePointerLock();
      this.hud.showToast('DRIVING · PRESS E TO EXIT', 1.5);
    } else if (t.type === 'npc') {
      this.input.releasePointerLock();
      this.dialogue.open(t.npc, this.sky.state.hour, this.effects.rainAmount);
    } else if (t.type === 'fuel') {
      tryRefuel(this.economy, (m) => this.hud.showToast(m, 1.8));
    } else if (t.type === 'sit') {
      this.player.sitting = !this.player.sitting;
      this.player.pos.set(t.target.x, t.target.y, t.target.z);
    } else if (t.target?.shopId) {
      this.input.releasePointerLock();
      this.uiPanels.openShop(t.target.shopId);
    }
  }

  _handleShortcuts() {
    if (this.input.consumeKey('F3')) {
      this.settings.showFps = !this.settings.showFps; saveSettings(this.settings);
      this.hud.setFpsVisible(this.settings.showFps);
    }
    if (this.mode === 'title') { this.input.clearJustPressed(); return; }
    if (this.input.consumeKey('Escape')) {
      if (this.dialogue.isOpen) { this.dialogue.close(); return; }
      if (this.uiPanels.isOpen) { this.uiPanels.closeAll(); return; }
      this._setMode(this.mode === 'playing' ? 'pause' : 'playing');
      return;
    }
    if (this.mode !== 'playing') return;

    if (this.input.consumeKey('KeyI') || this.input.consumeKey('Tab')) {
      if (this.uiPanels.activePanel === 'inventory') this.uiPanels.closeAll();
      else { this.input.releasePointerLock(); this.uiPanels.openInventory(); }
      return;
    }
    if (this.input.consumeKey('KeyN')) {
      if (this.uiPanels.activePanel === 'phone') this.uiPanels.closeAll();
      else { this.input.releasePointerLock(); this.uiPanels.openPhone(); }
      return;
    }
    if (this.input.consumeKey('KeyM')) {
      this._setMode(this.mode === 'map' ? 'playing' : 'map');
      return;
    }
    if (this._uiBusy()) return;

    if (this.input.consumeKey('KeyE')) this._triggerInteract();
    if (this.input.consumeKey('KeyT')) callCarToPlayer(this.car, this.onFoot ? this.player.pos : this.car.renderPos, this.roads, this.economy, (m) => this.hud.showToast(m, 1.8));
    if (this.input.consumeKey('KeyV') && this.onFoot) this.hud.showToast(this.player.toggleView(), 1.1);
    if (this.input.consumeKey('KeyC') && !this.onFoot) this.hud.showToast(`CAMERA: ${this.camCtrl.cycleMode()}`, 1.2);
    if (this.input.consumeKey('KeyB')) { const n = this.car.cyclePaint(); this.settings.paintIndex = this.car.paintIndex; saveSettings(this.settings); this.hud.showToast(`PAINT: ${n.toUpperCase()}`, 1.3); }
    if (this.input.consumeKey('KeyO')) { this.effects.fogEnabled = !this.effects.fogEnabled; this.hud.showToast(this.effects.fogEnabled ? 'DENSE FOG ON' : 'DENSE FOG OFF', 1.3); }
    if (this.input.consumeKey('KeyR') && !this.onFoot) { this.car.resetUpright(); this.hud.showToast('CAR RESET UPRIGHT', 1.2); }
    if (this.input.consumeKey('Backspace') && !this.onFoot) { this.car.respawn(); this.hud.showToast('RESPAWNED AT START', 1.4); }
    if (this.input.consumeKey('KeyL')) { this.car.headlightsOn = !this.car.headlightsOn; this.hud.showToast(this.car.headlightsOn ? 'HEADLIGHTS ON' : 'HEADLIGHTS OFF', 1.1); }
    if (this.input.consumeKey('KeyP')) { this.effects.rainEnabled = !this.effects.rainEnabled; this.hud.showToast(this.effects.rainEnabled ? 'RAIN ON' : 'RAIN OFF', 1.3); }
  }

  _bindResize() {
    this._onResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this._applyRenderSize(this.resScaler.scale);
    };
    window.addEventListener('resize', this._onResize);
  }

  _startLoop() {
    this.lastTime = performance.now();
    const tick = (now) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now; this.elapsed += rawDt;
      this._fpsFrames++; this._fpsTimer += rawDt;
      if (this._fpsTimer >= 0.4) { this.fps = Math.round(this._fpsFrames / this._fpsTimer); this._fpsFrames = 0; this._fpsTimer = 0; }

      const inputState = this.input.update(this.settings.mouseSteer && !this.onFoot && !this._uiBusy());
      this._handleShortcuts();
      const flags = this.settings.flags;
      const uiBusy = this._uiBusy();

      if (this.mode === 'playing') {
        this._autosaveTimer += rawDt;
        if (this._autosaveTimer >= 20) { this._autosaveTimer = 0; this._saveNow(); }

        const carInput = this.onFoot || uiBusy
          ? { throttle: 0, brake: 1, steer: 0, handbrake: true, nitro: false, horn: false }
          : { ...inputState, throttle: this.economy.fuel > 0 ? inputState.throttle : 0 };

        this.accumulator = Math.min(0.1, this.accumulator + rawDt);
        while (this.accumulator >= FIXED_DT) {
          const impact = this.car.stepPhysics(FIXED_DT, carInput, this.effects.rainAmount, this.effects);
          this.physics.step();
          this.car.capturePhysicsState();
          if (impact > 0 && !this.onFoot) this.audio.playImpact(impact);
          this.accumulator -= FIXED_DT;
        }

        if (!this.onFoot) {
          this.economy.consumeFuel(rawDt, this.car.speedKmh, carInput.throttle, this.car.nitroActive);
        } else if (!uiBusy) {
          const wheel = this.input.consumeWheel();
          if (wheel !== 0) {
            this.economy.hotbarIndex = (this.economy.hotbarIndex + Math.sign(wheel) + 5) % 5;
            this.uiPanels.renderHotbar();
          }
          const lk = this.input.consumeLook();
          if (this.input.consumeClick()) {
            if (this.currentTarget) this._triggerInteract();
            else this.input.requestPointerLock();
          }
          const floorY = this.shopWorld.isInsideAnyShop(this.player.pos.x, this.player.pos.z);
          this.player.update(rawDt, this.input.keys, lk.dx, lk.dy, this.settings, this.economy, this.sky.state.nightFactor, this.effects.rainAmount, (s, sp) => this.ambient.playFootstep(s, sp), floorY);
        }
        this.economy.updateNeeds(rawDt, this.player.isSprinting, this.onFoot);

        const actorPos = this.onFoot ? this.player.pos : this.car.currPos;
        const cp = this.checkpoints[this.cpIndex];
        this.cpTimer -= rawDt;
        if (Math.hypot(cp.x - actorPos.x, cp.z - actorPos.z) < 7.2) {
          const bonus = Math.max(0, Math.round(this.cpTimer * 5));
          this.score += 100 + bonus; this.cpCount++;
          this.economy.money += 75 + Math.round(bonus * 0.25);
          this.car.nitro = Math.min(1, this.car.nitro + 0.35);
          this.audio.playCheckpoint();
          this._placeCheckpoint(this.cpIndex + 1, true);
          this.hud.showToast(`CHECKPOINT +$${75 + Math.round(bonus * 0.25)}`, 1.8);
        } else if (this.cpTimer <= 0) { this._placeCheckpoint(this.cpIndex + 1, true); }

        this.resScaler.update(rawDt, flags.dynRes, this.settings.quality, (s) => this._applyRenderSize(s), (step) => {
          if (step === 1 && this.settings.flags.gtao) { this.settings.flags.gtao = false; this.postfx.sync(this.settings.flags); this.hud.showToast('AUTO-TUNED: GTAO OFF', 2.2); }
          else if (this.settings.flags.planarWater) { this.settings.flags.planarWater = false; this.hud.showToast('AUTO-TUNED: WATER REFLECT OFF', 2.2); }
        });
      } else if (this.mode === 'title') {
        this.accumulator = Math.min(0.05, this.accumulator + rawDt);
        while (this.accumulator >= FIXED_DT) {
          this.car.stepPhysics(FIXED_DT, { throttle: 0, brake: 1, steer: 0, handbrake: true, nitro: false }, 0, this.effects);
          this.physics.step(); this.car.capturePhysicsState();
          this.accumulator -= FIXED_DT;
        }
      }

      const alpha = this.mode === 'pause' || this.mode === 'map' ? 1 : this.accumulator / FIXED_DT;
      const focusPos = this.onFoot ? this.player.pos : this.car.renderPos;
      const rainAmt = this.effects.rainAmount;
      this.sky.fogWeather = this.effects.fogAmount;
      this.sky.lightningFlash = this.effects.lightningFlash;
      const skyState = this.sky.update(this.mode === 'pause' ? 0 : rawDt, this.elapsed, focusPos, rainAmt, this.preset.fogFar, flags);

      this.car.updateVisuals(alpha, rawDt, this.elapsed, skyState.nightFactor, rainAmt, this.effects.fogAmount, { ...flags, headlightShadows: this.preset.headlightShadows });
      this.world.updateChunks(focusPos.x, focusPos.z);
      this.world.update(this.elapsed, skyState, focusPos, rainAmt, flags);
      this.roads.setWetness(rainAmt);

      if (this.mode !== 'pause' && this.mode !== 'map') {
        safeRun('shopsUpd', () => this.shopWorld.update(rawDt, this.player.pos, this.car.renderPos, skyState.hour, skyState.nightFactor, (isSt) => this.ambient.playDoorBell(isSt)));
        safeRun('npcsUpd', () => this.npcMgr.update(rawDt, focusPos, this.car.renderPos, this.car.speedKmh, skyState.hour, rainAmt, this.dialogue.activeNpc?.id || null));
        safeRun('jobsUpd', () => this.jobs.update(rawDt, this.elapsed, focusPos, !this.onFoot, this.car.slipIntensity));
        this.effects.update(rawDt, focusPos, getHeightAt(focusPos.x, focusPos.z), skyState.hour, () => this.audio.playThunder());
        this.ambient.updateAmbient(rawDt, skyState.hour, rainAmt, Math.max(Math.abs(focusPos.x), Math.abs(focusPos.z)) < 140);
      }

      this.beacon.userData.ring.rotation.z += rawDt * 1.4;
      this.beacon.userData.halo.rotation.y += rawDt * 1.8;
      this.beacon.userData.halo.position.y = 4.6 + Math.sin(this.elapsed * 3) * 0.45;

      if (this.dialogue.isOpen && this.dialogue.activeNpc) {
        const np = this.dialogue.activeNpc.pos;
        const tgtCam = new THREE.Vector3(np.x + (this.player.pos.x - np.x) * 0.55, np.y + 1.55, np.z + (this.player.pos.z - np.z) * 0.55);
        this.camera.position.lerp(tgtCam, Math.min(1, rawDt * 6));
        this.camera.lookAt(np.x, np.y + 1.42, np.z);
      } else if (this.onFoot && this.mode === 'playing') {
        this.player.updateCamera(this.camera, rawDt);
      } else {
        const orb = this.input.consumeOrbit();
        this.camCtrl.update(rawDt, this.car, { ...orb, freeLook: this.input.rightDown && !this.settings.mouseSteer }, this.mode === 'title');
      }

      if (this.mode === 'playing') {
        this.currentTarget = this.onFoot
          ? findNearestInteractable(this.player.pos, this.car, this.shopWorld, this.npcMgr, skyState.hour)
          : (Math.hypot(this.car.renderPos.x + 18, this.car.renderPos.z + 90) < 9.0 ? { type: 'fuel', label: 'E — Refuel Car ($1.65/L)' } : null);

        this.audio.update({
          rpmNorm: this.onFoot ? 0 : this.car.rpmNorm, throttle: this.onFoot ? 0 : inputState.throttle,
          speedKmh: this.onFoot ? 0 : this.car.speedKmh, slip: this.onFoot ? 0 : this.car.slipIntensity,
          horn: !this.onFoot && inputState.horn, nitroActive: !this.onFoot && this.car.nitroActive,
          raining: this.effects.rainEnabled,
        });
        const cp = this.checkpoints[this.cpIndex];
        this.hud.update(rawDt, {
          onFoot: this.onFoot, firstPerson: this.player.firstPerson, uiOpen: uiBusy,
          prompt: this.currentTarget?.label || '',
          health: this.economy.health, stamina: this.economy.stamina, hunger: this.economy.hunger,
          fuel: this.economy.fuel, speedKmh: this.car.speedKmh, gear: this.car.gear,
          isReverse: this.car.isReverse, rpmNorm: this.car.rpmNorm, nitro: this.car.nitro,
          clock: this.sky.getFormattedTime(), surface: this.car.surface,
          headlightsOn: this.car.headlightsOn, rainOn: this.effects.rainEnabled, fogOn: this.effects.fogEnabled,
          cameraMode: this.camCtrl.mode, score: this.score,
          cpDist: Math.hypot(cp.x - focusPos.x, cp.z - focusPos.z), cpTimer: this.cpTimer, cpCount: this.cpCount,
          fps: this.fps, renderScale: this.resScaler.scale, drawCalls: this.renderer.info.render.calls,
        });
        this.uiPanels.updateHud();
        this.minimap.renderMinimap(this.car, cp, this.onFoot ? this.player.pos : null, this.onFoot ? this.player.yaw + Math.PI : null, this.jobs.getWaypoint());
      }

      this.world.water.renderReflection(this.renderer, this.camera, flags.planarWater);
      this.car.renderRearMirror(this.renderer, flags.rearMirror, !this.onFoot && this.camCtrl.mode === 'COCKPIT');
      this.postfx.updateUniforms(this.elapsed, this.car, skyState, rainAmt, this.onFoot ? 'ONFOOT' : this.camCtrl.mode, flags.dof);
      this.postfx.render();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    this.input.dispose(); this.audio.dispose(); this.effects.dispose();
    this.world.dispose(); this.roads.dispose(); this.sky.dispose();
    this.npcMgr.dispose(); this.postfx.dispose(); this.physics.free(); this.renderer.dispose();
  }
}
