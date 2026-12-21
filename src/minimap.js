// Rotating corner minimap + full-screen north-up world map overlay (M).

import * as THREE from 'three';
import { LAKE_CENTER, LAKE_RADIUS } from './terrain.js';
import { SHOP_DEFS } from './data/shops.js';

export class MinimapRenderer {
  constructor(miniCanvas, fullCanvas, roads, townBlocks, onSetWaypoint = null) {
    this.miniCanvas = miniCanvas;
    this.miniCtx = miniCanvas.getContext('2d');
    this.fullCanvas = fullCanvas;
    this.fullCtx = fullCanvas.getContext('2d');
    this.roads = roads;
    this.townBlocks = townBlocks;
    this.northEl = document.querySelector('.minimap-north');
    this._fwd = new THREE.Vector3();
    if (onSetWaypoint) {
      fullCanvas.addEventListener('click', (e) => {
        const rect = fullCanvas.getBoundingClientRect();
        const fx = ((e.clientX - rect.left) / rect.width) * fullCanvas.width;
        const fy = ((e.clientY - rect.top) / rect.height) * fullCanvas.height;
        const scale = fullCanvas.width / 1320;
        const wx = (fullCanvas.width * 0.5 - fx) / scale;
        const wz = (fullCanvas.height * 0.5 - fy) / scale;
        onSetWaypoint({ x: wx, z: wz, label: 'Custom Waypoint' });
      });
    }
  }

  _getHeading(carQuat) {
    this._fwd.set(0, 0, 1).applyQuaternion(carQuat);
    return Math.atan2(this._fwd.x, this._fwd.z); // 0 = +Z, +PI/2 = +X
  }

  renderMinimap(car, checkpoint, focusPos = null, focusHeading = null, waypoint = null) {
    const ctx = this.miniCtx;
    const w = this.miniCanvas.width;
    const h = this.miniCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = cx - 2;
    const scale = 0.42; // pixels per meter (~225m view radius)

    const pos = focusPos || car.renderPos;
    const heading = focusHeading !== null ? focusHeading : this._getHeading(car.renderQuat);

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Base radar fill
    ctx.fillStyle = '#111a26';
    ctx.fillRect(0, 0, w, h);

    // Transform world -> car-centered rotated up (+forward maps to -Y on canvas!)
    ctx.translate(cx, cy);
    ctx.rotate(heading);

    const tx = (wx) => -(wx - pos.x) * scale;
    const ty = (wz) => -(wz - pos.z) * scale;

    // Scenic Emerald Lake
    ctx.fillStyle = 'rgba(20, 120, 160, 0.72)';
    ctx.beginPath();
    ctx.arc(tx(LAKE_CENTER.x), ty(LAKE_CENTER.z), LAKE_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();

    // Town buildings
    ctx.fillStyle = 'rgba(148, 163, 184, 0.36)';
    for (let i = 0; i < this.townBlocks.length; i++) {
      const b = this.townBlocks[i];
      ctx.fillRect(
        tx(b.x + b.w * 0.5),
        ty(b.z + b.d * 0.5),
        b.w * scale,
        b.d * scale
      );
    }

    // Roads
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const poly of this.roads.polylines) {
      ctx.strokeStyle = poly.isMain ? '#94a3b8' : '#64748b';
      ctx.lineWidth = Math.max(2.5, poly.width * scale * 1.15);
      ctx.beginPath();
      for (let i = 0; i < poly.pts.length; i++) {
        const px = tx(poly.pts[i].x);
        const py = ty(poly.pts[i].z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Shop color dots inside radar
    for (const s of SHOP_DEFS) {
      ctx.fillStyle = s.mapColor;
      ctx.beginPath();
      ctx.arc(tx(s.x), ty(s.z), 4.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Parked car icon when on foot
    if (focusPos) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(tx(car.renderPos.x) - 3, ty(car.renderPos.z) - 3, 6, 6);
    }

    ctx.restore();

    // Active quest / custom waypoint marker (cyan)
    if (waypoint) {
      const dx = -(waypoint.x - pos.x) * scale;
      const dy = -(waypoint.z - pos.z) * scale;
      const cos = Math.cos(heading), sin = Math.sin(heading);
      let rx = dx * cos - dy * sin, ry = dx * sin + dy * cos;
      const dist = Math.hypot(rx, ry);
      if (dist > r - 10) { rx = (rx / dist) * (r - 10); ry = (ry / dist) * (r - 10); }
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(cx + rx, cy + ry, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // Active checkpoint beacon dot (or clamped arrow on edge)
    if (checkpoint) {
      const dx = -(checkpoint.x - pos.x) * scale;
      const dy = -(checkpoint.z - pos.z) * scale;
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      let rx = dx * cos - dy * sin;
      let ry = dx * sin + dy * cos;
      const dist = Math.hypot(rx, ry);
      const maxR = r - 10;
      if (dist > maxR) {
        rx = (rx / dist) * maxR;
        ry = (ry / dist) * maxR;
      }
      ctx.fillStyle = '#ff7a2f';
      ctx.beginPath();
      ctx.arc(cx + rx, cy + ry, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Player car directional chevron pointing UP at center
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // Orbiting North indicator on minimap rim (+Z world north)
    if (this.northEl) {
      const nAngle = heading;
      const nx = cx + Math.sin(nAngle) * (r - 12);
      const ny = cy - Math.cos(nAngle) * (r - 12);
      this.northEl.style.opacity = '1';
      this.northEl.style.left = `${nx}px`;
      this.northEl.style.top = `${ny}px`;
      this.northEl.style.transform = 'translate(-50%, -50%)';
    }
  }

  renderFullMap(car, checkpoint, waypoint = null, collectibles = [], showCollectibles = false) {
    const ctx = this.fullCtx;
    const w = this.fullCanvas.width;
    const h = this.fullCanvas.height;
    const worldSpan = 1320;
    const scale = w / worldSpan;
    const toX = (wx) => w * 0.5 - wx * scale; // match right-handed +Z up (+X left)
    const toY = (wz) => h * 0.5 - wz * scale;

    ctx.fillStyle = '#0e1726';
    ctx.fillRect(0, 0, w, h);

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let g = -600; g <= 600; g += 200) {
      ctx.beginPath();
      ctx.moveTo(toX(g), 0);
      ctx.lineTo(toX(g), h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, toY(g));
      ctx.lineTo(w, toY(g));
      ctx.stroke();
    }

    // Lake
    ctx.fillStyle = 'rgba(18, 128, 168, 0.72)';
    ctx.beginPath();
    ctx.arc(toX(LAKE_CENTER.x), toY(LAKE_CENTER.z), LAKE_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.75)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EMERALD LAKE', toX(LAKE_CENTER.x), toY(LAKE_CENTER.z) + 4);

    // Town footprint & blocks
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    for (const b of this.townBlocks) {
      ctx.fillRect(toX(b.x + b.w * 0.5), toY(b.z + b.d * 0.5), b.w * scale, b.d * scale);
    }

    // Roads
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const poly of this.roads.polylines) {
      ctx.strokeStyle = poly.isMain ? '#cbd5e1' : '#64748b';
      ctx.lineWidth = Math.max(3, poly.width * scale * 1.45);
      ctx.beginPath();
      poly.pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
        else ctx.lineTo(toX(p.x), toY(p.z));
      });
      ctx.stroke();
    }

    // Active checkpoint
    if (checkpoint) {
      const cpx = toX(checkpoint.x);
      const cpy = toY(checkpoint.z);
      ctx.fillStyle = 'rgba(255, 122, 47, 0.25)';
      ctx.beginPath();
      ctx.arc(cpx, cpy, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff7a2f';
      ctx.beginPath();
      ctx.arc(cpx, cpy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Shop icons & labels on full map
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    for (const s of SHOP_DEFS) {
      const sx = toX(s.x), sy = toY(s.z);
      ctx.fillStyle = s.mapColor;
      ctx.beginPath(); ctx.arc(sx, sy, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(s.name, sx, sy - 8);
    }

    // Custom / active job waypoint
    if (waypoint) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(toX(waypoint.x), toY(waypoint.z), 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }

    // GPS Pro map upgrade reveals remaining collectibles
    if (showCollectibles) {
      ctx.fillStyle = '#facc15';
      for (const c of collectibles) {
        ctx.beginPath(); ctx.arc(toX(c.x), toY(c.z), 5, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Player car marker
    const px = toX(car.renderPos.x);
    const py = toY(car.renderPos.z);
    const heading = this._getHeading(car.renderQuat);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-heading);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4.5);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}
