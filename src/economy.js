// Economy, inventory, hotbar, player needs (health, stamina, hunger), fuel, and owned items.

import { ITEMS } from './data/items.js';
import { DEALERSHIP_CARS } from './data/shops.js';

export const MAX_SLOTS = 20;
export const HOTBAR_SIZE = 5;

export class EconomyState {
  constructor() {
    this.money = 500;
    this.bank = 200;
    this.health = 100;
    this.stamina = 100;
    this.hunger = 88;
    this.fuel = 1.0; // lasts ~25 min normal driving

    this.inventory = [
      { id: 'water', qty: 2 },
      { id: 'sandwich', qty: 1 },
      { id: 'mug', qty: 1 },
    ];
    this.hotbarIndex = 0;

    this.ownedUpgrades = [];
    this.ownedCars = ['apex_gt'];
    this.activeCarId = 'apex_gt';
    this.ownedOutfits = [];
    this.outfit = {
      skin: 0xe6b88a, hair: 0x3b2314, top: 0xd93829, pants: 0x1e293b,
      shoes: 0xf1f5f9, jacket: true, hat: false, hatColor: 0xf97316, glasses: false,
    };
    this.flags = { hasFlashlight: false, hasMapUpgrade: false };
    this.friendships = {}; // npcId -> 0..100
    this.collectedIds = [];
  }

  getDiscount(npcId) {
    const f = this.friendships[npcId] || 0;
    if (f >= 70) return 0.2;
    if (f >= 40) return 0.1;
    return 0;
  }

  addFriendship(npcId, delta) {
    if (!npcId) return 0;
    const prev = this.friendships[npcId] || 0;
    const next = Math.max(0, Math.min(100, prev + delta));
    this.friendships[npcId] = next;
    return next;
  }

  addItem(id, qty = 1) {
    if (!ITEMS[id] || qty <= 0) return false;
    const existing = this.inventory.find((s) => s.id === id);
    if (existing) {
      existing.qty += qty;
      return true;
    }
    if (this.inventory.length >= MAX_SLOTS) return false;
    this.inventory.push({ id, qty });
    return true;
  }

  removeItem(id, qty = 1) {
    const idx = this.inventory.findIndex((s) => s.id === id);
    if (idx < 0 || this.inventory[idx].qty < qty) return false;
    this.inventory[idx].qty -= qty;
    if (this.inventory[idx].qty <= 0) this.inventory.splice(idx, 1);
    return true;
  }

  getQty(id) {
    return this.inventory.find((s) => s.id === id)?.qty || 0;
  }

  buyItem(id, qty, npcId = null) {
    const def = ITEMS[id];
    if (!def || qty <= 0) return { ok: false, reason: 'Invalid item' };
    const disc = 1 - this.getDiscount(npcId);
    const total = Math.round(def.price * qty * disc);
    if (this.money < total) return { ok: false, reason: 'Not enough money' };
    if (!this.addItem(id, qty)) return { ok: false, reason: 'Inventory full' };
    this.money -= total;
    if (npcId) this.addFriendship(npcId, Math.min(8, qty * 2));
    return { ok: true, total };
  }

  sellItem(id, qty = 1) {
    const def = ITEMS[id];
    if (!def || def.sell <= 0) return { ok: false, reason: 'Cannot sell this item' };
    if (!this.removeItem(id, qty)) return { ok: false, reason: 'Not in inventory' };
    const gain = def.sell * qty;
    this.money += gain;
    return { ok: true, gain };
  }

  deposit(amount) {
    const amt = Math.min(this.money, Math.max(0, Math.round(amount)));
    if (amt <= 0) return false;
    this.money -= amt;
    this.bank += amt;
    return true;
  }

  withdraw(amount) {
    const amt = Math.min(this.bank, Math.max(0, Math.round(amount)));
    if (amt <= 0) return false;
    this.bank -= amt;
    this.money += amt;
    return true;
  }

  useItem(id, ctx = {}) {
    const def = ITEMS[id];
    if (!def || this.getQty(id) <= 0) return { ok: false, msg: 'Item unavailable' };

    if (def.outfit) {
      Object.assign(this.outfit, def.outfit);
      if (!this.ownedOutfits.includes(id)) this.ownedOutfits.push(id);
      if (ctx.onOutfit) ctx.onOutfit(this.outfit);
      return { ok: true, msg: `Equipped ${def.name}` };
    }
    const ef = def.effect || {};
    if (ef.gift) return { ok: false, msg: 'Talk to an NPC to give gifts' };
    if (ef.fuel && ctx.refuel) {
      ctx.refuel(ef.fuel);
      this.removeItem(id, 1);
      return { ok: true, msg: `Added ${Math.round(ef.fuel * 100)}% fuel` };
    }
    if (ef.flag) {
      this.flags[ef.flag] = true;
      this.removeItem(id, 1);
      return { ok: true, msg: `Unlocked ${def.name}` };
    }
    if (ef.health || ef.stamina || ef.hunger) {
      this.health = Math.min(100, this.health + (ef.health || 0));
      this.stamina = Math.min(100, this.stamina + (ef.stamina || 0));
      this.hunger = Math.min(100, this.hunger + (ef.hunger || 0));
      this.removeItem(id, 1);
      return { ok: true, msg: `Used ${def.name}` };
    }
    return { ok: false, msg: 'Cannot use here' };
  }

  updateNeeds(dt, isSprinting, isOnFoot) {
    // Gentle hunger drain (~100 -> 0 in ~45 min)
    this.hunger = Math.max(0, this.hunger - dt * 0.036);
    const hungryMult = this.hunger < 20 ? 1.75 : 1.0;

    if (isOnFoot && isSprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 20 * hungryMult);
    } else {
      const regen = this.hunger < 15 ? 9 : 16;
      this.stamina = Math.min(100, this.stamina + dt * regen);
    }
  }

  consumeFuel(dt, speedKmh, throttle, nitroActive) {
    if (this.fuel <= 0) return;
    // Full tank lasts ~25 minutes of normal cruising (~1500s)
    const rate = (0.00018 + (throttle * 0.00048) + (speedKmh / 220) * 0.00038) * (nitroActive ? 1.45 : 1.0);
    this.fuel = Math.max(0, this.fuel - rate * dt);
  }

  getActiveCarDef() {
    return DEALERSHIP_CARS.find((c) => c.id === this.activeCarId) || DEALERSHIP_CARS[0];
  }

  computeCarMultipliers() {
    const base = this.getActiveCarDef().stats;
    let engine = base.power, grip = base.grip, brakes = 1.0, susp = 1.0, nitro = 1.0;
    let tint = 0.72, rimColor = 0xd4dde8;
    if (this.ownedUpgrades.includes('engine1')) engine *= 1.14;
    if (this.ownedUpgrades.includes('turbo1')) engine *= 1.12;
    if (this.ownedUpgrades.includes('tires1')) grip *= 1.22;
    if (this.ownedUpgrades.includes('brakes1')) brakes *= 1.3;
    if (this.ownedUpgrades.includes('susp1')) susp *= 1.25;
    if (this.ownedUpgrades.includes('nitro1')) nitro *= 1.5;
    if (this.ownedUpgrades.includes('tint1')) tint = 0.92;
    if (this.ownedUpgrades.includes('rims_gold')) rimColor = 0xd4a024;
    return { engine, topSpeed: base.topSpeed * (engine > 1.2 ? 1.06 : 1.0), grip, brakes, susp, nitro, tint, rimColor };
  }

  toJSON() {
    return {
      money: this.money, bank: this.bank, health: this.health, stamina: this.stamina,
      hunger: this.hunger, fuel: this.fuel, inventory: this.inventory,
      ownedUpgrades: this.ownedUpgrades, ownedCars: this.ownedCars,
      activeCarId: this.activeCarId, ownedOutfits: this.ownedOutfits,
      outfit: this.outfit, flags: this.flags, friendships: this.friendships,
      collectedIds: this.collectedIds,
    };
  }

  fromJSON(d) {
    if (!d) return;
    if (Number.isFinite(d.money)) this.money = d.money;
    if (Number.isFinite(d.bank)) this.bank = d.bank;
    if (Number.isFinite(d.health)) this.health = d.health;
    if (Number.isFinite(d.stamina)) this.stamina = d.stamina;
    if (Number.isFinite(d.hunger)) this.hunger = d.hunger;
    if (Number.isFinite(d.fuel)) this.fuel = d.fuel;
    if (Array.isArray(d.inventory)) this.inventory = d.inventory;
    if (Array.isArray(d.ownedUpgrades)) this.ownedUpgrades = d.ownedUpgrades;
    if (Array.isArray(d.ownedCars)) this.ownedCars = d.ownedCars;
    if (d.activeCarId) this.activeCarId = d.activeCarId;
    if (Array.isArray(d.ownedOutfits)) this.ownedOutfits = d.ownedOutfits;
    if (d.outfit) Object.assign(this.outfit, d.outfit);
    if (d.flags) Object.assign(this.flags, d.flags);
    if (d.friendships) this.friendships = d.friendships;
    if (Array.isArray(d.collectedIds)) this.collectedIds = d.collectedIds;
  }
}
