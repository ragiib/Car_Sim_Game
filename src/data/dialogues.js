// Editable data-driven NPC dialogue trees, schedules, personalities, and ambient chatter pool.

export const NAMED_NPCS = {
  sam: {
    name: 'Sam Patel', role: 'Cashier', shopId: 'convenience', personality: 'friendly',
    look: { skin: 0xc68642, hair: 0x1c1917, top: 0x16a34a, pants: 0x1e293b, shoes: 0x111827, height: 0.98 },
    home: [82, -26],
  },
  mia: {
    name: 'Mia Chen', role: 'Attendant', shopId: 'gas_station', personality: 'upbeat',
    look: { skin: 0xf1c27d, hair: 0x2b1b12, top: 0xea580c, pants: 0x334155, shoes: 0xf8fafc, height: 0.95, hat: true, hatColor: 0xea580c },
    home: [-82, -88],
  },
  leo: {
    name: 'Leo Rivera', role: 'Stylist', shopId: 'clothing', personality: 'stylish',
    look: { skin: 0xe0ac69, hair: 0x3b2314, top: 0xbe185d, pants: 0x0f172a, shoes: 0xf1f5f9, height: 1.02, glasses: true },
    home: [82, 26],
  },
  marco: {
    name: 'Marco Vance', role: 'Chief Mechanic', shopId: 'garage', personality: 'gruff',
    look: { skin: 0xd9a066, hair: 0x3f3f46, top: 0x1d4ed8, pants: 0x1f2937, shoes: 0x111827, height: 1.06 },
    home: [-82, -30],
  },
  elena: {
    name: 'Elena Brooks', role: 'Barista', shopId: 'cafe', personality: 'warm',
    look: { skin: 0xf5d0b5, hair: 0x7c2d12, top: 0x78350f, pants: 0x1e293b, shoes: 0x3f2a1d, height: 0.96 },
    home: [82, 86],
  },
  nova: {
    name: 'Nova Kim', role: 'Gift Curator', shopId: 'gifts', personality: 'cheerful',
    look: { skin: 0xf3d2b3, hair: 0x6d28d9, top: 0x9333ea, pants: 0x334155, shoes: 0xf8fafc, height: 0.94, glasses: true },
    home: [82, -86],
  },
  arthur: {
    name: 'Arthur Pendelton', role: 'Bank Manager', shopId: 'bank', personality: 'formal',
    look: { skin: 0xeec9a9, hair: 0x94a3b8, top: 0x0f172a, pants: 0x0f172a, shoes: 0x111827, height: 1.01, jacket: true },
    home: [-82, 86],
  },
  cole: {
    name: 'Officer Cole', role: 'Patrol Officer', shopId: null, personality: 'calm',
    look: { skin: 0x8d5524, hair: 0x111827, top: 0x1e3a8a, pants: 0x0f172a, shoes: 0x111827, height: 1.04, hat: true, hatColor: 0x1e3a8a },
    home: [-82, 26],
    patrol: true,
  },
  hana: {
    name: 'Hana Sato', role: 'Photographer', shopId: null, personality: 'curious',
    look: { skin: 0xf1d1b5, hair: 0x1f2937, top: 0x0d9488, pants: 0x475569, shoes: 0xe2e8f0, height: 0.95 },
    home: [82, 28],
    pos: [-16, 42],
  },
  derek: {
    name: 'Derek Miller', role: 'Courier', shopId: null, personality: 'energetic',
    look: { skin: 0xdcb48d, hair: 0x6b4423, top: 0xf59e0b, pants: 0x334155, shoes: 0x111827, height: 1.0 },
    home: [-82, -82],
    pos: [12, 8],
  },
};

export function getGreeting(npcId, { hour, rain, friendship }) {
  const npc = NAMED_NPCS[npcId];
  const base = hour < 12 ? 'Good morning!' : hour < 18 ? 'Afternoon!' : 'Evening!';
  if (friendship >= 50) return `${base} Always great seeing my favorite driver in town.`;
  if (rain > 0.4) return `${base} Brutal rain out there — roads get slick fast.`;
  if (npc?.shopId === 'garage') return `${base} Looking to wake up that engine or trade up your ride?`;
  if (npc?.shopId === 'cafe') return `${base} Fresh roast just finished. Hungry?`;
  if (npc?.shopId === 'bank') return `${base} Welcome to Horizon Bank. Keep your savings safe.`;
  return `${base} Nice day around Sunset Valley. Need anything?`;
}

export function buildDialogueTree(npcId, ctx) {
  const npc = NAMED_NPCS[npcId];
  if (!npc) return null;
  const f = ctx.friendship || 0;
  const hasGift = ctx.giftItemId;

  const choices = [];
  if (npc.shopId) {
    choices.push({ label: `Browse ${npc.role === 'Chief Mechanic' ? 'Garage / Cars' : 'Shop'}`, action: 'open_shop', shopId: npc.shopId });
  }
  choices.push({ label: 'Any tips or rumors around town?', action: 'say', next: 'tips' });
  if (hasGift) {
    choices.push({ label: `Give gift (${ctx.giftName})`, action: 'give_gift', itemId: hasGift });
  }
  choices.push({ label: 'Offer to help with a job', action: 'offer_job' });
  choices.push({ label: 'Goodbye', action: 'close' });

  const tipsMap = {
    sam: 'There are 6 golden collectibles hidden near the lake, overlook, and canyon roads. Worth big cash!',
    mia: 'Fill up here before climbing the Alpine Overlook. Running dry up north is a long walk!',
    leo: 'Press B in your car for quick paint swaps — or visit Marco for rims and twin-scroll turbos.',
    marco: 'Coilovers and semi-slicks completely transform the canyon loops. Trust me.',
    elena: 'Low hunger makes sprinting drain stamina way faster. Grab a Horizon Burger when you can.',
    nova: 'People remember thoughtful gifts! High friendship unlocks store discounts around town.',
    arthur: 'Press N to open your phone anytime. You can call your car back or order food on the go.',
    cole: 'Keep it tidy around crosswalks — pedestrians get jumpy when cars fly past.',
    hana: 'Emerald Lake at sunrise is magical. I hear there is a collectible right along the shore!',
    derek: 'Smooth driving earns big tips on taxi fares. Hard drifts scare passengers!',
  };

  return {
    root: {
      text: getGreeting(npcId, ctx) + (f >= 40 ? ' (Friend discount active!)' : ''),
      choices,
    },
    tips: {
      text: tipsMap[npcId] || 'Explore every highway loop — there is always something waiting.',
      choices: [
        { label: 'Thanks for the tip!', action: 'chat_boost' },
        { label: 'Back', action: 'root' },
        { label: 'Goodbye', action: 'close' },
      ],
    },
  };
}

export const AMBIENT_LINES = [
  'What a gorgeous day for a drive!',
  'Did you hear that red coupe earlier?',
  'I really need a coffee from Sunset Café.',
  'Traffic feels peaceful today.',
  'Check out the new jackets at Velvet Threads.',
  'Emerald Lake looks amazing right now.',
  'Hope the rain holds off...',
  'Marco tuned my cousin’s rally car!',
  'I spotted something shiny near the hills.',
  'Fuel prices aren’t bad at Apex Fuel.',
  'Love the clock tower bells.',
  'Gotta pick up groceries at Sunny Mart.',
  'Remember to watch the crosswalk!',
  'Golden hour in this valley is unreal.',
  'Thinking about buying a new hat.',
  'Has anyone seen Officer Cole?',
  'Best burgers are definitely at the café.',
  'Weekend road trip time!',
];

export const SCARE_LINES = [
  'Whoa! Watch it!',
  'Hey! Slow down!',
  'Careful with that thing!',
  'Whoa, too close!',
  'Use the brakes!',
];
