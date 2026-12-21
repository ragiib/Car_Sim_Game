// Real walkable interiors for all 7 town shops: walls with doorway cutouts, swinging doors,
// colliders, open/closed signs, interior lights, shelves, counters, ATM, gas pumps & distance culling.

import * as THREE from 'three';
import { TOWN_HEIGHT } from './settings.js';
import { SHOP_DEFS, isShopOpen, getShopDoorWorldPos } from './data/shops.js';
import { attachMaterialWithCSM } from './graphics.js';

function makeSignTexture(title, bgHex = '#1e293b', fgHex = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex; ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = fgHex; ctx.font = '900 46px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ShopWorldManager {
  constructor(scene, physics, RAPIER, csm = null) {
    this.scene = scene;
    this.physics = physics;
    this.RAPIER = RAPIER;
    this.csm = csm;
    this.group = new THREE.Group();
    this.group.name = 'WalkableShops';
    scene.add(this.group);

    this.shops = []; // runtime objects with door pivot, collider, openSign, interiorGroup, interactables
    this.interactables = []; // { id, type, label, x, y, z, radius, shopId, ... }
    this.sitSpots = [];

    this._buildAll();
  }

  _addBox(parent, w, h, d, x, y, z, mat, solid = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    if (solid) {
      const col = this.physics.createCollider(
        this.RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5).setTranslation(x, y, z).setFriction(0.5)
      );
      return { mesh: m, col };
    }
    return { mesh: m, col: null };
  }

  _buildAll() {
    const mStd = (c, r = 0.82, m = 0.05) =>
      attachMaterialWithCSM(this.csm, new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
    const woodMat = mStd(0x8b5e3c, 0.86);
    const metalMat = mStd(0x334155, 0.42, 0.72);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.34, roughness: 0.1 });
    const prodColors = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0xf43f5e];
    const prodGeo = new THREE.BoxGeometry(0.45, 0.52, 0.42);
    const prodMats = prodColors.map((c) => mStd(c, 0.55));

    for (const def of SHOP_DEFS) {
      const wallMat = mStd(def.wallColor, 0.85);
      const floorMat = mStd(def.floorColor, 0.78);
      const trimMat = mStd(def.signColor, 0.5);
      const sGroup = new THREE.Group();
      const interior = new THREE.Group();
      sGroup.add(interior);
      this.group.add(sGroup);

      const hw = def.w * 0.5, hd = def.d * 0.5, t = 0.4;
      const y0 = TOWN_HEIGHT + 0.16;
      const doorW = def.kind === 'garage' ? 5.6 : 2.6;
      const doorH = def.kind === 'garage' ? 4.2 : 2.8;

      // Floor & Ceiling
      this._addBox(sGroup, def.w, 0.16, def.d, def.x, y0 - 0.06, def.z, floorMat, false);
      this._addBox(sGroup, def.w + 0.6, 0.35, def.d + 0.6, def.x, y0 + def.h + 0.16, def.z, mStd(0x374151, 0.9), true);

      // Side & back walls (solid)
      const backX = def.x + (def.doorSide === '+x' ? -hw : hw);
      const frontX = def.x + (def.doorSide === '+x' ? hw : -hw);
      this._addBox(sGroup, t, def.h, def.d, backX, y0 + def.h * 0.5, def.z, wallMat, true);
      this._addBox(sGroup, def.w, def.h, t, def.x, y0 + def.h * 0.5, def.z - hd, wallMat, true);
      this._addBox(sGroup, def.w, def.h, t, def.x, y0 + def.h * 0.5, def.z + hd, wallMat, true);

      // Front wall split around doorway cutout + transom above door
      const segD = (def.d - doorW) * 0.5;
      this._addBox(sGroup, t, def.h, segD, frontX, y0 + def.h * 0.5, def.z - doorW * 0.5 - segD * 0.5, wallMat, true);
      this._addBox(sGroup, t, def.h, segD, frontX, y0 + def.h * 0.5, def.z + doorW * 0.5 + segD * 0.5, wallMat, true);
      const lintelH = def.h - doorH;
      if (lintelH > 0.1) {
        this._addBox(sGroup, t, lintelH, doorW, frontX, y0 + doorH + lintelH * 0.5, def.z, wallMat, true);
      }

      // Main roof sign facing boulevard
      const signTex = makeSignTexture(def.name, '#' + def.signColor.toString(16).padStart(6, '0'));
      const signFace = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(def.d - 2, 10.5), 2.1),
        new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.45 })
      );
      const outDir = def.doorSide === '+x' ? 1 : -1;
      signFace.position.set(frontX + outDir * 0.3, y0 + def.h + 1.0, def.z);
      signFace.rotation.y = outDir > 0 ? Math.PI / 2 : -Math.PI / 2;
      sGroup.add(signFace);

      // Open / Closed LED sign beside front door
      const openSignMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
      const openSign = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 1.3), openSignMat);
      openSign.position.set(frontX + outDir * 0.28, y0 + 3.25, def.z + doorW * 0.5 + 1.3);
      sGroup.add(openSign);

      // Swinging front door + collider disabled while open
      const doorPivot = new THREE.Group();
      doorPivot.position.set(frontX, y0, def.z - doorW * 0.5);
      const doorLeaf = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, doorH, doorW),
        def.kind === 'garage' ? metalMat : glassMat
      );
      doorLeaf.position.set(0, doorH * 0.5, doorW * 0.5);
      doorPivot.add(doorLeaf);
      sGroup.add(doorPivot);
      const doorCol = this.physics.createCollider(
        this.RAPIER.ColliderDesc.cuboid(0.16, doorH * 0.5, doorW * 0.5)
          .setTranslation(frontX, y0 + doorH * 0.5, def.z)
      );

      // Interior warm light
      const light = new THREE.PointLight(0xffe4b5, 22, 24, 1.4);
      light.position.set(def.x, y0 + def.h - 0.8, def.z);
      interior.add(light);

      // Interior props per shop type
      const counterX = def.x + (def.doorSide === '+x' ? -hw + 3.2 : hw - 3.2);
      const counter = this._addBox(interior, 1.4, 1.1, 5.2, counterX, y0 + 0.55, def.z, woodMat, true);
      // Cash register
      const reg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.65), metalMat);
      reg.position.set(counterX, y0 + 1.32, def.z + 1.2);
      interior.add(reg);

      // Shop counter interactable (buy/sell or bank)
      this.interactables.push({
        id: `shop_${def.id}`,
        type: def.kind === 'bank' ? 'bank' : def.kind === 'garage' ? 'garage' : 'shop',
        label: def.kind === 'bank' ? 'Bank Teller / Deposit' : def.kind === 'garage' ? 'Garage / Dealership' : `Browse ${def.name}`,
        x: counterX + outDir * 1.4, y: y0 + 1.0, z: def.z, radius: 3.4, shopId: def.id,
      });

      if (def.kind === 'store' || def.kind === 'gas' || def.kind === 'gift') {
        // Shelves with colorful product boxes
        for (const sz of [-5.2, 5.2]) {
          this._addBox(interior, 6.2, 2.2, 0.85, def.x, y0 + 1.1, def.z + sz, metalMat, true);
          for (let px = -2.2; px <= 2.2; px += 1.1) {
            const p = new THREE.Mesh(prodGeo, prodMats[Math.abs(Math.round(px + sz)) % prodMats.length]);
            p.position.set(def.x + px, y0 + 1.48, def.z + sz);
            interior.add(p);
          }
        }
        // Fridge glow section
        const fridge = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 0.9), new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
        fridge.position.set(def.x - outDir * 2.0, y0 + 1.3, def.z - hd + 0.85);
        interior.add(fridge);
      } else if (def.kind === 'clothes') {
        // Clothing racks & mirror wall
        for (const sz of [-4.8, 4.8]) {
          this._addBox(interior, 5.0, 0.12, 0.12, def.x, y0 + 1.8, def.z + sz, metalMat, false);
          for (let px = -1.6; px <= 1.6; px += 0.8) {
            const garment = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.95, 0.2), prodMats[Math.abs(Math.round(px * 3 + sz)) % prodMats.length]);
            garment.position.set(def.x + px, y0 + 1.3, def.z + sz);
            interior.add(garment);
          }
        }
        const mirror = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.8), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.95, roughness: 0.08 }));
        mirror.position.set(def.x, y0 + 1.5, def.z + hd - 0.35);
        mirror.rotation.y = Math.PI;
        interior.add(mirror);
      } else if (def.kind === 'garage') {
        // Hydraulic car lift frame & tire rack
        this._addBox(interior, 0.4, 3.2, 0.4, def.x - 2, y0 + 1.6, def.z - 5, trimMat, true);
        this._addBox(interior, 0.4, 3.2, 0.4, def.x + 2, y0 + 1.6, def.z - 5, trimMat, true);
      } else if (def.kind === 'cafe') {
        // Café tables & chairs with sit spots
        for (const [tx, tz] of [[def.x - 3.5, def.z - 4.2], [def.x - 3.5, def.z + 4.2], [def.x + 1.5, def.z - 4.2]]) {
          this._addBox(interior, 1.4, 0.12, 1.4, tx, y0 + 0.8, tz, woodMat, false);
          this._addBox(interior, 0.22, 0.8, 0.22, tx, y0 + 0.4, tz, metalMat, true);
          this._addBox(interior, 0.65, 0.55, 0.65, tx + 1.1, y0 + 0.28, tz, woodMat, false);
          this.sitSpots.push({ x: tx + 1.1, y: y0, z: tz });
          this.interactables.push({
            id: `sit_${Math.round(tx)}_${Math.round(tz)}`, type: 'sit',
            label: 'Sit at Café Table', x: tx + 1.1, y: y0 + 0.7, z: tz, radius: 1.9,
          });
        }
      }

      // Outdoor ATM beside Horizon Bank
      if (def.kind === 'bank') {
        const ax = frontX + outDir * 1.1, az = def.z - 6.2;
        this._addBox(sGroup, 0.9, 1.85, 1.0, ax, TOWN_HEIGHT + 0.95, az, trimMat, true);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        scr.position.set(ax + outDir * 0.47, TOWN_HEIGHT + 1.28, az);
        scr.rotation.y = outDir > 0 ? Math.PI / 2 : -Math.PI / 2;
        sGroup.add(scr);
        this.interactables.push({
          id: 'atm_bank', type: 'bank', label: 'Use ATM (Deposit / Withdraw)',
          x: ax + outDir * 0.8, y: TOWN_HEIGHT + 1.1, z: az, radius: 2.6, shopId: 'bank',
        });
      }

      // Fuel pump refuel interactable at Apex Fuel canopy
      if (def.kind === 'gas') {
        this.interactables.push({
          id: 'fuel_pump', type: 'fuel', label: 'Refuel Car ($1.65/L)',
          x: -18, y: TOWN_HEIGHT + 1.0, z: -90, radius: 8.5, shopId: 'gas_station',
        });
      }

      const doorInfo = getShopDoorWorldPos(def);
      this.shops.push({
        def, doorPivot, doorCol, doorInfo, openSignMat, interior, light,
        doorAngle: 0, wasOpen: false, counterPos: counter.mesh.position,
      });
    }
  }

  getShop(id) {
    return this.shops.find((s) => s.def.id === id) || null;
  }

  isInsideAnyShop(x, z) {
    for (const s of this.shops) {
      const d = s.def;
      if (Math.abs(x - d.x) < d.w * 0.5 && Math.abs(z - d.z) < d.d * 0.5) return TOWN_HEIGHT + 0.16;
    }
    return null;
  }

  update(dt, playerPos, carPos, hour, nightFactor, onDoorOpen) {
    for (const s of this.shops) {
      const open = isShopOpen(s.def, hour);
      s.openSignMat.color.setHex(open ? 0x22c55e : 0xef4444);

      const dPlayer = Math.hypot(playerPos.x - s.def.x, playerPos.z - s.def.z);
      const dDoor = Math.hypot(playerPos.x - s.doorInfo.x, playerPos.z - s.doorInfo.z);
      const dCar = Math.hypot(carPos.x - s.def.x, carPos.z - s.def.z);
      const near = Math.min(dPlayer, dCar) < 68;
      s.interior.visible = near;
      s.light.intensity = near ? (open ? 24 + nightFactor * 16 : 4) : 0;

      const wantOpen = open && (dDoor < 3.4 || (s.def.kind === 'garage' && Math.hypot(carPos.x - s.doorInfo.x, carPos.z - s.doorInfo.z) < 6.5));
      if (wantOpen && !s.wasOpen && onDoorOpen) onDoorOpen(s.def.kind === 'store');
      s.wasOpen = wantOpen;

      const targetAng = wantOpen ? (s.def.doorSide === '+x' ? -1.45 : 1.45) : 0;
      s.doorAngle += (targetAng - s.doorAngle) * Math.min(1, dt * 6);
      s.doorPivot.rotation.y = s.doorAngle;
      s.doorCol.setEnabled(!wantOpen);
    }
  }
}
