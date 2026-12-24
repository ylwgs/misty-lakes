import './styles.css';
import * as THREE from 'three';
import { loadConfig } from './core/config';
import { InputSystem, type ActionName } from './core/input';
import { StatsOverlay } from './core/stats';
import { createStage0Scene } from './scene/stage0';

async function bootstrap(): Promise<void> {
  const loadingScreen = document.getElementById('loading-screen')!;
  const loadingBar = document.getElementById('loading-bar-fill')!;
  const loadingStatus = document.getElementById('loading-status')!;

  const hudTop = document.getElementById('hud-top')!;
  const desktopHint = document.getElementById('desktop-hint')!;
  const toastEl = document.getElementById('toast')!;
  const statsPanel = document.getElementById('stats-panel')!;
  const touchRoot = document.getElementById('touch-controls')!;
  const lookZone = document.getElementById('look-zone')!;
  const joystickZone = document.getElementById('joystick-zone')!;
  const joystickThumb = document.getElementById('joystick-thumb')!;
  const btnToggleTouch = document.getElementById('btn-toggle-touch')!;
  const btnToggleStats = document.getElementById('btn-toggle-stats')!;
  const btnExitContemplate = document.getElementById('btn-exit-contemplate')!;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  const setProgress = (pct: number, text: string) => {
    loadingBar.style.width = `${pct}%`;
    loadingStatus.textContent = text;
  };

  setProgress(18, 'Загрузка настроек мира…');
  const config = await loadConfig();

  setProgress(45, 'Настройка графики WebGL2…');
  const isMobileLikely =
    window.matchMedia('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  let qualityLabel = 'Средние';
  let maxPr = config.graphics.maxPixelRatio;
  if (config.graphics.defaultQuality === 'auto') {
    if (isMobileLikely) {
      qualityLabel = 'Низкие (авто)';
      maxPr = Math.min(maxPr, 1.5);
    } else {
      qualityLabel = 'Средние (авто)';
      maxPr = Math.min(maxPr, 2.0);
    }
  } else {
    qualityLabel = config.graphics.defaultQuality;
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobileLikely,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping =
    config.graphics.toneMapping === 'AgX'
      ? THREE.AgXToneMapping
      : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = config.graphics.exposure;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPr));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  setProgress(70, 'Строим причал и тории в тумане…');
  const stage = createStage0Scene(config);
  const pierBounds = stage.getPierBounds();

  const camera = new THREE.PerspectiveCamera(
    config.player.fov,
    window.innerWidth / window.innerHeight,
    0.1,
    700
  );
  camera.rotation.order = 'YXZ';

  const stats = new StatsOverlay(statsPanel);

  let toastTimer: number | null = null;
  const showToast = (message: string) => {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2200);
  };

  let lanternOn = true;
  let contemplating = false;
  let crouching = false;
  let yaw = 0;
  let pitch = 0.04;
  const playerPos = new THREE.Vector3(0, pierBounds.floorY, 3.2);

  const setContemplate = (enabled: boolean) => {
    contemplating = enabled;
    hudTop.classList.toggle('hidden', enabled);
    desktopHint.classList.toggle('hidden', enabled || input.isTouchMode());
    touchRoot.classList.toggle('hidden', enabled || !input.isTouchMode());
    btnExitContemplate.classList.toggle('hidden', !enabled);
    if (enabled) showToast('Режим созерцания');
  };

  const handleAction = (action: ActionName) => {
    if (action === 'lantern') {
      lanternOn = !lanternOn;
      stage.setLanternOn(lanternOn);
      showToast(lanternOn ? 'Фонарь зажжён' : 'Фонарь погашен');
    } else if (action === 'crouch') {
      crouching = !crouching;
      input.syncCrouchVisual(crouching);
      showToast(crouching ? 'Пригнулся' : 'В полный рост');
    } else if (action === 'contemplate') {
      setContemplate(!contemplating);
    } else if (action === 'interact') {
      showToast('Причал и лодки появятся на этапе 2');
    } else if (action === 'rod') {
      showToast('Удочка появится на этапе 6');
    } else if (action === 'sprint') {
      showToast('Режим шага переключён');
    }
  };

  const input = new InputSystem({
    canvas,
    touchRoot,
    lookZone,
    joystickZone,
    joystickThumb,
    config,
    onAction: handleAction,
    onToggleStats: () => stats.toggle(),
  });

  const refreshTouchUiButton = () => {
    const active = input.isTouchMode();
    btnToggleTouch.classList.toggle('active', active);
    btnToggleTouch.textContent = active ? 'Сенсор: вкл' : 'Сенсор';
    desktopHint.classList.toggle('hidden', active || contemplating);
  };
  refreshTouchUiButton();

  btnToggleTouch.addEventListener('click', () => {
    input.setTouchMode(!input.isTouchMode());
    refreshTouchUiButton();
  });

  btnToggleStats.addEventListener('click', () => {
    stats.toggle();
    btnToggleStats.classList.toggle('active', stats.isVisible());
  });

  btnExitContemplate.addEventListener('click', () => {
    setContemplate(false);
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPr));
    renderer.setSize(w, h, false);
  });

  // Временные векторы без аллокаций в цикле кадра
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveDir = new THREE.Vector3();

  let lastTime = performance.now();
  let elapsed = 0;
  let bobPhase = 0;

  setProgress(100, 'Добро пожаловать в долину');
  hudTop.classList.remove('hidden');
  window.setTimeout(() => {
    loadingScreen.classList.add('fade-out');
    window.setTimeout(() => loadingScreen.classList.add('hidden'), 650);
  }, 180);

  const animate = (now: number) => {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) * 0.001, 0.1);
    lastTime = now;
    elapsed += dt;

    input.update();
    const { dx, dy } = input.consumeLook();
    if (!contemplating) {
      yaw -= dx;
      pitch = THREE.MathUtils.clamp(pitch - dy, -1.15, 1.15);
    } else {
      // Мягкое «дыхание» камеры в режиме созерцания
      pitch = THREE.MathUtils.lerp(pitch, 0.06 + Math.sin(elapsed * 0.45) * 0.015, dt * 1.5);
    }

    const activeCrouch = crouching || input.state.crouch;
    const targetEye = pierBounds.floorY + (activeCrouch ? config.player.eyeHeight * 0.68 : config.player.eyeHeight);

    if (!contemplating) {
      forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(Math.cos(yaw), 0, -Math.sin(yaw));
      moveDir.set(0, 0, 0);
      moveDir.addScaledVector(forward, input.state.moveY);
      moveDir.addScaledVector(right, input.state.moveX);

      const moveLen = moveDir.length();
      if (moveLen > 0.001) {
        if (moveLen > 1) moveDir.divideScalar(moveLen);
        const speed = activeCrouch
          ? config.player.crouchSpeed
          : input.state.sprint
          ? config.player.sprintSpeed
          : config.player.walkSpeed;

        playerPos.addScaledVector(moveDir, speed * dt);
        playerPos.x = THREE.MathUtils.clamp(playerPos.x, pierBounds.minX, pierBounds.maxX);
        playerPos.z = THREE.MathUtils.clamp(playerPos.z, pierBounds.minZ, pierBounds.maxZ);
        bobPhase += dt * (input.state.sprint ? 10.5 : 7.2) * Math.min(moveLen, 1);
      }
    }

    const bobOffset =
      config.player.headBobEnabled && !contemplating && (Math.abs(input.state.moveX) > 0.05 || Math.abs(input.state.moveY) > 0.05)
        ? Math.sin(bobPhase) * 0.032
        : 0;
    const breatheOffset = contemplating ? Math.sin(elapsed * 0.8) * 0.04 : 0;

    camera.position.set(playerPos.x, THREE.MathUtils.lerp(camera.position.y || targetEye, targetEye + bobOffset + breatheOffset, Math.min(dt * 10, 1)), playerPos.z);
    camera.rotation.set(pitch, yaw, 0);

    stage.update(elapsed, dt, camera.position);
    renderer.render(stage.scene, camera);
    stats.update(dt, renderer, qualityLabel, input.state.mode);
  };

  requestAnimationFrame(animate);
}

void bootstrap();
