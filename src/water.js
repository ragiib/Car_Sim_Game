// High-quality water shader with optional half-resolution planar reflections,
// multi-layer animated normals, Fresnel, shore foam, sun glint, and car shallow-water ripples.

import * as THREE from 'three';
import { WATER_LEVEL } from './settings.js';
import { LAKE_CENTER, LAKE_RADIUS } from './terrain.js';
import { getWaterNormalMap } from './pbrTextures.js';
import { safeRun } from './graphics.js';

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  uniform mat4 uTexMatrix;
  varying vec3 vWorldPos;
  varying vec4 vReflUv;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.y += sin(wp.x * 0.09 + uTime * 1.35) * 0.12
          + cos(wp.z * 0.11 - uTime * 1.05) * 0.09;
    vWorldPos = wp.xyz;
    vReflUv = uTexMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform sampler2D uNormalMap;
  uniform sampler2D uReflMap;
  uniform float uUsePlanar;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightFactor;
  uniform vec3 uCarPos;
  uniform float uRippleStrength;
  varying vec3 vWorldPos;
  varying vec4 vReflUv;

  void main() {
    vec2 wp = vWorldPos.xz;
    vec2 uv1 = wp * 0.022 + vec2(uTime * 0.022, uTime * 0.015);
    vec2 uv2 = wp * 0.041 + vec2(-uTime * 0.018, uTime * 0.026);
    vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
    vec3 N = normalize(vec3((n1.x + n2.x) * 0.36, 1.0, (n1.y + n2.y) * 0.36));

    // Car shallow-water ripple rings
    float carDist = length(wp - uCarPos.xz);
    if (uRippleStrength > 0.01 && carDist < 24.0) {
      float ring = sin(carDist * 3.2 - uTime * 9.0) * exp(-carDist * 0.18) * uRippleStrength;
      vec2 rDir = normalize(wp - uCarPos.xz + 0.001);
      N = normalize(N + vec3(rDir.x, 0.0, rDir.y) * ring * 0.55);
    }

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float fresnel = clamp(pow(max(0.0001, 1.0 - max(dot(N, V), 0.0)), 3.1), 0.08, 0.92);

    float distLake = length(wp - vec2(${LAKE_CENTER.x.toFixed(1)}, ${LAKE_CENTER.z.toFixed(1)}));
    float depthT = clamp(1.0 - distLake / ${LAKE_RADIUS.toFixed(1)}, 0.0, 1.0);
    vec3 shallowCol = mix(vec3(0.08, 0.44, 0.48), vec3(0.02, 0.09, 0.14), uNightFactor);
    vec3 deepCol = mix(vec3(0.02, 0.16, 0.28), vec3(0.01, 0.03, 0.08), uNightFactor);
    vec3 refractCol = mix(shallowCol, deepCol, smoothstep(0.0, 0.72, depthT));

    // Planar reflection sample distorted by wave normal
    vec3 reflCol = uSkyColor;
    if (uUsePlanar > 0.5) {
      vec2 ruv = vReflUv.xy / max(0.001, vReflUv.w) + N.xz * 0.035;
      reflCol = texture2D(uReflMap, clamp(ruv, 0.002, 0.998)).rgb;
    }

    float diff = max(dot(N, L), 0.0) * 0.35 + 0.65;
    float spec = pow(max(dot(N, H), 0.0), 140.0) * (1.0 - uNightFactor * 0.55);
    vec3 col = mix(refractCol * diff, reflCol, fresnel * 0.85) + uSunColor * spec * 1.9;

    // Gentle shore foam ring around lake perimeter
    float foamBand = smoothstep(0.0, 0.08, 1.0 - abs(distLake - 108.0) / 14.0);
    float foamNoise = smoothstep(0.45, 0.78, sin(wp.x * 0.4 + uTime * 1.5) * cos(wp.y * 0.35 - uTime * 1.2) * 0.5 + 0.5);
    col = mix(col, vec3(0.92, 0.96, 1.0) * (1.0 - uNightFactor * 0.65), foamBand * foamNoise * 0.42);

    // Exponential aerial perspective fog matching scene FogExp2
    float fogDist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(fogDist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 0.90);
  }
`;

export class WaterSystem {
  constructor(scene) {
    this.scene = scene;
    this.normalMap = getWaterNormalMap();
    this.reflRT = null;
    this.reflCamera = new THREE.PerspectiveCamera();
    this.texMatrix = new THREE.Matrix4();
    this._frameCount = 0;
    this._lookVec = new THREE.Vector3();

    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uNormalMap: { value: this.normalMap },
        uReflMap: { value: null },
        uUsePlanar: { value: 0 },
        uTexMatrix: { value: this.texMatrix },
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4) },
        uSunColor: { value: new THREE.Color(0xfff1d6) },
        uSkyColor: { value: new THREE.Color(0x7cc4ff) },
        uFogColor: { value: new THREE.Color(0xbfd8f2) },
        uFogDensity: { value: 0.0014 },
        uNightFactor: { value: 0 },
        uCarPos: { value: new THREE.Vector3() },
        uRippleStrength: { value: 0 },
      },
    });

    const geo = new THREE.PlaneGeometry(2600, 2600, 64, 64);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.set(0, WATER_LEVEL, 0);
    scene.add(this.mesh);
  }

  _ensureRT() {
    if (this.reflRT) return;
    this.reflRT = safeRun('planarWater', () => new THREE.WebGLRenderTarget(
      Math.max(256, Math.floor(window.innerWidth * 0.5)),
      Math.max(256, Math.floor(window.innerHeight * 0.5)),
      { type: THREE.HalfFloatType }
    ), null);
    if (this.reflRT) {
      this.material.uniforms.uReflMap.value = this.reflRT.texture;
    }
  }

  renderReflection(renderer, camera, enabled) {
    this._frameCount++;
    if (!enabled) {
      this.material.uniforms.uUsePlanar.value = 0;
      return;
    }
    this._ensureRT();
    if (!this.reflRT) return;
    this.material.uniforms.uUsePlanar.value = 1;
    // Update every other frame for 60 FPS budget
    if (this._frameCount % 2 !== 0) return;

    const rc = this.reflCamera;
    rc.copy(camera);
    rc.position.y = 2 * WATER_LEVEL - camera.position.y;
    this._lookVec.set(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
    this._lookVec.y = 2 * WATER_LEVEL - this._lookVec.y;
    rc.up.set(0, 1, 0);
    rc.lookAt(this._lookVec);
    rc.updateMatrixWorld();
    rc.matrixWorldInverse.copy(rc.matrixWorld).invert();
    rc.updateProjectionMatrix();

    this.texMatrix.set(
      0.5, 0, 0, 0.5,
      0, 0.5, 0, 0.5,
      0, 0, 0.5, 0.5,
      0, 0, 0, 1
    );
    this.texMatrix.multiply(rc.projectionMatrix);
    this.texMatrix.multiply(rc.matrixWorldInverse);

    const prevTarget = renderer.getRenderTarget();
    this.mesh.visible = false;
    try {
      renderer.setRenderTarget(this.reflRT);
      renderer.render(this.scene, rc);
    } catch {
      this.material.uniforms.uUsePlanar.value = 0;
    } finally {
      this.mesh.visible = true;
      renderer.setRenderTarget(prevTarget);
    }
  }

  update(time, skyState, carPos, focusPos) {
    if (focusPos) {
      this.mesh.position.x = Math.round(focusPos.x / 64) * 64;
      this.mesh.position.z = Math.round(focusPos.z / 64) * 64;
    }
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uSunDir.value.copy(skyState.sunDir);
    u.uSunColor.value.copy(skyState.sunColor);
    u.uSkyColor.value.copy(skyState.horizonColor);
    u.uFogColor.value.copy(skyState.fogColor);
    u.uFogDensity.value = skyState.fogDensity;
    u.uNightFactor.value = skyState.nightFactor;
    u.uCarPos.value.copy(carPos);
    u.uRippleStrength.value = carPos.y < WATER_LEVEL + 1.25 ? 1.0 : 0.0;
  }

  setSize(w, h) {
    if (this.reflRT) this.reflRT.setSize(Math.max(256, Math.floor(w * 0.5)), Math.max(256, Math.floor(h * 0.5)));
  }

  dispose() {
    if (this.reflRT) this.reflRT.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
