// Item catalog with stats, sell prices, categories, and procedural canvas icon metadata.

export const ITEMS = {
  water: { id: 'water', name: 'Spring Water', cat: 'drink', price: 4, sell: 2, color: '#38bdf8', icon: 'bottle', desc: 'Restores +22 stamina and +6 hunger.', effect: { stamina: 22, hunger: 6 } },
  coffee: { id: 'coffee', name: 'Sunset Latte', cat: 'drink', price: 7, sell: 3, color: '#b45309', icon: 'cup', desc: 'Hot espresso. +45 stamina, +12 hunger.', effect: { stamina: 45, hunger: 12 } },
  energy: { id: 'energy', name: 'Apex Surge', cat: 'drink', price: 9, sell: 4, color: '#22c55e', icon: 'can', desc: 'Maxes stamina briefly. +65 stamina.', effect: { stamina: 65, hunger: 4 } },
  chips: { id: 'chips', name: 'Sea Salt Chips', cat: 'food', price: 5, sell: 2, color: '#facc15', icon: 'bag', desc: 'Crunchy snack. +18 hunger.', effect: { hunger: 18 } },
  sandwich: { id: 'sandwich', name: 'Club Sandwich', cat: 'food', price: 11, sell: 5, color: '#fb923c', icon: 'food', desc: 'Freshly made. +35 hunger, +10 health.', effect: { hunger: 35, health: 10 } },
  burger: { id: 'burger', name: 'Horizon Burger', cat: 'food', price: 15, sell: 7, color: '#ea580c', icon: 'burger', desc: 'Hearty meal. +52 hunger, +18 health.', effect: { hunger: 52, health: 18 } },
  croissant: { id: 'croissant', name: 'Butter Croissant', cat: 'food', price: 8, sell: 4, color: '#d97706', icon: 'food', desc: 'Warm pastry. +28 hunger, +12 stamina.', effect: { hunger: 28, stamina: 12 } },
  pasta: { id: 'pasta', name: 'Truffle Pasta', cat: 'food', price: 22, sell: 10, color: '#fde047', icon: 'bowl', desc: 'Chef special. +70 hunger, +28 health.', effect: { hunger: 70, health: 28 } },
  medkit: { id: 'medkit', name: 'First-Aid Kit', cat: 'tool', price: 35, sell: 18, color: '#ef4444', icon: 'cross', desc: 'Restores +65 health.', effect: { health: 65 } },
  jerrycan: { id: 'jerrycan', name: 'Fuel Can (15L)', cat: 'part', price: 28, sell: 14, color: '#dc2626', icon: 'fuel', desc: 'Adds +30% fuel when used near/in car.', effect: { fuel: 0.3 } },
  flashlight: { id: 'flashlight', name: 'LED Flashlight', cat: 'tool', price: 45, sell: 20, color: '#e2e8f0', icon: 'light', desc: 'Handy light for night walks (auto in hand).', effect: { flag: 'hasFlashlight' } },
  map_pro: { id: 'map_pro', name: 'GPS Map Pro', cat: 'tool', price: 65, sell: 30, color: '#06b6d4', icon: 'map', desc: 'Reveals collectible hints on the full map.', effect: { flag: 'hasMapUpgrade' } },
  bouquet: { id: 'bouquet', name: 'Sunburst Bouquet', cat: 'gift', price: 26, sell: 12, color: '#f472b6', icon: 'flower', desc: 'Loved by most NPCs. +22 friendship.', effect: { gift: 22 } },
  watch: { id: 'watch', name: 'Chrono Watch', cat: 'gift', price: 95, sell: 45, color: '#cbd5e1', icon: 'gift', desc: 'Luxury gift. +45 friendship.', effect: { gift: 45 } },
  mug: { id: 'mug', name: 'Valley Mug', cat: 'gift', price: 18, sell: 8, color: '#60a5fa', icon: 'cup', desc: 'Cheerful souvenir. +16 friendship.', effect: { gift: 16 } },
  sparkplug: { id: 'sparkplug', name: 'Iridium Plugs', cat: 'part', price: 40, sell: 22, color: '#a855f7', icon: 'gear', desc: 'High-grade engine part. Good resale value.', effect: {} },
  package: { id: 'package', name: 'Courier Parcel', cat: 'quest', price: 0, sell: 0, color: '#d97706', icon: 'box', desc: 'Delivery package for a local resident.', effect: {} },
  outfit_casual: { id: 'outfit_casual', name: 'Teal Hoodie', cat: 'clothes', price: 42, sell: 18, color: '#0d9488', icon: 'shirt', desc: 'Relaxed street style hoodie.', outfit: { top: 0x0d9488, jacket: true } },
  outfit_jacket: { id: 'outfit_jacket', name: 'Crimson Jacket', cat: 'clothes', price: 68, sell: 28, color: '#b91c1c', icon: 'shirt', desc: 'Motorsport leather jacket.', outfit: { top: 0xb91c1c, jacket: true } },
  outfit_suit: { id: 'outfit_suit', name: 'Navy Blazer', cat: 'clothes', price: 95, sell: 40, color: '#1e3a8a', icon: 'shirt', desc: 'Sharp downtown attire.', outfit: { top: 0x1e3a8a, pants: 0x1e293b, jacket: true } },
  outfit_pants: { id: 'outfit_pants', name: 'Khaki Chinos', cat: 'clothes', price: 38, sell: 15, color: '#a1887f', icon: 'pants', desc: 'Crisp warm-weather trousers.', outfit: { pants: 0xa1887f } },
  outfit_cap: { id: 'outfit_cap', name: 'Apex Cap', cat: 'clothes', price: 24, sell: 10, color: '#f97316', icon: 'hat', desc: 'Sporty visor cap.', outfit: { hat: true, hatColor: 0xf97316 } },
  outfit_shades: { id: 'outfit_shades', name: 'Aviator Shades', cat: 'clothes', price: 32, sell: 14, color: '#111827', icon: 'glasses', desc: 'Dark reflective sunglasses.', outfit: { glasses: true } },
  outfit_sneakers: { id: 'outfit_sneakers', name: 'Pro Sneakers', cat: 'clothes', price: 48, sell: 20, color: '#f1f5f9', icon: 'shoe', desc: 'White motorsport kicks.', outfit: { shoes: 0xf1f5f9 } },
  hair_blonde: { id: 'hair_blonde', name: 'Golden Hair Dye', cat: 'clothes', price: 20, sell: 8, color: '#eab308', icon: 'dye', desc: 'Bright sunlit hair style.', outfit: { hair: 0xc99c3c } },
  hair_auburn: { id: 'hair_auburn', name: 'Auburn Hair Dye', cat: 'clothes', price: 20, sell: 8, color: '#9a3412', icon: 'dye', desc: 'Warm copper hair tone.', outfit: { hair: 0x8b3a1e } },
};

/** Draw a clean procedural vector icon onto a small canvas element. */
export function drawItemIcon(canvas, itemId) {
  const item = ITEMS[itemId];
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(15,23,42,0.75)';
  ctx.fillRect(0, 0, w, h);
  if (!item) return;

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.fillStyle = item.color;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2;

  switch (item.icon) {
    case 'bottle':
      ctx.fillRect(-7, -10, 14, 24); ctx.fillRect(-4, -17, 8, 7); break;
    case 'cup':
      ctx.fillRect(-9, -8, 18, 18); ctx.strokeRect(9, -4, 5, 10); break;
    case 'can':
      ctx.fillRect(-8, -13, 16, 26); break;
    case 'burger':
      ctx.beginPath(); ctx.arc(0, -2, 13, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#78350f'; ctx.fillRect(-13, 0, 26, 6);
      ctx.fillStyle = item.color; ctx.fillRect(-13, 7, 26, 6); break;
    case 'cross':
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(-13, -10, 26, 20);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(-3, -7, 6, 14); ctx.fillRect(-7, -3, 14, 6); break;
    case 'fuel':
      ctx.fillRect(-11, -10, 22, 24); ctx.fillRect(-5, -16, 10, 6); break;
    case 'shirt':
      ctx.beginPath(); ctx.moveTo(-14, -10); ctx.lineTo(-6, -14); ctx.lineTo(6, -14);
      ctx.lineTo(14, -10); ctx.lineTo(16, 2); ctx.lineTo(9, 2); ctx.lineTo(9, 14);
      ctx.lineTo(-9, 14); ctx.lineTo(-9, 2); ctx.lineTo(-16, 2); ctx.closePath(); ctx.fill(); break;
    case 'hat':
      ctx.beginPath(); ctx.arc(0, 2, 12, Math.PI, 0); ctx.fill(); ctx.fillRect(-12, 2, 27, 5); break;
    case 'glasses':
      ctx.fillRect(-14, -4, 11, 8); ctx.fillRect(3, -4, 11, 8); ctx.fillRect(-3, -2, 6, 3); break;
    case 'flower':
      ctx.beginPath(); ctx.arc(-6, -4, 6, 0, Math.PI * 2); ctx.arc(6, -4, 6, 0, Math.PI * 2);
      ctx.arc(0, -10, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#22c55e'; ctx.fillRect(-2, -1, 4, 15); break;
    case 'box':
      ctx.fillRect(-12, -11, 24, 22); ctx.strokeRect(-12, -11, 24, 22);
      ctx.beginPath(); ctx.moveTo(-12, -2); ctx.lineTo(12, -2); ctx.stroke(); break;
    default:
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
