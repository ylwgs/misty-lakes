import * as THREE from 'three';
import type { TreeKind, TreeObj } from '../core/worldTypes';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createFoliageCardTexture(
  palette: string[],
  style: 'needles' | 'leaves' | 'blossom' | 'willow',
  seed: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  const rand = seeded(seed);

  if (style === 'willow') {
    for (let i = 0; i < 24; i++) {
      const x = 32 + (i / 23) * 192 + (rand() - 0.5) * 6;
      const len = 130 + rand() * 110;
      ctx.strokeStyle = palette[Math.floor(rand() * palette.length)];
      ctx.lineWidth = 2.6 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(x, 8);
      ctx.quadraticCurveTo(x + (rand() - 0.5) * 18, len * 0.5, x + (rand() - 0.5) * 14, len);
      ctx.stroke();
      for (let y = 24; y < len; y += 16) {
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.beginPath();
        ctx.ellipse(x + (rand() - 0.5) * 8, y, 3, 7, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const count = style === 'needles' ? 140 : style === 'blossom' ? 95 : 85;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.72) * 102;
      const cx = 128 + Math.cos(a) * r;
      const cy = 128 + Math.sin(a) * r * (style === 'needles' ? 0.7 : 0.85);
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rand() * Math.PI);
      if (style === 'needles') {
        ctx.fillRect(-14, -2.2, 28, 4.4);
      } else if (style === 'blossom') {
        ctx.beginPath();
        ctx.ellipse(0, 0, 10 + rand() * 6, 7 + rand() * 5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(0, 0, 12 + rand() * 8, 6 + rand() * 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Инстансированные деревья: ~15 draw calls вместо ~3000+ (огромный буст FPS для телефонов и ПК!)
export class TreeSystem {
  public readonly group = new THREE.Group();
  private readonly swayMeshes: THREE.InstancedMesh[] = [];

  constructor(trees: TreeObj[]) {
    const barkMat = new THREE.MeshStandardMaterial({ color: '#4a3a2e', roughness: 0.94 });
    const bambooMat = new THREE.MeshStandardMaterial({ color: '#5c7c48', roughness: 0.56 });

    const foliageMats: Record<TreeKind, THREE.MeshStandardMaterial> = {
      cryptomeria: new THREE.MeshStandardMaterial({
        map: createFoliageCardTexture(['#1f3827', '#2b4a33', '#365a3d'], 'needles', 11),
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.85,
      }),
      cedar: new THREE.MeshStandardMaterial({
        map: createFoliageCardTexture(['#1a3122', '#264430', '#31543a'], 'needles', 17),
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.85,
      }),
      pine: new THREE.MeshStandardMaterial({
        map: createFoliageCardTexture(['#1e3a29', '#2b4f38', '#3c6145'], 'needles', 23),
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.85,
      }),
      maple: new THREE.MeshStandardMaterial({
        map: createFoliageCardTexture(['#b33626', '#cf502b', '#d97a2e', '#992420'], 'leaves', 31),
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.78,
      }),
      sakura: new THREE.MeshStandardMaterial({
        map: createFoliageCardTexture(['#f4c5cf', '#f9dce2', '#e8a5b5', '#fff0f3'], 'blossom', 41),
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.72,
      }),
      willow: new THREE.MeshStandardMaterial({
        map: createFoliageCardTexture(['#597a49', '#6e9158', '#46643a'], 'willow', 53),
        alphaTest: 0.25,
        side: THREE.DoubleSide,
        roughness: 0.8,
      }),
      bamboo: new THREE.MeshStandardMaterial({
        map: createFoliageCardTexture(['#4a6e39', '#61874a', '#3a572d'], 'leaves', 67),
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.78,
      }),
    };

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 7.6, 7);
    const bambooGeo = new THREE.CylinderGeometry(0.075, 0.1, 11.5, 6);
    const cardGeo = new THREE.PlaneGeometry(3.4, 2.6);
    const willowGeo = new THREE.PlaneGeometry(2.8, 3.8);

    const trunkMatrices: THREE.Matrix4[] = [];
    const bambooMatrices: THREE.Matrix4[] = [];
    const cardBuckets: Record<TreeKind, THREE.Matrix4[]> = {
      cryptomeria: [],
      cedar: [],
      pine: [],
      maple: [],
      sakura: [],
      willow: [],
      bamboo: [],
    };

    const rand = seeded(9091);
    const dummy = new THREE.Object3D();
    const child = new THREE.Object3D();

    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();

      if (t.kind === 'bamboo') {
        for (let b = 0; b < 4; b++) {
          const ox = (rand() - 0.5) * 1.3;
          const oz = (rand() - 0.5) * 1.3;
          child.position.set(ox, 5.5, oz);
          child.rotation.set((rand() - 0.5) * 0.08, 0, (rand() - 0.5) * 0.08);
          child.scale.setScalar(1);
          child.updateMatrix();
          bambooMatrices.push(new THREE.Matrix4().multiplyMatrices(dummy.matrix, child.matrix));

          child.position.set(ox, 9.7 + rand() * 1.2, oz);
          child.rotation.set(-0.35, rand() * Math.PI, 0);
          child.scale.set(0.85, 0.75, 1);
          child.updateMatrix();
          cardBuckets.bamboo.push(new THREE.Matrix4().multiplyMatrices(dummy.matrix, child.matrix));
        }
      } else {
        const isTall = t.kind === 'cryptomeria' || t.kind === 'cedar';
        child.position.set(0, isTall ? 4.4 : 3.2, 0);
        child.rotation.set(0, 0, t.kind === 'pine' || t.kind === 'willow' ? 0.14 : 0);
        child.scale.set(isTall ? 1.1 : 1.0, isTall ? 1.28 : 0.85, isTall ? 1.1 : 1.0);
        child.updateMatrix();
        trunkMatrices.push(new THREE.Matrix4().multiplyMatrices(dummy.matrix, child.matrix));

        // Священный кедр: верёвка симэнава
        if (t.kind === 'cedar') {
          const rope = new THREE.Mesh(
            new THREE.TorusGeometry(0.46, 0.09, 8, 20),
            new THREE.MeshStandardMaterial({ color: '#c4a86e', roughness: 0.9 })
          );
          rope.position.set(t.x, t.y + 2.0 * t.scale, t.z);
          rope.scale.setScalar(t.scale);
          rope.rotation.x = Math.PI / 2;
          this.group.add(rope);
        }

        const tierCount = isTall ? 4 : 3;
        for (let k = 0; k < tierCount; k++) {
          const hY = isTall ? 4.6 + k * 1.7 : 3.4 + k * 1.3;
          const spread = isTall ? 1.5 - k * 0.24 : 2.0 - k * 0.22;
          const pads = t.kind === 'willow' ? 4 : 3;

          for (let p = 0; p < pads; p++) {
            const ang = (p / pads) * Math.PI * 2 + k * 0.9;
            child.position.set(Math.cos(ang) * spread, hY + (t.kind === 'willow' ? -0.9 : 0.2), Math.sin(ang) * spread);
            child.rotation.set(t.kind === 'willow' ? 0.08 : -Math.PI * 0.38, ang + Math.PI * 0.5, 0);
            const s = (isTall ? 1.08 - k * 0.12 : 1.18 - k * 0.1) * (0.9 + rand() * 0.25);
            child.scale.setScalar(s);
            child.updateMatrix();
            cardBuckets[t.kind].push(new THREE.Matrix4().multiplyMatrices(dummy.matrix, child.matrix));
          }
        }
      }
    }

    if (trunkMatrices.length > 0) {
      const m = new THREE.InstancedMesh(trunkGeo, barkMat, trunkMatrices.length);
      trunkMatrices.forEach((mat, i) => m.setMatrixAt(i, mat));
      m.instanceMatrix.needsUpdate = true;
      this.group.add(m);
    }

    if (bambooMatrices.length > 0) {
      const m = new THREE.InstancedMesh(bambooGeo, bambooMat, bambooMatrices.length);
      bambooMatrices.forEach((mat, i) => m.setMatrixAt(i, mat));
      m.instanceMatrix.needsUpdate = true;
      this.group.add(m);
      this.swayMeshes.push(m);
    }

    (Object.keys(cardBuckets) as TreeKind[]).forEach((kind) => {
      const list = cardBuckets[kind];
      if (list.length === 0) return;
      const geo = kind === 'willow' ? willowGeo : cardGeo;
      const m = new THREE.InstancedMesh(geo, foliageMats[kind], list.length);
      list.forEach((mat, i) => m.setMatrixAt(i, mat));
      m.instanceMatrix.needsUpdate = true;
      this.group.add(m);
      this.swayMeshes.push(m);
    });
  }

  public update(time: number, _dt: number, _playerPos: THREE.Vector3, windStrength: number): void {
    // Лёгкое дыхание крон от ветра без пересчёта тысяч матриц
    for (let i = 0; i < this.swayMeshes.length; i++) {
      this.swayMeshes[i].position.x = Math.sin(time * 0.8 + i * 0.9) * 0.08 * windStrength;
    }
  }
}
