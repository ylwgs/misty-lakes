import * as THREE from 'three';
import type { BoatDef } from '../core/worldTypes';
import type { TerrainSystem } from '../world/terrain';

export interface BoatInstance {
  def: BoatDef;
  mesh: THREE.Group;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  oar: THREE.Mesh;
}

export class BoatSystem {
  public readonly group = new THREE.Group();
  public readonly boats: BoatInstance[] = [];
  public activeBoat: BoatInstance | null = null;
  private splashTimer = 0;

  constructor(defs: BoatDef[]) {
    const hullMat = new THREE.MeshStandardMaterial({ color: '#5c412d', roughness: 0.88 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#3b2b1e', roughness: 0.92 });
    const lanternMat = new THREE.MeshBasicMaterial({ color: '#ffca7a' });

    for (const def of defs) {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.36, 4.4), hullMat);
      hull.position.y = 0.14;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.4, 4), hullMat);
      bow.rotation.x = -Math.PI / 2;
      bow.rotation.z = Math.PI / 4;
      bow.scale.set(1.0, 1.0, 0.38);
      bow.position.set(0, 0.18, -2.7);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 0.42), trimMat);
      seat.position.set(0, 0.34, 0.25);

      const oar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.8), trimMat);
      oar.position.set(0.32, 0.46, 2.1);

      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 8), lanternMat);
      lantern.position.set(0, 0.72, -2.2);

      g.add(hull, bow, seat, oar, lantern);
      g.position.set(def.x, 0.02, def.z);
      g.rotation.y = def.yaw;
      this.group.add(g);

      this.boats.push({ def, mesh: g, x: def.x, z: def.z, yaw: def.yaw, speed: 0, oar });
    }
  }

  public findNearest(px: number, pz: number, maxDist = 6.5): BoatInstance | null {
    let best: BoatInstance | null = null;
    let bestD = maxDist;
    for (const b of this.boats) {
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  public resetAll(): void {
    this.activeBoat = null;
    for (const b of this.boats) {
      b.x = b.def.x;
      b.z = b.def.z;
      b.yaw = b.def.yaw;
      b.speed = 0;
      b.mesh.position.set(b.x, 0.02, b.z);
      b.mesh.rotation.y = b.yaw;
    }
  }

  public update(
    time: number,
    dt: number,
    moveX: number,
    moveY: number,
    terrain: TerrainSystem,
    onRipple: (x: number, z: number) => void,
    onSplash: () => void
  ): void {
    for (const b of this.boats) {
      const bob = Math.sin(time * 1.4 + b.def.x) * 0.035;
      const roll = Math.sin(time * 1.1 + b.def.z) * 0.02;

      if (b === this.activeBoat) {
        const thrust = moveY * 4.6;
        b.speed += (thrust - b.speed * 1.45) * dt;
        b.yaw -= moveX * 1.18 * dt;

        const nextX = b.x - Math.sin(b.yaw) * b.speed * dt;
        const nextZ = b.z - Math.cos(b.yaw) * b.speed * dt;
        if (terrain.getHeight(nextX, nextZ) < -0.22) {
          b.x = nextX;
          b.z = nextZ;
        } else {
          b.speed *= -0.15;
        }

        // Покачивание кормового весла «ро»
        b.oar.rotation.y = Math.sin(time * 4.5) * 0.35 * Math.min(1, Math.abs(b.speed) + Math.abs(moveX));

        this.splashTimer -= dt;
        if (Math.abs(b.speed) > 0.7 && this.splashTimer <= 0) {
          onRipple(b.x + Math.sin(b.yaw) * 2.2, b.z + Math.cos(b.yaw) * 2.2);
          onSplash();
          this.splashTimer = 1.1;
        }
      } else {
        b.speed *= 0.92;
      }

      b.mesh.position.set(b.x, 0.02 + bob, b.z);
      b.mesh.rotation.set(0, b.yaw, roll);
    }
  }
}
