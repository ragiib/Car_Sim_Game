// Procedural stylized humanoid builder shared by Player and all NPCs.
// Supports live outfit/hair/hat/glasses updates, umbrella in rain, and procedural limb animation.

import * as THREE from 'three';
import { attachMaterialWithCSM } from './graphics.js';

let SHARED_GEOS = null;
function getGeos() {
  if (SHARED_GEOS) return SHARED_GEOS;
  SHARED_GEOS = {
    head: new THREE.SphereGeometry(0.16, 12, 10),
    hair: new THREE.SphereGeometry(0.168, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    eye: new THREE.SphereGeometry(0.022, 6, 6),
    torso: new THREE.BoxGeometry(0.40, 0.56, 0.22),
    arm: new THREE.CapsuleGeometry(0.062, 0.40, 4, 8),
    hand: new THREE.SphereGeometry(0.055, 8, 6),
    leg: new THREE.CapsuleGeometry(0.078, 0.48, 4, 8),
    shoe: new THREE.BoxGeometry(0.14, 0.10, 0.26),
    hatCrown: new THREE.CylinderGeometry(0.15, 0.165, 0.11, 10),
    hatBrim: new THREE.BoxGeometry(0.28, 0.03, 0.26),
    glasses: new THREE.BoxGeometry(0.26, 0.06, 0.06),
    umbPole: new THREE.CylinderGeometry(0.015, 0.015, 0.95, 6),
    umbTop: new THREE.ConeGeometry(0.62, 0.22, 10),
  };
  return SHARED_GEOS;
}

export function createHumanoid(look = {}, csm = null) {
  const g = getGeos();
  const mk = (color, rough = 0.78) =>
    attachMaterialWithCSM(csm, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.04 }));

  const mats = {
    skin: mk(look.skin ?? 0xe6b88a, 0.68),
    hair: mk(look.hair ?? 0x3b2314, 0.85),
    top: mk(look.top ?? 0xd93829, 0.78),
    pants: mk(look.pants ?? 0x1e293b, 0.86),
    shoes: mk(look.shoes ?? 0xf1f5f9, 0.6),
    hat: mk(look.hatColor ?? 0xf97316, 0.72),
    glasses: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 }),
    eye: new THREE.MeshBasicMaterial({ color: 0x111827 }),
    umb: mk(look.umbColor ?? 0x2563eb, 0.5),
  };

  const root = new THREE.Group();
  const scaleH = look.height ?? 1.0;
  const scaleW = look.build ?? 1.0;
  const body = new THREE.Group();
  body.scale.set(scaleW, scaleH, scaleW);
  root.add(body);

  // Pelvis pivot at y=0.86
  const hips = new THREE.Group();
  hips.position.y = 0.86;
  body.add(hips);

  const torso = new THREE.Mesh(g.torso, mats.top);
  torso.position.y = 0.30;
  torso.castShadow = true;
  hips.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.y = 0.64;
  hips.add(headPivot);

  const head = new THREE.Mesh(g.head, mats.skin);
  head.position.y = 0.12;
  head.castShadow = true;
  headPivot.add(head);

  const hair = new THREE.Mesh(g.hair, mats.hair);
  hair.position.set(0, 0.14, -0.01);
  headPivot.add(hair);

  // Eyes facing +Z
  for (const sx of [-0.058, 0.058]) {
    const eye = new THREE.Mesh(g.eye, mats.eye);
    eye.position.set(sx, 0.13, 0.145);
    headPivot.add(eye);
  }

  // Optional hat & sunglasses
  const hatGroup = new THREE.Group();
  const crown = new THREE.Mesh(g.hatCrown, mats.hat);
  crown.position.set(0, 0.25, 0);
  const brim = new THREE.Mesh(g.hatBrim, mats.hat);
  brim.position.set(0, 0.21, 0.08);
  hatGroup.add(crown, brim);
  hatGroup.visible = Boolean(look.hat);
  headPivot.add(hatGroup);

  const shades = new THREE.Mesh(g.glasses, mats.glasses);
  shades.position.set(0, 0.135, 0.15);
  shades.visible = Boolean(look.glasses);
  headPivot.add(shades);

  // Arms
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.27, 0.54, 0);
    const arm = new THREE.Mesh(g.arm, mats.top);
    arm.position.y = -0.24;
    arm.castShadow = true;
    const hand = new THREE.Mesh(g.hand, mats.skin);
    hand.position.y = -0.49;
    pivot.add(arm, hand);
    hips.add(pivot);
    return pivot;
  };
  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Legs
  const makeLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, 0.04, 0);
    const leg = new THREE.Mesh(g.leg, mats.pants);
    leg.position.y = -0.34;
    leg.castShadow = true;
    const shoe = new THREE.Mesh(g.shoe, mats.shoes);
    shoe.position.set(0, -0.78, 0.05);
    pivot.add(leg, shoe);
    hips.add(pivot);
    return pivot;
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // Umbrella prop (held in right hand during rain)
  const umbrella = new THREE.Group();
  umbrella.position.set(0, -0.48, 0.06);
  const pole = new THREE.Mesh(g.umbPole, mats.glasses);
  pole.position.y = 0.45;
  const top = new THREE.Mesh(g.umbTop, mats.umb);
  top.position.y = 0.94;
  umbrella.add(pole, top);
  umbrella.rotation.x = 0.25;
  umbrella.visible = false;
  armR.add(umbrella);

  let animPhase = Math.random() * 6;
  return {
    root, headPivot, hips, armL, armR, legL, legR, umbrella, mats,
    applyOutfit(o = {}) {
      if (o.skin !== undefined) mats.skin.color.setHex(o.skin);
      if (o.hair !== undefined) mats.hair.color.setHex(o.hair);
      if (o.top !== undefined) mats.top.color.setHex(o.top);
      if (o.pants !== undefined) mats.pants.color.setHex(o.pants);
      if (o.shoes !== undefined) mats.shoes.color.setHex(o.shoes);
      if (o.hatColor !== undefined) mats.hat.color.setHex(o.hatColor);
      if (o.hat !== undefined) hatGroup.visible = Boolean(o.hat);
      if (o.glasses !== undefined) shades.visible = Boolean(o.glasses);
    },
    animate(dt, state = 'idle', speedNorm = 0) {
      animPhase += dt * (state === 'run' ? 11.5 : state === 'walk' ? 6.8 : 2.2);
      // Reset base poses smoothly
      hips.position.y = 0.86;
      hips.rotation.x = 0;
      headPivot.rotation.set(0, 0, 0);

      if (state === 'walk' || state === 'run') {
        const amp = state === 'run' ? 0.82 : 0.48 * Math.max(0.45, speedNorm);
        const s = Math.sin(animPhase);
        legL.rotation.x = s * amp;
        legR.rotation.x = -s * amp;
        armL.rotation.x = -s * amp * 0.85;
        armR.rotation.x = umbrella.visible ? -0.9 : s * amp * 0.85;
        hips.position.y = 0.86 + Math.abs(Math.cos(animPhase)) * (state === 'run' ? 0.065 : 0.03);
        hips.rotation.x = state === 'run' ? 0.1 : 0.03;
      } else if (state === 'jump') {
        legL.rotation.x = 0.35; legR.rotation.x = -0.28;
        armL.rotation.x = -0.9; armR.rotation.x = -0.9;
        hips.position.y = 0.90;
      } else if (state === 'sit') {
        legL.rotation.x = -1.45; legR.rotation.x = -1.45;
        armL.rotation.x = -0.45; armR.rotation.x = -0.45;
        hips.position.y = 0.50;
      } else if (state === 'wave') {
        legL.rotation.x *= 0.85; legR.rotation.x *= 0.85;
        armL.rotation.x *= 0.85;
        armR.rotation.x = -2.4;
        armR.rotation.z = -0.25 + Math.sin(animPhase * 3.0) * 0.25;
      } else if (state === 'startle') {
        legL.rotation.x = -0.3; legR.rotation.x = 0.2;
        armL.rotation.x = -2.1; armR.rotation.x = -2.1;
        hips.position.y = 0.94;
      } else {
        // Gentle idle breathing
        const b = Math.sin(animPhase) * 0.014;
        hips.position.y = 0.86 + b;
        legL.rotation.x *= 0.85; legR.rotation.x *= 0.85;
        armL.rotation.x = b * 1.4;
        armR.rotation.x = umbrella.visible ? -0.95 : -b * 1.4;
        armR.rotation.z *= 0.85;
      }
    },
  };
}
