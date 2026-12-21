# Apex Horizon — Open-World Car Driving & Life Simulator

A procedural 3D open-world driving & life simulator built with **Vite**, **Three.js**, **Rapier3D** (`@dimforge/rapier3d-compat`), and the **Web Audio API**. Zero external asset downloads required.

## How to Run

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Build with `npm run build` and preview with `npm run preview`.

## Controls

### Driving & Global
| Action | Key / Input |
| --- | --- |
| Accelerate / Brake & Reverse | `W` / `S` or `↑` / `↓` (or Gamepad `RT` / `LT`) |
| Steer | `A` / `D` or `←` / `→` (or left stick / optional Mouse Steering) |
| Handbrake / Drift | `Space` |
| Nitro Boost | `Shift` |
| Free-Look / Zoom Chase Cam | Hold Right Mouse / Scroll Wheel |
| Exit Car / Refuel at Pump | `E` (must be `≤ 5 km/h` to exit) |
| Cycle Camera (Chase / Hood / Cockpit / Orbit) | `C` |
| Cycle Car Paint (6 finishes incl. Matte) | `B` |
| Call Car to Nearest Road (`$20`) | `T` |
| Reset Car Upright / Respawn | `R` / `Backspace` |
| Headlights / Horn | `L` / `H` |
| Rain / Dense Fog | `P` / `O` |
| Inventory / Hotbar | `I` or `Tab` |
| In-Game Phone & Jobs | `N` |
| Full World Map (click to set waypoint) | `M` |
| Debug Overlay (FPS / Scale / Draw Calls) | `F3` |
| Pause / Graphics & Controls Settings | `Esc` |

### On Foot
| Action | Key / Input |
| --- | --- |
| Move / Sprint / Jump | `W A S D` / `Shift` / `Space` |
| Mouse Look (Pointer Lock) | Move mouse (`Invert-Y` & sensitivity in Pause menu) |
| Interact / Enter Car / Talk | `E` or Left Click |
| Cycle Hotbar Slots | Scroll Wheel |
| Toggle 3rd / 1st Person | `V` |

## New Systems & Editable Data Files
- **7 Walkable Town Shops** with opening hours, swinging doors, lights, signs, and interiors: **Sunny Mart**, **Apex Fuel** (refuel pumps + mini-shop), **Velvet Threads** (live outfit changes), **Apex Garage & Dealership** (upgrades + 3 drivable cars), **Sunset Café** (sit at tables + meals), **Pixel & Gift** (gifts + flashlight + GPS Map Pro), and **Horizon Bank & ATM**.
- **NPCs, Dialogue & Jobs**: Sidewalk-pathfinding pedestrians (rain umbrellas, car reactions, night thinning), named shopkeepers + Officer Cole + residents with canvas portraits, friendship discounts, delivery/taxi/fetch jobs, and 6 hidden collectibles.
- **Economy, Needs & Autosave**: Cash/bank, 20-slot inventory + 5-slot hotbar, health/stamina/hunger, fuel (~25 min tank), `localStorage` autosave + Save/Reset buttons + Continue on title screen.
- **Editable Data Files**:
  - `src/data/items.js` — Items, prices, descriptions, outfits, canvas icons.
  - `src/data/shops.js` — Shop locations, opening hours, stocks, car upgrades, dealership cars, fuel price.
  - `src/data/dialogues.js` — Named NPC profiles, dialogue trees, tips, and ambient lines.

## Graphics Presets
Defaults to **High** with **Dynamic Resolution Scaling** (`0.6x–1.0x`, DPR capped at `1.5x`). Press `Esc` to switch **Low / Medium / High / Ultra** or toggle individual effects (CSM Shadows, Live Sky IBL, Clouds, God Rays, SMAA, Bloom, GTAO, Grading/Grain, Speed Blur/CA, DoF, Heat Haze, Planar Water, Wind Grass, Rear-view Mirror, Volumetric Beam Cones). All effects use safe `try/catch` fallbacks.
