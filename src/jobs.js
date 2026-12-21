// Job board, delivery/taxi/fetch quests, mini-goals, and 6 hidden world collectibles.

import * as THREE from 'three';
import { getHeightAt } from './terrain.js';
import { TOWN_HEIGHT } from './settings.js';

export const JOB_TEMPLATES = [
  { id: 'del_hana', type: 'delivery', title: 'Parcel to Hana', pay: 110, itemId: 'package', fromShop: 'convenience', target: { x: -16, z: 42, label: 'Central Park' }, timer: 90, npcId: 'hana' },
  { id: 'del_derek', type: 'delivery', title: 'Parts to Derek', pay: 140, itemId: 'package', fromShop: 'garage', target: { x: 12, z: 8, label: 'East Ave' }, timer: 75, npcId: 'derek' },
  { id: 'del_lake', type: 'delivery', title: 'Lakeside Drop', pay: 220, itemId: 'package', fromShop: 'gifts', target: { x: 339, z: 38, label: 'Emerald Lake' }, timer: 130, npcId: 'nova' },
  { id: 'fetch_coffee', type: 'fetch', title: 'Coffee Run for Marco', pay: 65, itemId: 'coffee', target: { x: -25, z: -30, label: 'Apex Garage' }, timer: 120, npcId: 'marco' },
  { id: 'fetch_burger', type: 'fetch', title: 'Lunch for Officer Cole', pay: 85, itemId: 'burger', target: { x: -9.5, z: 18, label: 'Main Blvd' }, timer: 140, npcId: 'cole' },
];

export const COLLECTIBLE_SPOTS = [
  { id: 'col_park', x: -30, z: 30, label: 'Park Fountain', pay: 150 },
  { id: 'col_lake', x: 385, z: 430, label: 'Lakeside Curve', pay: 220 },
  { id: 'col_north', x: -64, z: 621, label: 'Alpine Overlook', pay: 260 },
  { id: 'col_canyon', x: 379, z: -314, label: 'South Canyon', pay: 220 },
  { id: 'col_west', x: -413, z: 352, label: 'West Ridge', pay: 240 },
  { id: 'col_valley', x: -154, z: -400, label: 'West Valley', pay: 220 },
];

const TAXI_DESTS = [
  { x: 441, z: 358, label: 'Lakeside Scenic Point', fare: 185 },
  { x: -16, z: 42, label: 'Clock Tower Plaza', fare: 65 },
  { x: -233, z: 568, label: 'Alpine Overlook', fare: 245 },
  { x: 26, z: 82, label: 'Sunset Café', fare: 70 },
  { x: 379, z: -314, label: 'Canyon Bend', fare: 195 },
];

export class JobManager {
  constructor(scene, economy, onNotify) {
    this.scene = scene;
    this.economy = economy;
    this.onNotify = onNotify;
    this.activeJob = null; // { id, type, title, pay, itemId, target, timer, stage, npcRef, smoothScore }
    this.completedJobs = [];
    this.customWaypoint = null;

    // 3D collectible floating gems
    this.colMeshes = new Map();
    const gemGeo = new THREE.OctahedronGeometry(0.9, 0);
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15, emissive: new THREE.Color(0xf59e0b), emissiveIntensity: 1.4, metalness: 0.85, roughness: 0.15,
    });
    for (const c of COLLECTIBLE_SPOTS) {
      const m = new THREE.Mesh(gemGeo, gemMat);
      m.position.set(c.x, Math.max(TOWN_HEIGHT, getHeightAt(c.x, c.z)) + 1.8, c.z);
      scene.add(m);
      this.colMeshes.set(c.id, m);
    }

    // Active quest ground marker ring
    const ringGeo = new THREE.TorusGeometry(2.6, 0.22, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    this.marker = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    this.marker.visible = false;
    scene.add(this.marker);
    this._syncCollectibles();
  }

  _syncCollectibles() {
    for (const [id, m] of this.colMeshes.entries()) {
      m.visible = !this.economy.collectedIds.includes(id);
    }
  }

  getWaypoint() {
    if (this.activeJob) return this.activeJob.target;
    return this.customWaypoint;
  }

  startJob(tplId) {
    const tpl = JOB_TEMPLATES.find((j) => j.id === tplId);
    if (!tpl) return false;
    this.activeJob = {
      id: tpl.id, type: tpl.type, title: tpl.title, pay: tpl.pay,
      itemId: tpl.itemId, npcId: tpl.npcId,
      target: { ...tpl.target }, timer: tpl.timer, smoothScore: 100,
    };
    if (tpl.type === 'delivery') this.economy.addItem('package', 1);
    this._updateMarker();
    if (this.onNotify) this.onNotify(`JOB STARTED: ${tpl.title}`);
    return true;
  }

  startRandomJob(preferredNpcId = null) {
    const avail = JOB_TEMPLATES.filter((j) => !this.completedJobs.includes(j.id));
    const pool = avail.length > 0 ? avail : JOB_TEMPLATES;
    const match = preferredNpcId ? pool.find((j) => j.npcId === preferredNpcId) : null;
    const chosen = match || pool[Math.floor(Math.random() * pool.length)];
    return this.startJob(chosen.id);
  }

  startTaxi(npc) {
    const dest = TAXI_DESTS[Math.floor(Math.random() * TAXI_DESTS.length)];
    npc.isPassenger = true;
    this.activeJob = {
      id: `taxi_${Date.now()}`, type: 'taxi', title: `Taxi → ${dest.label}`,
      pay: dest.fare, target: { ...dest }, timer: 160, npcRef: npc, smoothScore: 100,
    };
    this._updateMarker();
    if (this.onNotify) this.onNotify(`TAXI: Drive smoothly to ${dest.label}`);
  }

  _updateMarker() {
    const wp = this.getWaypoint();
    if (!wp) { this.marker.visible = false; return; }
    this.marker.visible = true;
    this.marker.position.set(wp.x, getHeightAt(wp.x, wp.z) + 0.65, wp.z);
  }

  update(dt, elapsed, actorPos, isDriving, slipIntensity) {
    // Animate collectibles & pick up
    for (const c of COLLECTIBLE_SPOTS) {
      const m = this.colMeshes.get(c.id);
      if (!m || !m.visible) continue;
      m.rotation.y = elapsed * 2.0;
      m.position.y = Math.max(TOWN_HEIGHT, getHeightAt(c.x, c.z)) + 1.8 + Math.sin(elapsed * 3) * 0.3;
      if (Math.hypot(actorPos.x - c.x, actorPos.z - c.z) < 4.5) {
        m.visible = false;
        this.economy.collectedIds.push(c.id);
        this.economy.money += c.pay;
        if (this.onNotify) this.onNotify(`COLLECTIBLE FOUND: +$${c.pay} (${this.economy.collectedIds.length}/6)`);
      }
    }

    if (!this.activeJob) {
      this._updateMarker();
      return;
    }

    const job = this.activeJob;
    job.timer -= dt;
    if (job.type === 'taxi' && isDriving && slipIntensity > 0.35) {
      job.smoothScore = Math.max(0, job.smoothScore - dt * 16);
    }

    if (job.timer <= 0) {
      if (job.npcRef) { job.npcRef.isPassenger = false; job.npcRef = null; }
      if (job.type === 'delivery') this.economy.removeItem('package', 1);
      this.activeJob = null;
      this._updateMarker();
      if (this.onNotify) this.onNotify('JOB EXPIRED');
      return;
    }

    const d = Math.hypot(actorPos.x - job.target.x, actorPos.z - job.target.z);
    if (d < (isDriving ? 9.0 : 4.2)) {
      if (job.type === 'fetch' && this.economy.getQty(job.itemId) <= 0) {
        return; // still needs to buy the item first
      }
      if (job.type === 'fetch') this.economy.removeItem(job.itemId, 1);
      if (job.type === 'delivery') this.economy.removeItem('package', 1);

      let payout = job.pay;
      if (job.type === 'taxi') {
        const tip = Math.round((job.smoothScore / 100) * 65);
        payout += tip;
        if (job.npcRef) {
          job.npcRef.pos.set(job.target.x + 2.5, getHeightAt(job.target.x, job.target.z), job.target.z);
          job.npcRef.isPassenger = false;
          job.npcRef = null;
        }
      }
      this.economy.money += payout;
      if (job.npcId) this.economy.addFriendship(job.npcId, 14);
      if (!this.completedJobs.includes(job.id) && !job.id.startsWith('taxi_')) {
        this.completedJobs.push(job.id);
      }
      this.activeJob = null;
      this._updateMarker();
      if (this.onNotify) this.onNotify(`JOB COMPLETE! +$${payout}`);
    }
  }

  toJSON() {
    return {
      completedJobs: this.completedJobs,
      activeJob: this.activeJob ? {
        id: this.activeJob.id, type: this.activeJob.type, title: this.activeJob.title,
        pay: this.activeJob.pay, itemId: this.activeJob.itemId, npcId: this.activeJob.npcId,
        target: this.activeJob.target, timer: this.activeJob.timer, smoothScore: this.activeJob.smoothScore,
      } : null,
    };
  }

  fromJSON(d) {
    if (!d) return;
    if (Array.isArray(d.completedJobs)) this.completedJobs = d.completedJobs;
    if (d.activeJob && d.activeJob.type !== 'taxi') this.activeJob = d.activeJob;
    this._syncCollectibles();
    this._updateMarker();
  }
}
