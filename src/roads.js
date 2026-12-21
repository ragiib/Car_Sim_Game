// Town street grid + winding spline highways over terrain, with O(1) spatial query & meshes.

import * as THREE from 'three';
import { getBaseTerrainHeight, setRoadQuery } from './terrain.js';
import { TOWN_HEIGHT, WATER_LEVEL } from './settings.js';
import { createAsphaltRoughnessTexture } from './textures.js';
import { getRoadPBR } from './pbrTextures.js';
import { attachMaterialWithCSM } from './graphics.js';

const CELL_SIZE = 48;

// Town grid coordinates (4x4 blocks inside [-120, 120])
export const TOWN_ROADS = [-120, -60, 0, 60, 120];
export const TOWN_MIN = -120;
export const TOWN_MAX = 120;

// Winding Catmull-Rom highway loops connected cleanly to town exits
const HIGHWAY_LOOPS = [
  {
    name: 'North-West Ridge',
    width: 10.5,
    main: true,
    points: [
      [0, 120], [0, 165], [24, 248], [-58, 360], [-220, 440],
      [-410, 355], [-470, 175], [-375, 22], [-200, 0], [-120, 0],
    ],
  },
  {
    name: 'East Lakeside Drive',
    width: 10.5,
    main: true,
    points: [
      [120, 0], [190, 0], [315, 24], [445, 130], [465, 290],
      [385, 430], [220, 455], [96, 345], [24, 248],
    ],
  },
  {
    name: 'South Canyon Road',
    width: 10.0,
    main: false,
    points: [
      [0, -120], [0, -175], [40, -270], [200, -372], [390, -305],
      [472, -135], [390, -12], [315, 24],
    ],
  },
  {
    name: 'West Valley Loop',
    width: 9.6,
    main: false,
    points: [
      [-120, 0], [-210, -36], [-340, -165], [-335, -340],
      [-172, -405], [40, -270],
    ],
  },
  {
    name: 'Alpine Overlook',
    width: 9.2,
    main: false,
    points: [
      [-220, 440], [-240, 560], [-95, 622], [85, 575], [220, 455],
    ],
  },
];

function smoothArray(arr, passes = 5) {
  const out = arr.slice();
  for (let p = 0; p < passes; p++) {
    const prev = out.slice();
    for (let i = 1; i < out.length - 1; i++) {
      out[i] = prev[i - 1] * 0.25 + prev[i] * 0.5 + prev[i + 1] * 0.25;
    }
  }
  return out;
}

export class RoadNetwork {
  constructor(csm = null) {
    this.csm = csm;
    this.wetUniform = { value: 0 };
    this.segments = [];     // { ax, az, ay, bx, bz, by, halfWidth }
    this.grid = new Map();  // spatial hash cell -> segment[]
    this.polylines = [];    // for minimap & road mesh building
    this.materials = [];
    this.group = new THREE.Group();
    this.group.name = 'RoadNetwork';

    this._buildData();
    setRoadQuery((x, z) => this.getRoadInfo(x, z));
    this._buildMeshes();
  }

  _hashCell(cx, cz) {
    return `${cx},${cz}`;
  }

  _registerSegment(seg) {
    const pad = seg.halfWidth + 10;
    const minCx = Math.floor((Math.min(seg.ax, seg.bx) - pad) / CELL_SIZE);
    const maxCx = Math.floor((Math.max(seg.ax, seg.bx) + pad) / CELL_SIZE);
    const minCz = Math.floor((Math.min(seg.az, seg.bz) - pad) / CELL_SIZE);
    const maxCz = Math.floor((Math.max(seg.az, seg.bz) + pad) / CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = this._hashCell(cx, cz);
        let list = this.grid.get(key);
        if (!list) {
          list = [];
          this.grid.set(key, list);
        }
        list.push(seg);
      }
    }
    this.segments.push(seg);
  }

  _buildData() {
    // 1. Town grid streets (flat at TOWN_HEIGHT)
    for (const coord of TOWN_ROADS) {
      const isMain = coord === 0;
      const width = isMain ? 12.0 : 9.6;
      const hw = width * 0.5;

      // North-South avenue
      const nsPts = [
        new THREE.Vector3(coord, TOWN_HEIGHT, TOWN_MIN),
        new THREE.Vector3(coord, TOWN_HEIGHT, TOWN_MAX),
      ];
      this.polylines.push({ pts: nsPts, width, isMain, isTown: true, axis: 'z' });
      this._registerSegment({
        ax: coord, ay: TOWN_HEIGHT, az: TOWN_MIN,
        bx: coord, by: TOWN_HEIGHT, bz: TOWN_MAX,
        halfWidth: hw,
      });

      // East-West avenue
      const ewPts = [
        new THREE.Vector3(TOWN_MIN, TOWN_HEIGHT, coord),
        new THREE.Vector3(TOWN_MAX, TOWN_HEIGHT, coord),
      ];
      this.polylines.push({ pts: ewPts, width, isMain, isTown: true, axis: 'x' });
      this._registerSegment({
        ax: TOWN_MIN, ay: TOWN_HEIGHT, az: coord,
        bx: TOWN_MAX, by: TOWN_HEIGHT, bz: coord,
        halfWidth: hw,
      });
    }

    // 2. Winding highway splines
    for (const def of HIGHWAY_LOOPS) {
      const vecs = def.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.45);
      const length = curve.getLength();
      const steps = Math.max(24, Math.round(length / 9));
      const sampled = curve.getPoints(steps);

      // Compute smooth road elevations, anchored cleanly to TOWN_HEIGHT at town borders
      const rawHeights = sampled.map((p) => {
        const cheb = Math.max(Math.abs(p.x), Math.abs(p.z));
        const base = getBaseTerrainHeight(p.x, p.z);
        const minElev = WATER_LEVEL + 2.4;
        const clamped = Math.max(minElev, base);
        if (cheb <= 126) return TOWN_HEIGHT;
        if (cheb < 156) {
          const t = (cheb - 126) / 30;
          return TOWN_HEIGHT * (1 - t) + clamped * t;
        }
        return clamped;
      });

      const smoothHeights = smoothArray(rawHeights, 8);
      // Lock endpoints tightly to town height if connected to town grid
      for (const idx of [0, smoothHeights.length - 1]) {
        const p = sampled[idx];
        if (Math.max(Math.abs(p.x), Math.abs(p.z)) <= 124) {
          smoothHeights[idx] = TOWN_HEIGHT;
        }
      }

      const pts3 = sampled.map((p, i) => new THREE.Vector3(p.x, smoothHeights[i], p.z));
      const hw = def.width * 0.5;
      this.polylines.push({ pts: pts3, width: def.width, isMain: def.main, isTown: false, name: def.name });

      for (let i = 0; i < pts3.length - 1; i++) {
        const a = pts3[i];
        const b = pts3[i + 1];
        this._registerSegment({
          ax: a.x, ay: a.y, az: a.z,
          bx: b.x, by: b.y, bz: b.z,
          halfWidth: hw,
        });
      }
    }
  }

  /** Fast O(1) spatial hash lookup: returns { dist, halfWidth, elevation } or null. */
  getRoadInfo(x, z) {
    const key = this._hashCell(Math.floor(x / CELL_SIZE), Math.floor(z / CELL_SIZE));
    const list = this.grid.get(key);
    if (!list) return null;

    let bestDistSq = Infinity;
    let bestHw = 0;
    let bestElev = TOWN_HEIGHT;

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      const lenSq = dx * dx + dz * dz;
      let t = lenSq > 1e-6 ? ((x - s.ax) * dx + (z - s.az) * dz) / lenSq : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = s.ax + dx * t;
      const pz = s.az + dz * t;
      const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (dSq < bestDistSq && Math.sqrt(dSq) < s.halfWidth + 10) {
        bestDistSq = dSq;
        bestHw = s.halfWidth;
        bestElev = s.ay + (s.by - s.ay) * t;
      }
    }

    if (bestDistSq === Infinity) return null;
    return { dist: Math.sqrt(bestDistSq), halfWidth: bestHw, elevation: bestElev };
  }

  _buildMeshes() {
    const mainPBR = getRoadPBR(true);
    const sidePBR = getRoadPBR(false);
    const puddlePatch = (shader) => {
      shader.uniforms.uWet = this.wetUniform;
      shader.vertexShader = 'varying vec3 vRdWp;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRdWp = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
      shader.fragmentShader = 'uniform float uWet;\nvarying vec3 vRdWp;\n' + shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        float puz = sin(vRdWp.x * 0.17) * cos(vRdWp.z * 0.19) + sin((vRdWp.x + vRdWp.z) * 0.08) * 0.5;
        float puddle = smoothstep(0.32, 0.72, puz) * uWet;
        roughnessFactor = mix(roughnessFactor, 0.04, puddle);
        `
      );
    };
    puddlePatch.cacheKey = 'roadPuddle';

    this.mainMat = attachMaterialWithCSM(this.csm, new THREE.MeshStandardMaterial({
      map: mainPBR.map,
      normalMap: mainPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: mainPBR.roughnessMap,
      roughness: 0.88,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }), puddlePatch);
    this.sideMat = attachMaterialWithCSM(this.csm, new THREE.MeshStandardMaterial({
      map: sidePBR.map,
      normalMap: sidePBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: sidePBR.roughnessMap,
      roughness: 0.90,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }), puddlePatch);
    this.interMat = attachMaterialWithCSM(this.csm, new THREE.MeshStandardMaterial({
      color: 0x2c3036,
      roughnessMap: createAsphaltRoughnessTexture(),
      roughness: 0.88,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }), puddlePatch);
    this.materials.push(this.mainMat, this.sideMat, this.interMat);

    // Road ribbons
    for (const poly of this.polylines) {
      const yOff = poly.isTown ? (poly.axis === 'x' ? 0.11 : 0.095) : 0.12;
      const geo = this._buildRibbonGeometry(poly.pts, poly.width, yOff, poly.isTown ? 10 : 12);
      const mesh = new THREE.Mesh(geo, poly.isMain ? this.mainMat : this.sideMat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // Town intersection asphalt pads + crosswalk stripes
    const stripeMat = attachMaterialWithCSM(this.csm, new THREE.MeshStandardMaterial({ color: 0xe6e9ed, roughness: 0.72 }));
    this.materials.push(stripeMat);
    const stripeGeo = new THREE.PlaneGeometry(0.45, 2.2);
    stripeGeo.rotateX(-Math.PI / 2);

    for (const rx of TOWN_ROADS) {
      const wx = rx === 0 ? 12.2 : 9.8;
      for (const rz of TOWN_ROADS) {
        const wz = rz === 0 ? 12.2 : 9.8;
        const padGeo = new THREE.PlaneGeometry(wx + 0.4, wz + 0.4);
        padGeo.rotateX(-Math.PI / 2);
        const pad = new THREE.Mesh(padGeo, this.interMat);
        pad.position.set(rx, TOWN_HEIGHT + 0.125, rz);
        pad.receiveShadow = true;
        this.group.add(pad);

        // Crosswalks on inner edges
        const edges = [
          { x: rx, z: rz + wz * 0.5 + 1.3, rot: 0, span: wx - 1.4, ok: rz < TOWN_MAX },
          { x: rx, z: rz - wz * 0.5 - 1.3, rot: 0, span: wx - 1.4, ok: rz > TOWN_MIN },
          { x: rx + wx * 0.5 + 1.3, z: rz, rot: Math.PI / 2, span: wz - 1.4, ok: rx < TOWN_MAX },
          { x: rx - wx * 0.5 - 1.3, z: rz, rot: Math.PI / 2, span: wz - 1.4, ok: rx > TOWN_MIN },
        ];
        for (const e of edges) {
          if (!e.ok) continue;
          const count = Math.floor(e.span / 1.25);
          for (let i = 0; i < count; i++) {
            const offset = (i - (count - 1) * 0.5) * 1.25;
            const stripe = new THREE.Mesh(stripeGeo, stripeMat);
            stripe.position.set(
              e.x + (e.rot === 0 ? offset : 0),
              TOWN_HEIGHT + 0.135,
              e.z + (e.rot === 0 ? 0 : offset)
            );
            stripe.rotation.y = e.rot;
            stripe.receiveShadow = true;
            this.group.add(stripe);
          }
        }
      }
    }
  }

  _buildRibbonGeometry(pts, width, yOffset, uvMeters) {
    const positions = [];
    const uvs = [];
    const indices = [];
    const hw = width * 0.5;
    let totalLen = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      if (i > 0) totalLen += Math.hypot(p.x - prev.x, p.z - prev.z);

      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      const nx = -tz;
      const nz = tx;

      const lx = p.x + nx * hw;
      const lz = p.z + nz * hw;
      const rx = p.x - nx * hw;
      const rz = p.z - nz * hw;

      positions.push(lx, p.y + yOffset, lz);
      positions.push(rx, p.y + yOffset, rz);

      const v = totalLen / uvMeters;
      uvs.push(0, v);
      uvs.push(1, v);

      if (i < pts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /** Adjust road glossiness, puddle sheen & darkness for rain wet-road look. */
  setWetness(wetAmount) {
    this.wetUniform.value = wetAmount;
    const roughMain = 0.88 - wetAmount * 0.64;
    const roughSide = 0.90 - wetAmount * 0.62;
    const metal = 0.05 + wetAmount * 0.42;
    const tint = 1.0 - wetAmount * 0.28;
    this.mainMat.roughness = roughMain;
    this.mainMat.metalness = metal;
    this.mainMat.color.setRGB(tint, tint, tint);
    this.sideMat.roughness = roughSide;
    this.sideMat.metalness = metal;
    this.sideMat.color.setRGB(tint, tint, tint);
    this.interMat.roughness = roughMain;
    this.interMat.metalness = metal;
  }

  /** Returns representative scenic spots for checkpoints along the roads. */
  getRoadPointsForCheckpoints() {
    const spots = [
      // First checkpoint directly ahead on spawn boulevard!
      { x: 0, y: TOWN_HEIGHT, z: 48, label: 'Town Boulevard' },
      { x: 60, y: TOWN_HEIGHT, z: 60, label: 'Market Square' },
    ];
    for (const poly of this.polylines) {
      if (poly.isTown) continue;
      const n = poly.pts.length;
      const pickFracs = [0.28, 0.56, 0.82];
      for (const f of pickFracs) {
        const p = poly.pts[Math.min(n - 1, Math.floor(f * (n - 1)))];
        spots.push({ x: p.x, y: p.y, z: p.z, label: poly.name || 'Highway' });
      }
    }
    return spots;
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    this.materials.forEach((m) => m.dispose());
  }
}
