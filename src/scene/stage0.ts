import * as THREE from 'three';
import type { GameConfig } from '../core/config';

export interface Stage0Handles {
  scene: THREE.Scene;
  sunDirection: THREE.Vector3;
  lanternLight: THREE.PointLight;
  update: (time: number, dt: number, cameraPos: THREE.Vector3) => void;
  setLanternOn: (on: boolean) => void;
  getPierBounds: () => { minX: number; maxX: number; minZ: number; maxZ: number; floorY: number };
}

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5a4a3c';
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededNoise(1042);
  for (let i = 0; i < 180; i++) {
    const y = rand() * 256;
    const h = 1 + rand() * 2.5;
    const shade = 68 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgba(${shade}, ${shade - 12}, ${shade - 22}, ${0.18 + rand() * 0.25})`;
    ctx.fillRect(0, y, 256, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createMistWispTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 64, 12, 128, 64, 118);
  grad.addColorStop(0, 'rgba(232, 239, 244, 0.34)');
  grad.addColorStop(0.5, 'rgba(218, 228, 236, 0.16)');
  grad.addColorStop(1, 'rgba(218, 228, 236, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 228, 170, 0.95)');
  grad.addColorStop(0.35, 'rgba(255, 178, 92, 0.45)');
  grad.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSkyDome(sunDirection: THREE.Vector3, fogColor: THREE.Color): THREE.Mesh {
  const geo = new THREE.SphereGeometry(520, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uZenithColor: { value: new THREE.Color('#28415c') },
      uMidColor: { value: new THREE.Color('#7894aa') },
      uHorizonColor: { value: fogColor.clone() },
      uSunColor: { value: new THREE.Color('#ffd9a8') },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform float uTime;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
        col = mix(col, uZenithColor, smoothstep(0.28, 0.92, h));

        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        float glow = pow(sunAmt, 10.0) * 0.42;
        float disk = smoothstep(0.9965, 0.9988, sunAmt) * 0.95;
        col += uSunColor * (glow + disk);

        // Мягкие утренние облачные полосы
        float band = sin(dir.x * 5.0 + dir.z * 3.0 + uTime * 0.025) * 0.5 + 0.5;
        float cloudMask = smoothstep(0.05, 0.25, h) * (1.0 - smoothstep(0.28, 0.56, h));
        col = mix(col, mix(uHorizonColor, uSunColor, 0.25), band * cloudMask * 0.16);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function buildWater(config: GameConfig, sunDirection: THREE.Vector3, fogColor: THREE.Color): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(680, 680, 96, 96);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDirection.clone().normalize() },
      uDeepColor: { value: new THREE.Color(config.colors.waterDeep) },
      uShallowColor: { value: new THREE.Color(config.colors.waterShallow) },
      uFogColor: { value: fogColor.clone() },
      uFogDensity: { value: config.fog.density },
      uSkyColor: { value: new THREE.Color('#95adbf') },
      uSunColor: { value: new THREE.Color('#ffddb0') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vec3 p = position;
        float w1 = sin(p.x * 0.16 + uTime * 0.7) * 0.045;
        float w2 = cos(p.z * 0.21 - uTime * 0.55) * 0.035;
        float w3 = sin((p.x + p.z) * 0.09 + uTime * 0.35) * 0.03;
        p.y += w1 + w2 + w3;
        vWave = w1 + w2;
        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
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
      varying vec3 vWorldPos;
      varying float vWave;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float rx = cos(vWorldPos.x * 0.55 + uTime * 0.9) * 0.04 + sin(vWorldPos.z * 0.85 - uTime * 0.65) * 0.03;
        float rz = sin(vWorldPos.z * 0.65 + uTime * 0.75) * 0.04 + cos(vWorldPos.x * 0.45 + uTime * 0.5) * 0.025;
        vec3 N = normalize(vec3(rx, 1.0, rz));

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        float distFromPier = length(vWorldPos.xz - vec2(0.0, 2.0));
        float shallowMask = 1.0 - smoothstep(4.0, 48.0, distFromPier);
        vec3 base = mix(uDeepColor, uShallowColor, shallowMask * 0.55);

        vec3 skyRefl = mix(uSkyColor, uFogColor, 0.45);
        vec3 color = mix(base, skyRefl, clamp(fresnel * 0.78 + 0.12, 0.0, 0.88));

        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(N, H), 0.0), 120.0) * 0.85;
        float softSpec = pow(max(dot(N, H), 0.0), 18.0) * 0.16;
        color += uSunColor * (spec + softSpec);

        // Лёгкий тон волн
        color += vec3(0.02, 0.03, 0.035) * vWave * 4.0;

        // Общий туман по расстоянию
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
        color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  return mesh;
}

function buildMountainRing(
  radius: number,
  heightBase: number,
  heightVar: number,
  colorHex: string,
  seed: number,
  segments = 128
): THREE.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const rand = seededNoise(seed);
  const phase1 = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  const phase3 = rand() * Math.PI * 2;

  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const ridge =
      Math.sin(t * 3 + phase1) * 0.42 +
      Math.sin(t * 7 + phase2) * 0.28 +
      Math.sin(t * 13 + phase3) * 0.16 +
      0.55;
    const yTop = heightBase + Math.max(0.08, ridge) * heightVar;
    const x = Math.cos(t) * radius;
    const z = Math.sin(t) * radius;

    positions.push(x, -4, z);
    positions.push(x, yTop, z);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    side: THREE.DoubleSide,
    fog: true,
  });

  return new THREE.Mesh(geo, mat);
}

function buildPier(): { group: THREE.Group; bounds: { minX: number; maxX: number; minZ: number; maxZ: number; floorY: number } } {
  const group = new THREE.Group();
  const woodTex = createWoodTexture();
  const plankMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.88,
    metalness: 0.04,
    color: '#9e8b76',
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.92,
    metalness: 0.02,
    color: '#5a4a3c',
  });

  const floorY = 0.65;
  const pierWidth = 3.2;
  const pierLength = 14.0;
  const plankGeo = new THREE.BoxGeometry(pierWidth, 0.09, 0.34);

  // Доски настила
  const count = Math.floor(pierLength / 0.38);
  for (let i = 0; i < count; i++) {
    const plank = new THREE.Mesh(plankGeo, plankMat);
    plank.position.set(0, floorY, 6 - i * 0.38);
    plank.receiveShadow = true;
    plank.castShadow = true;
    group.add(plank);
  }

  // Продольные балки
  const beamGeo = new THREE.BoxGeometry(0.18, 0.2, pierLength);
  for (const bx of [-1.25, 0, 1.25]) {
    const beam = new THREE.Mesh(beamGeo, darkWoodMat);
    beam.position.set(bx, floorY - 0.14, -1.0);
    group.add(beam);
  }

  // Опорные сваи
  const pilingGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.2, 10);
  for (let z = 5.4; z >= -7.4; z -= 3.2) {
    for (const px of [-1.35, 1.35]) {
      const post = new THREE.Mesh(pilingGeo, darkWoodMat);
      post.position.set(px, -0.58, z);
      group.add(post);
    }
  }

  // Низкие тумбы по краям
  const bollardGeo = new THREE.CylinderGeometry(0.09, 0.1, 0.85, 10);
  for (const bz of [4.2, -0.6, -6.2]) {
    for (const bx of [-1.42, 1.42]) {
      const bollard = new THREE.Mesh(bollardGeo, darkWoodMat);
      bollard.position.set(bx, floorY + 0.35, bz);
      group.add(bollard);
    }
  }

  return {
    group,
    bounds: {
      minX: -1.35,
      maxX: 1.35,
      minZ: -6.8,
      maxZ: 5.5,
      floorY,
    },
  };
}

function buildStoneLantern(lanternColorHex: string): {
  group: THREE.Group;
  light: THREE.PointLight;
  flame: THREE.Mesh;
  glow: THREE.Sprite;
} {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#6e726d',
    roughness: 0.94,
    metalness: 0.02,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.18, 6), stoneMat);
  base.position.y = 0.09;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.72, 6), stoneMat);
  shaft.position.y = 0.54;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.1, 6), stoneMat);
  plate.position.y = 0.94;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.22, 6), stoneMat);
  roof.position.y = 1.28;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), stoneMat);
  finial.position.y = 1.42;

  const flameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(lanternColorHex),
  });
  const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 6), flameMat);
  flame.position.y = 1.1;

  const light = new THREE.PointLight(lanternColorHex, 3.6, 12, 2);
  light.position.set(0, 1.12, 0);

  const glowMat = new THREE.SpriteMaterial({
    map: createGlowTexture(),
    color: new THREE.Color(lanternColorHex),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 1.12, 0);
  glow.scale.set(1.5, 1.5, 1);

  group.add(base, shaft, plate, flame, roof, finial, light, glow);
  return { group, light, flame, glow };
}

function buildToriiGate(vermilionHex: string): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(vermilionHex),
    roughness: 0.52,
    metalness: 0.08,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#222226',
    roughness: 0.65,
    metalness: 0.1,
  });

  // Колонны (хасира)
  const pillarGeo = new THREE.CylinderGeometry(0.42, 0.52, 11.2, 18);
  const footGeo = new THREE.CylinderGeometry(0.62, 0.72, 1.4, 16);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, redMat);
    pillar.position.set(side * 4.4, 5.1, 0);
    pillar.rotation.z = -side * 0.028;

    const foot = new THREE.Mesh(footGeo, darkMat);
    foot.position.set(side * 4.55, 0.25, 0);

    group.add(pillar, foot);
  }

  // Нижняя перекладина (нуки)
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.58, 0.42), redMat);
  nuki.position.set(0, 7.6, 0);

  // Верхняя балка (симаки)
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.7, 0.85), redMat);
  shimaki.position.set(0, 10.2, 0);

  // Венчающая балка (касаги)
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.55, 1.15), darkMat);
  kasagi.position.set(0, 10.75, 0);

  // Табличка (гакудзука)
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.0, 0.26), darkMat);
  plaque.position.set(0, 8.9, 0.12);

  group.add(nuki, shimaki, kasagi, plaque);
  return group;
}

export function createStage0Scene(config: GameConfig): Stage0Handles {
  const scene = new THREE.Scene();
  const fogColor = new THREE.Color(config.fog.dawnColor);
  scene.background = fogColor.clone();
  scene.fog = new THREE.FogExp2(fogColor.getHex(), config.fog.density);

  const sunDirection = new THREE.Vector3(0.32, 0.22, -0.92).normalize();

  // Небо и освещение
  const skyDome = buildSkyDome(sunDirection, fogColor);
  scene.add(skyDome);

  const hemiLight = new THREE.HemisphereLight('#c8dce8', '#3c4d59', 0.92);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#ffddb0', 1.65);
  sunLight.position.copy(sunDirection).multiplyScalar(80);
  scene.add(sunLight);

  // Вода
  const water = buildWater(config, sunDirection, fogColor);
  scene.add(water);

  // Многослойные силуэты гор в дымке
  scene.add(buildMountainRing(145, 8, 36, '#5c7285', 11));
  scene.add(buildMountainRing(230, 18, 62, '#7d92a3', 29));

  // Причал
  const pier = buildPier();
  scene.add(pier.group);

  // Каменный фонарь на краю причала
  const lantern = buildStoneLantern(config.colors.lanternWarm);
  lantern.group.position.set(1.22, pier.bounds.floorY, -5.85);
  scene.add(lantern.group);

  // Главный ориентир — красные тории в воде
  const torii = buildToriiGate(config.colors.toriiVermilion);
  torii.position.set(0, 0, -44);
  scene.add(torii);

  // Плывущие клочья утреннего тумана
  const mistTex = createMistWispTexture();
  const mistRand = seededNoise(777);
  const wisps: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; speed: number; phase: number }> = [];
  for (let i = 0; i < 20; i++) {
    const mat = new THREE.SpriteMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.28 + mistRand() * 0.22,
      depthWrite: false,
      color: fogColor,
    });
    const sprite = new THREE.Sprite(mat);
    const x = (mistRand() - 0.5) * 90;
    const y = 1.4 + mistRand() * 4.5;
    const z = -12 - mistRand() * 78;
    const scale = 18 + mistRand() * 26;
    sprite.position.set(x, y, z);
    sprite.scale.set(scale, scale * 0.48, 1);
    scene.add(sprite);
    wisps.push({
      sprite,
      baseX: x,
      baseY: y,
      baseZ: z,
      speed: 0.4 + mistRand() * 0.8,
      phase: mistRand() * Math.PI * 2,
    });
  }

  let lanternOn = true;

  const setLanternOn = (on: boolean) => {
    lanternOn = on;
    lantern.light.visible = on;
    lantern.glow.visible = on;
    (lantern.flame.material as THREE.MeshBasicMaterial).color.set(
      on ? config.colors.lanternWarm : '#4a433d'
    );
  };

  const update = (time: number, _dt: number, cameraPos: THREE.Vector3) => {
    const skyUniforms = (skyDome.material as THREE.ShaderMaterial).uniforms;
    skyUniforms.uTime.value = time;
    skyDome.position.copy(cameraPos);

    const waterUniforms = (water.material as THREE.ShaderMaterial).uniforms;
    waterUniforms.uTime.value = time;

    if (lanternOn) {
      const flicker = 0.92 + Math.sin(time * 7.2) * 0.05 + Math.sin(time * 13.5) * 0.03;
      lantern.light.intensity = 3.6 * flicker;
      lantern.glow.material.opacity = 0.65 * flicker;
    }

    const windSpeed = config.wind.speed;
    for (let i = 0; i < wisps.length; i++) {
      const w = wisps[i];
      w.sprite.position.x = w.baseX + Math.sin(time * 0.08 * w.speed * windSpeed + w.phase) * 9.0;
      w.sprite.position.y = w.baseY + Math.cos(time * 0.14 + w.phase) * 0.35;
    }
  };

  return {
    scene,
    sunDirection,
    lanternLight: lantern.light,
    update,
    setLanternOn,
    getPierBounds: () => pier.bounds,
  };
}
