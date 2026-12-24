import * as THREE from 'three';
import type { CaughtFishRecord } from '../core/storage';
import type { FishDatabase, FishSpecies, WeatherMode } from '../core/worldTypes';

export type FishingPhase = 'idle' | 'waiting' | 'bite' | 'reeling';

export class FishingSystem {
  public phase: FishingPhase = 'idle';
  public tension = 0.25;
  public progress = 0;

  private readonly bobber: THREE.Mesh;
  private readonly line: THREE.Line;
  private readonly db: FishDatabase;
  private waitTimer = 0;
  private biteTimer = 0;
  private currentFish: FishSpecies | null = null;
  private castPos = new THREE.Vector3();

  constructor(scene: THREE.Scene, db: FishDatabase) {
    this.db = db;
    this.bobber = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#e04230' })
    );
    this.bobber.visible = false;
    scene.add(this.bobber);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this.line = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: '#e9eef2', transparent: true, opacity: 0.72 })
    );
    this.line.visible = false;
    scene.add(this.line);
  }

  public toggleOrTrigger(
    origin: THREE.Vector3,
    yaw: number,
    zoneId: string,
    hour: number,
    weather: WeatherMode,
    onRipple: (x: number, z: number) => void,
    onStatus: (msg: string) => void,
    onCatch: (record: CaughtFishRecord) => void
  ): void {
    if (this.phase === 'idle') {
      // Заброс поплавка вперёд
      const dist = 11 + Math.random() * 4;
      this.castPos.set(
        origin.x - Math.sin(yaw) * dist,
        0.04,
        origin.z - Math.cos(yaw) * dist
      );
      this.bobber.position.copy(this.castPos);
      this.bobber.visible = true;
      this.line.visible = true;
      this.phase = 'waiting';
      this.waitTimer = 2.6 + Math.random() * 2.8;
      this.currentFish = this.pickSpecies(zoneId, hour, weather);
      onRipple(this.castPos.x, this.castPos.z);
      onStatus('Поплавок на воде… ждите поклёвку');
      return;
    }

    if (this.phase === 'waiting') {
      this.cancel();
      onStatus('Леска смотана');
      return;
    }

    if (this.phase === 'bite') {
      this.phase = 'reeling';
      this.tension = 0.35;
      this.progress = 0.12;
      onRipple(this.castPos.x, this.castPos.z);
      onStatus('Подсечка! Нажимайте R / E, чтобы вытянуть');
      return;
    }

    if (this.phase === 'reeling') {
      this.progress += 0.24;
      this.tension = Math.min(0.95, this.tension + 0.16);
      onRipple(this.castPos.x, this.castPos.z);

      if (this.progress >= 1.0 && this.currentFish) {
        const sp = this.currentFish;
        const t = Math.random();
        const kg = Number((sp.minKg + (sp.maxKg - sp.minKg) * t).toFixed(2));
        const cm = Math.round(sp.minCm + (sp.maxCm - sp.minCm) * t);
        const rec: CaughtFishRecord = {
          speciesId: sp.id,
          jp: sp.jp,
          ru: sp.ru,
          kg,
          cm,
          rarity: sp.rarity,
          color: sp.color,
          zone: zoneId,
          caughtAt: Date.now(),
        };
        this.cancel();
        onCatch(rec);
      }
    }
  }

  public cancel(): void {
    this.phase = 'idle';
    this.bobber.visible = false;
    this.line.visible = false;
    this.currentFish = null;
    this.progress = 0;
    this.tension = 0;
  }

  public update(
    time: number,
    dt: number,
    rodTip: THREE.Vector3,
    onRipple: (x: number, z: number) => void,
    onStatus: (msg: string) => void
  ): void {
    if (this.phase === 'idle') return;

    if (this.phase === 'waiting') {
      this.bobber.position.y = 0.04 + Math.sin(time * 2.2) * 0.03;
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.phase = 'bite';
        this.biteTimer = 2.6;
        onRipple(this.castPos.x, this.castPos.z);
        onStatus('Клюёт! Жмите R или E!');
      }
    } else if (this.phase === 'bite') {
      this.bobber.position.y = -0.09 + Math.sin(time * 18) * 0.06;
      this.biteTimer -= dt;
      if (this.biteTimer <= 0) {
        this.cancel();
        onStatus('Рыба ушла — попробуйте снова');
        return;
      }
    } else if (this.phase === 'reeling') {
      this.bobber.position.y = -0.05 + Math.sin(time * 14) * 0.08;
      this.bobber.position.x = this.castPos.x + Math.sin(time * 6) * 0.6;
      this.tension = Math.max(0.2, this.tension - dt * 0.18);
      this.progress = Math.max(0.02, this.progress - dt * 0.05);
    }

    const posAttr = this.line.geometry.attributes.position as THREE.BufferAttribute;
    posAttr.setXYZ(0, rodTip.x, rodTip.y, rodTip.z);
    posAttr.setXYZ(1, this.bobber.position.x, this.bobber.position.y, this.bobber.position.z);
    posAttr.needsUpdate = true;
  }

  private pickSpecies(zoneId: string, hour: number, weather: WeatherMode): FishSpecies {
    const timeTag =
      hour >= 5 && hour < 9 ? 'dawn' : hour >= 9 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'dusk' : 'night';
    const candidates = this.db.species.filter(
      (s) => s.zones.includes(zoneId) || s.rarity === 'Обычная'
    );
    const weighted: FishSpecies[] = [];
    for (const s of candidates) {
      let w = s.rarity === 'Легендарная' ? 1 : s.rarity === 'Редкая' ? 2 : 5;
      if (s.time === 'any' || s.time === timeTag) w += 2;
      if (s.weather === 'any' || s.weather === weather) w += 1;
      for (let i = 0; i < w; i++) weighted.push(s);
    }
    return weighted[Math.floor(Math.random() * weighted.length)] || this.db.species[0];
  }
}
