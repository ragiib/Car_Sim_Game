// Visual FX: tire smoke, dust clouds, collision sparks, ring-buffered skid marks, and WeatherSystem.

import * as THREE from 'three';
import { createSmokeTexture } from './textures.js';
import { WeatherSystem } from './weather.js';

const MAX_SMOKE = 140;
const MAX_SPARKS = 80;
const MAX_SKIDS = 540;

export class EffectsManager {
  constructor(scene, rainCount = 2200) {
    this.scene = scene;
    this.weather = new WeatherSystem(scene, rainCount);

    // Pooled smoke / dust / splash sprites
    this.smokeTex = createSmokeTexture();
    this.smokePool = [];
    this.smokeIdx = 0;
    this.smokeGroup = new THREE.Group();
    for (let i = 0; i < MAX_SMOKE; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex, transparent: true, opacity: 0, depthWrite: false, color: 0xe6edf2,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.smokeGroup.add(sp);
      this.smokePool.push({ sprite: sp, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, startScale: 0.5 });
    }
    scene.add(this.smokeGroup);

    // Collision sparks (additive glowing line particles)
    const spPos = new Float32Array(MAX_SPARKS * 6);
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    this.sparkMat = new THREE.LineBasicMaterial({
      color: 0xffd275, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
    });
    this.sparkLines = new THREE.LineSegments(spGeo, this.sparkMat);
    this.sparkLines.frustumCulled = false;
    this.sparks = Array.from({ length: MAX_SPARKS }, () => ({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4 }));
    this._sparkIdx = 0;
    scene.add(this.sparkLines);

    // Ring-buffered skid marks / tire tracks
    const skidGeo = new THREE.PlaneGeometry(0.32, 1.0);
    skidGeo.rotateX(-Math.PI / 2);
    this.skidMat = new THREE.MeshBasicMaterial({
      color: 0x111317, transparent: true, opacity: 0.46, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, this.skidMat, MAX_SKIDS);
    this.skidMesh.frustumCulled = false;
    this.skidIdx = 0;
    const hideMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_SKIDS; i++) this.skidMesh.setMatrixAt(i, hideMat);
    this.skidMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.skidMesh);

    this._dummy = new THREE.Object3D();
    this._quat = new THREE.Quaternion();
    this._tmpNormal = new THREE.Vector3();
    this._tmpFwd = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpMat = new THREE.Matrix4();
  }

  get rainEnabled() { return this.weather.rainEnabled; }
  set rainEnabled(v) { this.weather.rainEnabled = v; }
  get rainAmount() { return this.weather.rainAmount; }
  get fogEnabled() { return this.weather.fogEnabled; }
  set fogEnabled(v) { this.weather.fogEnabled = v; }
  get fogAmount() { return this.weather.fogAmount; }
  get lightningFlash() { return this.weather.lightningFlash; }

  setRainCount(count) { this.weather.setRainCount(count); }

  spawnSmoke(x, y, z, vx = 0, vz = 0, isDust = false, scale = 0.7) {
    const p = this.smokePool[this.smokeIdx];
    this.smokeIdx = (this.smokeIdx + 1) % MAX_SMOKE;
    p.life = 0;
    p.maxLife = 0.55 + Math.random() * 0.45;
    p.vx = vx * 0.12 + (Math.random() - 0.5) * 1.4;
    p.vy = 0.8 + Math.random() * 1.3;
    p.vz = vz * 0.12 + (Math.random() - 0.5) * 1.4;
    p.startScale = scale * (0.75 + Math.random() * 0.45);
    p.sprite.position.set(x, y + 0.18, z);
    p.sprite.material.color.setHex(isDust ? 0xb59b79 : 0xe4e9ef);
    p.sprite.material.opacity = isDust ? 0.36 : 0.44;
    p.sprite.scale.setScalar(p.startScale);
    p.sprite.visible = true;
  }

  spawnSparks(x, y, z, count = 12) {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this._sparkIdx];
      this._sparkIdx = (this._sparkIdx + 1) % MAX_SPARKS;
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 9;
      s.x = x; s.y = y; s.z = z;
      s.vx = Math.cos(a) * spd;
      s.vy = 2.5 + Math.random() * 6.5;
      s.vz = Math.sin(a) * spd;
      s.life = 0.35 + Math.random() * 0.25;
      s.maxLife = s.life;
    }
  }

  addSkidMark(prevPos, currPos, normal, isDirt = false) {
    const dx = currPos.x - prevPos.x;
    const dy = currPos.y - prevPos.y;
    const dz = currPos.z - prevPos.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.15 || len > 4.5) return;

    this._tmpNormal.set(normal.x, normal.y, normal.z).normalize();
    this._tmpFwd.set(dx / len, dy / len, dz / len);
    this._tmpRight.crossVectors(this._tmpNormal, this._tmpFwd).normalize();
    this._tmpFwd.crossVectors(this._tmpRight, this._tmpNormal).normalize();
    this._tmpMat.makeBasis(this._tmpRight, this._tmpNormal, this._tmpFwd);
    this._quat.setFromRotationMatrix(this._tmpMat);

    this._dummy.position.set((prevPos.x + currPos.x) * 0.5, (prevPos.y + currPos.y) * 0.5 + 0.06, (prevPos.z + currPos.z) * 0.5);
    this._dummy.quaternion.copy(this._quat);
    this._dummy.scale.set(isDirt ? 1.25 : 1.0, 1, len * 1.15);
    this._dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidIdx, this._dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidIdx = (this.skidIdx + 1) % MAX_SKIDS;
  }

  update(dt, targetPos, groundY, hour, onThunder) {
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.sprite.visible) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.sprite.visible = false; continue; }
      const t = p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.vx *= 0.96; p.vz *= 0.96;
      p.sprite.scale.setScalar(p.startScale * (1 + t * 2.8));
      p.sprite.material.opacity = (1 - t) * (1 - t) * 0.44;
    }

    // Update collision sparks
    const sArr = this.sparkLines.geometry.attributes.position.array;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      const ai = i * 6;
      if (s.life > 0) {
        s.life -= dt;
        s.vy -= 18 * dt;
        const px = s.x, py = s.y, pz = s.z;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        sArr[ai] = px; sArr[ai + 1] = py; sArr[ai + 2] = pz;
        sArr[ai + 3] = s.x; sArr[ai + 4] = s.y; sArr[ai + 5] = s.z;
      } else {
        sArr[ai] = sArr[ai + 3] = 0; sArr[ai + 1] = sArr[ai + 4] = -999; sArr[ai + 2] = sArr[ai + 5] = 0;
      }
    }
    this.sparkLines.geometry.attributes.position.needsUpdate = true;

    this.weather.update(dt, targetPos, groundY, hour, onThunder);
  }

  dispose() {
    this.smokeTex.dispose();
    this.smokePool.forEach((p) => p.sprite.material.dispose());
    this.sparkLines.geometry.dispose();
    this.sparkMat.dispose();
    this.skidMesh.geometry.dispose();
    this.skidMat.dispose();
    this.weather.dispose();
  }
}
