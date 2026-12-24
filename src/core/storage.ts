export interface CaughtFishRecord {
  speciesId: string;
  jp: string;
  ru: string;
  kg: number;
  cm: number;
  rarity: string;
  color: string;
  zone: string;
  caughtAt: number;
}

export interface AlbumPhoto {
  id: string;
  dataUrl: string;
  caption: string;
  takenAt: number;
}

export interface UserSettings {
  quality: 'low' | 'medium' | 'high';
  sensitivity: number;
  fov: number;
  volume: number;
  headBob: boolean;
  fogScale: number;
  timeScale: number;
}

export interface SaveData {
  version: number;
  player: { x: number; y: number; z: number; yaw: number };
  timeHour: number;
  weather: 'clear' | 'mist' | 'rain';
  discoveredLocations: string[];
  journal: CaughtFishRecord[];
  album: AlbumPhoto[];
  settings: UserSettings;
  savedAt: number;
}

const SAVE_KEY = 'misty-lakes-save-v1';

export function getDefaultSettings(isMobile: boolean): UserSettings {
  return {
    quality: isMobile ? 'low' : 'medium',
    sensitivity: 1.0,
    fov: 65,
    volume: 0.65,
    headBob: true,
    fogScale: 1.0,
    timeScale: 1.0,
  };
}

export function loadSaveData(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveData;
    if (!parsed || typeof parsed !== 'object' || !parsed.player) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    // Ограничиваем размер альбома, чтобы не переполнять localStorage
    const trimmed: SaveData = {
      ...data,
      album: data.album.slice(0, 8),
      savedAt: Date.now(),
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(trimmed));
  } catch {
    // Игнорируем ошибку квоты хранилища
  }
}

export function clearSaveData(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
