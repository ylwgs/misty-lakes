import type { GameConfig } from './config';

export type ActionName =
  | 'interact'
  | 'rod'
  | 'lantern'
  | 'crouch'
  | 'sprint'
  | 'contemplate'
  | 'map'
  | 'photo'
  | 'menu'
  | 'tune';

export interface InputState {
  moveX: number; // -1 (left) .. 1 (right)
  moveY: number; // -1 (back) .. 1 (forward)
  lookDeltaX: number;
  lookDeltaY: number;
  sprint: boolean;
  crouch: boolean;
  mode: 'desktop' | 'touch';
}

export class InputSystem {
  public readonly state: InputState = {
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    sprint: false,
    crouch: false,
    mode: 'desktop',
  };

  private readonly keys = new Set<string>();
  private readonly canvas: HTMLCanvasElement;
  private readonly touchRoot: HTMLElement;
  private readonly lookZone: HTMLElement;
  private readonly joystickZone: HTMLElement;
  private readonly joystickThumb: HTMLElement;
  private readonly config: GameConfig;
  private readonly onAction: (action: ActionName) => void;
  private readonly onToggleStats: () => void;

  private touchEnabled = false;
  private desktopPointerDown = false;
  private lastDesktopX = 0;
  private lastDesktopY = 0;

  private joystickPointerId: number | null = null;
  private joystickCenterX = 0;
  private joystickCenterY = 0;
  private joyMoveX = 0;
  private joyMoveY = 0;
  private joySprint = false;

  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;

  private touchSprintToggle = false;
  private touchCrouchToggle = false;

  constructor(options: {
    canvas: HTMLCanvasElement;
    touchRoot: HTMLElement;
    lookZone: HTMLElement;
    joystickZone: HTMLElement;
    joystickThumb: HTMLElement;
    config: GameConfig;
    onAction: (action: ActionName) => void;
    onToggleStats: () => void;
  }) {
    this.canvas = options.canvas;
    this.touchRoot = options.touchRoot;
    this.lookZone = options.lookZone;
    this.joystickZone = options.joystickZone;
    this.joystickThumb = options.joystickThumb;
    this.config = options.config;
    this.onAction = options.onAction;
    this.onToggleStats = options.onToggleStats;

    const coarsePointer =
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

    this.setTouchMode(this.config.controls.mobileAutoDetect && coarsePointer);
    this.bindEvents();
  }

  public isTouchMode(): boolean {
    return this.touchEnabled;
  }

  public setTouchMode(enabled: boolean): void {
    this.touchEnabled = enabled;
    this.state.mode = enabled ? 'touch' : 'desktop';
    this.touchRoot.classList.toggle('hidden', !enabled);
    this.touchRoot.setAttribute('aria-hidden', String(!enabled));
    if (!enabled) {
      this.resetJoystick();
      this.lookPointerId = null;
    }
  }

  public syncCrouchVisual(active: boolean): void {
    this.touchCrouchToggle = active;
    const btn = this.touchRoot.querySelector<HTMLButtonElement>('[data-action="crouch"]');
    btn?.classList.toggle('active', active);
  }

  public syncSprintVisual(active: boolean): void {
    this.touchSprintToggle = active;
    const btn = this.touchRoot.querySelector<HTMLButtonElement>('[data-action="sprint"]');
    btn?.classList.toggle('active', active);
  }

  public consumeLook(): { dx: number; dy: number } {
    const dx = this.state.lookDeltaX;
    const dy = this.state.lookDeltaY;
    this.state.lookDeltaX = 0;
    this.state.lookDeltaY = 0;
    return { dx, dy };
  }

  public update(): void {
    let mx = 0;
    let my = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my += 1;

    if (mx !== 0 && my !== 0) {
      const inv = 1 / Math.SQRT2;
      mx *= inv;
      my *= inv;
    }

    if (Math.abs(this.joyMoveX) > 0.001 || Math.abs(this.joyMoveY) > 0.001) {
      mx = this.joyMoveX;
      my = this.joyMoveY;
    }

    this.state.moveX = mx;
    this.state.moveY = my;
    this.state.sprint =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.touchSprintToggle ||
      this.joySprint;
    this.state.crouch = this.touchCrouchToggle || this.keys.has('KeyQ');
  }

  private vibrate(): void {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  }

  private resetJoystick(): void {
    this.joystickPointerId = null;
    this.joyMoveX = 0;
    this.joyMoveY = 0;
    this.joySprint = false;
    this.joystickThumb.style.transform = 'translate(0px, 0px)';
  }

  private updateJoystickFromPoint(clientX: number, clientY: number): void {
    const radius = this.config.controls.joystickRadius;
    const deadzone = this.config.controls.joystickDeadzone;

    let dx = clientX - this.joystickCenterX;
    let dy = clientY - this.joystickCenterY;
    const dist = Math.hypot(dx, dy);

    if (dist > radius) {
      const scale = radius / dist;
      dx *= scale;
      dy *= scale;
    }

    this.joystickThumb.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

    const norm = Math.min(dist / radius, 1);
    if (norm < deadzone) {
      this.joyMoveX = 0;
      this.joyMoveY = 0;
      this.joySprint = false;
      return;
    }

    const strength = (norm - deadzone) / (1 - deadzone);
    const invDist = dist > 0.001 ? 1 / dist : 0;
    this.joyMoveX = dx * invDist * strength;
    this.joyMoveY = -dy * invDist * strength;
    // Лёгкий авто-бег при полном отклонении стика вперёд
    this.joySprint = norm > 0.94 && this.joyMoveY > 0.65;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.onToggleStats();
        return;
      }
      if (e.code === 'F4') {
        e.preventDefault();
        this.onAction('tune');
        return;
      }
      if (e.code === 'Escape') {
        this.onAction('menu');
        return;
      }

      if (e.repeat) return;
      this.keys.add(e.code);

      if (e.code === 'KeyE') this.onAction('interact');
      else if (e.code === 'KeyR') this.onAction('rod');
      else if (e.code === 'KeyF') this.onAction('lantern');
      else if (e.code === 'KeyC') this.onAction('contemplate');
      else if (e.code === 'KeyM') this.onAction('map');
      else if (e.code === 'KeyP') this.onAction('photo');
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.desktopPointerDown = false;
      this.resetJoystick();
      this.lookPointerId = null;
    });

    // ПК: обзор через Pointer Lock или перетаскивание мышью
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.touchEnabled || e.pointerType === 'touch') return;
      this.desktopPointerDown = true;
      this.lastDesktopX = e.clientX;
      this.lastDesktopY = e.clientY;
    });

    this.canvas.addEventListener('click', () => {
      if (this.touchEnabled) return;
      if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
        try {
          const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
          maybePromise?.catch?.(() => {});
        } catch {
          // Игнорируем отказ Pointer Lock (например, в headless-браузере)
        }
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch') {
        this.desktopPointerDown = false;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.touchEnabled) return;
      if (document.pointerLockElement === this.canvas) {
        const s = this.config.player.mouseSensitivity;
        this.state.lookDeltaX += e.movementX * s;
        this.state.lookDeltaY += e.movementY * s;
      } else if (this.desktopPointerDown) {
        const s = this.config.player.mouseSensitivity * 1.15;
        this.state.lookDeltaX += (e.clientX - this.lastDesktopX) * s;
        this.state.lookDeltaY += (e.clientY - this.lastDesktopY) * s;
        this.lastDesktopX = e.clientX;
        this.lastDesktopY = e.clientY;
      }
    });

    // Телефон: мультитач-джойстик слева
    this.joystickZone.addEventListener('pointerdown', (e) => {
      if (this.joystickPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.joystickPointerId = e.pointerId;
      this.joystickZone.setPointerCapture(e.pointerId);
      const rect = this.joystickZone.getBoundingClientRect();
      this.joystickCenterX = rect.left + rect.width * 0.5;
      this.joystickCenterY = rect.top + rect.height * 0.5;
      this.updateJoystickFromPoint(e.clientX, e.clientY);
    });

    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      e.preventDefault();
      this.updateJoystickFromPoint(e.clientX, e.clientY);
    });

    const endJoystick = (e: PointerEvent) => {
      if (e.pointerId !== this.joystickPointerId) return;
      this.resetJoystick();
    };
    this.joystickZone.addEventListener('pointerup', endJoystick);
    this.joystickZone.addEventListener('pointercancel', endJoystick);

    // Телефон: свайп-обзор в любой свободной зоне
    this.lookZone.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) return;
      e.preventDefault();
      this.lookPointerId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.lookZone.setPointerCapture(e.pointerId);
    });

    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      const s = this.config.player.touchLookSensitivity;
      this.state.lookDeltaX += (e.clientX - this.lastLookX) * s;
      this.state.lookDeltaY += (e.clientY - this.lastLookY) * s;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
    });

    const endLook = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
    };
    this.lookZone.addEventListener('pointerup', endLook);
    this.lookZone.addEventListener('pointercancel', endLook);

    // Крупные кнопки действий справа
    const buttons = this.touchRoot.querySelectorAll<HTMLButtonElement>('[data-action]');
    buttons.forEach((btn) => {
      const action = btn.dataset.action as ActionName | undefined;
      if (!action) return;

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.vibrate();

        if (action === 'crouch') {
          this.syncCrouchVisual(!this.touchCrouchToggle);
          this.onAction('crouch');
          return;
        }
        if (action === 'sprint') {
          this.syncSprintVisual(!this.touchSprintToggle);
          this.onAction('sprint');
          return;
        }

        btn.classList.add('active');
        this.onAction(action);
      });

      const release = () => {
        if (action !== 'crouch' && action !== 'sprint') {
          btn.classList.remove('active');
        }
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }
}
