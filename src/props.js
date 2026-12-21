// Shared instanced prop assets and per-chunk foliage, rock, and fence scatter.

import * as THREE from 'three';
import { CHUNK_SIZE, WATER_LEVEL } from './settings.js';
import { getHeightAt, getNormalAt, hash2D } from './terrain.js';
import { createBuildingFacadeTextures, createSidewalkTexture } from './textures.js';
import { getFacadeNormalMap, getLeafCardTexture, getContactShadowTexture } from './pbrTextures.js';
import { attachMaterialWithCSM } from './graphics.js';

function makeRockGeometry() {
  const geo = new THREE.DodecahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 0.8 + 0.32 * Math.sin(vx * 3.1 + vz * 2.7) * Math.cos(vy * 2.4);
    pos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createSharedPropAssets(csm = null) {
  const facadeA = createBuildingFacadeTextures(1, 0.52);
  const facadeB = createBuildingFacadeTextures(7, 0.42);
  const facadeNorm = getFacadeNormalMap();
  const windTime = { value: 0 };
  const windPatch = (shader) => {
    shader.uniforms.uWindTime = windTime;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      float hW = clamp((transformed.y - 1.5) * 0.22, 0.0, 1.0);
      float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
      transformed.x += sin(uWindTime * 1.4 + ph) * 0.16 * hW;
      transformed.z += cos(uWindTime * 1.1 + ph * 1.2) * 0.12 * hW;
      `
    );
  };
  windPatch.cacheKey = 'treeWind';

  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgGeo.translate(0, 0.5, 0);

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 1, 6);
  trunkGeo.translate(0, 0.5, 0);

  const pineGeo1 = new THREE.ConeGeometry(2.1, 4.0, 7);
  pineGeo1.translate(0, 3.6, 0);
  const pineGeo2 = new THREE.ConeGeometry(1.65, 3.4, 7);
  pineGeo2.translate(0, 5.5, 0);
  const pineGeo3 = new THREE.ConeGeometry(1.1, 2.7, 7);
  pineGeo3.translate(0, 7.2, 0);

  const canopyGeo = new THREE.IcosahedronGeometry(2.0, 1);
  canopyGeo.translate(0, 4.3, 0);

  const bushGeo = new THREE.IcosahedronGeometry(0.95, 1);
  bushGeo.scale(1.25, 0.72, 1.25);
  bushGeo.translate(0, 0.45, 0);

  const rockGeo = makeRockGeometry();

  const fencePostGeo = new THREE.BoxGeometry(0.16, 1.15, 0.16);
  fencePostGeo.translate(0, 0.57, 0);
  const fenceRailGeo = new THREE.BoxGeometry(3.2, 0.14, 0.1);
  fenceRailGeo.translate(0, 0.88, 0);

  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6);
  lampPoleGeo.translate(0, 3.1, 0);
  const lampArmGeo = new THREE.BoxGeometry(1.4, 0.12, 0.12);
  const lampBulbGeo = new THREE.BoxGeometry(0.65, 0.16, 0.32);

  const signPostGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6);
  signPostGeo.translate(0, 1.4, 0);
  const signBoardGeo = new THREE.BoxGeometry(0.75, 0.75, 0.08);
  signBoardGeo.rotateZ(Math.PI / 4);

  const treeShadowGeo = new THREE.PlaneGeometry(5.6, 5.6);
  treeShadowGeo.rotateX(-Math.PI / 2);
  return {
    windTime, treeShadowGeo,
    bldgGeo, trunkGeo, pineGeo1, pineGeo2, pineGeo3, canopyGeo, bushGeo, rockGeo,
    fencePostGeo, fenceRailGeo, lampPoleGeo, lampArmGeo, lampBulbGeo, signPostGeo, signBoardGeo,
    facadeMatA: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      map: facadeA.map, emissiveMap: facadeA.emissiveMap, normalMap: facadeNorm,
      normalScale: new THREE.Vector2(0.8, 0.8),
      emissive: new THREE.Color(0xffdfa8), emissiveIntensity: 0.0,
      roughness: 0.68, metalness: 0.16,
    })),
    facadeMatB: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      map: facadeB.map, emissiveMap: facadeB.emissiveMap, normalMap: facadeNorm,
      normalScale: new THREE.Vector2(0.8, 0.8),
      emissive: new THREE.Color(0xffe7b8), emissiveIntensity: 0.0,
      roughness: 0.62, metalness: 0.22,
    })),
    roofMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x3f4752, roughness: 0.9 })),
    trunkMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 })),
    pineMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      color: 0xffffff, map: getLeafCardTexture('pine'), alphaTest: 0.16,
      roughness: 0.86, side: THREE.DoubleSide,
    }), windPatch),
    canopyMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      color: 0xffffff, map: getLeafCardTexture('leaf'), alphaTest: 0.16,
      roughness: 0.84, side: THREE.DoubleSide,
    }), windPatch),
    bushMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      color: 0x3f7836, roughness: 0.9,
    })),
    rockMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x7c7f82, roughness: 0.94, flatShading: true })),
    fenceMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x8a6443, roughness: 0.92 })),
    lampPoleMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 })),
    lampBulbMat: new THREE.MeshStandardMaterial({
      color: 0xfef3c7, emissive: new THREE.Color(0xffcf70), emissiveIntensity: 0.0, roughness: 0.2,
    }),
    signPostMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.7 })),
    signBoardMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 })),
    sidewalkMat: attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({
      map: createSidewalkTexture(), roughness: 0.9, metalness: 0.04,
    })),
    treeShadowMat: new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(), transparent: true, opacity: 0.42, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }),
  };
}

function makeInstanced(geo, mat, matrices, colors = null, castShadow = true, receiveShadow = true) {
  if (matrices.length === 0) return null;
  const im = new THREE.InstancedMesh(geo, mat, matrices.length);
  im.userData.sharedGeo = true;
  im.castShadow = castShadow;
  im.receiveShadow = receiveShadow;
  for (let i = 0; i < matrices.length; i++) {
    im.setMatrixAt(i, matrices[i]);
    if (colors) im.setColorAt(i, colors[i]);
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return im;
}

/** Scatter instanced trees, bushes, rocks, and roadside fences for one terrain chunk. */
export function buildChunkProps(cx, cz, roads, assets, density = 0.85) {
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  const dummy = new THREE.Object3D();

  const pineTrunks = [], pine1 = [], pine2 = [], pine3 = [], pineCols = [];
  const leafTrunks = [], leafCaps = [], leafCols = [];
  const treeShadows = [];
  const bushes = [], bushCols = [];
  const rocks = [];
  const fencePosts = [], fenceRails = [];
  const colliders = [];

  const treeAttempts = Math.round(38 * density);
  for (let i = 0; i < treeAttempts; i++) {
    const wx = startX + hash2D(cx * 97 + i, cz * 53, 1) * CHUNK_SIZE;
    const wz = startZ + hash2D(cx * 97 + i, cz * 53, 2) * CHUNK_SIZE;
    if (Math.max(Math.abs(wx), Math.abs(wz)) < 142) continue;

    const y = getHeightAt(wx, wz);
    if (y < WATER_LEVEL + 1.8 || y > 62) continue;
    if (getNormalAt(wx, wz, 1.2).y < 0.82) continue;

    const rInfo = roads.getRoadInfo(wx, wz);
    if (rInfo && rInfo.dist < rInfo.halfWidth + 5.6) continue;

    const scale = 0.82 + hash2D(cx + i, cz, 3) * 0.65;
    const rotY = hash2D(cx + i, cz, 4) * Math.PI * 2;
    const isPine = y > 24 || hash2D(cx, cz + i, 5) > 0.42;

    dummy.position.set(wx, y - 0.15, wz);
    dummy.rotation.set(0, rotY, 0);
    if (isPine) {
      dummy.scale.set(scale, 3.2 * scale, scale);
      dummy.updateMatrix();
      pineTrunks.push(dummy.matrix.clone());
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      pine1.push(dummy.matrix.clone());
      pine2.push(dummy.matrix.clone());
      pine3.push(dummy.matrix.clone());
      const tint = 0.8 + hash2D(cx + i, cz + i, 6) * 0.35;
      pineCols.push(new THREE.Color(tint * 0.88, tint, tint * 0.9));
    } else {
      dummy.scale.set(scale * 1.2, 3.6 * scale, scale * 1.2);
      dummy.updateMatrix();
      leafTrunks.push(dummy.matrix.clone());
      dummy.scale.set(scale * 1.05, scale * 0.95, scale * 1.05);
      dummy.updateMatrix();
      leafCaps.push(dummy.matrix.clone());
      const warm = hash2D(cx + i, cz + i, 7);
      leafCols.push(new THREE.Color(0.75 + warm * 0.35, 0.85 + (1 - warm) * 0.25, 0.72));
    }
    colliders.push({ type: 'cyl', x: wx, y: y + 1.5, z: wz, hh: 1.8, r: 0.34 * scale });
    dummy.position.set(wx, y + 0.08, wz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(scale, 1, scale);
    dummy.updateMatrix();
    treeShadows.push(dummy.matrix.clone());
  }

  const bushAttempts = Math.round(24 * density);
  for (let i = 0; i < bushAttempts; i++) {
    const wx = startX + hash2D(cx * 31 + i, cz * 67, 13) * CHUNK_SIZE;
    const wz = startZ + hash2D(cx * 31 + i, cz * 67, 14) * CHUNK_SIZE;
    if (Math.max(Math.abs(wx), Math.abs(wz)) < 140) continue;
    const y = getHeightAt(wx, wz);
    if (y < WATER_LEVEL + 1.4 || y > 48) continue;
    const rInfo = roads.getRoadInfo(wx, wz);
    if (rInfo && rInfo.dist < rInfo.halfWidth + 3.2) continue;

    const sc = 0.7 + hash2D(cx + i, cz, 15) * 0.9;
    dummy.position.set(wx, y - 0.1, wz);
    dummy.rotation.set(0, hash2D(cx, cz + i, 16) * Math.PI, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    bushes.push(dummy.matrix.clone());
    bushCols.push(new THREE.Color(0.8 + hash2D(i, cx, 17) * 0.3, 0.95, 0.78));
  }

  for (let i = 0; i < 14; i++) {
    const wx = startX + hash2D(cx * 41 + i, cz * 73, 21) * CHUNK_SIZE;
    const wz = startZ + hash2D(cx * 41 + i, cz * 73, 22) * CHUNK_SIZE;
    if (Math.max(Math.abs(wx), Math.abs(wz)) < 146) continue;
    const y = getHeightAt(wx, wz);
    if (y < WATER_LEVEL - 0.2) continue;
    const rInfo = roads.getRoadInfo(wx, wz);
    if (rInfo && rInfo.dist < rInfo.halfWidth + 4.4) continue;

    const sc = 0.7 + hash2D(cx + i, cz, 23) * 2.1;
    dummy.position.set(wx, y + sc * 0.2, wz);
    dummy.rotation.set(hash2D(i, cz, 24) * 0.6, hash2D(cx, i, 25) * 6.2, 0);
    dummy.scale.set(sc, sc * 0.85, sc);
    dummy.updateMatrix();
    rocks.push(dummy.matrix.clone());
    if (sc > 1.35) colliders.push({ type: 'ball', x: wx, y: y + sc * 0.28, z: wz, r: sc * 0.68 });
  }

  for (const poly of roads.polylines) {
    if (poly.isTown) continue;
    const hw = poly.width * 0.5;
    for (let i = 2; i < poly.pts.length - 2; i += 3) {
      const p = poly.pts[i];
      if (p.x < startX || p.x >= startX + CHUNK_SIZE || p.z < startZ || p.z >= startZ + CHUNK_SIZE) continue;
      if (hash2D(Math.floor(p.x), Math.floor(p.z), 41) > 0.55) continue;
      const prev = poly.pts[i - 1];
      const next = poly.pts[i + 1];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;
      const angle = Math.atan2(tx, tz);
      for (const side of [-1, 1]) {
        const fx = p.x + nx * side * (hw + 2.1);
        const fz = p.z + nz * side * (hw + 2.1);
        dummy.position.set(fx, getHeightAt(fx, fz) - 0.1, fz);
        dummy.rotation.set(0, angle + Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fencePosts.push(dummy.matrix.clone());
        fenceRails.push(dummy.matrix.clone());
      }
    }
  }

  const group = new THREE.Group();
  const add = (m) => { if (m) group.add(m); };
  add(makeInstanced(assets.trunkGeo, assets.trunkMat, [...pineTrunks, ...leafTrunks], null, true, false));
  add(makeInstanced(assets.pineGeo1, assets.pineMat, pine1, pineCols));
  add(makeInstanced(assets.pineGeo2, assets.pineMat, pine2, pineCols));
  add(makeInstanced(assets.pineGeo3, assets.pineMat, pine3, pineCols));
  add(makeInstanced(assets.canopyGeo, assets.canopyMat, leafCaps, leafCols));
  add(makeInstanced(assets.bushGeo, assets.bushMat, bushes, bushCols, false, true));
  add(makeInstanced(assets.rockGeo, assets.rockMat, rocks));
  add(makeInstanced(assets.fencePostGeo, assets.fenceMat, fencePosts, null, true, false));
  add(makeInstanced(assets.fenceRailGeo, assets.fenceMat, fenceRails, null, true, false));
  add(makeInstanced(assets.treeShadowGeo, assets.treeShadowMat, treeShadows, null, false, false));

  return { group: group.children.length > 0 ? group : null, colliders };
}
