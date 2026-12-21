// GT sports car controller powered by Rapier DynamicRayCastVehicleController.
// Gameplay, physics, and controls preserved; enhanced visuals, paints, wipers, mirror & sparks.

import * as THREE from 'three';
import { getHeightAt, getSurfaceType } from './terrain.js';
import { WATER_LEVEL } from './settings.js';
import { buildCarModel, PAINT_FINISHES } from './carModel.js';
import { buildCarLightingExtras } from './carLighting.js';

const CAR_MASS = 1200;
const WHEEL_RADIUS = 0.36;
const SUSP_REST = 0.34;
const MAX_SPEED_MS = 63.5;   // ~220 km/h cruise top speed
const NITRO_SPEED_MS = 77.0; // ~266 km/h with nitro

const GEAR_MAX_SPEEDS = [13.5, 23.0, 35.0, 48.0, 66.0];
const WHEEL_LAYOUT = [
  { name: 'FL', x: 0.88, y: 0.16, z: 1.38, front: true },
  { name: 'FR', x: -0.88, y: 0.16, z: 1.38, front: true },
  { name: 'RL', x: 0.88, y: 0.16, z: -1.32, front: false },
  { name: 'RR', x: -0.88, y: 0.16, z: -1.32, front: false },
];

export class PlayerCar {
  constructor(scene, physicsWorld, RAPIER, spawn = { x: -2.8, z: -24, yaw: 0 }, paintIndex = 0, csm = null) {
    this.scene = scene;
    this.physics = physicsWorld;
    this.RAPIER = RAPIER;
    this.spawn = { ...spawn };
    this.paintIndex = paintIndex;

    this.speedMs = 0;
    this.speedKmh = 0;
    this.forwardSpeed = 0;
    this.rpm = 850;
    this.rpmNorm = 0;
    this.gear = 1;
    this.isReverse = false;
    this.nitro = 1.0;
    this.nitroActive = false;
    this.headlightsOn = true;
    this.surface = 'road';
    this.slipIntensity = 0;
    this.isBraking = false;
    this.steerAngle = 0;
    this.mods = { engine: 1, topSpeed: MAX_SPEED_MS, grip: 1, brakes: 1, susp: 1, nitro: 1, tint: 0.72, rimColor: 0xd4dde8 };
    this._mirrorFrame = 0;
    this._dashTimer = 0;
    this._wiperPhase = 0;

    this.prevPos = new THREE.Vector3();
    this.currPos = new THREE.Vector3();
    this.prevQuat = new THREE.Quaternion();
    this.currQuat = new THREE.Quaternion();
    this.renderPos = new THREE.Vector3();
    this.renderQuat = new THREE.Quaternion();
    this.wheelPrevSkid = [null, null, null, null];
    this._prevSpeedVec = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpWheelOff = new THREE.Vector3();
    this._tmpFwd = new THREE.Vector3();
    this._tmpCamTarget = new THREE.Vector3();

    this.model = buildCarModel(scene, WHEEL_LAYOUT, WHEEL_RADIUS, paintIndex, csm);
    this.mesh = this.model.mesh;
    this.extras = buildCarLightingExtras(this.mesh, scene);
    this._buildPhysics();
    this.respawn();
  }

  cyclePaint() {
    this.paintIndex = (this.paintIndex + 1) % PAINT_FINISHES.length;
    return this.model.setPaint(this.paintIndex);
  }

  applyUpgrades(mods, carDef = null) {
    this.mods = { ...this.mods, ...mods };
    if (this.model.glassMat) this.model.glassMat.opacity = mods.tint;
    if (this.model.wheelVisuals) {
      this.model.wheelVisuals.forEach((wv) => {
        const rim = wv.spin.children[1];
        if (rim?.material?.color) rim.material.color.setHex(mods.rimColor);
      });
    }
    if (carDef) {
      this.model.paintMat.color.setHex(carDef.color);
      this.model.bodyGroup.scale.set(...carDef.stats.bodyScale);
    }
  }

  _buildPhysics() {
    const rbDesc = this.RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(this.spawn.x, getHeightAt(this.spawn.x, this.spawn.z) + 1.1, this.spawn.z)
      .setCanSleep(false)
      .setLinearDamping(0.025)
      .setAngularDamping(0.45)
      .setCcdEnabled(true);
    this.body = this.physics.createRigidBody(rbDesc);

    const colDesc = this.RAPIER.ColliderDesc.roundCuboid(0.92, 0.25, 2.08, 0.06)
      .setTranslation(0, 0.15, 0)
      .setFriction(0.35)
      .setRestitution(0.08)
      .setMassProperties(
        CAR_MASS,
        { x: 0, y: -0.18, z: 0.04 },
        { x: 1800, y: 2150, z: 760 },
        { x: 0, y: 0, z: 0, w: 1 }
      );
    this.chassisCollider = this.physics.createCollider(colDesc, this.body);

    this.vehicle = this.physics.createVehicleController(this.body);
    this.vehicle.indexUpAxis = 1;
    this.vehicle.setIndexForwardAxis = 2;

    for (const w of WHEEL_LAYOUT) {
      this.vehicle.addWheel(
        { x: w.x, y: w.y, z: w.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        SUSP_REST,
        WHEEL_RADIUS
      );
      const i = this.vehicle.numWheels() - 1;
      this.vehicle.setWheelMaxSuspensionTravel(i, 0.26);
      this.vehicle.setWheelSuspensionStiffness(i, 40.0);
      this.vehicle.setWheelSuspensionCompression(i, 4.0);
      this.vehicle.setWheelSuspensionRelaxation(i, 5.6);
      this.vehicle.setWheelMaxSuspensionForce(i, 18000);
      this.vehicle.setWheelFrictionSlip(i, w.front ? 2.5 : 2.3);
      this.vehicle.setWheelSideFrictionStiffness(i, w.front ? 1.45 : 1.35);
    }
    this._filterSelf = (col) => col.handle !== this.chassisCollider.handle;
  }

  respawn() {
    const y = getHeightAt(this.spawn.x, this.spawn.z) + 0.95;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.spawn.yaw || 0);
    this.body.setTranslation({ x: this.spawn.x, y, z: this.spawn.z }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.wheelPrevSkid.fill(null);
    this.syncTransformsImmediate();
  }

  resetUpright() {
    const p = this.body.translation();
    const rot = this.body.rotation();
    const euler = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w), 'YXZ');
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), euler.y);
    const groundY = getHeightAt(p.x, p.z);
    this.body.setTranslation({ x: p.x, y: Math.max(p.y, groundY) + 1.2, z: p.z }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.wheelPrevSkid.fill(null);
  }

  syncTransformsImmediate() {
    const p = this.body.translation();
    const r = this.body.rotation();
    this.prevPos.set(p.x, p.y, p.z);
    this.currPos.set(p.x, p.y, p.z);
    this.prevQuat.set(r.x, r.y, r.z, r.w);
    this.currQuat.set(r.x, r.y, r.z, r.w);
    this.renderPos.copy(this.currPos);
    this.renderQuat.copy(this.currQuat);
    this.mesh.position.copy(this.renderPos);
    this.mesh.quaternion.copy(this.renderQuat);
  }

  stepPhysics(dt, input, rainAmount, effects) {
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);

    const lv = this.body.linvel();
    const speedVec = new THREE.Vector3(lv.x, lv.y, lv.z);
    const dv = speedVec.distanceTo(this._prevSpeedVec);
    this._prevSpeedVec.copy(speedVec);
    const impact = dv > 5.5 ? Math.min(1, (dv - 5.5) / 14) : 0;
    if (impact > 0.1 && effects.spawnSparks) {
      const p = this.body.translation();
      effects.spawnSparks(p.x, p.y + 0.35, p.z, Math.round(8 + impact * 14));
    }

    this.speedMs = Math.hypot(lv.x, lv.z);
    this.speedKmh = this.speedMs * 3.6;
    this.forwardSpeed = this.vehicle.currentVehicleSpeed();

    const speedFactor = Math.min(1, this.speedKmh / 210);
    const maxSteer = 0.56 - speedFactor * 0.36;
    this.steerAngle += (input.steer * maxSteer - this.steerAngle) * Math.min(1, dt * 8.5);
    this.vehicle.setWheelSteering(0, this.steerAngle);
    this.vehicle.setWheelSteering(1, this.steerAngle);

    const absFwd = Math.abs(this.forwardSpeed);
    let driveForce = 0;
    let brakeForce = 0;
    this.isReverse = false;
    this.isBraking = false;

    const wantNitro = input.nitro && input.throttle > 0.1 && this.nitro > 0.02 && !input.handbrake;
    this.nitroActive = wantNitro;
    this.nitro = wantNitro
      ? Math.max(0, this.nitro - dt * (0.28 / this.mods.nitro))
      : Math.min(1, this.nitro + dt * (this.slipIntensity > 0.25 ? 0.16 : 0.08) * this.mods.nitro);

    const topSpeed = (wantNitro ? this.mods.topSpeed + 13.5 : this.mods.topSpeed);
    if (input.throttle > 0 && this.forwardSpeed < -1.5) {
      brakeForce = 140 * this.mods.brakes * input.throttle;
      this.isBraking = true;
    } else if (input.brake > 0 && this.forwardSpeed > 1.5) {
      brakeForce = 135 * this.mods.brakes * input.brake;
      this.isBraking = true;
    } else if (input.brake > 0) {
      this.isReverse = true;
      driveForce = -6200 * this.mods.engine * input.brake * Math.max(0, 1 - absFwd / 20);
    } else if (input.throttle > 0) {
      const fwdPos = Math.max(0, this.forwardSpeed);
      const cap = Math.max(0, 1 - Math.pow(fwdPos / topSpeed, 3.4));
      driveForce = (wantNitro ? 18500 : 13200) * this.mods.engine * input.throttle * cap;
    }

    if (this.isReverse) {
      this.gear = 0;
      this.rpmNorm = Math.min(1, (absFwd / 20) * 0.8 + 0.14);
    } else {
      let g = 1;
      for (let i = 0; i < GEAR_MAX_SPEEDS.length - 1; i++) {
        if (Math.max(0, this.forwardSpeed) > GEAR_MAX_SPEEDS[i] * 0.88) g = i + 2;
      }
      this.gear = g;
      const prevMax = g === 1 ? 0 : GEAR_MAX_SPEEDS[g - 2] * 0.72;
      const currMax = GEAR_MAX_SPEEDS[g - 1];
      const frac = Math.max(0, Math.min(1, (Math.max(0, this.forwardSpeed) - prevMax) / (currMax - prevMax)));
      this.rpmNorm = Math.max(0.12 + input.throttle * 0.16, Math.min(1, 0.24 + frac * 0.72 + (wantNitro ? 0.08 : 0)));
    }
    this.rpm = 850 + this.rpmNorm * 6650;

    this.vehicle.setWheelEngineForce(0, driveForce * 0.2);
    this.vehicle.setWheelEngineForce(1, driveForce * 0.2);
    this.vehicle.setWheelEngineForce(2, driveForce * 0.3);
    this.vehicle.setWheelEngineForce(3, driveForce * 0.3);
    this.vehicle.setWheelBrake(0, brakeForce * 0.65);
    this.vehicle.setWheelBrake(1, brakeForce * 0.65);
    this.vehicle.setWheelBrake(2, input.handbrake ? 135 : brakeForce * 0.45);
    this.vehicle.setWheelBrake(3, input.handbrake ? 135 : brakeForce * 0.45);
    if (input.handbrake) this.isBraking = true;

    const wetScale = 1 - rainAmount * 0.26;
    const pos = this.body.translation();
    this.surface = getSurfaceType(pos.x, pos.z);
    let maxSlip = 0;

    for (let i = 0; i < 4; i++) {
      const inContact = this.vehicle.wheelIsInContact(i);
      const cp = this.vehicle.wheelContactPoint(i);
      const wSurf = cp ? getSurfaceType(cp.x, cp.z) : this.surface;
      const isRear = i >= 2;
      let grip = wSurf === 'road' ? 2.55 : wSurf === 'dirt' ? 1.55 : wSurf === 'sand' ? 1.25 : 1.72;
      grip *= wetScale * this.mods.grip;
      if (isRear && input.handbrake) grip *= 0.28;
      this.vehicle.setWheelFrictionSlip(i, grip);
      this.vehicle.setWheelSideFrictionStiffness(
        i, isRear && input.handbrake ? 0.34 : (wSurf === 'road' ? 1.5 : 0.96) * wetScale
      );

      const sideImp = Math.abs(this.vehicle.wheelSideImpulse(i) || 0);
      const skidding = inContact && this.speedKmh > 16 && (
        (isRear && input.handbrake) ||
        sideImp > (wSurf === 'road' ? 32 : 24) ||
        (this.isBraking && this.speedKmh > 48)
      );
      if (skidding && cp) {
        const sLevel = Math.min(1, (input.handbrake ? 0.85 : sideImp / 90) + (this.isBraking ? 0.3 : 0));
        if (sLevel > maxSlip) maxSlip = sLevel;
        if (this.wheelPrevSkid[i]) {
          const n = this.vehicle.wheelContactNormal(i) || { x: 0, y: 1, z: 0 };
          effects.addSkidMark(this.wheelPrevSkid[i], cp, n, wSurf !== 'road');
        }
        this.wheelPrevSkid[i] = { x: cp.x, y: cp.y, z: cp.z };
        if (Math.random() < (isRear ? 0.65 : 0.3)) {
          effects.spawnSmoke(cp.x, cp.y, cp.z, lv.x, lv.z, wSurf !== 'road', wSurf !== 'road' ? 0.9 : 0.65);
        }
      } else {
        this.wheelPrevSkid[i] = null;
      }

      // Mud/water splashes on wet/off-road driving at speed
      if (inContact && cp && this.speedKmh > 25 && (rainAmount > 0.35 || pos.y < WATER_LEVEL + 0.9) && Math.random() < 0.25) {
        effects.spawnSmoke(cp.x, cp.y, cp.z, lv.x * 0.4, lv.z * 0.4, wSurf !== 'road' && pos.y >= WATER_LEVEL + 0.9, 0.55);
      }
    }
    this.slipIntensity += (maxSlip - this.slipIntensity) * Math.min(1, dt * 10);

    this.body.resetForces(true);
    this.body.resetTorques(true);
    this._tmpUp.set(0, 1, 0).applyQuaternion(this.currQuat);
    const applyAntiRoll = (idxL, idxR, stiffness) => {
      const cL = this.vehicle.wheelIsInContact(idxL) ? SUSP_REST - (this.vehicle.wheelSuspensionLength(idxL) || SUSP_REST) : 0;
      const cR = this.vehicle.wheelIsInContact(idxR) ? SUSP_REST - (this.vehicle.wheelSuspensionLength(idxR) || SUSP_REST) : 0;
      const force = (cL - cR) * stiffness;
      if (Math.abs(force) < 1e-2) return;
      const pL = this.vehicle.wheelHardPoint(idxL);
      const pR = this.vehicle.wheelHardPoint(idxR);
      if (pL) this.body.addForceAtPoint({ x: this._tmpUp.x * force, y: this._tmpUp.y * force, z: this._tmpUp.z * force }, pL, true);
      if (pR) this.body.addForceAtPoint({ x: -this._tmpUp.x * force, y: -this._tmpUp.y * force, z: -this._tmpUp.z * force }, pR, true);
    };
    applyAntiRoll(0, 1, 4200 * this.mods.susp);
    applyAntiRoll(2, 3, 3800 * this.mods.susp);

    const downforce = this.speedMs * this.speedMs * 2.1;
    this.body.addForce({ x: -this._tmpUp.x * downforce, y: -this._tmpUp.y * downforce, z: -this._tmpUp.z * downforce }, true);

    this.vehicle.updateVehicle(dt, undefined, undefined, this._filterSelf);
    return impact;
  }

  capturePhysicsState() {
    const p = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(p.x, p.y, p.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);
  }

  renderRearMirror(renderer, active, isCockpit) {
    this._mirrorFrame++;
    if (!active || !isCockpit || !this.model.mirrorRT || this._mirrorFrame % 2 !== 0) return;
    const mc = this.model.mirrorCam;
    this._tmpFwd.set(0, 0, -1).applyQuaternion(this.renderQuat);
    const camPos = new THREE.Vector3(0, 0.72, -2.35).applyQuaternion(this.renderQuat).add(this.renderPos);
    mc.position.copy(camPos);
    mc.up.set(0, 1, 0).applyQuaternion(this.renderQuat);
    this._tmpCamTarget.copy(camPos).addScaledVector(this._tmpFwd, 25);
    mc.lookAt(this._tmpCamTarget);

    const prev = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.model.mirrorRT);
      renderer.render(this.scene, mc);
    } finally {
      renderer.setRenderTarget(prev);
    }
  }

  updateVisuals(alpha, dt, elapsed, nightFactor, rainAmount, fogAmount, flags) {
    this.renderPos.lerpVectors(this.prevPos, this.currPos, alpha);
    this.renderQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);
    this.mesh.position.copy(this.renderPos);
    this.mesh.quaternion.copy(this.renderQuat);

    // Subtle idle engine vibration on body panel group
    const idleVib = this.speedKmh < 8 ? Math.sin(elapsed * 42) * 0.004 : 0;
    this.model.bodyGroup.position.y = idleVib;
    this.model.steeringWheel.rotation.z = this.steerAngle * 2.6;

    // Animated windshield wipers during rain
    if (rainAmount > 0.15) {
      this._wiperPhase += dt * (2.6 + rainAmount * 2.4);
      const ang = (Math.sin(this._wiperPhase) * 0.5 + 0.5) * 1.15 - 0.15;
      for (const w of this.model.wipers) w.rotation.z = ang;
    } else {
      for (const w of this.model.wipers) w.rotation.z *= 0.9;
    }

    // Wet shine on clearcoat when raining
    if (this.paintIndex !== 5) {
      this.model.paintMat.clearcoatRoughness = Math.max(0.03, 0.09 - rainAmount * 0.06);
    }

    // Update cockpit digital gauge ~15 Hz
    this._dashTimer += dt;
    if (this._dashTimer > 0.066) {
      this._dashTimer = 0;
      this.model.dashGauge.update(this.speedKmh, this.rpmNorm, this.gear, this.isReverse);
    }

    for (let i = 0; i < 4; i++) {
      const w = WHEEL_LAYOUT[i];
      const sLen = this.vehicle.wheelIsInContact(i) ? this.vehicle.wheelSuspensionLength(i) : SUSP_REST + 0.14;
      this._tmpWheelOff.set(w.x, w.y - sLen, w.z).applyQuaternion(this.renderQuat);
      const vis = this.model.wheelVisuals[i];
      vis.pivot.position.copy(this.renderPos).add(this._tmpWheelOff);
      vis.pivot.quaternion.copy(this.renderQuat);
      vis.pivot.rotateY(this.vehicle.wheelSteering(i) || 0);
      vis.spin.rotation.x = this.vehicle.wheelRotation(i) || 0;
    }

    const brakeGlow = this.isBraking ? 4.2 : this.headlightsOn ? 1.0 : 0.25;
    this.model.taillightMat.emissiveIntensity = brakeGlow;
    for (const h of this.model.taillightHalos) {
      h.material.opacity = this.isBraking ? 0.88 : this.headlightsOn ? 0.24 : 0.05;
    }

    const beamBoost = 0.5 + nightFactor * 2.0 + rainAmount * 0.45;
    this.model.headlightMat.emissiveIntensity = this.headlightsOn ? 2.6 : 0.15;
    for (const sp of this.model.headlightSpots) {
      sp.visible = this.headlightsOn;
      sp.castShadow = Boolean(this.headlightsOn && flags.headlightShadows);
      sp.intensity = this.headlightsOn ? 46 * beamBoost : 0;
    }

    for (const f of this.model.nitroFlames) {
      f.visible = this.nitroActive;
      if (this.nitroActive) f.scale.set(1, 1, 0.78 + Math.random() * 0.65);
    }

    const groundY = getHeightAt(this.renderPos.x, this.renderPos.z);
    this.extras.update(this, groundY, nightFactor, rainAmount, fogAmount, flags);
  }
}
