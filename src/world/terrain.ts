import * as THREE from 'three';

export class TerrainSystem {
  public readonly mesh: THREE.Mesh;
  private readonly heights: Float32Array;
  private readonly size: number;
  private readonly worldSize: number;
  private readonly half: number;

  constructor(heights: Float32Array, size: number, worldSize: number) {
    this.heights = heights;
    this.size = size;
    this.worldSize = worldSize;
    this.half = worldSize * 0.5;

    // Строим сетку 192×192 для плавного рельефа и высокого FPS
    const segs = 192;
    const geo = new THREE.PlaneGeometry(worldSize, worldSize, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    const cSand = new THREE.Color('#6f6c5c');
    const cWet = new THREE.Color('#3e4644');
    const cGrass = new THREE.Color('#425a3c');
    const cMoss = new THREE.Color('#354d36');
    const cSakuraGround = new THREE.Color('#6e5c5c');
    const cMapleGround = new THREE.Color('#684634');
    const cRice = new THREE.Color('#5a6b48');
    const cRock = new THREE.Color('#545a60');
    const cPeak = new THREE.Color('#6e7882');

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = this.getHeight(x, z);
      pos.setY(i, h);

      const hx = this.getHeight(x + 2, z) - this.getHeight(x - 2, z);
      const hz = this.getHeight(x, z + 2) - this.getHeight(x, z - 2);
      const slope = Math.hypot(hx, hz) / 4;

      if (h < -0.5) {
        col.copy(cWet);
      } else if (h < 0.9) {
        col.lerpColors(cWet, cSand, (h + 0.5) / 1.4);
      } else if (slope > 0.62) {
        col.copy(cRock);
      } else if (h > 48) {
        col.lerpColors(cRock, cPeak, Math.min(1, (h - 48) / 40));
      } else {
        col.lerpColors(cGrass, cMoss, Math.min(1, Math.sin(x * 0.05) * 0.5 + 0.5));
        const dSakura = Math.hypot(x + 128, z - 14);
        if (dSakura < 50) {
          col.lerp(cSakuraGround, (1 - dSakura / 50) * 0.35);
        }
        const dMaple = Math.hypot(x - 112, z + 42);
        if (dMaple < 52) {
          col.lerp(cMapleGround, (1 - dMaple / 52) * 0.42);
        }
        const dRice = Math.hypot(x - 122, z - 102);
        if (dRice < 45) {
          col.lerp(cRice, (1 - dRice / 45) * 0.48);
        }
      }

      // Лёгкая природная неоднородность без Math.random()
      const grain = Math.sin(x * 0.37 + z * 0.29) * 0.025;
      colors[i * 3] = Math.max(0, Math.min(1, col.r + grain));
      colors[i * 3 + 1] = Math.max(0, Math.min(1, col.g + grain));
      colors[i * 3 + 2] = Math.max(0, Math.min(1, col.b + grain));
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: false,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
  }

  public getHeight(x: number, z: number): number {
    const u = ((x + this.half) / this.worldSize) * (this.size - 1);
    const v = ((z + this.half) / this.worldSize) * (this.size - 1);
    const cx = Math.max(0, Math.min(this.size - 1.001, u));
    const cz = Math.max(0, Math.min(this.size - 1.001, v));
    const x0 = Math.floor(cx);
    const z0 = Math.floor(cz);
    const tx = cx - x0;
    const tz = cz - z0;
    const h00 = this.heights[z0 * this.size + x0];
    const h10 = this.heights[z0 * this.size + x0 + 1];
    const h01 = this.heights[(z0 + 1) * this.size + x0];
    const h11 = this.heights[(z0 + 1) * this.size + x0 + 1];
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  }

  public getSurface(x: number, z: number): 'grass' | 'stone' | 'water' {
    const h = this.getHeight(x, z);
    if (h < 0.05) return 'water';
    const hx = this.getHeight(x + 2, z) - this.getHeight(x - 2, z);
    const hz = this.getHeight(x, z + 2) - this.getHeight(x, z - 2);
    if (Math.hypot(hx, hz) / 4 > 0.55 || h > 36) return 'stone';
    return 'grass';
  }
}

export async function loadTerrain(worldSize: number, heightmapSize: number): Promise<TerrainSystem> {
  const res = await fetch('./world/heightmap.bin');
  const buf = await res.arrayBuffer();
  const floats = new Float32Array(buf);
  return new TerrainSystem(floats, heightmapSize, worldSize);
}
