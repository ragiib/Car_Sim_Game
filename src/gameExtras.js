// Helper for world interaction targeting, car entry/exit safety, refueling & call-car logic.

import * as THREE from 'three';
import { WATER_LEVEL } from './settings.js';
import { getHeightAt } from './terrain.js';
import { FUEL_PRICE_PER_LITER, TANK_LITERS, isShopOpen } from './data/shops.js';

export function findNearestInteractable(playerPos, car, shopWorld, npcMgr, hour) {
  // 1. Check car driver door
  const dCar = Math.hypot(playerPos.x - car.renderPos.x, playerPos.z - car.renderPos.z);
  if (dCar < 3.6) {
    return { type: 'car', label: 'E — Enter Car' };
  }
  // 2. Check nearby NPCs
  const npc = npcMgr.findNearestNpc(playerPos.x, playerPos.z, 3.6, true);
  if (npc) {
    return { type: 'npc', label: `E — Talk to ${npc.name}`, npc };
  }
  // 3. Check shop counters, ATMs, fuel pump, café seats
  let best = null, bestD = Infinity;
  for (const it of shopWorld.interactables) {
    const d = Math.hypot(playerPos.x - it.x, playerPos.z - it.z);
    if (d < it.radius && d < bestD) {
      if (it.shopId && it.type !== 'fuel' && it.id !== 'atm_bank') {
        const s = shopWorld.getShop(it.shopId);
        if (s && !isShopOpen(s.def, hour)) continue;
      }
      best = it;
      bestD = d;
    }
  }
  if (best) return { type: best.type, label: `E — ${best.label}`, target: best };
  return null;
}

export function getSafeExitSpot(car) {
  const left = new THREE.Vector3(1, 0, 0).applyQuaternion(car.renderQuat);
  const wx = car.renderPos.x + left.x * 2.15;
  const wz = car.renderPos.z + left.z * 2.15;
  const wy = getHeightAt(wx, wz);
  if (wy < WATER_LEVEL + 0.25) return null; // refuse exit into water
  return { x: wx, y: wy, z: wz };
}

export function tryRefuel(economy, notify) {
  if (economy.fuel >= 0.995) {
    notify('TANK IS ALREADY FULL');
    return false;
  }
  const litersNeeded = (1.0 - economy.fuel) * TANK_LITERS;
  const cost = Math.max(1, Math.round(litersNeeded * FUEL_PRICE_PER_LITER));
  if (economy.money < cost) {
    const affordable = economy.money / FUEL_PRICE_PER_LITER / TANK_LITERS;
    if (affordable <= 0.02) { notify('NOT ENOUGH MONEY TO REFUEL'); return false; }
    economy.fuel = Math.min(1, economy.fuel + affordable);
    economy.money = 0;
    notify(`PARTIAL REFUEL ($${FUEL_PRICE_PER_LITER}/L)`);
    return true;
  }
  economy.money -= cost;
  economy.fuel = 1.0;
  notify(`REFUELED FULL (-$${cost})`);
  return true;
}

export function callCarToPlayer(car, playerPos, roads, economy, notify) {
  if (economy.money < 20) { notify('NEED $20 TO CALL CAR'); return false; }
  // Search nearest road point around player (fall back right next to player)
  let tx = playerPos.x + 4.0, tz = playerPos.z;
  let found = false;
  for (let rad = 4; rad <= 36 && !found; rad += 4) {
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const sx = playerPos.x + Math.cos(ang) * rad;
      const sz = playerPos.z + Math.sin(ang) * rad;
      const info = roads.getRoadInfo(sx, sz);
      if (info && info.dist <= info.halfWidth) {
        tx = sx; tz = sz; found = true; break;
      }
    }
  }
  const ty = Math.max(WATER_LEVEL + 0.5, getHeightAt(tx, tz)) + 0.95;
  economy.money -= 20;
  car.body.setTranslation({ x: tx, y: ty, z: tz }, true);
  car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  car.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  car.syncTransformsImmediate();
  notify('CAR DELIVERED (-$20)');
  return true;
}
