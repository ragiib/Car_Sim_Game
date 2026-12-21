// Detailed GT coupe model: RoundedBoxGeometry panels, hood scoop, diffuser, door details,
// 6 paint finishes (incl. matte), tire/flake normal maps, brake discs/calipers, wipers,
// working cockpit gauge canvas, and live rear-view mirror RenderTarget.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createGlowTexture } from './textures.js';
import { getPaintFlakeNormal, getTireNormalMap, getLicensePlateTexture } from './pbrTextures.js';
import { safeRun, attachMaterialWithCSM } from './graphics.js';

export const PAINT_FINISHES = [
  { name: 'Rosso Corsa', color: 0xd92626, metalness: 0.65, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.08 },
  { name: 'Midnight Sapphire', color: 0x163d8a, metalness: 0.78, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.08 },
  { name: 'Emerald Metallic', color: 0x0f6b4b, metalness: 0.72, roughness: 0.24, clearcoat: 0.95, clearcoatRoughness: 0.1 },
  { name: 'Sunset Copper', color: 0xd96822, metalness: 0.76, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.08 },
  { name: 'Pearl White', color: 0xeff2f6, metalness: 0.28, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.06 },
  { name: 'Stealth Matte', color: 0x262b33, metalness: 0.15, roughness: 0.72, clearcoat: 0.08, clearcoatRoughness: 0.65 },
];

function createDashGaugeCanvas() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return {
    tex,
    update(speedKmh, rpmNorm, gear, isReverse) {
      ctx.fillStyle = '#07111e';
      ctx.fillRect(0, 0, 256, 96);
      // RPM bar
      const w = Math.max(0, Math.min(1, rpmNorm)) * 224;
      const g = ctx.createLinearGradient(16, 0, 240, 0);
      g.addColorStop(0, '#38bdf8'); g.addColorStop(0.68, '#facc15'); g.addColorStop(1, '#f43f5e');
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(16, 12, 224, 14);
      ctx.fillStyle = g;
      ctx.fillRect(16, 12, w, 14);
      // Speed & gear text
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 42px Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${String(Math.round(speedKmh)).padStart(3, ' ')}`, 18, 72);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('KM/H', 102, 70);
      ctx.fillStyle = '#ff7a2f';
      ctx.font = 'bold 40px Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(isReverse ? 'R' : String(gear), 238, 72);
      tex.needsUpdate = true;
    },
  };
}

export function buildCarModel(scene, wheelLayout, wheelRadius, initialPaint = 0, csm = null) {
  const mStd = (m) => attachMaterialWithCSM(csm, m);
  const mesh = new THREE.Group();
  mesh.name = 'PlayerCar';
  const bodyGroup = new THREE.Group();
  mesh.add(bodyGroup);

  const p0 = PAINT_FINISHES[initialPaint] || PAINT_FINISHES[0];
  const paintMat = mStd(new THREE.MeshPhysicalMaterial({
    color: p0.color,
    metalness: p0.metalness,
    roughness: p0.roughness,
    clearcoat: p0.clearcoat,
    clearcoatRoughness: p0.clearcoatRoughness,
    normalMap: getPaintFlakeNormal(),
    normalScale: new THREE.Vector2(0.06, 0.06),
    envMapIntensity: 1.35,
  }));
  const trimMat = mStd(new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.45, metalness: 0.42 }));
  const carbonMat = mStd(new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.35, metalness: 0.55 }));
  const stripeMat = mStd(new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.25, clearcoat: 0.9 }));
  const glassMat = mStd(new THREE.MeshPhysicalMaterial({
    color: 0x0f1a28, roughness: 0.05, metalness: 0.15,
    transparent: true, opacity: 0.72, clearcoat: 1.0, envMapIntensity: 1.6,
  }));
  const interiorMat = mStd(new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.88 }));
  const seatMat = mStd(new THREE.MeshStandardMaterial({ color: 0x2a1e1d, roughness: 0.82 }));

  // Main beveled body shell + lower rocker flares
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.48, 4.38, 4, 0.10), paintMat);
  body.position.set(0, 0.10, 0);
  body.castShadow = true; body.receiveShadow = true;
  bodyGroup.add(body);

  // Hood bulge + scoop intake + center stripe
  const hood = new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.12, 1.56, 3, 0.05), paintMat);
  hood.position.set(0, 0.36, 1.24);
  hood.rotation.x = 0.08;
  hood.castShadow = true;
  bodyGroup.add(hood);

  const scoop = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.09, 0.58, 2, 0.03), carbonMat);
  scoop.position.set(0, 0.42, 1.18);
  scoop.rotation.x = 0.06;
  bodyGroup.add(scoop);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.015, 4.26), stripeMat);
  stripe.position.set(0, 0.355, 0.02);
  bodyGroup.add(stripe);

  // Front splitter, grille, rear diffuser & wing spoiler
  const splitter = new THREE.Mesh(new RoundedBoxGeometry(2.00, 0.07, 0.48, 2, 0.02), carbonMat);
  splitter.position.set(0, -0.13, 2.08);
  bodyGroup.add(splitter);
  const grille = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.22, 0.08, 2, 0.02), trimMat);
  grille.position.set(0, 0.02, 2.18);
  bodyGroup.add(grille);

  const diffuser = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.18, 0.18, 2, 0.02), carbonMat);
  diffuser.position.set(0, -0.06, -2.14);
  bodyGroup.add(diffuser);
  for (let fx = -0.5; fx <= 0.5; fx += 0.25) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.22), trimMat);
    fin.position.set(fx, -0.07, -2.17);
    bodyGroup.add(fin);
  }

  // Side skirts, door seam lines, handles & aerodynamic mirrors
  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(new RoundedBoxGeometry(0.10, 0.11, 2.08, 2, 0.02), carbonMat);
    skirt.position.set(s * 0.97, -0.11, 0.02);
    bodyGroup.add(skirt);

    const doorSeamF = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.36, 0.02), trimMat);
    doorSeamF.position.set(s * 0.972, 0.12, 0.55);
    bodyGroup.add(doorSeamF);
    const doorSeamR = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.36, 0.02), trimMat);
    doorSeamR.position.set(s * 0.972, 0.12, -0.55);
    bodyGroup.add(doorSeamR);

    const handle = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.04, 0.18, 1, 0.01), trimMat);
    handle.position.set(s * 0.985, 0.25, -0.32);
    bodyGroup.add(handle);

    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.06), trimMat);
    mirrorArm.position.set(s * 0.94, 0.49, 0.58);
    bodyGroup.add(mirrorArm);
    const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.10, 0.13, 2, 0.03), paintMat);
    mirror.position.set(s * 1.04, 0.51, 0.56);
    bodyGroup.add(mirror);
  }

  // Wheel arch flares
  for (const w of wheelLayout) {
    const arch = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.26, 0.88, 2, 0.04), trimMat);
    arch.position.set(w.x * 0.99, 0.06, w.z);
    bodyGroup.add(arch);
  }

  // Cabin greenhouse, rounded roof, windshield & rear fastback glass
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.50, 1.92, 3, 0.09), glassMat);
  cabin.position.set(0, 0.58, -0.18);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  const roof = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.08, 1.54, 3, 0.03), paintMat);
  roof.position.set(0, 0.85, -0.22);
  roof.castShadow = true;
  bodyGroup.add(roof);

  const ws = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.05, 0.88), glassMat);
  ws.position.set(0, 0.59, 0.84);
  ws.rotation.x = 0.62;
  bodyGroup.add(ws);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.05, 0.95), glassMat);
  rearGlass.position.set(0, 0.59, -1.24);
  rearGlass.rotation.x = -0.58;
  bodyGroup.add(rearGlass);

  // Animated windshield wipers (active during rain)
  const wipers = [];
  for (const wx of [-0.30, 0.30]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.38, 1.15);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.025), trimMat);
    blade.position.set(-0.18, 0.14, -0.14);
    blade.rotation.x = 0.62;
    pivot.add(blade);
    bodyGroup.add(pivot);
    wipers.push(pivot);
  }

  // Rear wing spoiler
  const wing = new THREE.Mesh(new RoundedBoxGeometry(1.90, 0.05, 0.34, 2, 0.02), carbonMat);
  wing.position.set(0, 0.69, -2.0);
  wing.rotation.x = -0.11;
  wing.castShadow = true;
  bodyGroup.add(wing);
  for (const sx of [-0.62, 0.62]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.22), trimMat);
    strut.position.set(sx, 0.52, -1.96);
    bodyGroup.add(strut);
  }

  // License plate (front & rear)
  const plateMat = mStd(new THREE.MeshStandardMaterial({ map: getLicensePlateTexture(), roughness: 0.45 }));
  const plateRear = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.14), plateMat);
  plateRear.position.set(0, 0.02, -2.205);
  plateRear.rotation.y = Math.PI;
  bodyGroup.add(plateRear);
  const plateFront = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.13), plateMat);
  plateFront.position.set(0, -0.04, 2.205);
  bodyGroup.add(plateFront);

  // Cockpit interior: seats, dash, working gauge canvas, steering wheel & rear-view mirror
  for (const sx of [-0.36, 0.36]) {
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.48, 0.44, 2, 0.06), seatMat);
    seat.position.set(sx, 0.38, -0.35);
    bodyGroup.add(seat);
  }
  const dash = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.22, 0.42, 2, 0.04), interiorMat);
  dash.position.set(0, 0.41, 0.64);
  bodyGroup.add(dash);

  const dashGauge = createDashGaugeCanvas();
  const gaugeScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.40, 0.14),
    new THREE.MeshBasicMaterial({ map: dashGauge.tex })
  );
  gaugeScreen.position.set(0.32, 0.47, 0.42);
  gaugeScreen.rotation.y = Math.PI;
  bodyGroup.add(gaugeScreen);

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 10, 22), trimMat);
  steeringWheel.position.set(0.32, 0.49, 0.36);
  steeringWheel.rotation.x = 0.28;
  bodyGroup.add(steeringWheel);

  // Rear-view mirror with live half-res RenderTarget camera
  const mirrorRT = safeRun('rearMirror', () => new THREE.WebGLRenderTarget(256, 96), null);
  const mirrorCam = new THREE.PerspectiveCamera(62, 256 / 96, 0.3, 450);
  const mirrorMat = new THREE.MeshBasicMaterial({
    color: mirrorRT ? 0xffffff : 0x334155,
    map: mirrorRT ? mirrorRT.texture : null,
  });
  const mirrorMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.095), mirrorMat);
  mirrorMesh.position.set(0, 0.77, 0.48);
  mirrorMesh.rotation.y = Math.PI;
  bodyGroup.add(mirrorMesh);

  // Dual exhaust tips + nitro flame cones
  const exhaustMat = mStd(new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: 0.94, roughness: 0.15 }));
  const flameGeo = new THREE.ConeGeometry(0.09, 0.85, 10);
  flameGeo.rotateX(-Math.PI / 2); flameGeo.translate(0, 0, -0.44);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending,
  });
  const nitroFlames = [];
  for (const sx of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.24, 12), exhaustMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx, -0.05, -2.20);
    bodyGroup.add(pipe);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(sx, -0.05, -2.29);
    flame.visible = false;
    bodyGroup.add(flame);
    nitroFlames.push(flame);
  }

  // Headlights: reflector housing + lens + LED DRL strip + SpotLights
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: new THREE.Color(0xfff4d6), emissiveIntensity: 2.5,
  });
  const headlightSpots = [];
  const drlMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe });
  for (const sx of [-0.66, 0.66]) {
    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.16, 0.10, 2, 0.02), trimMat);
    housing.position.set(sx, 0.16, 2.16);
    bodyGroup.add(housing);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.10, 0.06), headlightMat);
    lens.position.set(sx, 0.17, 2.19);
    bodyGroup.add(lens);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.025, 0.04), drlMat);
    drl.position.set(sx, 0.10, 2.205);
    bodyGroup.add(drl);

    const spot = new THREE.SpotLight(0xfff2d2, 95, 105, Math.PI * 0.26, 0.55, 1.25);
    spot.position.set(sx, 0.28, 2.15);
    spot.shadow.mapSize.set(512, 512);
    spot.shadow.bias = -0.0005;
    const tgt = new THREE.Object3D();
    tgt.position.set(sx * 0.45, -0.55, 30);
    bodyGroup.add(spot); bodyGroup.add(tgt);
    spot.target = tgt;
    headlightSpots.push(spot);
  }

  // Full-width LED taillight light bar + brake glow halos
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d, emissive: new THREE.Color(0xff1e2d), emissiveIntensity: 0.85,
  });
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 0.06), taillightMat);
  lightBar.position.set(0, 0.19, -2.185);
  bodyGroup.add(lightBar);
  const tailGlowTex = createGlowTexture('rgba(255,36,48,0.95)');
  const taillightHalos = [];
  for (const sx of [-0.66, 0.66]) {
    const h = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tailGlowTex, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    h.position.set(sx, 0.19, -2.28); h.scale.set(1.05, 0.55, 1);
    bodyGroup.add(h);
    taillightHalos.push(h);
  }

  scene.add(mesh);

  // Wheels with tread normal map, metallic rims, brake discs & red calipers
  const tireMat = mStd(new THREE.MeshStandardMaterial({
    color: 0x15171c, roughness: 0.9, metalness: 0.05,
    normalMap: getTireNormalMap(), normalScale: new THREE.Vector2(0.85, 0.85),
  }));
  const rimMat = mStd(new THREE.MeshStandardMaterial({ color: 0xd4dde8, roughness: 0.22, metalness: 0.92 }));
  const spokeMat = mStd(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.82 }));
  const discMat = mStd(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.32, metalness: 0.9 }));
  const caliperMat = mStd(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.4 }));
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.28, 24); tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 16); rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16); discGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.31, 0.42, 0.045);

  const wheelVisuals = wheelLayout.map((w) => {
    const pivot = new THREE.Group();
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spin.add(tire);
    spin.add(new THREE.Mesh(rimGeo, rimMat));
    for (let s = 0; s < 5; s++) {
      const sp = new THREE.Mesh(spokeGeo, spokeMat);
      sp.rotation.x = (s * Math.PI) / 5;
      spin.add(sp);
    }
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.x = w.x > 0 ? 0.06 : -0.06;
    spin.add(disc);
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.08), caliperMat);
    caliper.position.set(w.x > 0 ? 0.10 : -0.10, 0.13, -0.08);
    pivot.add(caliper);
    pivot.add(spin);
    scene.add(pivot);
    return { pivot, spin };
  });

  return {
    mesh, bodyGroup, paintMat, glassMat, steeringWheel, wipers,
    nitroFlames, headlightMat, headlightSpots, taillightMat, taillightHalos,
    wheelVisuals, dashGauge, mirrorRT, mirrorCam, mirrorMesh,
    setPaint(idx) {
      const p = PAINT_FINISHES[((idx % PAINT_FINISHES.length) + PAINT_FINISHES.length) % PAINT_FINISHES.length];
      paintMat.color.setHex(p.color);
      paintMat.metalness = p.metalness;
      paintMat.roughness = p.roughness;
      paintMat.clearcoat = p.clearcoat;
      paintMat.clearcoatRoughness = p.clearcoatRoughness;
      paintMat.needsUpdate = true;
      return p.name;
    },
  };
}
