// Physically-inspired Rayleigh/Mie sky dome, layered volumetric clouds, Milky Way + moon,
// CSM 3-cascade shadows (with single-light fallback), PMREM sky IBL, and atmospheric fog.

import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { DAY_DURATION_SEC } from './settings.js';
import { safeRun } from './graphics.js';

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform float uCloudAlpha;
  uniform float uCloudEnabled;
  uniform float uTime;
  uniform float uRain;
  uniform float uFogWeather;
  uniform float uNightFactor;
  uniform float uLightning;
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = rot * p * 2.04; a *= 0.48; }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    vec3 sunD = normalize(uSunDir);
    vec3 moonD = normalize(uMoonDir);
    float up = max(dir.y, 0.0);

    // Rayleigh-like zenith-to-horizon scatter
    float rayleigh = pow(max(up, 0.0001), 0.46);
    vec3 sky = mix(uHorizon, uZenith, rayleigh);
    if (dir.y < 0.0) sky = mix(uHorizon, uHorizon * 0.42, clamp(-dir.y * 5.0, 0.0, 1.0));

    // Mie forward scattering glare near the sun
    float mu = max(dot(dir, sunD), 0.0);
    float g = 0.76;
    float miePhase = (1.0 - g * g) / pow(max(0.08, 1.0 + g * g - 2.0 * g * mu), 1.5);
    float clearFactor = 1.0 - uRain * 0.78 - uFogWeather * 0.55;
    sky += uSunColor * (miePhase * 0.06 + pow(mu, 18.0) * 0.32) * clearFactor * (1.0 - uNightFactor * 0.8);
    float sunDisc = smoothstep(0.9987, 0.99945, mu) * clearFactor * step(-0.08, sunD.y);
    sky += uSunColor * sunDisc * 3.1;

    // Detailed moon with procedural craters opposite sun
    float mMu = max(dot(dir, moonD), 0.0);
    if (mMu > 0.9965 && moonD.y > -0.1) {
      vec3 refAxis = abs(moonD.y) > 0.95 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      vec3 mx = normalize(cross(refAxis, moonD));
      vec3 my = cross(moonD, mx);
      vec2 muv = vec2(dot(dir - moonD, mx), dot(dir - moonD, my)) * 22.0;
      float crater = fbm(muv * 2.2 + 4.1);
      float disc = smoothstep(0.9986, 0.9991, mMu);
      vec3 mCol = mix(vec3(0.55, 0.60, 0.72), vec3(0.96, 0.97, 1.0), smoothstep(0.32, 0.68, crater));
      sky += mCol * disc * 1.35 * (1.0 - uRain * 0.75) * max(0.25, uNightFactor);
    }
    sky += vec3(0.45, 0.60, 0.85) * pow(mMu, 42.0) * 0.22 * uNightFactor;

    // Milky Way diagonal band at night
    if (uNightFactor > 0.15 && dir.y > 0.02) {
      float band = exp(-pow((dir.x * 0.62 - dir.z * 0.45 + dir.y * 0.25 - 0.15) * 4.2, 2.0));
      float dust = fbm(dir.xz * 7.5 + dir.y * 3.0);
      vec3 mwCol = mix(vec3(0.10, 0.16, 0.30), vec3(0.38, 0.46, 0.68), dust) * band;
      sky += mwCol * uNightFactor * 0.45 * (1.0 - uRain * 0.9) * smoothstep(0.02, 0.28, dir.y);
    }

    // Layered volumetric-look drifting clouds with silver linings & dark undersides
    if (uCloudEnabled > 0.5 && dir.y > 0.025) {
      vec2 cuv = dir.xz / (dir.y + 0.16) * 1.5 + vec2(uTime * 0.011, uTime * 0.004);
      vec2 cuv2 = dir.xz / (dir.y + 0.24) * 2.6 + vec2(uTime * 0.019, -uTime * 0.007);
      float baseD = fbm(cuv);
      float highD = fbm(cuv2) * 0.45;
      float density = baseD * 0.82 + highD * 0.38;
      float cov = mix(0.56, 0.28, max(uRain, uFogWeather * 0.6));
      float cloud = smoothstep(cov, cov + 0.28, density) * smoothstep(0.025, 0.2, dir.y);

      float sunSample = fbm(cuv + sunD.xz * 0.16);
      float lit = smoothstep(0.0, 0.35, baseD - sunSample + 0.22);
      float silver = pow(mu, 8.0) * (1.0 - cloud * 0.65) * 0.8 * clearFactor;

      vec3 shadeCol = mix(vec3(0.42, 0.48, 0.60), vec3(0.08, 0.11, 0.18), uNightFactor);
      vec3 topCol = mix(vec3(1.0, 0.98, 0.96), uSunColor * 1.15, 0.35);
      topCol = mix(topCol, vec3(0.24, 0.28, 0.38), uNightFactor);
      vec3 cloudCol = mix(shadeCol, topCol, lit) + uSunColor * silver * 0.5;
      cloudCol = mix(cloudCol, vec3(0.24, 0.28, 0.33), uRain * 0.72);
      sky = mix(sky, cloudCol, cloud * uCloudAlpha);
    }

    sky += vec3(0.72, 0.84, 1.0) * uLightning * 1.25;
    gl_FragColor = vec4(sky, 1.0);
  }
`;

export class SkySystem {
  constructor(scene, renderer, camera, preset) {
    this.scene = scene;
    this.renderer = renderer;
    this.camera = camera;
    this.timeOfDay = 9.5 / 24;
    this.cycleEnabled = true;
    this.fogWeather = 0;
    this.lightningFlash = 0;
    this._pmremTimer = 99;
    this._lastPmremTod = -1;
    this._envRT = null;

    this.state = {
      sunDir: new THREE.Vector3(0.5, 0.7, 0.4).normalize(),
      moonDir: new THREE.Vector3(-0.5, -0.7, -0.4).normalize(),
      sunColor: new THREE.Color(0xfff4de),
      horizonColor: new THREE.Color(0xbfdcf7),
      fogColor: new THREE.Color(0xc5dcf2),
      fogDensity: 0.0014,
      nightFactor: 0,
      sunsetFactor: 0,
      hour: 9.5,
    };

    const skyGeo = new THREE.SphereGeometry(1600, 36, 22);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: this.state.sunDir.clone() },
        uMoonDir: { value: this.state.moonDir.clone() },
        uZenith: { value: new THREE.Color(0x2868c7) },
        uHorizon: { value: new THREE.Color(0xb8d8f8) },
        uSunColor: { value: new THREE.Color(0xfff0d0) },
        uCloudAlpha: { value: 0.76 },
        uCloudEnabled: { value: 1 },
        uTime: { value: 0 },
        uRain: { value: 0 },
        uFogWeather: { value: 0 },
        uNightFactor: { value: 0 },
        uLightning: { value: 0 },
      },
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    scene.add(this.skyMesh);

    this.pmrem = safeRun('ibl', () => new THREE.PMREMGenerator(renderer), null);
    this._envScene = new THREE.Scene();
    this._envSky = new THREE.Mesh(new THREE.SphereGeometry(20, 20, 12), this.skyMat);
    this._envScene.add(this._envSky);

    const starCount = 1800;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(Math.max(0.05, 1 - v * 0.98));
      const r = 1480;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xeaf2ff, size: 3.1, sizeAttenuation: true,
      transparent: true, opacity: 0, fog: false, depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    scene.add(this.stars);

    this.csm = null;
    this.fallbackLight = null;
    this._initLighting(preset);

    this.hemiLight = new THREE.HemisphereLight(0x9ecaff, 0x45583a, 0.9);
    scene.add(this.hemiLight);
    this.fog = new THREE.FogExp2(0xc5dcf2, 0.0014);
    scene.fog = this.fog;

    this._cDayZ = new THREE.Color(0x1f62c8);
    this._cDayH = new THREE.Color(0xb8daf6);
    this._cSetZ = new THREE.Color(0x28366c);
    this._cSetH = new THREE.Color(0xf78c4f);
    this._cNightZ = new THREE.Color(0x050a18);
    this._cNightH = new THREE.Color(0x162540);
    this._cRainTint = new THREE.Color(0x4b5563);
    this._cFogTint = new THREE.Color(0x9aa9b8);
    this._tmpZ = new THREE.Color();
    this._tmpH = new THREE.Color();
    this._tmpSun = new THREE.Color();
    this._tmpDir = new THREE.Vector3();
  }

  _initLighting(preset) {
    if (preset.useCSM) {
      this.csm = safeRun('csm', () => new CSM({
        maxFar: 290,
        cascades: preset.cascades || 3,
        mode: 'practical',
        parent: this.scene,
        shadowMapSize: preset.shadowSize || 2048,
        lightDirection: new THREE.Vector3(-0.5, -0.7, -0.4).normalize(),
        lightIntensity: 1.9,
        lightMargin: 120,
        shadowBias: -0.00025,
        camera: this.camera,
      }), null);
      if (this.csm) {
        this.csm.fade = true;
        for (const l of this.csm.lights) l.shadow.normalBias = 0.04;
      }
    }
    if (!this.csm) {
      this.fallbackLight = new THREE.DirectionalLight(0xfff4de, 2.2);
      this.fallbackLight.castShadow = true;
      this.fallbackLight.shadow.mapSize.set(Math.min(2048, preset.shadowSize), Math.min(2048, preset.shadowSize));
      const sc = this.fallbackLight.shadow.camera;
      sc.left = sc.bottom = -78; sc.right = sc.top = 78; sc.near = 10; sc.far = 360;
      this.fallbackLight.shadow.bias = -0.0005;
      this.fallbackLight.shadow.normalBias = 0.04;
      this.scene.add(this.fallbackLight);
      this.scene.add(this.fallbackLight.target);
    }
  }

  setShadowResolution(size) {
    if (this.csm) {
      this.csm.shadowMapSize = size;
      for (const l of this.csm.lights) {
        l.shadow.mapSize.set(size, size);
        if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; }
      }
      this.csm.updateFrustums();
    } else if (this.fallbackLight) {
      const s = Math.min(2048, size);
      this.fallbackLight.shadow.mapSize.set(s, s);
      if (this.fallbackLight.shadow.map) { this.fallbackLight.shadow.map.dispose(); this.fallbackLight.shadow.map = null; }
    }
  }

  setTimeOfDay(frac) {
    this.timeOfDay = ((frac % 1) + 1) % 1;
    this._pmremTimer = 99;
  }

  getFormattedTime() {
    const totalMin = Math.floor(this.timeOfDay * 24 * 60);
    return `${String(Math.floor(totalMin / 60) % 24).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
  }

  refreshIBL(enabled) {
    if (!enabled || !this.pmrem) {
      if (this.scene.environment) this.scene.environment = null;
      return;
    }
    safeRun('ibl', () => {
      const next = this.pmrem.fromScene(this._envScene, 0.02, 0.5, 40);
      if (this._envRT) this._envRT.dispose();
      this._envRT = next;
      this.scene.environment = next.texture;
    });
  }

  update(dt, elapsed, targetPos, rainAmount, fogFarBase, flags) {
    if (this.cycleEnabled) {
      this.timeOfDay = (this.timeOfDay + dt / DAY_DURATION_SEC) % 1;
    }

    const sunAngle = (this.timeOfDay - 0.25) * Math.PI * 2;
    this.state.sunDir.set(Math.cos(sunAngle) * 0.85, Math.sin(sunAngle), 0.42).normalize();
    this.state.moonDir.copy(this.state.sunDir).negate();

    const dayElev = this.state.sunDir.y;
    const daylight = Math.max(0, Math.min(1, (dayElev + 0.14) / 0.42));
    const sunsetAmt = Math.max(0, 1 - Math.abs(dayElev - 0.07) / 0.22) * (1 - rainAmount * 0.65);
    const nightFactor = 1 - daylight;
    this.state.nightFactor = nightFactor;
    this.state.sunsetFactor = sunsetAmt;
    this.state.hour = this.timeOfDay * 24;

    this._tmpZ.copy(this._cNightZ).lerp(this._cDayZ, daylight).lerp(this._cSetZ, sunsetAmt * 0.7);
    this._tmpH.copy(this._cNightH).lerp(this._cDayH, daylight).lerp(this._cSetH, sunsetAmt * 0.88);
    if (rainAmount > 0) {
      this._tmpZ.lerp(this._cRainTint, rainAmount * 0.68);
      this._tmpH.lerp(this._cRainTint, rainAmount * 0.62);
    }
    if (this.fogWeather > 0) {
      this._tmpH.lerp(this._cFogTint, this.fogWeather * 0.55);
      this._tmpZ.lerp(this._cFogTint, this.fogWeather * 0.35);
    }

    const u = this.skyMat.uniforms;
    u.uZenith.value.copy(this._tmpZ);
    u.uHorizon.value.copy(this._tmpH);
    u.uSunDir.value.copy(this.state.sunDir);
    u.uMoonDir.value.copy(this.state.moonDir);
    u.uTime.value = elapsed;
    u.uRain.value = rainAmount;
    u.uFogWeather.value = this.fogWeather;
    u.uNightFactor.value = nightFactor;
    u.uCloudEnabled.value = flags.clouds ? 1 : 0;
    u.uCloudAlpha.value = 0.74 * (1 - nightFactor * 0.5) + rainAmount * 0.22;
    u.uLightning.value = this.lightningFlash;

    this._tmpSun.set(0xfff4df).lerp(new THREE.Color(0xff9244), sunsetAmt * 0.9);
    if (dayElev < -0.05) this._tmpSun.set(0x88aadd);
    u.uSunColor.value.copy(this._tmpSun);
    this.state.sunColor.copy(this._tmpSun);
    this.state.horizonColor.copy(this._tmpH);
    this.starMat.opacity = Math.max(0, (nightFactor - 0.3) / 0.7) * (1 - rainAmount * 0.85) * (1 - this.fogWeather * 0.6);

    const activeDir = dayElev > -0.05 ? this.state.sunDir : this.state.moonDir;
    const rainDim = 1 - rainAmount * 0.52;
    const lightInt = (dayElev > -0.05 ? (0.45 + daylight * 2.1) * rainDim : 0.48 * rainDim) + this.lightningFlash * 3.8;

    if (this.csm) {
      this._tmpDir.set(-activeDir.x, -Math.max(0.22, activeDir.y), -activeDir.z).normalize();
      this.csm.lightDirection.copy(this._tmpDir);
      for (const l of this.csm.lights) {
        l.color.copy(this._tmpSun);
        l.intensity = lightInt;
        l.castShadow = flags.csm;
      }
      this.csm.update();
    } else if (this.fallbackLight) {
      const snap = 156 / this.fallbackLight.shadow.mapSize.x;
      const sx = Math.round(targetPos.x / snap) * snap;
      const sz = Math.round(targetPos.z / snap) * snap;
      this.fallbackLight.target.position.set(sx, targetPos.y, sz);
      this.fallbackLight.position.set(sx + activeDir.x * 160, targetPos.y + Math.max(0.2, activeDir.y) * 160, sz + activeDir.z * 160);
      this.fallbackLight.color.copy(this._tmpSun);
      this.fallbackLight.intensity = lightInt;
    }

    this.hemiLight.color.copy(this._tmpH).lerp(new THREE.Color(0xffffff), 0.18);
    this.hemiLight.intensity = (0.38 + daylight * 0.68) * (1 - rainAmount * 0.2) + this.lightningFlash * 1.4;

    this.fog.color.copy(this._tmpH).lerp(new THREE.Color(0x9cbbe0), daylight * 0.12);
    this.state.fogColor.copy(this.fog.color);
    this.fog.density = (1.6 / Math.max(250, fogFarBase)) * (1 + rainAmount * 0.85 + nightFactor * 0.22 + this.fogWeather * 3.2);
    this.state.fogDensity = this.fog.density;

    this._pmremTimer += dt;
    if (this._pmremTimer > 4.0 || Math.abs(this.timeOfDay - this._lastPmremTod) > 0.015) {
      this._pmremTimer = 0;
      this._lastPmremTod = this.timeOfDay;
      this.refreshIBL(flags.ibl);
    }

    this.skyMesh.position.copy(targetPos);
    this.stars.position.copy(targetPos);
    return this.state;
  }

  dispose() {
    if (this._envRT) this._envRT.dispose();
    if (this.pmrem) this.pmrem.dispose();
    if (this.csm) { this.csm.remove(); this.csm.dispose(); }
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.stars.geometry.dispose();
    this.starMat.dispose();
  }
}
