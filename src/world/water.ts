import * as THREE from 'three';
import type { GameConfig } from '../core/config';
import type { SkySystem } from './sky';

export class WaterSystem {
  public readonly mesh: THREE.Mesh;
  private readonly uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uSkyColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uRippleCenter: { value: THREE.Vector2 };
    uRippleTime: { value: number };
  };

  constructor(config: GameConfig) {
    const geo = new THREE.PlaneGeometry(920, 920, 96, 96);
    geo.rotateX(-Math.PI / 2);

    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.3, 0.25, -0.9) },
      uDeepColor: { value: new THREE.Color(config.colors.waterDeep) },
      uShallowColor: { value: new THREE.Color(config.colors.waterShallow) },
      uFogColor: { value: new THREE.Color(config.fog.dawnColor) },
      uFogDensity: { value: config.fog.density },
      uSkyColor: { value: new THREE.Color('#7f9ab0') },
      uSunColor: { value: new THREE.Color('#ffdca8') },
      uRippleCenter: { value: new THREE.Vector2(0, 0) },
      uRippleTime: { value: -10 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWave;
        void main() {
          vec3 p = position;
          float w = sin(p.x * 0.14 + uTime * 0.72) * 0.04
                  + cos(p.z * 0.18 - uTime * 0.56) * 0.032
                  + sin((p.x + p.z) * 0.08 + uTime * 0.35) * 0.025;
          p.y += w;
          vWave = w;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uSkyColor;
        uniform vec3 uSunColor;
        uniform vec2 uRippleCenter;
        uniform float uRippleTime;
        varying vec3 vWorldPos;
        varying float vWave;

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float rx = cos(vWorldPos.x * 0.5 + uTime * 0.85) * 0.038 + sin(vWorldPos.z * 0.8 - uTime * 0.6) * 0.026;
          float rz = sin(vWorldPos.z * 0.6 + uTime * 0.7) * 0.038 + cos(vWorldPos.x * 0.42 + uTime * 0.48) * 0.022;

          // Расширяющиеся круги на воде (лодка / поплавок)
          float rAge = uTime - uRippleTime;
          if (rAge > 0.0 && rAge < 3.6) {
            float d = length(vWorldPos.xz - uRippleCenter);
            float radius = rAge * 2.4;
            float ring = sin((d - radius) * 5.0) * exp(-abs(d - radius) * 1.4) * (1.0 - rAge / 3.6);
            rx += ring * 0.08;
            rz += ring * 0.08;
          }

          vec3 N = normalize(vec3(rx, 1.0, rz));
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.1);

          vec3 base = mix(uDeepColor, uShallowColor, clamp(0.32 + vWave * 2.4, 0.0, 0.7));
          vec3 refl = mix(uSkyColor, uFogColor, 0.48);
          vec3 color = mix(base, refl, clamp(fresnel * 0.8 + 0.12, 0.0, 0.9));

          vec3 H = normalize(normalize(uSunDir) + V);
          color += uSunColor * (pow(max(dot(N, H), 0.0), 120.0) * 0.9 + pow(max(dot(N, H), 0.0), 18.0) * 0.14);

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 1.5));
          color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = 0;
  }

  public triggerRipple(x: number, z: number, time: number): void {
    this.uniforms.uRippleCenter.value.set(x, z);
    this.uniforms.uRippleTime.value = time;
  }

  public update(time: number, sky: SkySystem): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uSunDir.value.copy(sky.sunDirection);
    this.uniforms.uFogColor.value.copy(sky.fogColor);
    this.uniforms.uFogDensity.value = sky.fogDensity;
  }
}
