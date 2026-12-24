import * as THREE from 'three';
import type { GameConfig } from '../core/config';
import type { WeatherMode } from '../core/worldTypes';

export class SkySystem {
  public readonly skyMesh: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunDirection = new THREE.Vector3();
  public readonly fogColor = new THREE.Color();
  public fogDensity = 0.008;

  private readonly uniforms: {
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uNightFactor: { value: number };
    uTime: { value: number };
  };

  private readonly cDawnZenith = new THREE.Color('#2d4360');
  private readonly cDayZenith = new THREE.Color('#3e6c96');
  private readonly cDuskZenith = new THREE.Color('#393354');
  private readonly cNightZenith = new THREE.Color('#0c1424');

  private readonly cDawnHorizon = new THREE.Color('#d2c8be');
  private readonly cDayHorizon = new THREE.Color('#bfd0dc');
  private readonly cDuskHorizon = new THREE.Color('#df9f7b');
  private readonly cNightHorizon = new THREE.Color('#192436');

  private readonly cSunWarm = new THREE.Color('#ffd49a');
  private readonly cSunDay = new THREE.Color('#fff5e0');
  private readonly cMoon = new THREE.Color('#b6cae8');

  private readonly config: GameConfig;
  private readonly tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene, config: GameConfig) {
    this.config = config;
    this.cDawnHorizon.set(config.fog.dawnColor);
    this.cDayHorizon.set(config.fog.dayColor);
    this.cDuskHorizon.set(config.fog.duskColor);
    this.cNightHorizon.set(config.fog.nightColor);

    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0.3, 0.25, -0.9) },
      uZenithColor: { value: this.cDawnZenith.clone() },
      uMidColor: { value: new THREE.Color('#6f8ca6') },
      uHorizonColor: { value: this.cDawnHorizon.clone() },
      uSunColor: { value: this.cSunWarm.clone() },
      uNightFactor: { value: 0 },
      uTime: { value: 0 },
    };

    const geo = new THREE.SphereGeometry(780, 48, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        uniform float uTime;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);

          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenithColor, smoothstep(0.22, 0.88, h));

          float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * (pow(sunAmt, 9.0) * 0.36 + smoothstep(0.9968, 0.9989, sunAmt) * 0.95);

          // Мягкие облачные полосы
          float band = sin(d.x * 4.5 + d.z * 3.2 + uTime * 0.015) * 0.5 + 0.5;
          float cloudMask = smoothstep(0.04, 0.22, h) * (1.0 - smoothstep(0.28, 0.62, h));
          col = mix(col, mix(uHorizonColor, uSunColor, 0.22), band * cloudMask * (0.17 - uNightFactor * 0.1));

          // Звёзды ночью
          if (uNightFactor > 0.05 && h > 0.06) {
            vec2 starUv = floor(d.xz / max(0.15, h) * 180.0);
            float s = hash(starUv);
            if (s > 0.9945) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + s * 900.0);
              col += vec3(0.85, 0.91, 1.0) * twinkle * uNightFactor * smoothstep(0.06, 0.32, h);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(geo, mat);
    scene.add(this.skyMesh);

    this.hemiLight = new THREE.HemisphereLight('#c8dce8', '#3c4d59', 0.9);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#ffddb0', 1.5);
    scene.add(this.sunLight);
  }

  public update(
    scene: THREE.Scene,
    time: number,
    hour: number,
    weather: WeatherMode,
    fogScale: number,
    cameraPos: THREE.Vector3
  ): void {
    // Положение солнца (рассвет ~6, полдень ~12, закат ~18)
    const angle = ((hour - 6) / 12) * Math.PI;
    const elevation = Math.sin(angle);
    const azim = Math.cos(angle);
    this.sunDirection.set(azim * 0.65 + 0.22, Math.max(-0.25, elevation * 0.85), -0.78).normalize();

    let night = 0;
    if (hour >= 5 && hour < 8.5) {
      const t = (hour - 5) / 3.5;
      this.uniforms.uZenithColor.value.lerpColors(this.cNightZenith, this.cDawnZenith, Math.min(1, t * 2.2));
      this.fogColor.lerpColors(this.cNightHorizon, this.cDawnHorizon, Math.min(1, t * 2.2));
      this.uniforms.uSunColor.value.lerpColors(this.cMoon, this.cSunWarm, Math.min(1, t * 1.8));
      night = Math.max(0, 0.55 - t * 1.9);
    } else if (hour >= 8.5 && hour < 16.5) {
      const t = Math.sin(((hour - 8.5) / 8) * Math.PI);
      this.uniforms.uZenithColor.value.lerpColors(this.cDawnZenith, this.cDayZenith, t);
      this.fogColor.lerpColors(this.cDawnHorizon, this.cDayHorizon, t);
      this.uniforms.uSunColor.value.lerpColors(this.cSunWarm, this.cSunDay, t);
      night = 0;
    } else if (hour >= 16.5 && hour < 20.5) {
      const t = (hour - 16.5) / 4.0;
      if (t < 0.55) {
        const k = t / 0.55;
        this.uniforms.uZenithColor.value.lerpColors(this.cDayZenith, this.cDuskZenith, k);
        this.fogColor.lerpColors(this.cDayHorizon, this.cDuskHorizon, k);
        this.uniforms.uSunColor.value.lerpColors(this.cSunDay, this.cSunWarm, k);
        night = k * 0.2;
      } else {
        const k = (t - 0.55) / 0.45;
        this.uniforms.uZenithColor.value.lerpColors(this.cDuskZenith, this.cNightZenith, k);
        this.fogColor.lerpColors(this.cDuskHorizon, this.cNightHorizon, k);
        this.uniforms.uSunColor.value.lerpColors(this.cSunWarm, this.cMoon, k);
        night = 0.2 + k * 0.8;
      }
    } else {
      this.uniforms.uZenithColor.value.copy(this.cNightZenith);
      this.fogColor.copy(this.cNightHorizon);
      this.uniforms.uSunColor.value.copy(this.cMoon);
      night = 1;
    }

    // Погода влияет на плотность и оттенок дымки
    let weatherDensity = 1.0;
    if (weather === 'mist') {
      weatherDensity = 1.24;
      this.fogColor.lerp(this.tmpColor.set('#d2dde6'), 0.16);
    } else if (weather === 'rain') {
      weatherDensity = 1.32;
      this.fogColor.lerp(this.tmpColor.set('#647480'), 0.42);
      this.uniforms.uZenithColor.value.lerp(this.tmpColor.set('#3d4b57'), 0.48);
    }

    // Чем выше игрок, тем прозрачнее туман (с Вершины открывается море облаков)
    const altitudeFactor = Math.max(0.45, 1 - Math.max(0, cameraPos.y - 8) / 140);
    this.fogDensity = this.config.fog.density * weatherDensity * fogScale * altitudeFactor;

    this.uniforms.uHorizonColor.value.copy(this.fogColor);
    this.uniforms.uMidColor.value.lerpColors(this.fogColor, this.uniforms.uZenithColor.value, 0.48);
    this.uniforms.uSunDir.value.copy(this.sunDirection);
    this.uniforms.uNightFactor.value = night;
    this.uniforms.uTime.value = time;

    this.skyMesh.position.copy(cameraPos);

    scene.background = this.fogColor;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(this.fogColor);
      scene.fog.density = this.fogDensity;
    }

    const dayLight = 1 - night;
    this.sunLight.position.copy(cameraPos).addScaledVector(this.sunDirection, 140);
    this.sunLight.color.copy(this.uniforms.uSunColor.value);
    this.sunLight.intensity = (weather === 'rain' ? 0.55 : 1.55) * dayLight + 0.35 * night;
    this.hemiLight.intensity = (weather === 'rain' ? 0.65 : 0.92) * dayLight + 0.28 * night;
  }
}
