// Car contact AO shadow decal, volumetric headlight beam cones, and lamp flare sprites.

import * as THREE from 'three';
import { getContactShadowTexture } from './pbrTextures.js';
import { createGlowTexture } from './textures.js';

export function buildCarLightingExtras(carMesh, scene) {
  // Soft fake AO contact shadow decal placed on ground directly under car
  const shadowGeo = new THREE.PlaneGeometry(2.65, 5.15);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.frustumCulled = false;
  scene.add(contactShadow);

  // Cheap additive volumetric headlight cones (visible in night/fog/rain)
  const coneGeo = new THREE.ConeGeometry(2.35, 19.0, 20, 1, true);
  coneGeo.translate(0, -9.5, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff0c8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cones = [];
  for (const sx of [-0.66, 0.66]) {
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(sx, 0.16, 2.22);
    cone.rotation.x = 0.07;
    carMesh.add(cone);
    cones.push(cone);
  }

  // Headlight lens flares
  const flareTex = createGlowTexture('rgba(255,248,220,0.95)');
  const flares = [];
  for (const sx of [-0.66, 0.66]) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flareTex,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sp.position.set(sx, 0.16, 2.28);
    sp.scale.set(1.65, 1.0, 1);
    carMesh.add(sp);
    flares.push(sp);
  }

  // Exhaust heat haze cone (Ultra only, shown during nitro)
  const hazeGeo = new THREE.ConeGeometry(0.45, 2.4, 12, 1, true);
  hazeGeo.rotateX(-Math.PI / 2);
  hazeGeo.translate(0, 0, -1.2);
  const hazeMat = new THREE.MeshBasicMaterial({
    color: 0xaaddff,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const heatHaze = new THREE.Mesh(hazeGeo, hazeMat);
  heatHaze.position.set(0, -0.02, -2.25);
  heatHaze.visible = false;
  carMesh.add(heatHaze);

  return {
    contactShadow,
    cones,
    coneMat,
    flares,
    heatHaze,
    update(car, groundY, nightFactor, rainAmount, fogAmount, flags) {
      contactShadow.position.set(car.renderPos.x, groundY + 0.07, car.renderPos.z);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.renderQuat);
      contactShadow.rotation.y = Math.atan2(fwd.x, fwd.z);
      const heightGap = Math.max(0, car.renderPos.y - groundY - 0.45);
      shadowMat.opacity = Math.max(0.18, 0.72 - heightGap * 0.18);

      const showVol = flags.volumetricLights && car.headlightsOn;
      const volAlpha = showVol ? Math.min(0.14, (nightFactor * 0.09 + fogAmount * 0.08 + rainAmount * 0.06)) : 0;
      coneMat.opacity = volAlpha;
      for (const c of cones) c.visible = volAlpha > 0.005;

      for (const f of flares) {
        f.visible = car.headlightsOn;
        f.material.opacity = car.headlightsOn ? Math.min(0.95, 0.32 + nightFactor * 0.62) : 0;
      }

      heatHaze.visible = Boolean(flags.heatHaze && car.nitroActive);
      if (heatHaze.visible) {
        const s = 0.85 + Math.random() * 0.35;
        heatHaze.scale.set(s, s, 0.9 + Math.random() * 0.5);
      }
    },
  };
}
