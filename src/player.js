// Playable on-foot character: Rapier kinematic character controller (with terrain fallback),
// stamina/sprint/jump, Pointer Lock mouse look, 3rd/1st-person cam (V), flashlight, and footsteps.

import * as THREE from 'three';
import { getHeightAt, getSurfaceType } from './terrain.js';
import { WATER_LEVEL } from './settings.js';
import { createHumanoid } from './playerModel.js';
import { safeRun } from './graphics.js';

export class PlayerController {
  constructor(scene, physics, RAPIER, outfit, csm = null) {
    this.scene = scene;
    this.physics = physics;
    this.RAPIER = RAPIER;
    this.active = false;
    this.firstPerson = false;
    this.sitting = false;

    this.pos = new THREE.Vector3(-4.6, 4.1, -24);
    this.lastSafePos = this.pos.clone();
    this.yaw = 0;
    this.pitch = 0.14;
    this.vy = 0;
    this.grounded = true;
    this.speed = 0;
    this.isSprinting = false;
    this.stepTimer = 0;

    this.rig = createHumanoid(outfit, csm);
    this.rig.root.visible = false;
    scene.add(this.rig.root);

    // Night flashlight cone held by player once unlocked
    this.flashlight = new THREE.SpotLight(0xfff5db, 0, 32, Math.PI * 0.22, 0.55, 1.4);
    this.flashTarget = new THREE.Object3D();
    scene.add(this.flashlight, this.flashTarget);
    this.flashlight.target = this.flashTarget;

    // Rapier Kinematic Character Controller + capsule collider (guarded safely)
    this.controller = safeRun('charCtrl', () => {
      const cc = physics.createCharacterController(0.06);
      cc.enableAutostep(0.45, 0.28, true);
      cc.enableSnapToGround(0.35);
      cc.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
      cc.setMinSlopeSlideAngle((52 * Math.PI) / 180);
      return cc;
    }, null);

    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.pos.x, this.pos.y + 0.9, this.pos.z);
    this.body = physics.createRigidBody(rbDesc);
    this.collider = physics.createCollider(
      RAPIER.ColliderDesc.capsule(0.48, 0.34).setTranslation(0, 0, 0),
      this.body
    );

    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._move = new THREE.Vector3();
    this._camTarget = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
  }

  applyOutfit(outfit) {
    this.rig.applyOutfit(outfit);
  }

  spawnAt(x, y, z, yaw = 0) {
    const safeY = Math.max(y, getHeightAt(x, z));
    this.pos.set(x, safeY, z);
    this.lastSafePos.copy(this.pos);
    this.yaw = yaw;
    this.vy = 0;
    this.grounded = true;
    this.sitting = false;
    this.body.setTranslation({ x, y: safeY + 0.9, z }, true);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
  }

  setVisible(vis) {
    this.active = vis;
    this.rig.root.visible = vis && !this.firstPerson;
  }

  toggleView() {
    this.firstPerson = !this.firstPerson;
    this.rig.root.visible = this.active && !this.firstPerson;
    return this.firstPerson ? 'FIRST-PERSON' : 'THIRD-PERSON';
  }

  update(dt, inputKeys, mouseDx, mouseDy, settings, economy, nightFactor, rainAmount, onFootstep, floorOverrideY = null) {
    if (!this.active) {
      this.flashlight.intensity = 0;
      return;
    }

    // Pointer look rotation (respects sensitivity & invert-Y)
    const sens = 0.0022 * (settings.mouseSens ?? 1.0);
    this.yaw -= mouseDx * sens;
    const inv = settings.invertY ? -1 : 1;
    this.pitch = Math.max(-1.05, Math.min(1.0, this.pitch + mouseDy * sens * inv));

    // Directional input relative to camera yaw
    const fIn = (inputKeys.has('KeyW') || inputKeys.has('ArrowUp') ? 1 : 0) - (inputKeys.has('KeyS') || inputKeys.has('ArrowDown') ? 1 : 0);
    const sIn = (inputKeys.has('KeyD') || inputKeys.has('ArrowRight') ? 1 : 0) - (inputKeys.has('KeyA') || inputKeys.has('ArrowLeft') ? 1 : 0);

    this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this._move.set(0, 0, 0).addScaledVector(this._fwd, fIn).addScaledVector(this._right, sIn);
    const moving = this._move.lengthSq() > 0.001;
    if (moving) this._move.normalize();

    if (this.sitting && moving) this.sitting = false;

    const wantSprint = (inputKeys.has('ShiftLeft') || inputKeys.has('ShiftRight')) && moving && economy.stamina > 2;
    this.isSprinting = wantSprint;
    const targetSpeed = moving ? (wantSprint ? 5.1 : 1.75) : 0;
    this.speed = targetSpeed;

    // Gravity & Jump
    if (this.grounded) {
      this.vy = -0.5;
      if (inputKeys.has('Space') && !this.sitting && economy.stamina > 5) {
        this.vy = 6.2;
        this.grounded = false;
        economy.stamina = Math.max(0, economy.stamina - 6);
      }
    } else {
      this.vy -= 17.5 * dt;
    }

    const desired = {
      x: this._move.x * targetSpeed * dt,
      y: this.vy * dt,
      z: this._move.z * targetSpeed * dt,
    };

    if (this.controller) {
      try {
        this.controller.computeColliderMovement(this.collider, desired);
        const res = this.controller.computedMovement();
        this.pos.x += res.x;
        this.pos.y += res.y;
        this.pos.z += res.z;
        this.grounded = this.controller.computedGrounded();
      } catch {
        this.pos.x += desired.x; this.pos.y += desired.y; this.pos.z += desired.z;
      }
    } else {
      this.pos.x += desired.x; this.pos.y += desired.y; this.pos.z += desired.z;
    }

    // Terrain / interior floor clamp & safety anti-void respawn
    const groundY = floorOverrideY !== null ? Math.max(floorOverrideY, getHeightAt(this.pos.x, this.pos.z)) : getHeightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= groundY) {
      this.pos.y = groundY;
      this.vy = 0;
      this.grounded = true;
    }
    if (this.pos.y < WATER_LEVEL - 4.0 || !Number.isFinite(this.pos.y)) {
      this.pos.copy(this.lastSafePos);
      this.vy = 0;
    } else if (this.grounded && this.pos.y >= WATER_LEVEL + 0.4) {
      this.lastSafePos.copy(this.pos);
    }

    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + 0.9, z: this.pos.z });
    this.rig.root.position.copy(this.pos);
    if (moving) {
      const targetYaw = Math.atan2(this._move.x, this._move.z);
      let dYaw = targetYaw - this.rig.root.rotation.y;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      this.rig.root.rotation.y += dYaw * Math.min(1, dt * 12);
    } else if (this.firstPerson) {
      this.rig.root.rotation.y = this.yaw + Math.PI;
    }

    // Umbrella appears automatically in rain while outside
    this.rig.umbrella.visible = rainAmount > 0.35 && floorOverrideY === null;

    // Procedural animation state
    const animState = this.sitting ? 'sit' : !this.grounded ? 'jump' : wantSprint ? 'run' : moving ? 'walk' : 'idle';
    this.rig.animate(dt, animState, wantSprint ? 1 : 0.7);
    this.rig.root.visible = !this.firstPerson;

    // Surface-aware footsteps
    if (moving && this.grounded && onFootstep) {
      this.stepTimer -= dt * (wantSprint ? 1.85 : 1.0);
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.48;
        const surf = floorOverrideY !== null ? 'tile' : getSurfaceType(this.pos.x, this.pos.z);
        onFootstep(surf, wantSprint);
      }
    }

    // Flashlight illumination at night if owned
    const useFlash = Boolean(economy.flags.hasFlashlight && nightFactor > 0.25);
    this.flashlight.intensity = useFlash ? 28 * nightFactor : 0;
    if (useFlash) {
      this.flashlight.position.set(this.pos.x, this.pos.y + 1.45, this.pos.z);
      this.flashTarget.position.set(
        this.pos.x + this._fwd.x * 12,
        this.pos.y + 1.1 - Math.sin(this.pitch) * 6,
        this.pos.z + this._fwd.z * 12
      );
    }
  }

  updateCamera(camera, dt) {
    if (!this.active) return;
    if (this.firstPerson) {
      camera.position.set(this.pos.x, this.pos.y + 1.62, this.pos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = this.yaw;
      camera.rotation.x = -this.pitch;
      camera.rotation.z = 0;
    } else {
      const dist = 3.8;
      const ox = Math.sin(this.yaw) * Math.cos(this.pitch) * dist;
      const oy = Math.sin(this.pitch) * dist + 1.85;
      const oz = Math.cos(this.yaw) * Math.cos(this.pitch) * dist;
      this._camPos.set(this.pos.x + ox, this.pos.y + oy, this.pos.z + oz);
      const minY = Math.max(getHeightAt(this._camPos.x, this._camPos.z), WATER_LEVEL) + 0.55;
      if (this._camPos.y < minY) this._camPos.y = minY;
      camera.position.lerp(this._camPos, Math.min(1, dt * 12));
      this._camTarget.set(this.pos.x, this.pos.y + 1.4, this.pos.z);
      camera.lookAt(this._camTarget);
    }
    camera.fov = 64;
    camera.updateProjectionMatrix();
  }
}
