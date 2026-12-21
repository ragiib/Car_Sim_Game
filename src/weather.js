// Weather FX: rain streaks, ground splash rings, lake morning mist, lightning + thunder trigger, and fog mode.

import * as THREE from 'three';
import { WATER_LEVEL } from './settings.js';
import { LAKE_CENTER } from './terrain.js';
import { createSmokeTexture } from './textures.js';

const MAX_SPLASH = 36;

export class WeatherSystem {
  constructor(scene, rainCount = 2200) {
    this.scene = scene;
    this.rainEnabled = false;
    this.rainAmount = 0;
    this.fogEnabled = false;
    this.fogAmount = 0;
    this.rainCount = rainCount;

    this.lightningFlash = 0;
    this._thunderTimer = 8 + Math.random() * 14;
    this._buildRain(rainCount);

    // Rain splash rings near ground/car
    const ringGeo = new THREE.RingGeometry(0.18, 0.28, 12);
    ringGeo.rotateX(-Math.PI / 2);
    this.splashMat = new THREE.MeshBasicMaterial({
      color: 0xcbdcf5, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
    });
    this.splashMesh = new THREE.InstancedMesh(ringGeo, this.splashMat, MAX_SPLASH);
    this.splashMesh.frustumCulled = false;
    this.splashes = Array.from({ length: MAX_SPLASH }, () => ({ x: 0, y: 0, z: 0, age: 9 }));
    this._splashIdx = 0;
    this._dummy = new THREE.Object3D();
    scene.add(this.splashMesh);

    // Morning valley mist billboards hovering gently over Emerald Lake
    this.mistTex = createSmokeTexture();
    this.mistGroup = new THREE.Group();
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.mistTex, color: 0xdbeafe, transparent: true, opacity: 0.16, depthWrite: false,
      }));
      const a = (i / 12) * Math.PI * 2;
      const rad = 25 + (i % 3) * 36;
      m.position.set(LAKE_CENTER.x + Math.cos(a) * rad, WATER_LEVEL + 5.5 + (i % 2) * 3.5, LAKE_CENTER.z + Math.sin(a) * rad);
      m.scale.set(62 + (i % 3) * 18, 18, 1);
      this.mistGroup.add(m);
    }
    scene.add(this.mistGroup);
  }

  _buildRain(count) {
    if (this.rainLines) {
      this.scene.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      this.rainLines.material.dispose();
    }
    this.rainCount = count;
    const pos = new Float32Array(count * 6);
    this.rainOffsets = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.rainOffsets[i * 3] = (Math.random() - 0.5) * 90;
      this.rainOffsets[i * 3 + 1] = Math.random() * 44;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xd4e4f7, transparent: true, opacity: 0, depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  setRainCount(count) {
    if (count !== this.rainCount) this._buildRain(count);
  }

  update(dt, targetPos, groundY, hour, onThunder) {
    this.rainAmount += ((this.rainEnabled ? 1 : 0) - this.rainAmount) * Math.min(1, dt * 1.4);
    this.fogAmount += ((this.fogEnabled ? 1 : 0) - this.fogAmount) * Math.min(1, dt * 1.1);

    // Rain streaks
    this.rainLines.visible = this.rainAmount > 0.01;
    if (this.rainLines.visible) {
      this.rainLines.material.opacity = this.rainAmount * 0.52;
      const arr = this.rainLines.geometry.attributes.position.array;
      for (let i = 0; i < this.rainCount; i++) {
        const oi = i * 3;
        let ry = this.rainOffsets[oi + 1] - 42 * dt;
        if (ry < -4) ry += 44;
        this.rainOffsets[oi + 1] = ry;
        const wx = targetPos.x + this.rainOffsets[oi];
        const wy = targetPos.y + ry;
        const wz = targetPos.z + this.rainOffsets[oi + 2];
        const ai = i * 6;
        arr[ai] = wx; arr[ai + 1] = wy; arr[ai + 2] = wz;
        arr[ai + 3] = wx - 0.14; arr[ai + 4] = wy - 1.65; arr[ai + 5] = wz - 0.14;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // Splash rings on ground near car during rain
    this.splashMesh.visible = this.rainAmount > 0.1;
    if (this.splashMesh.visible) {
      if (Math.random() < this.rainAmount * 0.85) {
        const s = this.splashes[this._splashIdx];
        this._splashIdx = (this._splashIdx + 1) % MAX_SPLASH;
        s.x = targetPos.x + (Math.random() - 0.5) * 28;
        s.y = groundY + 0.14;
        s.z = targetPos.z + (Math.random() - 0.5) * 28;
        s.age = 0;
      }
      for (let i = 0; i < MAX_SPLASH; i++) {
        const s = this.splashes[i];
        s.age += dt * 3.2;
        const sc = s.age < 1 ? 0.35 + s.age * 1.4 : 0;
        this._dummy.position.set(s.x, s.y, s.z);
        this._dummy.scale.setScalar(sc);
        this._dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
      this.splashMat.opacity = this.rainAmount * 0.42;
    }

    // Lightning flashes & thunder during rain
    if (this.lightningFlash > 0) this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    if (this.rainEnabled) {
      this._thunderTimer -= dt;
      if (this._thunderTimer <= 0) {
        this._thunderTimer = 9 + Math.random() * 14;
        this.lightningFlash = 1.0;
        if (onThunder) onThunder();
      }
    }

    // Morning / fog-weather valley mist around lake
    const isMorning = hour >= 5 && hour <= 10.5;
    const mistAlpha = Math.min(0.32, (isMorning ? 0.15 : 0.04) + this.fogAmount * 0.2 + this.rainAmount * 0.08);
    this.mistGroup.children.forEach((m, i) => {
      m.material.opacity = mistAlpha;
      m.position.x += Math.sin(dt * 0.5 + i) * 0.02;
    });
  }

  dispose() {
    this.rainLines.geometry.dispose();
    this.rainLines.material.dispose();
    this.splashMesh.geometry.dispose();
    this.splashMat.dispose();
    this.mistTex.dispose();
    this.mistGroup.children.forEach((m) => m.material.dispose());
  }
}
