// Chunk-streaming open world: LOD terrain with edge skirts, detail normal + anti-tiling shader,
// near-car Rapier colliders, planar-reflection lake water, wind grass, town, and chunk props.

import * as THREE from 'three';
import { CHUNK_SIZE } from './settings.js';
import { getHeightAt, getNormalAt, computeTerrainColor } from './terrain.js';
import { createTerrainDetailTexture } from './textures.js';
import { getTerrainDetailNormal } from './pbrTextures.js';
import { attachMaterialWithCSM } from './graphics.js';
import { createSharedPropAssets, buildChunkProps } from './props.js';
import { createTown } from './town.js';
import { WaterSystem } from './water.js';
import { GrassField } from './foliage.js';

export class WorldManager {
  constructor(scene, physicsWorld, RAPIER, roadNetwork, preset, csm = null) {
    this.scene = scene;
    this.physics = physicsWorld;
    this.RAPIER = RAPIER;
    this.roads = roadNetwork;
    this.preset = preset;
    this.csm = csm;

    this.chunks = new Map();
    this.lastCarChunkX = 99999;
    this.lastCarChunkZ = 99999;

    this.terrainGroup = new THREE.Group();
    this.terrainGroup.name = 'TerrainChunks';
    this.scene.add(this.terrainGroup);

    // Terrain material with detail normal map & distance anti-tiling blending
    const detailTex = createTerrainDetailTexture();
    const detailNorm = getTerrainDetailNormal();
    const terrainPatch = (shader) => {
      shader.vertexShader = 'varying vec3 vTrWp;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvTrWp = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
      shader.fragmentShader = 'varying vec3 vTrWp;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        float distCam = length(cameraPosition - vTrWp);
        float macroVar = sin(vTrWp.x * 0.017) * cos(vTrWp.z * 0.019) * 0.06;
        float antiTile = smoothstep(80.0, 320.0, distCam);
        diffuseColor.rgb *= (1.0 + macroVar * (0.4 + antiTile * 0.6));
        `
      );
    };
    terrainPatch.cacheKey = 'terrainAntiTile';

    this.terrainMat = attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detailTex,
      normalMap: detailNorm,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.94,
      metalness: 0.02,
    }), terrainPatch);

    this.propAssets = createSharedPropAssets(csm);
    this.town = createTown(this.propAssets, this.physics, this.RAPIER, csm);
    this.scene.add(this.town.group);

    this.water = new WaterSystem(scene);
    this.grass = new GrassField(scene, roadNetwork, Math.max(100, preset.grassCount || 2800), csm);

    this.updateChunks(0, 0, true);
  }

  _key(cx, cz) { return `${cx},${cz}`; }

  /** Build exact physics surface geometry PLUS downward skirts for crack-free LOD seams. */
  _buildTerrainGeometry(cx, cz, segs) {
    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const step = CHUNK_SIZE / segs;
    const grid = segs + 1;

    const vertCount = grid * grid;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const col = new THREE.Color();

    let vi = 0, ui = 0;
    for (let iz = 0; iz <= segs; iz++) {
      const wz = startZ + iz * step;
      for (let ix = 0; ix <= segs; ix++) {
        const wx = startX + ix * step;
        const wy = getHeightAt(wx, wz);
        const n = getNormalAt(wx, wz, Math.max(0.8, step * 0.25));
        positions[vi] = wx;
        positions[vi + 1] = wy;
        positions[vi + 2] = wz;

        computeTerrainColor(wx, wz, wy, n.y, col);
        colors[vi] = col.r; colors[vi + 1] = col.g; colors[vi + 2] = col.b;
        vi += 3;
        uvs[ui] = ix / segs; uvs[ui + 1] = iz / segs; ui += 2;
      }
    }

    const indices = new Uint32Array(segs * segs * 6);
    let ii = 0;
    for (let iz = 0; iz < segs; iz++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iz * grid + ix, b = a + 1, c = a + grid, d = c + 1;
        indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
        indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
      }
    }

    // Visual mesh adds a 3.5m downward skirt along all 4 borders (physics uses pure un-skirted arrays!)
    const skirtPos = new Float32Array((vertCount + grid * 4) * 3);
    const skirtCol = new Float32Array((vertCount + grid * 4) * 3);
    const skirtUv = new Float32Array((vertCount + grid * 4) * 2);
    skirtPos.set(positions); skirtCol.set(colors); skirtUv.set(uvs);
    const skirtIdx = new Uint32Array(indices.length + segs * 4 * 6);
    skirtIdx.set(indices);

    let sv = vertCount;
    let si = indices.length;
    const addEdgeSkirt = (getIdx) => {
      const startSv = sv;
      for (let k = 0; k <= segs; k++) {
        const src = getIdx(k);
        skirtPos[sv * 3] = positions[src * 3];
        skirtPos[sv * 3 + 1] = positions[src * 3 + 1] - 3.5;
        skirtPos[sv * 3 + 2] = positions[src * 3 + 2];
        skirtCol[sv * 3] = colors[src * 3] * 0.72;
        skirtCol[sv * 3 + 1] = colors[src * 3 + 1] * 0.72;
        skirtCol[sv * 3 + 2] = colors[src * 3 + 2] * 0.72;
        skirtUv[sv * 2] = uvs[src * 2]; skirtUv[sv * 2 + 1] = uvs[src * 2 + 1];
        if (k < segs) {
          const t0 = src, t1 = getIdx(k + 1), b0 = startSv + k, b1 = startSv + k + 1;
          skirtIdx[si++] = t0; skirtIdx[si++] = t1; skirtIdx[si++] = b0;
          skirtIdx[si++] = t1; skirtIdx[si++] = b1; skirtIdx[si++] = b0;
        }
        sv++;
      }
    };
    addEdgeSkirt((k) => k);
    addEdgeSkirt((k) => segs * grid + (segs - k));
    addEdgeSkirt((k) => (segs - k) * grid);
    addEdgeSkirt((k) => k * grid + segs);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(skirtPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(skirtCol, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(skirtUv, 2));
    geo.setIndex(new THREE.BufferAttribute(skirtIdx, 1));
    geo.computeVertexNormals();
    return { geo, physPositions: positions, physIndices: indices };
  }

  _addTerrainCollider(chunk, physPositions, physIndices) {
    if (chunk.colliders.length > 0) return;
    const desc = this.RAPIER.ColliderDesc.trimesh(physPositions, physIndices)
      .setFriction(0.85).setRestitution(0.05);
    chunk.colliders.push(this.physics.createCollider(desc));
    for (const pc of chunk.propColliders) {
      const pDesc = pc.type === 'ball'
        ? this.RAPIER.ColliderDesc.ball(pc.r).setTranslation(pc.x, pc.y, pc.z)
        : this.RAPIER.ColliderDesc.cylinder(pc.hh, pc.r).setTranslation(pc.x, pc.y, pc.z);
      chunk.colliders.push(this.physics.createCollider(pDesc));
    }
  }

  _removeChunkColliders(chunk) {
    for (const col of chunk.colliders) this.physics.removeCollider(col, false);
    chunk.colliders.length = 0;
  }

  _disposeChunk(chunk) {
    this._removeChunkColliders(chunk);
    if (chunk.mesh) { this.terrainGroup.remove(chunk.mesh); chunk.mesh.geometry.dispose(); }
    if (chunk.propsGroup) {
      this.terrainGroup.remove(chunk.propsGroup);
      chunk.propsGroup.traverse((o) => {
        if (o.isInstancedMesh && o.geometry && !o.userData.sharedGeo) o.geometry.dispose();
      });
    }
  }

  updateChunks(carX, carZ, force = false) {
    const cx = Math.floor(carX / CHUNK_SIZE);
    const cz = Math.floor(carZ / CHUNK_SIZE);
    if (!force && cx === this.lastCarChunkX && cz === this.lastCarChunkZ) return;
    this.lastCarChunkX = cx; this.lastCarChunkZ = cz;

    const r = this.preset.chunkRadius;
    const pr = this.preset.physicsRadius;
    const needed = new Set();

    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx, z = cz + dz, key = this._key(x, z);
        needed.add(key);
        const cheb = Math.max(Math.abs(dx), Math.abs(dz));
        const targetSegs = cheb <= 1 ? this.preset.nearLodSegs : this.preset.farLodSegs;
        const wantPhysics = cheb <= pr;

        let chunk = this.chunks.get(key);
        if (!chunk) {
          const { geo, physPositions, physIndices } = this._buildTerrainGeometry(x, z, targetSegs);
          const mesh = new THREE.Mesh(geo, this.terrainMat);
          mesh.receiveShadow = true;
          this.terrainGroup.add(mesh);
          const props = buildChunkProps(x, z, this.roads, this.propAssets, this.preset.treeDensity);
          if (props.group) this.terrainGroup.add(props.group);
          chunk = { cx: x, cz: z, lodSegs: targetSegs, mesh, propsGroup: props.group, propColliders: props.colliders, colliders: [], physPositions, physIndices };
          if (wantPhysics) this._addTerrainCollider(chunk, physPositions, physIndices);
          this.chunks.set(key, chunk);
        } else {
          if (chunk.lodSegs !== targetSegs) {
            this._removeChunkColliders(chunk);
            const { geo, physPositions, physIndices } = this._buildTerrainGeometry(x, z, targetSegs);
            chunk.mesh.geometry.dispose();
            chunk.mesh.geometry = geo;
            chunk.lodSegs = targetSegs;
            chunk.physPositions = physPositions;
            chunk.physIndices = physIndices;
            if (wantPhysics) this._addTerrainCollider(chunk, physPositions, physIndices);
          } else if (wantPhysics && chunk.colliders.length === 0) {
            this._addTerrainCollider(chunk, chunk.physPositions, chunk.physIndices);
          } else if (!wantPhysics && chunk.colliders.length > 0) {
            this._removeChunkColliders(chunk);
          }
        }
      }
    }

    for (const [key, chunk] of this.chunks.entries()) {
      if (!needed.has(key)) { this._disposeChunk(chunk); this.chunks.delete(key); }
    }
  }

  setPreset(preset) {
    this.preset = preset;
    this.grass.setCount(preset.grassCount || 0);
    this.updateChunks(this.lastCarChunkX * CHUNK_SIZE, this.lastCarChunkZ * CHUNK_SIZE, true);
  }

  update(elapsed, skyState, carPos, wetness, flags) {
    this.propAssets.windTime.value = elapsed;
    this.water.update(elapsed, skyState, carPos, carPos);
    this.grass.update(elapsed, carPos, Boolean(flags.grass));
    this.town.setNightFactor(skyState.nightFactor, elapsed);
    this.terrainMat.roughness = 0.94 - wetness * 0.25;
  }

  dispose() {
    for (const chunk of this.chunks.values()) this._disposeChunk(chunk);
    this.chunks.clear();
    this.terrainMat.map?.dispose();
    this.terrainMat.dispose();
    this.water.dispose();
    this.grass.dispose();
  }
}
