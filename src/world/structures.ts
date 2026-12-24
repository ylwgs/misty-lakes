import * as THREE from 'three';
import type { WorldLayout, WorldObjects } from '../core/worldTypes';

export interface StructuresResult {
  group: THREE.Group;
  lanternLights: THREE.PointLight[];
  lanternGlows: THREE.Sprite[];
  lanternFlames: THREE.Mesh[];
  bellMesh: THREE.Group;
  waterfallMesh: THREE.Mesh;
  campfireLight: THREE.PointLight;
  update: (time: number, lanternsOn: boolean) => void;
}

function createGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, 'rgba(255, 224, 158, 0.95)');
  g.addColorStop(0.4, 'rgba(255, 175, 85, 0.45)');
  g.addColorStop(1, 'rgba(255, 145, 50, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildTorii(vermilion: string): THREE.Group {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: vermilion, roughness: 0.52, metalness: 0.06 });
  const dark = new THREE.MeshStandardMaterial({ color: '#222428', roughness: 0.7 });

  const pillarGeo = new THREE.CylinderGeometry(0.42, 0.52, 11.2, 14);
  const footGeo = new THREE.CylinderGeometry(0.62, 0.72, 1.5, 12);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, red);
    p.position.set(s * 4.4, 5.1, 0);
    p.rotation.z = -s * 0.028;
    const f = new THREE.Mesh(footGeo, dark);
    f.position.set(s * 4.55, 0.25, 0);
    g.add(p, f);
  }
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.58, 0.42), red);
  nuki.position.set(0, 7.6, 0);
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.7, 0.85), red);
  shimaki.position.set(0, 10.2, 0);
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.55, 1.15), dark);
  kasagi.position.set(0, 10.75, 0);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.0, 0.26), dark);
  plaque.position.set(0, 8.9, 0.12);
  g.add(nuki, shimaki, kasagi, plaque);
  return g;
}

function buildHouse(kind: 'house' | 'teahouse' | 'shrine'): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#534032', roughness: 0.9 });
  const plaster = new THREE.MeshStandardMaterial({ color: '#d7cfc0', roughness: 0.92 });
  const thatch = new THREE.MeshStandardMaterial({
    color: kind === 'shrine' ? '#6c2f26' : '#5e503d',
    roughness: 0.96,
  });
  const shoji = new THREE.MeshBasicMaterial({ color: '#f5cfa0' });
  const norenMat = new THREE.MeshStandardMaterial({ color: '#2b4764', roughness: 0.9, side: THREE.DoubleSide });

  const w = kind === 'shrine' ? 4.4 : kind === 'teahouse' ? 7.8 : 6.8;
  const d = kind === 'shrine' ? 4.2 : 5.4;
  const h = kind === 'shrine' ? 3.0 : 3.2;

  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.55, d + 1.0), new THREE.MeshStandardMaterial({ color: '#616663', roughness: 0.95 }));
  base.position.y = 0.25;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), kind === 'shrine' ? wood : plaster);
  body.position.y = 0.55 + h * 0.5;

  // Двускатная соломенная крыша
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.85, 2.6, 4), thatch);
  roof.position.y = 0.55 + h + 1.15;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.05, 0.95, 0.92);

  // Светящееся окно сёдзи
  const windowMesh = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.42, 1.45), shoji);
  windowMesh.position.set(0, 1.85, d * 0.5 + 0.04);

  g.add(base, body, roof, windowMesh);

  // Занавеска норэн для чайного домика и домов деревни
  if (kind !== 'shrine') {
    const noren = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.72), norenMat);
    noren.position.set(0, 2.55, d * 0.5 + 0.42);
    g.add(noren);
  }
  return g;
}

export function buildStructures(
  layout: WorldLayout,
  objects: WorldObjects,
  vermilion: string,
  lanternWarm: string
): StructuresResult {
  const group = new THREE.Group();
  const glowTex = createGlowTexture();

  const pierWood = new THREE.MeshStandardMaterial({ color: '#6c5845', roughness: 0.9 });
  const darkWood = new THREE.MeshStandardMaterial({ color: '#45372c', roughness: 0.94 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#6c706b', roughness: 0.95 });

  // Причалы
  for (const p of layout.piers) {
    const pg = new THREE.Group();
    pg.position.set(p.x, 0, p.z);
    pg.rotation.y = p.yaw;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(p.width, 0.14, p.length), pierWood);
    deck.position.y = 0.65;
    pg.add(deck);
    const pilGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.0, 8);
    for (let dz = -p.length * 0.42; dz <= p.length * 0.42; dz += 4.2) {
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(pilGeo, darkWood);
        post.position.set(side * (p.width * 0.43), -0.4, dz);
        pg.add(post);
      }
    }
    group.add(pg);
  }

  // Мосты (включая красный выгнутый мост в Кленовом ущелье)
  for (const b of layout.bridges) {
    const bg = new THREE.Group();
    bg.position.set(b.x, 0.6, b.z);
    bg.rotation.y = b.yaw;
    const mat = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.62 });
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const t = i / (segs - 1) - 0.5;
      const arcY = Math.cos(t * Math.PI) * 1.9;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.18, b.length / segs + 0.15), mat);
      plank.position.set(0, arcY, t * b.length);
      plank.rotation.x = Math.sin(t * Math.PI) * 0.35;
      bg.add(plank);
    }
    group.add(bg);
  }

  // Дома деревни и святилище на островке
  for (const h of objects.houses) {
    const hm = buildHouse(h.kind);
    hm.position.set(h.x, h.y, h.z);
    hm.rotation.y = h.rotY;
    hm.scale.setScalar(h.scale);
    group.add(hm);
  }

  // Тории (водные и Тысяча ворот)
  for (const t of objects.toriiGates) {
    const tm = buildTorii(vermilion);
    tm.position.set(t.x, t.y, t.z);
    tm.rotation.y = t.rotY;
    tm.scale.setScalar(t.scale);
    group.add(tm);
  }

  // Камни
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  for (const r of objects.rocks) {
    const rm = new THREE.Mesh(rockGeo, stoneMat);
    rm.position.set(r.x, r.y, r.z);
    rm.scale.set(r.scaleX, r.scaleY, r.scaleZ);
    rm.rotation.y = r.rotY;
    group.add(rm);
  }

  // Каменные фонари
  const lanternLights: THREE.PointLight[] = [];
  const lanternGlows: THREE.Sprite[] = [];
  const lanternFlames: THREE.Mesh[] = [];
  for (const l of objects.lanterns) {
    const lg = new THREE.Group();
    lg.position.set(l.x, l.y, l.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.2, 6), stoneMat);
    base.position.y = 0.1;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.72, 6), stoneMat);
    shaft.position.y = 0.56;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.24, 6), stoneMat);
    roof.position.y = 1.28;
    const flame = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.22, 6),
      new THREE.MeshBasicMaterial({ color: lanternWarm })
    );
    flame.position.y = 1.08;
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: lanternWarm,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    glow.position.y = 1.1;
    glow.scale.set(1.8, 1.8, 1);
    lg.add(base, shaft, flame, roof, glow);

    // Чтобы не перегружать шейдеры, динамические PointLight ставим только на первые 4 фонаря
    if (lanternLights.length < 4) {
      const pt = new THREE.PointLight(lanternWarm, 4.2, 16, 2);
      pt.position.y = 1.15;
      lg.add(pt);
      lanternLights.push(pt);
    }

    lanternGlows.push(glow);
    lanternFlames.push(flame);
    group.add(lg);
  }

  // Храмовый колокол на вершине Тысячи ворот
  const bellMesh = new THREE.Group();
  bellMesh.position.set(layout.bell.x, 34.5, layout.bell.z);
  const bronzeMat = new THREE.MeshStandardMaterial({ color: '#3f4a45', roughness: 0.45, metalness: 0.7 });
  const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.95, 2.0, 18), bronzeMat);
  bellBody.position.y = 2.0;
  const bellFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.2, 0.28), darkWood);
  bellFrameL.position.set(-1.3, 2.1, 0);
  const bellFrameR = bellFrameL.clone();
  bellFrameR.position.x = 1.3;
  const bellBeam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 0.35), darkWood);
  bellBeam.position.set(0, 4.1, 0);
  bellMesh.add(bellBody, bellFrameL, bellFrameR, bellBeam);
  group.add(bellMesh);

  // Водопад
  const wfMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float streak = sin(vUv.x * 26.0) * 0.5 + 0.5;
        float flow = sin(vUv.y * 20.0 + uTime * 7.5 + streak * 2.0) * 0.5 + 0.5;
        float alpha = (0.35 + flow * 0.38) * smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
        vec3 col = mix(vec3(0.62, 0.78, 0.88), vec3(0.92, 0.96, 1.0), flow);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const waterfallMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(layout.waterfall.width, layout.waterfall.height),
    wfMat
  );
  waterfallMesh.position.set(layout.waterfall.x, layout.waterfall.height * 0.5 - 1, layout.waterfall.z);
  group.add(waterfallMesh);

  // Костёр на берегу у Кирихамы
  const campfireLight = new THREE.PointLight('#ff9d4a', 5.0, 14, 2);
  campfireLight.position.set(layout.campfire.x, 1.9, layout.campfire.z);
  group.add(campfireLight);
  const fireCore = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.7, 7),
    new THREE.MeshBasicMaterial({ color: '#ffb85c' })
  );
  fireCore.position.set(layout.campfire.x, 1.75, layout.campfire.z);
  group.add(fireCore);

  // Листья и цветы лотоса
  const padGeo = new THREE.CircleGeometry(0.8, 12);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({ color: '#3f623c', roughness: 0.7 });
  const lotusMat = new THREE.MeshBasicMaterial({ color: '#f2b8c9' });
  const lotusGeo = new THREE.ConeGeometry(0.24, 0.25, 6);
  for (const lp of objects.lotusPads) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(lp.x, 0.06, lp.z);
    pad.scale.setScalar(lp.scale);
    group.add(pad);
    if (lp.hasFlower) {
      const fl = new THREE.Mesh(lotusGeo, lotusMat);
      fl.position.set(lp.x, 0.16, lp.z);
      fl.rotation.x = Math.PI;
      group.add(fl);
    }
  }

  return {
    group,
    lanternLights,
    lanternGlows,
    lanternFlames,
    bellMesh,
    waterfallMesh,
    campfireLight,
    update(time: number, lanternsOn: boolean) {
      (waterfallMesh.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      const flicker = 0.9 + Math.sin(time * 6.8) * 0.06 + Math.sin(time * 12.2) * 0.04;
      campfireLight.intensity = 5.0 * flicker;
      fireCore.scale.y = 0.9 + Math.sin(time * 10.5) * 0.16;

      for (let i = 0; i < lanternLights.length; i++) {
        lanternLights[i].visible = lanternsOn;
        lanternLights[i].intensity = 4.2 * flicker;
      }
      for (let i = 0; i < lanternGlows.length; i++) {
        lanternGlows[i].visible = lanternsOn;
        lanternGlows[i].material.opacity = 0.65 * flicker;
      }
      for (let i = 0; i < lanternFlames.length; i++) {
        (lanternFlames[i].material as THREE.MeshBasicMaterial).color.set(
          lanternsOn ? lanternWarm : '#4a433d'
        );
      }
    },
  };
}
