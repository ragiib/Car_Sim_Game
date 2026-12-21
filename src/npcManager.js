// Sidewalk waypoint graph, BFS pathfinding (exported for headless tests),
// named NPC schedules, and quality-capped pedestrian spawning.

import { TOWN_HEIGHT } from './settings.js';
import { SHOP_DEFS, isShopOpen } from './data/shops.js';
import { NAMED_NPCS, AMBIENT_LINES } from './data/dialogues.js';
import { NPC } from './npc.js';

const SIDEWALK_COORDS = [-69, -51, -9.5, 9.5, 51, 69];

export function buildSidewalkGraph() {
  const nodes = [];
  const nodeMap = new Map();
  const key = (ix, iz) => `${ix},${iz}`;

  for (let ix = 0; ix < SIDEWALK_COORDS.length; ix++) {
    for (let iz = 0; iz < SIDEWALK_COORDS.length; iz++) {
      const id = nodes.length;
      const n = { id, x: SIDEWALK_COORDS[ix], z: SIDEWALK_COORDS[iz], ix, iz, neighbors: [] };
      nodes.push(n);
      nodeMap.set(key(ix, iz), id);
    }
  }
  for (const n of nodes) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nb = nodeMap.get(key(n.ix + dx, n.iz + dz));
      if (nb !== undefined) n.neighbors.push(nb);
    }
  }
  return nodes;
}

/** BFS shortest path along the town sidewalk & crosswalk network. */
export function findPath(graph, startId, goalId) {
  if (startId === goalId) return [graph[goalId]];
  const queue = [startId];
  const prev = new Map([[startId, -1]]);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === goalId) {
      const out = [];
      let p = cur;
      while (p !== -1) { out.push(graph[p]); p = prev.get(p); }
      return out.reverse();
    }
    for (const nb of graph[cur].neighbors) {
      if (!prev.has(nb)) {
        prev.set(nb, cur);
        queue.push(nb);
      }
    }
  }
  return [];
}

function randomLook(seed) {
  const skins = [0xf5d0b5, 0xe6b88a, 0xd9a066, 0xc68642, 0x8d5524];
  const hairs = [0x1c1917, 0x3b2314, 0x6b4423, 0x92400e, 0xc99c3c, 0x64748b];
  const tops = [0x2563eb, 0x16a34a, 0xdc2626, 0x9333ea, 0xea580c, 0x0d9488, 0xf59e0b, 0xec4899, 0x475569];
  const pants = [0x1e293b, 0x334155, 0x3f2a1d, 0x475569, 0x1e3a8a];
  const pick = (arr, k) => arr[(seed * 17 + k * 31) % arr.length];
  return {
    skin: pick(skins, 1), hair: pick(hairs, 2), top: pick(tops, 3), pants: pick(pants, 4),
    shoes: seed % 2 ? 0xf1f5f9 : 0x1e293b,
    height: 0.92 + ((seed * 13) % 16) * 0.01,
    build: 0.92 + ((seed * 7) % 16) * 0.01,
    hat: seed % 5 === 0, hatColor: pick(tops, 5),
    glasses: seed % 4 === 0, umbColor: pick(tops, 6),
  };
}

export class NPCManager {
  constructor(scene, shopWorld, quality = 'high', csm = null) {
    this.scene = scene;
    this.shopWorld = shopWorld;
    this.csm = csm;
    this.graph = buildSidewalkGraph();
    this.npcs = [];
    this.namedMap = new Map();
    this.cap = this._capForQuality(quality);
    this._chatterTimer = 5;

    this._spawnNamed();
    this._spawnPedestrians(this.cap);
  }

  _capForQuality(q) {
    return q === 'low' ? 14 : q === 'medium' ? 28 : q === 'ultra' ? 56 : 44;
  }

  setQuality(q) {
    this.cap = this._capForQuality(q);
    this._spawnPedestrians(this.cap);
  }

  _spawnNamed() {
    for (const [id, def] of Object.entries(NAMED_NPCS)) {
      let x = 0, y = TOWN_HEIGHT, z = 0, indoor = false;
      if (def.shopId) {
        const shop = SHOP_DEFS.find((s) => s.id === def.shopId);
        if (shop) {
          const outDir = shop.doorSide === '+x' ? 1 : -1;
          x = shop.x - outDir * (shop.w * 0.5 - 1.6);
          z = shop.z;
          y = TOWN_HEIGHT + 0.16;
          indoor = true;
        }
      } else if (def.pos) {
        x = def.pos[0]; z = def.pos[1];
      } else {
        x = -9.5; z = 18;
      }

      const npc = new NPC(this.scene, {
        id, name: def.name, role: def.role, named: true, shopId: def.shopId,
        look: def.look, indoor, patrol: def.patrol, home: def.home, x, y, z,
      }, this.csm);
      this.npcs.push(npc);
      this.namedMap.set(id, npc);
    }
  }

  _spawnPedestrians(targetTotal) {
    const peds = this.npcs.filter((n) => !n.named);
    while (peds.length + this.namedMap.size > targetTotal && peds.length > 0) {
      const rem = peds.pop();
      const idx = this.npcs.indexOf(rem);
      if (idx >= 0) this.npcs.splice(idx, 1);
      rem.dispose();
    }
    let seed = 100 + peds.length;
    while (peds.length + this.namedMap.size < targetTotal) {
      const n = this.graph[Math.floor(Math.random() * this.graph.length)];
      const npc = new NPC(this.scene, {
        id: `ped_${seed}`, name: 'Resident', role: 'Pedestrian', named: false,
        look: randomLook(seed++), x: n.x + (Math.random() - 0.5) * 1.6,
        y: TOWN_HEIGHT, z: n.z + (Math.random() - 0.5) * 1.6,
        walkSpeed: 1.0 + Math.random() * 0.55,
      }, this.csm);
      this._assignRandomPath(npc);
      this.npcs.push(npc);
      peds.push(npc);
    }
  }

  _assignRandomPath(npc) {
    let best = 0, bestD = Infinity;
    for (const n of this.graph) {
      const d = Math.hypot(n.x - npc.pos.x, n.z - npc.pos.z);
      if (d < bestD) { bestD = d; best = n.id; }
    }
    const goal = this.graph[Math.floor(Math.random() * this.graph.length)].id;
    npc.path = findPath(this.graph, best, goal).map((p) => ({ x: p.x, z: p.z }));
  }

  getNamed(id) {
    return this.namedMap.get(id) || null;
  }

  findNearestNpc(x, z, maxDist = 4.2, allowPedestrian = true) {
    let best = null, bestD = maxDist;
    for (const npc of this.npcs) {
      if (npc.isPassenger || !npc.rig.root.visible) continue;
      if (!allowPedestrian && !npc.named) continue;
      const d = Math.hypot(npc.pos.x - x, npc.pos.z - z);
      if (d < bestD) { bestD = d; best = npc; }
    }
    return best;
  }

  update(dt, playerPos, carPos, carSpeedKmh, hour, rainAmount, talkingNpcId = null) {
    const isNight = hour < 6 || hour >= 22;
    this._chatterTimer -= dt;
    const doChatter = this._chatterTimer <= 0;
    if (doChatter) this._chatterTimer = 4.5 + Math.random() * 5.0;

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      // Night schedule: thin out streets, close shopkeepers
      if (npc.shopId) {
        const shop = SHOP_DEFS.find((s) => s.id === npc.shopId);
        npc.rig.root.visible = shop ? isShopOpen(shop, hour) : true;
        if (!npc.rig.root.visible) continue;
      } else if (!npc.named && (isNight || rainAmount > 0.65) && i % 2 === 0) {
        npc.rig.root.visible = false;
        continue;
      }

      const dPlayer = Math.hypot(npc.pos.x - playerPos.x, npc.pos.z - playerPos.z);
      if (npc.path.length === 0 && (!npc.indoor && (npc.patrol || !npc.named))) {
        this._assignRandomPath(npc);
      }
      npc.reactToCar(carPos, carSpeedKmh);
      npc.update(dt, dPlayer, rainAmount, playerPos, npc.id === talkingNpcId);

      if (doChatter && !npc.named && dPlayer < 16 && !npc.bubble && Math.random() < 0.28) {
        npc.say(AMBIENT_LINES[Math.floor(Math.random() * AMBIENT_LINES.length)], 3.0);
      }
    }
  }

  dispose() {
    for (const n of this.npcs) n.dispose();
    this.npcs.length = 0;
  }
}
