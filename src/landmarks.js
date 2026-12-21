// Town landmarks (Clock Tower, Church, Gas Station) and street details (traffic lights,
// bus stops, benches, bins, power poles with lines, emissive billboards).

import * as THREE from 'three';
import { TOWN_HEIGHT } from './settings.js';
import { getBillboardTexture } from './pbrTextures.js';
import { attachMaterialWithCSM } from './graphics.js';

export function addTownLandmarksAndDetails(group, physics, RAPIER, csm = null) {
  const mStd = (m) => attachMaterialWithCSM(csm, m);
  const concreteMat = mStd(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 }));
  const darkMetal = mStd(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.72 }));
  const woodMat = mStd(new THREE.MeshStandardMaterial({ color: 0x7c5338, roughness: 0.88 }));
  const redMat = mStd(new THREE.MeshStandardMaterial({ color: 0xc23a2c, roughness: 0.6 }));
  const creamMat = mStd(new THREE.MeshStandardMaterial({ color: 0xe7dfd1, roughness: 0.82 }));
  const glowSignMat = new THREE.MeshStandardMaterial({
    map: getBillboardTexture(), emissiveMap: getBillboardTexture(),
    emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.6, roughness: 0.3,
  });

  // 1. Observation Clock Tower on park corner (-30, 30)
  const tx = -42, tz = 42;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 34, 5.2), creamMat);
  tower.position.set(tx, TOWN_HEIGHT + 17, tz);
  tower.castShadow = true; tower.receiveShadow = true;
  group.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.0, 9.5, 4), darkMetal);
  spire.position.set(tx, TOWN_HEIGHT + 38.7, tz);
  spire.rotation.y = Math.PI / 4;
  group.add(spire);
  const clockFaceMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  for (let side = 0; side < 4; side++) {
    const face = new THREE.Mesh(new THREE.CircleGeometry(1.5, 16), clockFaceMat);
    const a = side * (Math.PI / 2);
    face.position.set(tx + Math.sin(a) * 2.66, TOWN_HEIGHT + 29, tz + Math.cos(a) * 2.66);
    face.rotation.y = a;
    group.add(face);
  }
  physics.createCollider(RAPIER.ColliderDesc.cuboid(2.6, 17, 2.6).setTranslation(tx, TOWN_HEIGHT + 17, tz));

  // 2. Town Church with steeple at (-22, 18) inside the plaza
  const chx = -22, chz = 18;
  const nave = new THREE.Mesh(new THREE.BoxGeometry(9, 7.5, 14), creamMat);
  nave.position.set(chx, TOWN_HEIGHT + 3.75, chz);
  nave.castShadow = true; nave.receiveShadow = true;
  group.add(nave);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 4.5, 4), redMat);
  roof.position.set(chx, TOWN_HEIGHT + 9.6, chz);
  roof.rotation.y = Math.PI / 4;
  group.add(roof);
  const steeple = new THREE.Mesh(new THREE.ConeGeometry(1.7, 9, 4), creamMat);
  steeple.position.set(chx, TOWN_HEIGHT + 15.8, chz - 4.2);
  steeple.rotation.y = Math.PI / 4;
  group.add(steeple);
  physics.createCollider(RAPIER.ColliderDesc.cuboid(4.5, 4, 7).setTranslation(chx, TOWN_HEIGHT + 4, chz));

  // 3. Gas Station with illuminated canopy at edge of town (-88, 12) -> near (-60, 0)
  const gx = -18, gz = -90;
  const gsCanopy = new THREE.Mesh(new THREE.BoxGeometry(16, 0.9, 10), redMat);
  gsCanopy.position.set(gx, TOWN_HEIGHT + 4.8, gz);
  gsCanopy.castShadow = true;
  group.add(gsCanopy);
  const gsGlow = new THREE.MeshBasicMaterial({ color: 0xfff7dc });
  const gsLightStrip = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.14, 8.6), gsGlow);
  gsLightStrip.position.set(gx, TOWN_HEIGHT + 4.32, gz);
  group.add(gsLightStrip);
  for (const px of [-6.2, 6.2]) {
    for (const pz of [-3.4, 3.4]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.8, 0.6), creamMat);
      col.position.set(gx + px, TOWN_HEIGHT + 2.4, gz + pz);
      group.add(col);
    }
  }
  const gsPoint = new THREE.PointLight(0xfff0c2, 0, 28, 1.5);
  gsPoint.position.set(gx, TOWN_HEIGHT + 4.0, gz);
  group.add(gsPoint);
  for (const px of [-2.5, 2.5]) {
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.6), darkMetal);
    pump.position.set(gx + px, TOWN_HEIGHT + 0.9, gz);
    group.add(pump);
    physics.createCollider(RAPIER.ColliderDesc.cuboid(0.45, 0.9, 0.3).setTranslation(gx + px, TOWN_HEIGHT + 0.9, gz));
  }

  // 4. Working Traffic Lights at main intersections
  const tlBulbs = [];
  for (const [ix, iz] of [[0, 0], [0, 60], [0, -60]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 6.5, 6), darkMetal);
    pole.position.set(ix + 7.2, TOWN_HEIGHT + 3.25, iz + 7.2);
    group.add(pole);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.42), darkMetal);
    box.position.set(ix + 7.2, TOWN_HEIGHT + 5.7, iz + 7.2);
    group.add(box);
    const rM = new THREE.MeshBasicMaterial({ color: 0x330808 });
    const yM = new THREE.MeshBasicMaterial({ color: 0x332808 });
    const gM = new THREE.MeshBasicMaterial({ color: 0x083316 });
    const mk = (dy, m) => {
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), m);
      b.position.set(ix + 7.2, TOWN_HEIGHT + 5.7 + dy, iz + 7.2 - 0.22);
      b.rotation.y = Math.PI;
      group.add(b);
    };
    mk(0.42, rM); mk(0, yM); mk(-0.42, gM);
    tlBulbs.push({ rM, yM, gM, phase: Math.abs(iz) * 0.05 });
  }

  // 5. Emissive Billboards facing boulevard (kept clear of shop doors)
  for (const [bx, bz, ry] of [[14, 48, -Math.PI / 5], [-14, 108, Math.PI / 5], [78, 12, -Math.PI / 2]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 8.5, 8), darkMetal);
    leg.position.set(bx, TOWN_HEIGHT + 4.25, bz);
    group.add(leg);
    const board = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.2, 0.45), darkMetal);
    board.position.set(bx, TOWN_HEIGHT + 10.6, bz);
    board.rotation.y = ry;
    group.add(board);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 4.6), glowSignMat);
    face.position.set(0, 0, 0.24);
    board.add(face);
  }

  // 6. Bus stops, benches & trash bins along central boulevard
  for (const bz of [-36, 36]) {
    const shelter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.5, 4.6), new THREE.MeshPhysicalMaterial({
      color: 0x1e293b, transparent: true, opacity: 0.48, roughness: 0.15,
    }));
    shelter.position.set(-9.2, TOWN_HEIGHT + 1.3, bz);
    group.add(shelter);
    const roofS = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 5.0), darkMetal);
    roofS.position.set(-9.2, TOWN_HEIGHT + 2.6, bz);
    group.add(roofS);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.48, 2.2), woodMat);
    bench.position.set(9.2, TOWN_HEIGHT + 0.35, bz);
    group.add(bench);
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.85, 8), concreteMat);
    bin.position.set(9.2, TOWN_HEIGHT + 0.55, bz + 1.9);
    group.add(bin);
  }

  // 7. Power poles with overhead catenary lines along side street x = 60
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.65 });
  const poleZs = [-96, -48, 0, 48, 96];
  for (let i = 0; i < poleZs.length; i++) {
    const pz = poleZs[i];
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 9.2, 6), woodMat);
    pole.position.set(66.5, TOWN_HEIGHT + 4.6, pz);
    group.add(pole);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.16), woodMat);
    cross.position.set(66.5, TOWN_HEIGHT + 8.6, pz);
    group.add(cross);
    if (i < poleZs.length - 1) {
      const nz = poleZs[i + 1];
      for (const ox of [-1.0, 1.0]) {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(66.5 + ox, TOWN_HEIGHT + 8.5, pz),
          new THREE.Vector3(66.5 + ox, TOWN_HEIGHT + 7.2, (pz + nz) * 0.5),
          new THREE.Vector3(66.5 + ox, TOWN_HEIGHT + 8.5, nz)
        );
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(10)), wireMat));
      }
    }
  }

  return {
    update(elapsed, nightFactor) {
      const lit = Math.max(0, Math.min(1, (nightFactor - 0.1) / 0.5));
      gsPoint.intensity = lit * 38;
      glowSignMat.emissiveIntensity = 0.4 + lit * 1.1;

      for (const tl of tlBulbs) {
        const t = (elapsed * 0.25 + tl.phase) % 3;
        tl.gM.color.setHex(t < 1.3 ? 0x22c55e : 0x083316);
        tl.yM.color.setHex(t >= 1.3 && t < 1.8 ? 0xfacc15 : 0x332808);
        tl.rM.color.setHex(t >= 1.8 ? 0xef4444 : 0x330808);
      }
    },
  };
}
