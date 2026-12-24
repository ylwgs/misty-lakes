import type * as THREE from 'three';

export class StatsOverlay {
  private readonly panel: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly msEl: HTMLElement;
  private readonly callsEl: HTMLElement;
  private readonly trisEl: HTMLElement;
  private readonly modeEl: HTMLElement;
  private readonly inputEl: HTMLElement;

  private visible = false;
  private frames = 0;
  private elapsed = 0;
  private lastFps = 0;

  constructor(panel: HTMLElement) {
    this.panel = panel;
    this.fpsEl = panel.querySelector('#stat-fps')!;
    this.msEl = panel.querySelector('#stat-ms')!;
    this.callsEl = panel.querySelector('#stat-calls')!;
    this.trisEl = panel.querySelector('#stat-tris')!;
    this.modeEl = panel.querySelector('#stat-mode')!;
    this.inputEl = panel.querySelector('#stat-input')!;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public toggle(): void {
    this.visible = !this.visible;
    this.panel.classList.toggle('hidden', !this.visible);
  }

  public update(
    dt: number,
    renderer: THREE.WebGLRenderer,
    qualityLabel: string,
    inputMode: 'desktop' | 'touch'
  ): void {
    this.frames += 1;
    this.elapsed += dt;
    if (this.elapsed < 0.35) return;

    this.lastFps = Math.round(this.frames / this.elapsed);
    const frameMs = ((this.elapsed / this.frames) * 1000).toFixed(1);
    this.frames = 0;
    this.elapsed = 0;

    if (!this.visible) return;

    this.fpsEl.textContent = String(this.lastFps);
    this.msEl.textContent = `${frameMs} ms`;
    this.callsEl.textContent = String(renderer.info.render.calls);
    this.trisEl.textContent = renderer.info.render.triangles.toLocaleString('ru-RU');
    this.modeEl.textContent = qualityLabel;
    this.inputEl.textContent = inputMode === 'touch' ? 'Телефон' : 'ПК';
  }
}
