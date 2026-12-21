// Individual NPC entity: rig, schedule, car reaction, speech bubbles, and canvas portrait renderer.

import * as THREE from 'three';
import { createHumanoid } from './playerModel.js';
import { TOWN_HEIGHT } from './settings.js';
import { SCARE_LINES } from './data/dialogues.js';

export function renderNpcPortrait(canvas, look = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, w, h);

  const hex = (v, fb) => '#' + (v ?? fb).toString(16).padStart(6, '0');
  // Shoulders
  ctx.fillStyle = hex(look.top, 0x3b82f6);
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.98, w * 0.38, h * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  // Neck & head
  ctx.fillStyle = hex(look.skin, 0xe0ac69);
  ctx.fillRect(w * 0.42, h * 0.62, w * 0.16, h * 0.16);
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.44, w * 0.24, h * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  // Hair
  ctx.fillStyle = hex(look.hair, 0x3b2314);
  ctx.beginPath(); ctx.arc(w / 2, h * 0.34, w * 0.25, Math.PI, 0); ctx.fill();
  if (look.hat) {
    ctx.fillStyle = hex(look.hatColor, 0xea580c);
    ctx.fillRect(w * 0.22, h * 0.14, w * 0.56, h * 0.14);
    ctx.fillRect(w * 0.2, h * 0.26, w * 0.66, h * 0.05);
  }
  // Eyes & smile
  ctx.fillStyle = look.glasses ? '#0f172a' : '#111827';
  if (look.glasses) {
    ctx.fillRect(w * 0.31, h * 0.39, w * 0.16, h * 0.09);
    ctx.fillRect(w * 0.53, h * 0.39, w * 0.16, h * 0.09);
  } else {
    ctx.beginPath();
    ctx.arc(w * 0.41, h * 0.43, 3.2, 0, Math.PI * 2);
    ctx.arc(w * 0.59, h * 0.43, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(w / 2, h * 0.52, w * 0.08, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
}

function makeBubbleSprite(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.fillRect(6, 6, 244, 48);
  ctx.strokeRect(6, 6, 244, 48);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 26), 128, 31);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(2.8, 0.7, 1);
  sp.position.y = 2.25;
  return sp;
}

export class NPC {
  constructor(scene, opts, csm = null) {
    this.id = opts.id;
    this.name = opts.name || 'Resident';
    this.role = opts.role || 'Local';
    this.named = Boolean(opts.named);
    this.shopId = opts.shopId || null;
    this.look = opts.look || {};
    this.indoor = Boolean(opts.indoor);
    this.patrol = Boolean(opts.patrol);
    this.home = opts.home || [opts.x, opts.z];
    this.workPos = { x: opts.x, y: opts.y ?? TOWN_HEIGHT, z: opts.z };

    this.pos = new THREE.Vector3(opts.x, opts.y ?? TOWN_HEIGHT, opts.z);
    this.yaw = opts.yaw ?? 0;
    this.path = [];
    this.walkSpeed = opts.walkSpeed ?? 1.25;
    this.state = 'idle'; // 'idle' | 'walk' | 'sit' | 'startle' | 'chat' | 'recover'
    this.recoverTimer = 0;
    this.scareCooldown = 0;
    this.bubbleTimer = 0;
    this.bubble = null;
    this.isPassenger = false;
    this._farTick = 0;

    this.rig = createHumanoid(this.look, csm);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    scene.add(this.rig.root);
    this.scene = scene;
  }

  say(text, duration = 2.8) {
    if (this.bubble) {
      this.rig.root.remove(this.bubble);
      this.bubble.material.map.dispose();
      this.bubble.material.dispose();
    }
    this.bubble = makeBubbleSprite(text);
    this.rig.root.add(this.bubble);
    this.bubbleTimer = duration;
  }

  faceTowards(tx, tz) {
    this.yaw = Math.atan2(tx - this.pos.x, tz - this.pos.z);
    this.rig.root.rotation.y = this.yaw;
  }

  reactToCar(carPos, carSpeedKmh) {
    if (this.indoor || this.isPassenger || this.scareCooldown > 0) return;
    const dx = this.pos.x - carPos.x;
    const dz = this.pos.z - carPos.z;
    const d = Math.hypot(dx, dz);
    if (d < 2.2 && carSpeedKmh > 6) {
      // Gentle non-lethal pushback & get up
      const nx = dx / (d || 1), nz = dz / (d || 1);
      this.pos.x += nx * 1.9;
      this.pos.z += nz * 1.9;
      this.state = 'recover';
      this.recoverTimer = 1.4;
      this.scareCooldown = 4.0;
      this.say(SCARE_LINES[Math.floor(Math.random() * SCARE_LINES.length)], 2.2);
    } else if (d < 8.5 && carSpeedKmh > 22) {
      const nx = dx / (d || 1), nz = dz / (d || 1);
      this.pos.x += nx * 0.6;
      this.pos.z += nz * 0.6;
      this.state = 'startle';
      this.recoverTimer = 1.0;
      this.scareCooldown = 3.5;
      this.say(SCARE_LINES[Math.floor(Math.random() * SCARE_LINES.length)], 2.0);
    }
  }

  update(dt, distToPlayer, rainAmount, playerPos, isTalking = false) {
    if (this.isPassenger) {
      this.rig.root.visible = false;
      return;
    }
    this.rig.root.visible = true;

    if (this.bubbleTimer > 0) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0 && this.bubble) {
        this.rig.root.remove(this.bubble);
        this.bubble.material.map.dispose();
        this.bubble.material.dispose();
        this.bubble = null;
      }
    }
    if (this.scareCooldown > 0) this.scareCooldown -= dt;

    // Cheaper update rate for far pedestrians
    if (distToPlayer > 50) {
      this._farTick++;
      if (this._farTick % 3 !== 0) return;
      dt *= 3;
    }

    this.rig.umbrella.visible = !this.indoor && rainAmount > 0.35;

    if (isTalking) {
      this.faceTowards(playerPos.x, playerPos.z);
      this.rig.animate(dt, 'idle', 0);
      return;
    }

    if (this.recoverTimer > 0) {
      this.recoverTimer -= dt;
      this.rig.animate(dt, this.state === 'recover' ? 'sit' : 'startle', 0);
      if (this.recoverTimer <= 0) this.state = 'idle';
      this.rig.root.position.copy(this.pos);
      return;
    }

    // Stop politely near player on foot if walking
    if (this.path.length > 0 && distToPlayer > 2.2) {
      const target = this.path[0];
      const dx = target.x - this.pos.x;
      const dz = target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.65) {
        this.path.shift();
      } else {
        this.pos.x += (dx / d) * this.walkSpeed * dt;
        this.pos.z += (dz / d) * this.walkSpeed * dt;
        this.yaw = Math.atan2(dx, dz);
        this.state = 'walk';
      }
    } else if (!this.indoor && this.state === 'walk') {
      this.state = 'idle';
    }

    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    this.rig.animate(dt, this.state, this.state === 'walk' ? 0.75 : 0);
  }

  dispose() {
    if (this.bubble) {
      this.bubble.material.map.dispose();
      this.bubble.material.dispose();
    }
    this.scene.remove(this.rig.root);
  }
}
