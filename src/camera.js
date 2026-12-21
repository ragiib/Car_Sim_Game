// Camera controller: Chase, Hood, Cockpit, Free Orbit, and Start-screen showcase, with terrain clamping.

import * as THREE from 'three';
import { getHeightAt } from './terrain.js';
import { WATER_LEVEL } from './settings.js';

export const CAMERA_MODES = ['CHASE', 'HOOD', 'COCKPIT', 'ORBIT'];

export class CameraController {
  constructor(camera) {
    this.camera = camera;
    this.modeIndex = 0;

    // Chase lag state
    this.smoothPos = new THREE.Vector3(2.8, 7, -33);
    this.smoothLook = new THREE.Vector3(2.8, 5, -18);
    this.currentFov = 62;

    // Orbit camera state
    this.orbitYaw = 0.55;
    this.orbitPitch = 0.32;
    this.orbitDist = 9.5;
    this.chaseZoom = 0;
    this.freeLookYaw = 0;
    this.showcaseAngle = 0.7;

    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._desiredLook = new THREE.Vector3();
  }

  get mode() {
    return CAMERA_MODES[this.modeIndex];
  }

  cycleMode() {
    this.modeIndex = (this.modeIndex + 1) % CAMERA_MODES.length;
    return this.mode;
  }

  _clampAboveTerrain(pos, minClearance = 1.1) {
    const groundY = Math.max(getHeightAt(pos.x, pos.z), WATER_LEVEL);
    if (pos.y < groundY + minClearance) {
      pos.y = groundY + minClearance;
    }
  }

  update(dt, car, orbitInput, isTitleScreen = false) {
    const carPos = car.renderPos;
    const carQuat = car.renderQuat;
    this._fwd.set(0, 0, 1).applyQuaternion(carQuat).normalize();
    this._up.set(0, 1, 0).applyQuaternion(carQuat).normalize();

    if (isTitleScreen) {
      this.showcaseAngle += dt * 0.22;
      const dist = 8.4;
      this._desiredPos.set(
        carPos.x + Math.sin(this.showcaseAngle) * dist,
        carPos.y + 2.8,
        carPos.z + Math.cos(this.showcaseAngle) * dist
      );
      this._clampAboveTerrain(this._desiredPos, 1.4);
      this.camera.position.lerp(this._desiredPos, Math.min(1, dt * 4));
      this._desiredLook.set(carPos.x, carPos.y + 0.7, carPos.z + 1.0);
      this.camera.lookAt(this._desiredLook);
      this.currentFov += (54 - this.currentFov) * Math.min(1, dt * 4);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
      return;
    }

    const speedNorm = Math.min(1, car.speedKmh / 225);
    const nitroKick = car.nitroActive ? 6 : 0;

    if (this.mode === 'CHASE') {
      this.chaseZoom = Math.max(-2.2, Math.min(5.5, this.chaseZoom + orbitInput.wheel * 0.65));
      if (orbitInput.freeLook) this.freeLookYaw -= orbitInput.dx * 0.008;
      else this.freeLookYaw *= Math.pow(0.06, dt);

      const horizFwd = new THREE.Vector3(this._fwd.x, 0, this._fwd.z);
      if (horizFwd.lengthSq() < 0.001) horizFwd.set(0, 0, 1);
      horizFwd.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.freeLookYaw);

      const dist = 7.4 + speedNorm * 1.4 + this.chaseZoom;
      const height = 2.95 + speedNorm * 0.35 + this.chaseZoom * 0.22;
      this._desiredPos.copy(carPos)
        .addScaledVector(horizFwd, -dist)
        .add(new THREE.Vector3(0, height, 0));
      this._clampAboveTerrain(this._desiredPos, 1.25);

      const posLerp = 1 - Math.exp(-dt * (6.2 + speedNorm * 2.5));
      this.smoothPos.lerp(this._desiredPos, posLerp);
      this._clampAboveTerrain(this.smoothPos, 1.05);

      this._desiredLook.copy(carPos)
        .addScaledVector(horizFwd, 5.2)
        .add(new THREE.Vector3(0, 1.15, 0));
      const lookLerp = 1 - Math.exp(-dt * 10.0);
      this.smoothLook.lerp(this._desiredLook, lookLerp);

      this.camera.position.copy(this.smoothPos);
      this.camera.lookAt(this.smoothLook);

      const targetFov = 62 + speedNorm * 20 + nitroKick;
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 5);
    } else if (this.mode === 'HOOD') {
      const offset = new THREE.Vector3(0, 0.78, 1.05).applyQuaternion(carQuat);
      this._desiredPos.copy(carPos).add(offset);
      this._clampAboveTerrain(this._desiredPos, 0.65);
      this.camera.position.copy(this._desiredPos);

      this._desiredLook.copy(this._desiredPos)
        .addScaledVector(this._fwd, 28)
        .addScaledVector(this._up, -0.5);
      this.camera.lookAt(this._desiredLook);

      const targetFov = 68 + speedNorm * 18 + nitroKick;
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6);
    } else if (this.mode === 'COCKPIT') {
      // Driver eye position on left seat behind steering wheel & glowing dash
      const offset = new THREE.Vector3(0.32, 0.71, -0.04).applyQuaternion(carQuat);
      this._desiredPos.copy(carPos).add(offset);
      this.camera.position.copy(this._desiredPos);

      this._desiredLook.copy(this._desiredPos)
        .addScaledVector(this._fwd, 24)
        .addScaledVector(this._up, -1.2);
      this.camera.lookAt(this._desiredLook);

      const targetFov = 70 + speedNorm * 12 + nitroKick * 0.5;
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6);
    } else {
      // Free orbit camera (drag mouse + wheel zoom)
      this.orbitYaw -= orbitInput.dx * 0.0065;
      this.orbitPitch = Math.max(0.08, Math.min(1.25, this.orbitPitch + orbitInput.dy * 0.0055));
      this.orbitDist = Math.max(4.5, Math.min(24, this.orbitDist + orbitInput.wheel * 1.1));

      const ox = Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      const oy = Math.sin(this.orbitPitch) * this.orbitDist;
      const oz = Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;

      this._desiredPos.set(carPos.x + ox, carPos.y + oy + 0.8, carPos.z + oz);
      this._clampAboveTerrain(this._desiredPos, 1.2);
      this.camera.position.copy(this._desiredPos);
      this.camera.lookAt(carPos.x, carPos.y + 0.8, carPos.z);

      this.currentFov += (60 - this.currentFov) * Math.min(1, dt * 5);
    }

    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();
  }
}
