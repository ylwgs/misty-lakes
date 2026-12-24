export interface GameConfig {
  version: string;
  graphics: {
    defaultQuality: 'auto' | 'low' | 'medium' | 'high';
    maxPixelRatio: number;
    exposure: number;
    toneMapping: 'AgX' | 'ACES';
  };
  player: {
    eyeHeight: number;
    walkSpeed: number;
    sprintSpeed: number;
    crouchSpeed: number;
    mouseSensitivity: number;
    touchLookSensitivity: number;
    fov: number;
    headBobEnabled: boolean;
  };
  controls: {
    mobileAutoDetect: boolean;
    joystickRadius: number;
    joystickDeadzone: number;
  };
  time: {
    dayDurationSeconds: number;
    startHour: number;
    paused: boolean;
  };
  fog: {
    enabled: boolean;
    near: number;
    far: number;
    density: number;
    heightFalloff: number;
    dawnColor: string;
    dayColor: string;
    duskColor: string;
    nightColor: string;
  };
  wind: {
    speed: number;
    strength: number;
    directionDeg: number;
  };
  colors: {
    waterDeep: string;
    waterShallow: string;
    toriiVermilion: string;
    mossGreen: string;
    lanternWarm: string;
  };
}

export const DEFAULT_CONFIG: GameConfig = {
  version: '0.1.0',
  graphics: {
    defaultQuality: 'auto',
    maxPixelRatio: 2.0,
    exposure: 1.05,
    toneMapping: 'AgX',
  },
  player: {
    eyeHeight: 1.68,
    walkSpeed: 4.2,
    sprintSpeed: 7.4,
    crouchSpeed: 2.1,
    mouseSensitivity: 0.0022,
    touchLookSensitivity: 0.0052,
    fov: 65,
    headBobEnabled: true,
  },
  controls: {
    mobileAutoDetect: true,
    joystickRadius: 58,
    joystickDeadzone: 0.12,
  },
  time: {
    dayDurationSeconds: 1800,
    startHour: 6.2,
    paused: false,
  },
  fog: {
    enabled: true,
    near: 22,
    far: 220,
    density: 0.0095,
    heightFalloff: 0.045,
    dawnColor: '#cfdbe6',
    dayColor: '#b8cad6',
    duskColor: '#d9a98b',
    nightColor: '#1d2a3d',
  },
  wind: {
    speed: 1.0,
    strength: 0.65,
    directionDeg: 35,
  },
  colors: {
    waterDeep: '#18324a',
    waterShallow: '#2f5f73',
    toriiVermilion: '#c93b2b',
    mossGreen: '#456247',
    lanternWarm: '#ffb35c',
  },
};

export async function loadConfig(): Promise<GameConfig> {
  try {
    const res = await fetch('./config.json', { cache: 'no-store' });
    if (!res.ok) return DEFAULT_CONFIG;
    const raw = (await res.json()) as Partial<GameConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      graphics: { ...DEFAULT_CONFIG.graphics, ...raw.graphics },
      player: { ...DEFAULT_CONFIG.player, ...raw.player },
      controls: { ...DEFAULT_CONFIG.controls, ...raw.controls },
      time: { ...DEFAULT_CONFIG.time, ...raw.time },
      fog: { ...DEFAULT_CONFIG.fog, ...raw.fog },
      wind: { ...DEFAULT_CONFIG.wind, ...raw.wind },
      colors: { ...DEFAULT_CONFIG.colors, ...raw.colors },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}
