// Instanced wind-swaying grass blades and wildflowers streaming around the player.

import * as THREE from 'three';
import { WATER_LEVEL } from './settings.js';
import { getHeightAt, hash2D } from './terrain.js';
import { attachMaterialWithCSM } from './graphics.js';

const GRASS_SPAN = 96; // wraps around player within 48m radius

export class GrassField {
  constructor(scene, roads, maxCount = 2800, csm = null) {
    this.scene = scene;
    this.roads = roads;
    this.maxCount = maxCount;
    this.activeCount = maxCount;
    this.timeUniform = { value: 0 };
    this.lastCenterX = 9999;
    this.lastCenterZ = 9999;

    // Crossed blade quad geometry for lush volume from all angles
    const geo = new THREE.PlaneGeometry(0.42, 0.72, 1, 2);
    geo.translate(0, 0.36, 0);
    this.geo = geo;

    const windPatch = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        float sway = sin(uTime * 2.1 + instanceMatrix[3].x * 0.27 + instanceMatrix[3].z * 0.23) * 0.16;
        float hMask = clamp(position.y / 0.72, 0.0, 1.0);
        transformed.x += sway * hMask * hMask;
        transformed.z += sway * 0.45 * hMask * hMask;
        `
      );
    };
    windPatch.cacheKey = 'grassWind';
    this.mat = attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      color: 0x6ba644,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }), windPatch);

    const flowerGeo = new THREE.IcosahedronGeometry(0.11, 0);
    flowerGeo.translate(0, 0.56, 0);
    this.flowerGeo = flowerGeo;
    this.flowerMat = attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
    }));

    this.grassMesh = new THREE.InstancedMesh(geo, this.mat, Math.max(1, maxCount));
    this.grassMesh.frustumCulled = false;
    this.grassMesh.receiveShadow = true;
    this.grassMesh.castShadow = false;
    scene.add(this.grassMesh);

    this.flowerCount = Math.max(1, Math.floor(maxCount * 0.08));
    this.flowerMesh = new THREE.InstancedMesh(flowerGeo, this.flowerMat, this.flowerCount);
    this.flowerMesh.frustumCulled = false;
    scene.add(this.flowerMesh);

    this._dummy = new THREE.Object3D();
    this._col = new THREE.Color();
    this._flowerPalette = [0xfef08a, 0xfda4af, 0xe0f2fe, 0xfdba74, 0xf8fafc];
  }

  setCount(count) {
    if (count === this.activeCount) return;
    this.activeCount = Math.min(this.maxCount, count);
    this.grassMesh.visible = this.activeCount > 0;
    this.flowerMesh.visible = this.activeCount > 0;
    if (this.activeCount > 0) {
      this.grassMesh.count = this.activeCount;
      this.flowerMesh.count = Math.max(1, Math.floor(this.activeCount * 0.08));
      this.lastCenterX = 9999; // force refresh
    }
  }

  update(elapsed, carPos, enabled) {
    this.grassMesh.visible = enabled && this.activeCount > 0;
    this.flowerMesh.visible = enabled && this.activeCount > 0;
    if (!this.grassMesh.visible) return;
    this.timeUniform.value = elapsed;

    // Re-scatter blades cleanly when player moves >14m
    if (Math.hypot(carPos.x - this.lastCenterX, carPos.z - this.lastCenterZ) < 14) return;
    this.lastCenterX = carPos.x;
    this.lastCenterZ = carPos.z;

    const snapX = Math.floor(carPos.x / 10) * 10;
    const snapZ = Math.floor(carPos.z / 10) * 10;
    const d = this._dummy;
    let gi = 0;
    let fi = 0;

    for (let i = 0; i < this.activeCount; i++) {
      const rx = hash2D(snapX + i * 3, snapZ + i, 51) - 0.5;
      const rz = hash2D(snapX + i, snapZ + i * 5, 57) - 0.5;
      const wx = snapX + rx * GRASS_SPAN;
      const wz = snapZ + rz * GRASS_SPAN;

      // Skip roads, town interior, underwater, and high rocky peaks
      if (Math.max(Math.abs(wx), Math.abs(wz)) < 138) {
        d.scale.set(0, 0, 0);
        d.updateMatrix();
        this.grassMesh.setMatrixAt(gi++, d.matrix);
        continue;
      }
      const rInfo = this.roads.getRoadInfo(wx, wz);
      if (rInfo && rInfo.dist < rInfo.halfWidth + 2.8) {
        d.scale.set(0, 0, 0);
        d.updateMatrix();
        this.grassMesh.setMatrixAt(gi++, d.matrix);
        continue;
      }
      const y = getHeightAt(wx, wz);
      if (y < WATER_LEVEL + 1.8 || y > 44) {
        d.scale.set(0, 0, 0);
        d.updateMatrix();
        this.grassMesh.setMatrixAt(gi++, d.matrix);
        continue;
      }

      const distFade = 1.0 - Math.max(0, Math.min(1, (Math.hypot(rx, rz) - 0.34) / 0.16));
      const sc = (0.7 + hash2D(i, snapX, 61) * 0.75) * distFade;
      d.position.set(wx, y - 0.04, wz);
      d.rotation.set(0, hash2D(snapZ, i, 63) * Math.PI, 0);
      d.scale.set(sc, sc * (0.85 + hash2D(i, snapZ, 67) * 0.5), sc);
      d.updateMatrix();
      this.grassMesh.setMatrixAt(gi, d.matrix);
      this._col.setRGB(
        0.55 + hash2D(i, 1, 71) * 0.35,
        0.78 + hash2D(i, 2, 73) * 0.35,
        0.38 + hash2D(i, 3, 79) * 0.22
      );
      this.grassMesh.setColorAt(gi, this._col);
      gi++;

      if (fi < this.flowerMesh.count && i % 12 === 0 && sc > 0.35) {
        d.scale.setScalar(sc);
        d.updateMatrix();
        this.flowerMesh.setMatrixAt(fi, d.matrix);
        this._col.setHex(this._flowerPalette[Math.floor(hash2D(i, snapX, 83) * this._flowerPalette.length)]);
        this.flowerMesh.setColorAt(fi, this._col);
        fi++;
      }
    }

    this.grassMesh.instanceMatrix.needsUpdate = true;
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    for (let k = fi; k < this.flowerMesh.count; k++) {
      d.scale.set(0, 0, 0); d.updateMatrix();
      this.flowerMesh.setMatrixAt(k, d.matrix);
    }
    this.flowerMesh.instanceMatrix.needsUpdate = true;
    if (this.flowerMesh.instanceColor) this.flowerMesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.flowerGeo.dispose();
    this.flowerMat.dispose();
  }
}
