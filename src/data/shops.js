// Editable data for all 7 town shops, opening hours, fuel price, car upgrades, and dealership cars.

export const FUEL_PRICE_PER_LITER = 1.65;
export const TANK_LITERS = 55;

// Excluded building slots in town.js so shops never overlap existing procedurally-placed towers.
export const SHOP_DEFS = [
  {
    id: 'convenience',
    name: 'SUNNY MART',
    kind: 'store',
    npcId: 'sam',
    icon: '🛒',
    mapColor: '#22c55e',
    signColor: 0x16a34a,
    wallColor: 0xe6e9ee,
    openHour: 7,
    closeHour: 22,
    block: [30, -30],
    x: 26, z: -30, w: 18, d: 18, h: 5.2,
    doorSide: '-x', // faces central boulevard x=0
    floorColor: 0xd5dce6,
    stock: ['water', 'chips', 'sandwich', 'energy', 'coffee', 'medkit', 'sparkplug'],
    canSell: true,
  },
  {
    id: 'gas_station',
    name: 'APEX FUEL',
    kind: 'gas',
    npcId: 'mia',
    icon: '⛽',
    mapColor: '#f59e0b',
    signColor: 0xea580c,
    wallColor: 0xe5e7eb,
    openHour: 6,
    closeHour: 23,
    block: [-30, -90],
    x: -36, z: -90, w: 16, d: 16, h: 4.8,
    doorSide: '+x',
    floorColor: 0xcbd5e1,
    stock: ['water', 'coffee', 'chips', 'energy', 'jerrycan'],
    canSell: true,
  },
  {
    id: 'clothing',
    name: 'VELVET THREADS',
    kind: 'clothes',
    npcId: 'leo',
    icon: '👕',
    mapColor: '#ec4899',
    signColor: 0xdb2777,
    wallColor: 0xf1e8e4,
    openHour: 8,
    closeHour: 21,
    block: [30, 30],
    x: 26, z: 30, w: 18, d: 18, h: 5.4,
    doorSide: '-x',
    floorColor: 0x7c5a43,
    stock: ['outfit_casual', 'outfit_jacket', 'outfit_suit', 'outfit_pants', 'outfit_cap', 'outfit_shades', 'outfit_sneakers', 'hair_blonde', 'hair_auburn'],
    canSell: true,
  },
  {
    id: 'garage',
    name: 'APEX GARAGE',
    kind: 'garage',
    npcId: 'marco',
    icon: '🔧',
    mapColor: '#3b82f6',
    signColor: 0x2563eb,
    wallColor: 0x475569,
    openHour: 7,
    closeHour: 22,
    block: [-30, -30],
    x: -27, z: -30, w: 20, d: 22, h: 6.2,
    doorSide: '+x',
    floorColor: 0x525c68,
    stock: ['jerrycan', 'sparkplug', 'medkit'],
    canSell: true,
  },
  {
    id: 'cafe',
    name: 'SUNSET CAFÉ',
    kind: 'cafe',
    npcId: 'elena',
    icon: '☕',
    mapColor: '#d97706',
    signColor: 0xb45309,
    wallColor: 0xe9d8c4,
    openHour: 7,
    closeHour: 22,
    block: [30, 90],
    x: 26, z: 82, w: 18, d: 18, h: 5.2,
    doorSide: '-x',
    floorColor: 0x8b6246,
    stock: ['coffee', 'croissant', 'sandwich', 'burger', 'pasta', 'water'],
    canSell: false,
  },
  {
    id: 'gifts',
    name: 'PIXEL & GIFT',
    kind: 'gift',
    npcId: 'nova',
    icon: '🎁',
    mapColor: '#a855f7',
    signColor: 0x7e22ce,
    wallColor: 0xddd6fe,
    openHour: 9,
    closeHour: 21,
    block: [30, -90],
    x: 25, z: -88, w: 16, d: 16, h: 5.0,
    doorSide: '-x',
    floorColor: 0xd8dee9,
    stock: ['bouquet', 'mug', 'watch', 'flashlight', 'map_pro'],
    canSell: true,
  },
  {
    id: 'bank',
    name: 'HORIZON BANK',
    kind: 'bank',
    npcId: 'arthur',
    icon: '🏦',
    mapColor: '#10b981',
    signColor: 0x059669,
    wallColor: 0xe2e8f0,
    openHour: 8,
    closeHour: 20,
    block: [-30, 90],
    x: -27, z: 82, w: 18, d: 18, h: 6.4,
    doorSide: '+x',
    floorColor: 0xcbd5e1,
    stock: [],
    canSell: false,
  },
];

// Garage performance & cosmetic upgrades (actually modify car physics & visuals!)
export const CAR_UPGRADES = [
  { id: 'engine1', name: 'Sport ECU Tune', price: 240, desc: '+14% engine force & top speed.', stat: 'engine', val: 1.14 },
  { id: 'turbo1', name: 'Twin-Scroll Turbo', price: 480, desc: '+26% total acceleration & boost.', stat: 'engine', val: 1.26 },
  { id: 'tires1', name: 'Semi-Slick Tires', price: 220, desc: '+22% road & off-road tire grip.', stat: 'grip', val: 1.22 },
  { id: 'brakes1', name: 'Carbon Brakes', price: 190, desc: '+30% braking power.', stat: 'brakes', val: 1.30 },
  { id: 'susp1', name: 'Coilover Suspension', price: 260, desc: 'Tighter anti-roll & sharper handling.', stat: 'susp', val: 1.25 },
  { id: 'nitro1', name: 'Pro Nitro Tank', price: 210, desc: '50% slower nitro drain & faster regen.', stat: 'nitro', val: 1.50 },
  { id: 'tint1', name: 'Limo Window Tint', price: 110, desc: 'Darker reflective privacy glass.', stat: 'tint', val: 0.92 },
  { id: 'rims_gold', name: 'Gold Forged Rims', price: 160, desc: 'Anodized gold metallic rims.', stat: 'rims', val: 0xd4a024 },
];

// Dealership cars (reuse car model with distinct stats, bodies & colors)
export const DEALERSHIP_CARS = [
  {
    id: 'apex_gt',
    name: 'Apex GT Coupe',
    price: 0,
    desc: 'Balanced sports coupe. Your starter ride.',
    color: 0xd92626,
    stats: { power: 1.0, topSpeed: 63.5, grip: 1.0, bodyScale: [1, 1, 1] },
  },
  {
    id: 'canyon_rally',
    name: 'Canyon Rally AWD',
    price: 650,
    desc: 'Higher stance, grippy off-road suspension & punchy torque.',
    color: 0x0284c7,
    stats: { power: 1.12, topSpeed: 59.0, grip: 1.24, bodyScale: [1.03, 1.12, 0.96] },
  },
  {
    id: 'horizon_hyper',
    name: 'Horizon Hyper RS',
    price: 1450,
    desc: 'Wide low-slung missile with blazing speed & downforce.',
    color: 0xf59e0b,
    stats: { power: 1.32, topSpeed: 73.0, grip: 1.18, bodyScale: [1.07, 0.92, 1.04] },
  },
];

export function isShopOpen(shop, hour) {
  return hour >= shop.openHour && hour < shop.closeHour;
}

export function getShopDoorWorldPos(shop) {
  const halfW = shop.w * 0.5;
  return {
    x: shop.x + (shop.doorSide === '+x' ? halfW : -halfW),
    z: shop.z,
    dirX: shop.doorSide === '+x' ? 1 : -1,
  };
}
