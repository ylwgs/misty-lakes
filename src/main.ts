import './styles.css';
import * as THREE from 'three';
import { loadConfig } from './core/config';
import { AmbientAudio } from './core/audio';
import { InputSystem, type ActionName } from './core/input';
import { StatsOverlay } from './core/stats';
import {
  clearSaveData,
  getDefaultSettings,
  loadSaveData,
  persistSaveData,
  type AlbumPhoto,
  type CaughtFishRecord,
  type SaveData,
  type UserSettings,
} from './core/storage';
import type { FishDatabase, LocationDef, WeatherMode, WorldLayout, WorldObjects } from './core/worldTypes';
import { loadTerrain } from './world/terrain';
import { SkySystem } from './world/sky';
import { WaterSystem } from './world/water';
import { TreeSystem } from './world/trees';
import { buildStructures } from './world/structures';
import { AtmosphereSystem } from './world/atmosphere';
import { BoatSystem } from './gameplay/boats';
import { FishingSystem } from './gameplay/fishing';

function formatHour(hour: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getPierHeightAt(layout: WorldLayout, x: number, z: number): number | null {
  for (const p of layout.piers) {
    const dx = x - p.x;
    const dz = z - p.z;
    const cos = Math.cos(-p.yaw);
    const sin = Math.sin(-p.yaw);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= p.width * 0.55 && Math.abs(lz) <= p.length * 0.52) {
      return 0.72;
    }
  }
  return null;
}

function fishSvg(color: string): string {
  return `<svg width="64" height="32" viewBox="0 0 64 32" aria-hidden="true">
    <path d="M8 16 C18 4, 42 4, 52 16 C42 28, 18 28, 8 16 Z" fill="${color}" stroke="#1e242b" stroke-width="1.5"/>
    <path d="M50 16 L61 8 L58 16 L61 24 Z" fill="${color}" stroke="#1e242b" stroke-width="1.4"/>
    <circle cx="19" cy="13" r="2" fill="#1e242b"/>
  </svg>`;
}

async function bootstrap(): Promise<void> {
  const loadingScreen = document.getElementById('loading-screen')!;
  const loadingBar = document.getElementById('loading-bar-fill')!;
  const loadingStatus = document.getElementById('loading-status')!;
  const mainMenu = document.getElementById('main-menu')!;
  const hudTop = document.getElementById('hud-top')!;
  const hudPlaceJp = document.getElementById('hud-place-jp')!;
  const hudPlaceRu = document.getElementById('hud-place-ru')!;
  const desktopHint = document.getElementById('desktop-hint')!;
  const toastEl = document.getElementById('toast')!;
  const interactPrompt = document.getElementById('interact-prompt')!;
  const fishingBar = document.getElementById('fishing-bar')!;
  const fishingProgress = document.getElementById('fishing-progress')!;
  const locationBanner = document.getElementById('location-banner')!;
  const locJp = document.getElementById('loc-jp')!;
  const locRu = document.getElementById('loc-ru')!;
  const locLine = document.getElementById('loc-line')!;
  const statsPanel = document.getElementById('stats-panel')!;
  const tunerPanel = document.getElementById('tuner-panel')!;
  const photoPanel = document.getElementById('photo-panel')!;
  const modalBackdrop = document.getElementById('modal-backdrop')!;
  const modalTitle = document.getElementById('modal-title')!;
  const modalBody = document.getElementById('modal-body')!;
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

  setProgress(12, 'Загрузка настроек…');
  const config = await loadConfig();

  setProgress(26, 'Чтение карты долины…');
  const [layoutRes, objectsRes, fishRes] = await Promise.all([
    fetch('./world/layout.json'),
    fetch('./world/objects/world.json'),
    fetch('./world/fish.json'),
  ]);
  const layout = (await layoutRes.json()) as WorldLayout;
  const objects = (await objectsRes.json()) as WorldObjects;
  const fishDb = (await fishRes.json()) as FishDatabase;

  setProgress(48, 'Формирование рельефа 1×1 км…');
  const terrain = await loadTerrain(layout.worldSize, layout.heightmapSize);

  const isMobileLikely =
    window.matchMedia('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const existingSave = loadSaveData();
  const settings: UserSettings = existingSave?.settings
    ? { ...getDefaultSettings(isMobileLikely), ...existingSave.settings }
    : getDefaultSettings(isMobileLikely);

  const applyQuality = () => {
    const cap = settings.quality === 'low' ? 1.25 : settings.quality === 'medium' ? 1.6 : 2.0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };

  setProgress(66, 'Настройка света, воды и деревьев…');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: settings.quality !== 'low',
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true, // нужно для сохранения PNG в фоторежиме
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping =
    config.graphics.toneMapping === 'AgX' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = config.graphics.exposure;
  applyQuality();

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(config.fog.dawnColor, config.fog.density);
  scene.add(terrain.mesh);

  const sky = new SkySystem(scene, config);
  const water = new WaterSystem(config);
  scene.add(water.mesh);

  const trees = new TreeSystem(objects.trees);
  scene.add(trees.group);

  const structures = buildStructures(layout, objects, config.colors.toriiVermilion, config.colors.lanternWarm);
  scene.add(structures.group);

  const atmosphere = new AtmosphereSystem();
  scene.add(atmosphere.group);

  const boats = new BoatSystem(layout.boats);
  scene.add(boats.group);

  const fishing = new FishingSystem(scene, fishDb);
  const audio = new AmbientAudio();
  audio.setVolume(settings.volume);

  const camera = new THREE.PerspectiveCamera(settings.fov, window.innerWidth / window.innerHeight, 0.1, 950);
  camera.rotation.order = 'YXZ';

  // Игровая удочка/рука (видна при ловле)
  const rodGroup = new THREE.Group();
  const rodShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.025, 2.4, 6),
    new THREE.MeshStandardMaterial({ color: '#4d3a26', roughness: 0.7 })
  );
  rodShaft.rotation.x = Math.PI * 0.36;
  rodShaft.position.set(0.32, -0.25, -1.1);
  rodGroup.add(rodShaft);
  rodGroup.visible = false;
  camera.add(rodGroup);
  scene.add(camera);

  const stats = new StatsOverlay(statsPanel);

  // Состояние игры
  let hour = existingSave?.timeHour ?? config.time.startHour;
  let weather: WeatherMode = existingSave?.weather ?? 'mist';
  let windStrength = config.wind.strength;
  let lanternsOn = true;
  let menuOpen = true;
  let photoMode = false;
  let modalOpen = false;
  let contemplating = false;
  let crouching = false;

  const discovered = new Set<string>(existingSave?.discoveredLocations ?? ['kirihama']);
  let journal: CaughtFishRecord[] = existingSave?.journal ?? [];
  let album: AlbumPhoto[] = existingSave?.album ?? [];

  const playerPos = new THREE.Vector3(
    existingSave?.player.x ?? layout.spawn.x,
    existingSave?.player.y ?? layout.spawn.y,
    existingSave?.player.z ?? layout.spawn.z
  );
  let yaw = existingSave?.player.yaw ?? layout.spawn.yaw;
  let pitch = 0.04;
  let activeZone: LocationDef = layout.locations[0];

  const qualityLabel = () =>
    settings.quality === 'low' ? 'Низкие' : settings.quality === 'medium' ? 'Средние' : 'Высокие';

  let toastTimer: number | null = null;
  const showToast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2400);
  };

  let bannerTimer: number | null = null;
  const showLocationBanner = (loc: LocationDef) => {
    locJp.textContent = loc.jp;
    locRu.textContent = loc.ru;
    locLine.textContent = loc.line;
    locationBanner.classList.remove('hidden');
    if (bannerTimer !== null) window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => locationBanner.classList.add('hidden'), 4200);
  };

  const saveNow = () => {
    const data: SaveData = {
      version: 1,
      player: { x: Number(playerPos.x.toFixed(2)), y: Number(playerPos.y.toFixed(2)), z: Number(playerPos.z.toFixed(2)), yaw: Number(yaw.toFixed(3)) },
      timeHour: Number(hour.toFixed(2)),
      weather,
      discoveredLocations: Array.from(discovered),
      journal,
      album,
      settings,
      savedAt: Date.now(),
    };
    persistSaveData(data);
  };

  const syncHudVisibility = () => {
    const hideAll = menuOpen || contemplating || photoMode;
    hudTop.classList.toggle('hidden', hideAll);
    desktopHint.classList.toggle('hidden', hideAll || input.isTouchMode());
    touchRoot.classList.toggle('hidden', hideAll || modalOpen || !input.isTouchMode());
    btnExitContemplate.classList.toggle('hidden', !contemplating);
    photoPanel.classList.toggle('hidden', !photoMode);
    mainMenu.classList.toggle('hidden', !menuOpen);
  };

  const openModal = (title: string, html: string) => {
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modalBackdrop.classList.remove('hidden');
    modalOpen = true;
    syncHudVisibility();
  };

  const closeModal = () => {
    modalBackdrop.classList.add('hidden');
    modalOpen = false;
    syncHudVisibility();
  };

  const openMapModal = () => {
    const tpButtons = layout.viewpoints
      .map(
        (vp) =>
          `<button class="tp-btn" data-tp="${vp.id}" type="button">${vp.name}</button>`
      )
      .join('');
    openModal(
      `Карта долины (${discovered.size}/${layout.locations.length})`,
      `<canvas id="hand-map" class="map-canvas" width="480" height="400"></canvas>
       <div class="tp-grid">${tpButtons}</div>`
    );

    const mc = document.getElementById('hand-map') as HTMLCanvasElement | null;
    if (mc) {
      const ctx = mc.getContext('2d')!;
      ctx.fillStyle = '#eadfc9';
      ctx.fillRect(0, 0, mc.width, mc.height);
      const toX = (wx: number) => ((wx + 320) / 640) * mc.width;
      const toY = (wz: number) => ((wz + 380) / 620) * mc.height;

      // Озеро тушью
      ctx.fillStyle = 'rgba(47, 95, 115, 0.36)';
      ctx.strokeStyle = '#2f5f73';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(toX(0), toY(-68), 84, 72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Лотосовый пруд
      ctx.beginPath();
      ctx.ellipse(toX(-168), toY(-72), 28, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Локации
      ctx.font = '11px Georgia, serif';
      for (const l of layout.locations) {
        const lx = toX(l.x);
        const ly = toY(l.z);
        const known = discovered.has(l.id);
        ctx.fillStyle = known ? '#c93b2b' : 'rgba(30,36,43,0.32)';
        ctx.beginPath();
        ctx.arc(lx, ly, known ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = known ? '#1e242b' : 'rgba(30,36,43,0.45)';
        ctx.fillText(known ? l.ru : '?', lx + 8, ly + 4);
      }

      // Игрок
      const px = toX(playerPos.x);
      const py = toY(playerPos.z);
      ctx.fillStyle = '#145a32';
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    modalBody.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vp = layout.viewpoints.find((v) => v.id === btn.dataset.tp);
        if (!vp) return;
        boats.activeBoat = null;
        fishing.cancel();
        playerPos.set(vp.x, Math.max(getPierHeightAt(layout, vp.x, vp.z) ?? terrain.getHeight(vp.x, vp.z), 0.72), vp.z);
        yaw = vp.yaw;
        menuOpen = false;
        closeModal();
        showToast(`Переход: ${vp.name}`);
      });
    });
  };

  const openJournalModal = () => {
    if (journal.length === 0) {
      openModal('Журнал улова', '<p>Пока ни одной рыбы не поймано. Подойдите к воде или сядьте в лодку и нажмите <strong>R</strong> (Удочка).</p>');
      return;
    }
    const html = journal
      .map(
        (f) => `<div class="journal-item">
          ${fishSvg(f.color)}
          <div>
            <strong>${f.jp} · ${f.ru}</strong> (${f.rarity})<br/>
            <small>${f.kg} кг · ${f.cm} см</small>
          </div>
        </div>`
      )
      .join('');
    openModal(`Журнал улова (${journal.length})`, html);
  };

  const openAlbumModal = () => {
    if (album.length === 0) {
      openModal('Альбом', '<p>Снимки появятся здесь после использования фоторежима (<strong>P</strong> или кнопка «Фото»).</p>');
      return;
    }
    const html = `<div class="album-grid">${album
      .map((a) => `<div><img src="${a.dataUrl}" alt="${a.caption}"/><small>${a.caption}</small></div>`)
      .join('')}</div>`;
    openModal(`Альбом (${album.length})`, html);
  };

  const openSettingsModal = () => {
    openModal(
      'Настройки',
      `
      <div class="setting-row"><span>Качество</span>
        <select id="set-quality">
          <option value="low" ${settings.quality === 'low' ? 'selected' : ''}>Низкие</option>
          <option value="medium" ${settings.quality === 'medium' ? 'selected' : ''}>Средние</option>
          <option value="high" ${settings.quality === 'high' ? 'selected' : ''}>Высокие</option>
        </select>
      </div>
      <div class="setting-row"><span>Погода</span>
        <select id="set-weather">
          <option value="clear" ${weather === 'clear' ? 'selected' : ''}>Ясно</option>
          <option value="mist" ${weather === 'mist' ? 'selected' : ''}>Туман</option>
          <option value="rain" ${weather === 'rain' ? 'selected' : ''}>Дождь</option>
        </select>
      </div>
      <div class="setting-row"><span>Громкость</span>
        <input id="set-vol" type="range" min="0" max="1" step="0.05" value="${settings.volume}"/>
      </div>
      <div class="setting-row"><span>Угол обзора (FOV)</span>
        <input id="set-fov" type="range" min="48" max="85" step="1" value="${settings.fov}"/>
      </div>
      <div class="setting-row"><span>Туман</span>
        <input id="set-fog" type="range" min="0.2" max="2.4" step="0.05" value="${settings.fogScale}"/>
      </div>
      <div class="setting-row"><span>Покачивание при ходьбе</span>
        <input id="set-bob" type="checkbox" ${settings.headBob ? 'checked' : ''}/>
      </div>
      <div class="setting-row"><span>Вернуть лодки к причалам</span>
        <button id="btn-reset-boats" class="tp-btn" type="button">Вернуть</button>
      </div>
      `
    );

    (document.getElementById('set-quality') as HTMLSelectElement).addEventListener('change', (e) => {
      settings.quality = (e.target as HTMLSelectElement).value as UserSettings['quality'];
      applyQuality();
      saveNow();
    });
    (document.getElementById('set-weather') as HTMLSelectElement).addEventListener('change', (e) => {
      weather = (e.target as HTMLSelectElement).value as WeatherMode;
      saveNow();
    });
    (document.getElementById('set-vol') as HTMLInputElement).addEventListener('input', (e) => {
      settings.volume = Number((e.target as HTMLInputElement).value);
      audio.setVolume(settings.volume);
    });
    (document.getElementById('set-fov') as HTMLInputElement).addEventListener('input', (e) => {
      settings.fov = Number((e.target as HTMLInputElement).value);
      camera.fov = settings.fov;
      camera.updateProjectionMatrix();
    });
    (document.getElementById('set-fog') as HTMLInputElement).addEventListener('input', (e) => {
      settings.fogScale = Number((e.target as HTMLInputElement).value);
    });
    (document.getElementById('set-bob') as HTMLInputElement).addEventListener('change', (e) => {
      settings.headBob = (e.target as HTMLInputElement).checked;
      saveNow();
    });
    (document.getElementById('btn-reset-boats') as HTMLButtonElement).addEventListener('click', () => {
      boats.resetAll();
      showToast('Лодки возвращены к причалам');
    });
  };

  let elapsed = 0;
  const rodTip = new THREE.Vector3();

  const triggerFishing = () => {
    const nearWater = terrain.getHeight(playerPos.x, playerPos.z) < 1.2 || boats.activeBoat !== null || getPierHeightAt(layout, playerPos.x, playerPos.z) !== null;
    if (!nearWater && fishing.phase === 'idle') {
      showToast('Подойдите ближе к воде или сядьте в лодку');
      return;
    }
    fishing.toggleOrTrigger(
      camera.position,
      yaw,
      activeZone.id,
      hour,
      weather,
      (x, z) => water.triggerRipple(x, z, elapsed),
      (msg) => showToast(msg),
      (rec) => {
        journal = [rec, ...journal].slice(0, 50);
        audio.playCatchChime();
        saveNow();
        openModal(
          'Улов!',
          `<div style="text-align:center">
            ${fishSvg(rec.color)}
            <h3>${rec.jp} · ${rec.ru}</h3>
            <p>${rec.rarity} · <strong>${rec.kg} кг</strong> · ${rec.cm} см</p>
            <button id="btn-release-fish" class="menu-btn primary" type="button">Отпустить в озеро</button>
          </div>`
        );
        document.getElementById('btn-release-fish')?.addEventListener('click', closeModal);
      }
    );
  };

  const handleInteract = () => {
    if (fishing.phase !== 'idle') {
      triggerFishing();
      return;
    }
    // Колокол на Тысяче ворот
    if (Math.hypot(playerPos.x - layout.bell.x, playerPos.z - layout.bell.z) < 6.5) {
      audio.playBell();
      showToast('Гул бронзового колокола разносится по долине…');
      return;
    }
    // Посадка/высадка из лодки
    if (boats.activeBoat) {
      const b = boats.activeBoat;
      const sx = b.x + Math.cos(b.yaw) * 2.2;
      const sz = b.z - Math.sin(b.yaw) * 2.2;
      const sh = getPierHeightAt(layout, sx, sz) ?? terrain.getHeight(sx, sz);
      if (sh > -0.2) {
        boats.activeBoat = null;
        playerPos.set(sx, Math.max(sh, 0.72), sz);
        showToast('Вы вышли на берег');
      } else {
        boats.activeBoat = null;
        playerPos.set(b.x, Math.max(terrain.getHeight(b.x, b.z), 0.15), b.z);
        showToast('Вы сошли на мелководье');
      }
      return;
    }
    const nearBoat = boats.findNearest(playerPos.x, playerPos.z, 7.2);
    if (nearBoat) {
      boats.activeBoat = nearBoat;
      yaw = nearBoat.yaw;
      showToast('Вы в лодке · гребите WASD или джойстиком');
      return;
    }
    // Костёр
    if (Math.hypot(playerPos.x - layout.campfire.x, playerPos.z - layout.campfire.z) < 5.0) {
      showToast('Тёплый костёр согревает руки у воды');
      return;
    }
    showToast('Рядом нет лодки или колокола');
  };

  const handleAction = (action: ActionName) => {
    audio.unlock();
    if (action === 'menu') {
      if (modalOpen) {
        closeModal();
        return;
      }
      if (photoMode) {
        photoMode = false;
        syncHudVisibility();
        return;
      }
      if (contemplating) {
        contemplating = false;
        syncHudVisibility();
        return;
      }
      menuOpen = !menuOpen;
      syncHudVisibility();
      return;
    }
    if (menuOpen || modalOpen) return;

    if (action === 'lantern') {
      lanternsOn = !lanternsOn;
      showToast(lanternsOn ? 'Фонари зажжены' : 'Фонари погашены');
    } else if (action === 'crouch') {
      crouching = !crouching;
      input.syncCrouchVisual(crouching);
    } else if (action === 'contemplate') {
      contemplating = !contemplating;
      syncHudVisibility();
    } else if (action === 'map') {
      openMapModal();
    } else if (action === 'photo') {
      photoMode = !photoMode;
      (document.getElementById('inp-photo-hour') as HTMLInputElement).value = String(hour.toFixed(1));
      (document.getElementById('inp-photo-fog') as HTMLInputElement).value = String(settings.fogScale);
      (document.getElementById('inp-photo-fov') as HTMLInputElement).value = String(settings.fov);
      syncHudVisibility();
    } else if (action === 'tune') {
      tunerPanel.classList.toggle('hidden');
    } else if (action === 'rod') {
      triggerFishing();
    } else if (action === 'interact') {
      handleInteract();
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

  const refreshTouchBtn = () => {
    const active = input.isTouchMode();
    btnToggleTouch.classList.toggle('active', active);
    btnToggleTouch.textContent = active ? 'Сенсор: вкл' : 'Сенсор';
    syncHudVisibility();
  };
  refreshTouchBtn();

  // Кнопки интерфейса
  document.getElementById('btn-play')!.addEventListener('click', () => {
    audio.unlock();
    menuOpen = false;
    syncHudVisibility();
  });
  document.getElementById('btn-new-game')!.addEventListener('click', () => {
    audio.unlock();
    clearSaveData();
    discovered.clear();
    discovered.add('kirihama');
    journal = [];
    album = [];
    boats.resetAll();
    fishing.cancel();
    playerPos.set(layout.spawn.x, layout.spawn.y, layout.spawn.z);
    yaw = layout.spawn.yaw;
    hour = config.time.startHour;
    weather = 'mist';
    menuOpen = false;
    syncHudVisibility();
    showLocationBanner(layout.locations[0]);
  });
  document.getElementById('btn-open-map')!.addEventListener('click', openMapModal);
  document.getElementById('btn-open-journal')!.addEventListener('click', openJournalModal);
  document.getElementById('btn-open-album')!.addEventListener('click', openAlbumModal);
  document.getElementById('btn-open-settings')!.addEventListener('click', openSettingsModal);
  document.getElementById('btn-reset-trail')!.addEventListener('click', () => {
    boats.activeBoat = null;
    fishing.cancel();
    playerPos.set(layout.spawn.x, layout.spawn.y, layout.spawn.z);
    yaw = layout.spawn.yaw;
    menuOpen = false;
    syncHudVisibility();
    showToast('Вы вернулись на причал Кирихамы');
  });

  document.getElementById('btn-hud-map')!.addEventListener('click', openMapModal);
  document.getElementById('btn-hud-photo')!.addEventListener('click', () => handleAction('photo'));
  document.getElementById('btn-hud-menu')!.addEventListener('click', () => handleAction('menu'));
  btnToggleTouch.addEventListener('click', () => {
    input.setTouchMode(!input.isTouchMode());
    refreshTouchBtn();
  });
  btnToggleStats.addEventListener('click', () => {
    stats.toggle();
    btnToggleStats.classList.toggle('active', stats.isVisible());
  });
  btnExitContemplate.addEventListener('click', () => {
    contemplating = false;
    syncHudVisibility();
  });
  document.getElementById('btn-modal-close')!.addEventListener('click', closeModal);
  document.getElementById('btn-close-tuner')!.addEventListener('click', () => tunerPanel.classList.add('hidden'));

  // Слайдеры F4
  document.getElementById('inp-tune-hour')!.addEventListener('input', (e) => {
    hour = Number((e.target as HTMLInputElement).value);
    document.getElementById('lbl-tune-hour')!.textContent = hour.toFixed(1);
  });
  document.getElementById('inp-tune-fog')!.addEventListener('input', (e) => {
    settings.fogScale = Number((e.target as HTMLInputElement).value);
    document.getElementById('lbl-tune-fog')!.textContent = settings.fogScale.toFixed(2);
  });
  document.getElementById('inp-tune-wind')!.addEventListener('input', (e) => {
    windStrength = Number((e.target as HTMLInputElement).value);
    document.getElementById('lbl-tune-wind')!.textContent = windStrength.toFixed(2);
  });
  document.getElementById('inp-tune-weather')!.addEventListener('change', (e) => {
    weather = (e.target as HTMLSelectElement).value as WeatherMode;
  });

  // Фоторежим
  document.getElementById('inp-photo-hour')!.addEventListener('input', (e) => {
    hour = Number((e.target as HTMLInputElement).value);
  });
  document.getElementById('inp-photo-fog')!.addEventListener('input', (e) => {
    settings.fogScale = Number((e.target as HTMLInputElement).value);
  });
  document.getElementById('inp-photo-fov')!.addEventListener('input', (e) => {
    camera.fov = Number((e.target as HTMLInputElement).value);
    camera.updateProjectionMatrix();
  });
  document.getElementById('btn-photo-snap')!.addEventListener('click', () => {
    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL('image/png');
    album = [{ id: String(Date.now()), dataUrl, caption: `${activeZone.ru} · ${formatHour(hour)}`, takenAt: Date.now() }, ...album].slice(0, 8);
    saveNow();
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `misty-lakes-${Date.now()}.png`;
    a.click();
    showToast('Снимок сохранён в альбом');
  });
  document.getElementById('btn-photo-close')!.addEventListener('click', () => {
    photoMode = false;
    camera.fov = settings.fov;
    camera.updateProjectionMatrix();
    syncHudVisibility();
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyQuality();
  });

  // Автосохранение каждые 30 секунд
  window.setInterval(saveNow, 30000);

  // Финал загрузки
  setProgress(100, 'Добро пожаловать в долину туманов');
  syncHudVisibility();
  window.setTimeout(() => {
    loadingScreen.classList.add('fade-out');
    window.setTimeout(() => loadingScreen.classList.add('hidden'), 650);
  }, 200);

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  let lastTime = performance.now();
  let bobPhase = 0;
  let stepTimer = 0;

  const animate = (now: number) => {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) * 0.001, 0.1);
    lastTime = now;
    elapsed += dt;

    if (!config.time.paused && !photoMode) {
      hour = (hour + (dt * 24 * settings.timeScale) / config.time.dayDurationSeconds) % 24;
    }

    input.update();
    const { dx, dy } = input.consumeLook();
    if (!menuOpen && !modalOpen && !contemplating) {
      yaw -= dx * settings.sensitivity;
      pitch = THREE.MathUtils.clamp(pitch - dy * settings.sensitivity, -1.18, 1.18);
    } else if (menuOpen) {
      // Живое панорамное дыхание камеры на экране меню
      yaw = Math.sin(elapsed * 0.09) * 0.16;
      pitch = 0.06 + Math.sin(elapsed * 0.25) * 0.02;
    } else if (contemplating) {
      pitch = THREE.MathUtils.lerp(pitch, 0.07 + Math.sin(elapsed * 0.4) * 0.02, dt * 1.5);
    }

    // Движение в лодке или пешком
    if (!menuOpen && !modalOpen && !contemplating) {
      if (boats.activeBoat) {
        boats.update(
          elapsed,
          dt,
          input.state.moveX,
          input.state.moveY,
          terrain,
          (rx, rz) => water.triggerRipple(rx, rz, elapsed),
          () => audio.playOarSplash()
        );
        playerPos.set(boats.activeBoat.x, 0.55, boats.activeBoat.z);
      } else {
        boats.update(
          elapsed,
          dt,
          0,
          0,
          terrain,
          (rx, rz) => water.triggerRipple(rx, rz, elapsed),
          () => {}
        );

        forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        right.set(Math.cos(yaw), 0, -Math.sin(yaw));
        moveDir.set(0, 0, 0).addScaledVector(forward, input.state.moveY).addScaledVector(right, input.state.moveX);

        const len = moveDir.length();
        if (len > 0.001) {
          if (len > 1) moveDir.divideScalar(len);
          const activeCrouch = crouching || input.state.crouch;
          const speed = activeCrouch
            ? config.player.crouchSpeed
            : input.state.sprint
            ? config.player.sprintSpeed
            : config.player.walkSpeed;

          const nx = THREE.MathUtils.clamp(playerPos.x + moveDir.x * speed * dt, -340, 340);
          const nz = THREE.MathUtils.clamp(playerPos.z + moveDir.z * speed * dt, -360, 260);
          const pierY = getPierHeightAt(layout, nx, nz);
          const groundY = terrain.getHeight(nx, nz);

          // В воду — только по колено, дальше нужна лодка
          if (pierY !== null || groundY > -0.55) {
            playerPos.x = nx;
            playerPos.z = nz;
            playerPos.y = pierY !== null ? pierY : Math.max(-0.45, groundY);
          }

          bobPhase += dt * (input.state.sprint ? 10.5 : 7.0) * Math.min(len, 1);
          stepTimer -= dt;
          if (stepTimer <= 0) {
            audio.playFootstep(pierY !== null ? 'wood' : terrain.getSurface(playerPos.x, playerPos.z));
            stepTimer = input.state.sprint ? 0.34 : 0.52;
          }
        }
      }
    }

    const eyeHeight = crouching || input.state.crouch ? config.player.eyeHeight * 0.68 : config.player.eyeHeight;
    const bob =
      settings.headBob && !boats.activeBoat && !menuOpen && !contemplating && (Math.abs(input.state.moveX) > 0.05 || Math.abs(input.state.moveY) > 0.05)
        ? Math.sin(bobPhase) * 0.032
        : 0;
    camera.position.set(
      playerPos.x,
      THREE.MathUtils.lerp(camera.position.y || playerPos.y + eyeHeight, playerPos.y + eyeHeight + bob, Math.min(dt * 12, 1)),
      playerPos.z
    );
    camera.rotation.set(pitch, yaw, 0);

    // Видимость удочки и обновление рыбалки
    rodGroup.visible = fishing.phase !== 'idle';
    fishingBar.classList.toggle('hidden', fishing.phase !== 'reeling');
    if (fishing.phase === 'reeling') {
      fishingProgress.style.width = `${Math.round(fishing.progress * 100)}%`;
    }
    rodTip.set(0.32, -0.1, -2.0).applyMatrix4(camera.matrixWorld);
    fishing.update(
      elapsed,
      dt,
      rodTip,
      (x, z) => water.triggerRipple(x, z, elapsed),
      (msg) => showToast(msg)
    );

    // Проверка локации
    for (const loc of layout.locations) {
      if (Math.hypot(playerPos.x - loc.x, playerPos.z - loc.z) < loc.radius) {
        if (activeZone.id !== loc.id) {
          activeZone = loc;
          if (!discovered.has(loc.id)) {
            discovered.add(loc.id);
            showLocationBanner(loc);
            saveNow();
          }
        }
        break;
      }
    }
    hudPlaceJp.textContent = activeZone.jp;
    hudPlaceRu.textContent = `${activeZone.ru} · ${formatHour(hour)}`;

    // Контекстная подсказка
    let prompt = '';
    if (!menuOpen && !modalOpen && !contemplating && !photoMode) {
      if (boats.activeBoat) prompt = 'E — выйти из лодки · R — рыбалка';
      else if (boats.findNearest(playerPos.x, playerPos.z, 7.2)) prompt = 'E — сесть в лодку';
      else if (Math.hypot(playerPos.x - layout.bell.x, playerPos.z - layout.bell.z) < 6.5) prompt = 'E — ударить в колокол';
    }
    interactPrompt.textContent = prompt;
    interactPrompt.classList.toggle('hidden', prompt.length === 0);

    sky.update(scene, elapsed, hour, weather, settings.fogScale, camera.position);
    water.update(elapsed, sky);
    trees.update(elapsed, dt, playerPos, windStrength);
    structures.update(elapsed, lanternsOn);
    atmosphere.update(elapsed, dt, hour, weather, sky.fogColor, playerPos);
    audio.update(dt, {
      hour,
      weather,
      distToWaterfall: Math.hypot(playerPos.x - layout.waterfall.x, playerPos.z - layout.waterfall.z),
      inContemplation: contemplating,
      inBamboo: activeZone.id === 'bamboo',
      time: elapsed,
    });

    renderer.render(scene, camera);
    stats.update(dt, renderer, qualityLabel(), input.state.mode);
  };

  requestAnimationFrame(animate);
}

void bootstrap();
