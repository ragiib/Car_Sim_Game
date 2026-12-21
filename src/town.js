// Static town builder (sidewalks, instanced buildings + colliders, street lamps, signs) and checkpoint beacons.

import * as THREE from 'three';
import { TOWN_HEIGHT } from './settings.js';
import { hash2D } from './terrain.js';
import { getLightPoolTexture } from './pbrTextures.js';
import { attachMaterialWithCSM } from './graphics.js';
import { addTownLandmarksAndDetails } from './landmarks.js';
import { SHOP_DEFS } from './data/shops.js';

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

export function createTown(assets, physics, RAPIER, csm = null) {
  const group = new THREE.Group();
  group.name = 'Town';

  const blockCenters = [-90, -30, 30, 90];
  const palette = [
    0xd6c7b2, 0xc2ccd6, 0xd8a890, 0x9ab0c4,
    0xcbd5c0, 0xb8b2c9, 0xe0d8c8, 0xa8b8b8,
  ];
  const dummy = new THREE.Object3D();

  const bldgMatsA = [], bldgColsA = [];
  const bldgMatsB = [], bldgColsB = [];
  const roofMats = [];
  const lampPoles = [], lampArms = [], lampBulbs = [];
  const signPosts = [], signBoards = [];
  const townLights = [];
  const blockData = [];

  const sidewalkGeo = new THREE.BoxGeometry(46, 0.22, 46);
  const swMatrices = [];

  for (let bi = 0; bi < blockCenters.length; bi++) {
    for (let bj = 0; bj < blockCenters.length; bj++) {
      const bx = blockCenters[bi];
      const bz = blockCenters[bj];

      dummy.position.set(bx, TOWN_HEIGHT + 0.04, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      swMatrices.push(dummy.matrix.clone());

      // Central town park plaza with fountain
      if (bx === -30 && bz === 30) {
        const parkPad = new THREE.Mesh(
          new THREE.BoxGeometry(40, 0.16, 40),
          attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x3f7d3a, roughness: 0.92 }))
        );
        parkPad.position.set(bx, TOWN_HEIGHT + 0.14, bz);
        parkPad.receiveShadow = true;
        group.add(parkPad);

        const fountain = new THREE.Mesh(
          new THREE.CylinderGeometry(4.2, 4.6, 0.9, 16),
          attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.75 }))
        );
        fountain.position.set(bx, TOWN_HEIGHT + 0.6, bz);
        fountain.castShadow = true;
        fountain.receiveShadow = true;
        group.add(fountain);
        physics.createCollider(
          RAPIER.ColliderDesc.cylinder(0.55, 4.5).setTranslation(bx, TOWN_HEIGHT + 0.6, bz)
        );
        continue;
      }

      // Skip building blocks reserved for walkable shops so there are zero overlaps
      const isShopBlock = SHOP_DEFS.some((sd) => sd.block[0] === bx && sd.block[1] === bz);
      if (isShopBlock) continue;

      const nearCenter = Math.abs(bx) <= 35 && Math.abs(bz) <= 35;
      const slots = nearCenter
        ? [
            { ox: -10, oz: -10, w: 15, d: 15 },
            { ox: 10, oz: -9, w: 14, d: 16 },
            { ox: 0, oz: 11, w: 28, d: 14 },
          ]
        : [
            { ox: -11, oz: 0, w: 15, d: 28 },
            { ox: 11, oz: -8, w: 15, d: 16 },
            { ox: 11, oz: 10, w: 14, d: 13 },
          ];

      for (let si = 0; si < slots.length; si++) {
        const s = slots[si];
        const r = hash2D(bi * 17 + si, bj * 31, 11);
        const h = nearCenter ? 14 + r * 26 : 8 + r * 14;
        const px = bx + s.ox;
        const pz = bz + s.oz;
        const w = s.w * (0.86 + hash2D(bi, bj + si, 23) * 0.14);
        const d = s.d * (0.86 + hash2D(bi + si, bj, 29) * 0.14);

        dummy.position.set(px, TOWN_HEIGHT + 0.15, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(w, h, d);
        dummy.updateMatrix();

        const col = new THREE.Color(palette[Math.floor(hash2D(bi * 5 + si, bj * 7, 37) * palette.length)]);
        if (r > 0.45) {
          bldgMatsA.push(dummy.matrix.clone());
          bldgColsA.push(col);
        } else {
          bldgMatsB.push(dummy.matrix.clone());
          bldgColsB.push(col);
        }

        dummy.position.set(px, TOWN_HEIGHT + 0.15 + h + 0.35, pz);
        dummy.scale.set(w + 0.45, 0.7, d + 0.45);
        dummy.updateMatrix();
        roofMats.push(dummy.matrix.clone());

        // Rooftop AC unit detail
        dummy.position.set(px + (r - 0.5) * w * 0.35, TOWN_HEIGHT + 0.85 + h + 0.6, pz);
        dummy.scale.set(2.4, 1.2, 2.0);
        dummy.updateMatrix();
        roofMats.push(dummy.matrix.clone());

        physics.createCollider(
          RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5)
            .setTranslation(px, TOWN_HEIGHT + 0.15 + h * 0.5, pz)
            .setFriction(0.6)
        );
        blockData.push({ x: px, z: pz, w, d });
      }
    }
  }

  // Street lamps lining main boulevard
  for (let z = -108; z <= 108; z += 27) {
    if (Math.abs(z) < 8 || Math.abs(Math.abs(z) - 60) < 8) continue;
    for (const side of [-1, 1]) {
      const lx = side * 7.6;
      const armDir = -side;
      dummy.position.set(lx, TOWN_HEIGHT, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPoles.push(dummy.matrix.clone());

      dummy.position.set(lx + armDir * 0.65, TOWN_HEIGHT + 6.1, z);
      dummy.updateMatrix();
      lampArms.push(dummy.matrix.clone());

      dummy.position.set(lx + armDir * 1.15, TOWN_HEIGHT + 5.95, z);
      dummy.updateMatrix();
      lampBulbs.push(dummy.matrix.clone());
    }
  }

  // Real warm intersection point lights + ground light pool decals for night ambiance
  const poolTex = getLightPoolTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const poolGeo = new THREE.PlaneGeometry(18, 18);
  poolGeo.rotateX(-Math.PI / 2);
  for (const [lx, lz] of [[0, 0], [0, 60], [0, -60], [60, 0], [0, -30], [0, 30]]) {
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(lx, TOWN_HEIGHT + 0.15, lz);
    group.add(pool);
  }
  for (const [lx, lz] of [[0, 0], [0, 60], [0, -60], [60, 0]]) {
    const pt = new THREE.PointLight(0xffcb78, 0, 52, 1.35);
    pt.position.set(lx, TOWN_HEIGHT + 7.2, lz);
    group.add(pt);
    townLights.push(pt);
  }
  const landmarks = addTownLandmarksAndDetails(group, physics, RAPIER, csm);

  // Exit signs
  const exitSigns = [
    { x: 7.5, z: 122, ry: 0 },
    { x: -7.5, z: -122, ry: Math.PI },
    { x: 122, z: -7.5, ry: Math.PI / 2 },
    { x: -122, z: 7.5, ry: -Math.PI / 2 },
  ];
  for (const es of exitSigns) {
    dummy.position.set(es.x, TOWN_HEIGHT, es.z);
    dummy.rotation.set(0, es.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    signPosts.push(dummy.matrix.clone());
    dummy.position.set(es.x, TOWN_HEIGHT + 2.6, es.z);
    dummy.updateMatrix();
    signBoards.push(dummy.matrix.clone());
  }

  const swIM = makeInstanced(sidewalkGeo, assets.sidewalkMat, swMatrices, null, false, true);
  if (swIM) { swIM.userData.sharedGeo = false; group.add(swIM); }
  const add = (m) => { if (m) group.add(m); };
  add(makeInstanced(assets.bldgGeo, assets.facadeMatA, bldgMatsA, bldgColsA));
  add(makeInstanced(assets.bldgGeo, assets.facadeMatB, bldgMatsB, bldgColsB));
  add(makeInstanced(assets.bldgGeo, assets.roofMat, roofMats));
  add(makeInstanced(assets.lampPoleGeo, assets.lampPoleMat, lampPoles, null, true, false));
  add(makeInstanced(assets.lampArmGeo, assets.lampPoleMat, lampArms, null, false, false));
  add(makeInstanced(assets.lampBulbGeo, assets.lampBulbMat, lampBulbs, null, false, false));
  add(makeInstanced(assets.signPostGeo, assets.signPostMat, signPosts, null, true, false));
  add(makeInstanced(assets.signBoardGeo, assets.signBoardMat, signBoards, null, false, false));

  return {
    group,
    blockData,
    setNightFactor(nf, elapsed = 0) {
      const lit = Math.max(0, Math.min(1, (nf - 0.15) / 0.55));
      assets.facadeMatA.emissiveIntensity = lit * 1.2;
      assets.facadeMatB.emissiveIntensity = lit * 1.1;
      assets.lampBulbMat.emissiveIntensity = lit * 2.8;
      poolMat.opacity = lit * 0.72;
      const intensity = lit * 56;
      for (let i = 0; i < townLights.length; i++) townLights[i].intensity = intensity;
      landmarks.update(elapsed, nf);
    },
  };
}

export function createCheckpointBeacon() {
  const group = new THREE.Group();
  const beamGeo = new THREE.CylinderGeometry(3.8, 3.8, 52, 24, 1, true);
  beamGeo.translate(0, 26, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xff8a2b,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  group.add(beam);

  const ringGeo = new THREE.TorusGeometry(4.4, 0.34, 12, 36);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: new THREE.Color(0xff6f1a),
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.4;
  group.add(ring);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.2, 10, 36), ringMat);
  halo.position.y = 4.6;
  group.add(halo);

  group.userData = { ring, halo, beam };
  return group;
}
