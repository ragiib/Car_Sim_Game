// Safe modular post-processing pipeline: GTAO (lazy), Bloom, SMAA (lazy),
// God Rays + Lens Flare + Color Grading + Vignette + Film Grain + CA + Speed Blur + Subtle DoF.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { safeRun, disabledFeatures } from './graphics.js';

const UBER_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeedNorm: { value: 0 },
    uNitro: { value: 0 },
    uSunScreen: { value: new THREE.Vector2(0.5, 0.7) },
    uSunVisible: { value: 0 },
    uSunColor: { value: new THREE.Color(0xffe7b8) },
    uGolden: { value: 0 },
    uNight: { value: 0 },
    uRain: { value: 0 },
    uDoF: { value: 0 },
    uEnableGodRays: { value: 1 },
    uEnableGrading: { value: 1 },
    uEnableSpeedFx: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uSpeedNorm, uNitro, uSunVisible, uGolden, uNight, uRain, uDoF;
    uniform float uEnableGodRays, uEnableGrading, uEnableSpeedFx;
    uniform vec2 uSunScreen;
    uniform vec3 uSunColor;
    varying vec2 vUv;

    float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle chromatic aberration at screen edges (+ speed/nitro boost)
      float caAmt = (0.0008 + uEnableSpeedFx * (uSpeedNorm * 0.0018 + uNitro * 0.0032)) * smoothstep(0.22, 0.85, dist);
      vec2 caOff = centered * caAmt;
      vec3 col = vec3(
        texture2D(tDiffuse, vUv + caOff).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - caOff).b
      );

      // Radial speed blur & subtle edge streaks at high speed / nitro
      if (uEnableSpeedFx > 0.5 && (uSpeedNorm > 0.55 || uNitro > 0.1)) {
        float blurAmt = (max(0.0, uSpeedNorm - 0.55) * 0.014 + uNitro * 0.018) * smoothstep(0.2, 0.8, dist);
        vec3 acc = col;
        for (int i = 1; i <= 4; i++) {
          float fi = float(i) * 0.25;
          acc += texture2D(tDiffuse, vUv - centered * blurAmt * fi).rgb;
        }
        col = acc / 5.0;
        float streak = smoothstep(0.55, 0.85, dist) * (uNitro * 0.12 + max(0.0, uSpeedNorm - 0.75) * 0.1);
        col += vec3(0.6, 0.85, 1.0) * streak * pow(abs(sin(atan(centered.y, centered.x) * 18.0 + uTime * 8.0)), 6.0);
      }

      // Very subtle DoF vignette blur for cockpit/hood/orbit cameras
      if (uDoF > 0.01) {
        float blur = smoothstep(0.28, 0.88, dist) * 0.0022 * uDoF;
        vec3 dAcc = col * 0.4;
        dAcc += texture2D(tDiffuse, vUv + vec2(blur, 0.0)).rgb * 0.15;
        dAcc += texture2D(tDiffuse, vUv - vec2(blur, 0.0)).rgb * 0.15;
        dAcc += texture2D(tDiffuse, vUv + vec2(0.0, blur)).rgb * 0.15;
        dAcc += texture2D(tDiffuse, vUv - vec2(0.0, blur)).rgb * 0.15;
        col = dAcc;
      }

      // Lightweight screen-space sun god rays + subtle lens flare
      if (uEnableGodRays > 0.5 && uSunVisible > 0.01) {
        vec2 rayStep = (uSunScreen - vUv) * 0.055;
        vec2 suv = vUv;
        float illum = 0.0;
        for (int i = 0; i < 6; i++) {
          suv += rayStep;
          vec3 s = texture2D(tDiffuse, clamp(suv, 0.0, 1.0)).rgb;
          illum += max(0.0, dot(s, vec3(0.3, 0.59, 0.11)) - 0.78);
        }
        float sunDist = distance(vUv, uSunScreen);
        float flare = exp(-sunDist * 7.5) * 0.18 + exp(-distance(vUv, 1.0 - uSunScreen) * 14.0) * 0.06;
        col += uSunColor * (illum * 0.095 + flare) * uSunVisible;
      }

      // Screen rain droplets sheen when raining
      if (uRain > 0.05) {
        vec2 duv = vUv * vec2(18.0, 10.0) + vec2(0.0, uTime * 2.2);
        vec2 cell = floor(duv);
        vec2 f = fract(duv) - 0.5;
        float rnd = rand(cell);
        float drop = smoothstep(0.18, 0.03, length(f * vec2(1.0, 0.55))) * step(0.92, rnd);
        col += vec3(0.12, 0.15, 0.2) * drop * uRain;
      }

      // Time-of-day LUT-style grading + vignette + subtle film grain
      if (uEnableGrading > 0.5) {
        col = mix(col, col * vec3(1.10, 0.99, 0.87), uGolden * 0.55);
        col = mix(col, col * vec3(0.88, 0.96, 1.14), uNight * 0.55);
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma), col, mix(1.12, 0.88, uRain * 0.6)); // richer day, moody rain
        float vig = smoothstep(0.45, 0.98, dist) * 0.28;
        col *= (1.0 - vig);
        col += (rand(vUv + fract(uTime)) - 0.5) * 0.012;
      }

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class PostFXPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.fallbackMode = false;
    this.gtaoPass = null;
    this.smaaPass = null;
    this.bloomPass = null;
    this.uberPass = null;
    this._sunVec = new THREE.Vector3();

    this.width = window.innerWidth;
    this.height = window.innerHeight;

    safeRun('composer', () => {
      this.composer = new EffectComposer(renderer);
      this.composer.addPass(new RenderPass(scene, camera));

      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.30, 0.48, 0.88);
      this.composer.addPass(this.bloomPass);

      this.uberPass = new ShaderPass(UBER_POST_SHADER);
      this.composer.addPass(this.uberPass);

      this.composer.addPass(new OutputPass());
    });
    if (!this.composer) this.fallbackMode = true;
  }

  _ensureGTAO() {
    if (this.gtaoPass || disabledFeatures.has('gtao') || !this.composer) return;
    this.gtaoPass = safeRun('gtao', () => {
      const p = new GTAOPass(this.scene, this.camera, this.width, this.height);
      p.output = GTAOPass.OUTPUT.Default;
      p.blendIntensity = 0.62;
      this.composer.insertPass(p, 1); // right after RenderPass
      return p;
    }, null);
  }

  _ensureSMAA() {
    if (this.smaaPass || disabledFeatures.has('smaa') || !this.composer) return;
    this.smaaPass = safeRun('smaa', () => {
      const p = new SMAAPass(this.width, this.height);
      const idx = Math.max(1, this.composer.passes.length - 1); // before OutputPass
      this.composer.insertPass(p, idx);
      return p;
    }, null);
  }

  sync(flags) {
    if (this.fallbackMode) return;
    if (flags.gtao) this._ensureGTAO();
    if (this.gtaoPass) this.gtaoPass.enabled = Boolean(flags.gtao && !disabledFeatures.has('gtao'));
    if (this.bloomPass) this.bloomPass.enabled = Boolean(flags.bloom);
    if (flags.smaa) this._ensureSMAA();
    if (this.smaaPass) this.smaaPass.enabled = Boolean(flags.smaa && !disabledFeatures.has('smaa'));
    if (this.uberPass) {
      this.uberPass.uniforms.uEnableGodRays.value = flags.godRays ? 1 : 0;
      this.uberPass.uniforms.uEnableGrading.value = flags.grading ? 1 : 0;
      this.uberPass.uniforms.uEnableSpeedFx.value = flags.speedFx ? 1 : 0;
    }
  }

  setSize(w, h) {
    this.width = w;
    this.height = h;
    if (this.composer) this.composer.setSize(w, h);
    if (this.smaaPass && this.smaaPass.setSize) this.smaaPass.setSize(w, h);
    if (this.gtaoPass && this.gtaoPass.setSize) this.gtaoPass.setSize(w, h);
  }

  updateUniforms(elapsed, car, skyState, rainAmount, camMode, dofEnabled) {
    if (!this.uberPass) return;
    const u = this.uberPass.uniforms;
    u.uTime.value = elapsed;
    u.uSpeedNorm.value = Math.min(1, car.speedKmh / 220);
    u.uNitro.value = car.nitroActive ? 1.0 : 0.0;
    u.uGolden.value = skyState.sunsetFactor || 0;
    u.uNight.value = skyState.nightFactor || 0;
    u.uRain.value = rainAmount;
    u.uSunColor.value.copy(skyState.sunColor);

    // Subtle DoF for cockpit, hood, and orbit cameras
    const wantDoF = dofEnabled && (camMode === 'COCKPIT' || camMode === 'HOOD' || camMode === 'ORBIT');
    u.uDoF.value = wantDoF ? (camMode === 'ORBIT' ? 0.9 : 0.55) : 0.0;

    // Project sun direction onto screen space for god rays & flare
    this._sunVec.copy(skyState.sunDir).multiplyScalar(1000).add(this.camera.position).project(this.camera);
    const inFront = this._sunVec.z < 1.0 && skyState.sunDir.y > -0.05;
    const sx = this._sunVec.x * 0.5 + 0.5;
    const sy = this._sunVec.y * 0.5 + 0.5;
    u.uSunScreen.value.set(sx, sy);
    const edgeFade = inFront
      ? Math.max(0, 1 - Math.max(Math.abs(this._sunVec.x), Math.abs(this._sunVec.y)) * 0.58)
      : 0;
    u.uSunVisible.value = edgeFade * (1 - rainAmount * 0.85) * (1 - skyState.nightFactor * 0.9);
  }

  render() {
    if (this.fallbackMode || !this.composer) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    try {
      this.composer.render();
    } catch (err) {
      console.warn('[PostFX] Falling back to direct render:', err);
      this.fallbackMode = true;
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    if (this.composer && this.composer.renderTarget1) this.composer.renderTarget1.dispose();
    if (this.composer && this.composer.renderTarget2) this.composer.renderTarget2.dispose();
  }
}
