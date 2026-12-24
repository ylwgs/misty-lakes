import * as THREE from 'three';
import type { WeatherMode } from '../core/worldTypes';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createMistTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 64, 12, 128, 64, 118);
  g.addColorStop(0, 'rgba(232, 239, 245, 0.3)');
  g.addColorStop(0.5, 'rgba(218, 228, 236, 0.14)');
  g.addColorStop(1, 'rgba(218, 228, 236, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class AtmosphereSystem {
  public readonly group = new THREE.Group();
  private readonly wisps: Array<{ sprite: THREE.Sprite; bx: number; by: number; bz: number; phase: number; speed: number }> = [];
  private readonly fireflies: THREE.Points;
  private readonly petals: THREE.Points;
  private readonly rain: THREE.LineSegments;
  private readonly cranes: THREE.Group[] = [];
  private readonly fishShadows: THREE.Mesh[] = [];

  constructor() {
    const rand = seeded(4041);

    // Плывущие клочья тумана над озером
    const mistTex = createMistTexture();
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({
        map: mistTex,
        transparent: true,
        opacity: 0.24 + rand() * 0.2,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const x = (rand() - 0.5) * 260;
      const y = 2.0 + rand() * 6.0;
      const z = -150 + rand() * 210;
      const sc = 24 + rand() * 34;
      sp.position.set(x, y, z);
      sp.scale.set(sc, sc * 0.45, 1);
      this.group.add(sp);
      this.wisps.push({ sprite: sp, bx: x, by: y, bz: z, phase: rand() * Math.PI * 2, speed: 0.4 + rand() * 0.7 });
    }

    // Светлячки над Лотосовым прудом и у берега
    const ffCount = 70;
    const ffPos = new Float32Array(ffCount * 3);
    for (let i = 0; i < ffCount; i++) {
      const nearLotus = i < 45;
      ffPos[i * 3] = nearLotus ? -168 + (rand() - 0.5) * 44 : (rand() - 0.5) * 60;
      ffPos[i * 3 + 1] = 0.8 + rand() * 3.0;
      ffPos[i * 3 + 2] = nearLotus ? -72 + (rand() - 0.5) * 40 : 22 + rand() * 34;
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    this.fireflies = new THREE.Points(
      ffGeo,
      new THREE.PointsMaterial({ color: '#e8ff9c', size: 0.35, transparent: true, opacity: 0.0, depthWrite: false })
    );
    this.group.add(this.fireflies);

    // Лепестки сакуры / листья клёна
    const pCount = 120;
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = -128 + (rand() - 0.5) * 140;
      pPos[i * 3 + 1] = 1.0 + rand() * 14.0;
      pPos[i * 3 + 2] = 10 + (rand() - 0.5) * 120;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.petals = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: '#f7cad4', size: 0.24, transparent: true, opacity: 0.78, depthWrite: false })
    );
    this.group.add(this.petals);

    // Дождь (тонкие косые линии вокруг игрока)
    const rCount = 260;
    const rPos = new Float32Array(rCount * 6);
    for (let i = 0; i < rCount; i++) {
      const x = (rand() - 0.5) * 52;
      const y = rand() * 24;
      const z = (rand() - 0.5) * 52;
      rPos[i * 6] = x;
      rPos[i * 6 + 1] = y;
      rPos[i * 6 + 2] = z;
      rPos[i * 6 + 3] = x + 0.12;
      rPos[i * 6 + 4] = y - 1.1;
      rPos[i * 6 + 5] = z;
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    this.rain = new THREE.LineSegments(
      rGeo,
      new THREE.LineBasicMaterial({ color: '#c8dce8', transparent: true, opacity: 0.42 })
    );
    this.rain.visible = false;
    this.group.add(this.rain);

    // Силуэты журавлей на рассвете
    const craneMat = new THREE.MeshBasicMaterial({ color: '#f0ece4', side: THREE.DoubleSide });
    const wingGeo = new THREE.PlaneGeometry(2.2, 0.48);
    for (let i = 0; i < 4; i++) {
      const cg = new THREE.Group();
      const l = new THREE.Mesh(wingGeo, craneMat);
      l.position.x = -0.9;
      l.rotation.x = Math.PI / 2;
      const r = new THREE.Mesh(wingGeo, craneMat);
      r.position.x = 0.9;
      r.rotation.x = Math.PI / 2;
      cg.add(l, r);
      cg.position.set(-20 + i * 7, 36 + i * 2, -65 - i * 8);
      this.group.add(cg);
      this.cranes.push(cg);
    }

    // Тени карпов в воде рядом с причалом
    const fGeo = new THREE.EllipseCurve(0, 0, 0.25, 0.65, 0, Math.PI * 2, false, 0);
    const fShape = new THREE.Shape(fGeo.getPoints(10));
    const fMeshGeo = new THREE.ShapeGeometry(fShape);
    fMeshGeo.rotateX(-Math.PI / 2);
    const fMat = new THREE.MeshBasicMaterial({ color: '#d46a3e', transparent: true, opacity: 0.55 });
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(fMeshGeo, fMat);
      m.position.set(-6 + i * 2.1, -0.08, 22 - (i % 3) * 4);
      this.group.add(m);
      this.fishShadows.push(m);
    }
  }

  public update(
    time: number,
    dt: number,
    hour: number,
    weather: WeatherMode,
    fogColor: THREE.Color,
    playerPos: THREE.Vector3
  ): void {
    const mistBoost = weather === 'mist' ? 1.35 : weather === 'rain' ? 0.85 : 0.7;
    for (let i = 0; i < this.wisps.length; i++) {
      const w = this.wisps[i];
      w.sprite.position.x = w.bx + Math.sin(time * 0.08 * w.speed + w.phase) * 12;
      w.sprite.position.y = w.by + Math.cos(time * 0.14 + w.phase) * 0.4;
      w.sprite.material.color.copy(fogColor);
      w.sprite.material.opacity = Math.min(0.45, 0.22 * mistBoost);
    }

    // Светлячки видны вечером и ночью
    const isNight = hour >= 19.2 || hour <= 5.5;
    const ffMat = this.fireflies.material as THREE.PointsMaterial;
    ffMat.opacity = isNight ? 0.58 + Math.sin(time * 2.6) * 0.24 : 0.0;

    // Медленное осыпание лепестков
    const pArr = (this.petals.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < pArr.length; i += 3) {
      pArr[i] += Math.sin(time * 0.7 + i) * dt * 0.35;
      pArr[i + 1] -= dt * 0.55;
      if (pArr[i + 1] < 0.2) pArr[i + 1] = 14.0;
    }
    this.petals.geometry.attributes.position.needsUpdate = true;

    // Дождь следует за игроком
    this.rain.visible = weather === 'rain';
    if (this.rain.visible) {
      this.rain.position.set(playerPos.x, 0, playerPos.z);
      const rArr = (this.rain.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < rArr.length; i += 6) {
        rArr[i + 1] -= dt * 24;
        rArr[i + 4] -= dt * 24;
        if (rArr[i + 1] < 0) {
          rArr[i + 1] = 24;
          rArr[i + 4] = 22.9;
        }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }

    // Журавли кружат над озером
    for (let i = 0; i < this.cranes.length; i++) {
      const c = this.cranes[i];
      const ang = time * 0.14 + i * 0.55;
      c.position.x = Math.cos(ang) * 48;
      c.position.z = -72 + Math.sin(ang) * 34;
      c.rotation.y = -ang;
      const flap = Math.sin(time * 3.8 + i * 1.1) * 0.32;
      c.children[0].rotation.z = flap;
      c.children[1].rotation.z = -flap;
    }

    // Плавающие тени карпов
    for (let i = 0; i < this.fishShadows.length; i++) {
      const f = this.fishShadows[i];
      const ang = time * 0.35 + i * 1.1;
      f.position.x = Math.sin(ang) * 9 + (i - 3) * 1.8;
      f.position.z = 21 + Math.cos(ang * 0.8) * 6;
      f.rotation.y = Math.atan2(Math.cos(ang) * 9, -Math.sin(ang * 0.8) * 6);
    }
  }
}
