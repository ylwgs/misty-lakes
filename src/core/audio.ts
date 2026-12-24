import type { WeatherMode } from './worldTypes';

// Процедурный Web Audio движок (без внешних mp3, полностью офлайн)
export class AmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private waterfallGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private initialized = false;
  private volume = 0.65;
  private noteTimer = 4.0;
  private birdTimer = 3.5;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Общий шумовой буфер (розовый шум)
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.9;
    }

    const makeLoop = (filterType: BiquadFilterType, freq: number, q: number, initialGain: number): GainNode => {
      const src = this.ctx!.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = this.ctx!.createGain();
      gain.gain.value = initialGain;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      src.start();
      return gain;
    };

    this.windGain = makeLoop('bandpass', 320, 0.7, 0.14);
    this.waterGain = makeLoop('lowpass', 240, 0.6, 0.12);
    this.waterfallGain = makeLoop('bandpass', 580, 0.5, 0.0);
    this.rainGain = makeLoop('highpass', 1450, 0.5, 0.0);
    this.initialized = true;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.12);
    }
  }

  public update(
    dt: number,
    options: {
      hour: number;
      weather: WeatherMode;
      distToWaterfall: number;
      inContemplation: boolean;
      inBamboo: boolean;
      time: number;
    }
  ): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    const windBase = options.weather === 'rain' ? 0.24 : options.inBamboo ? 0.2 : 0.12;
    const windMod = windBase + Math.sin(options.time * 0.31) * 0.04;
    this.windGain?.gain.setTargetAtTime(Math.max(0.02, windMod), now, 0.4);

    const wfAmt = Math.max(0, 1 - options.distToWaterfall / 160);
    this.waterfallGain?.gain.setTargetAtTime(wfAmt * wfAmt * 0.42, now, 0.35);

    const rainTarget = options.weather === 'rain' ? 0.28 : 0.0;
    this.rainGain?.gain.setTargetAtTime(rainTarget, now, 0.6);

    this.waterGain?.gain.setTargetAtTime(0.11 + Math.sin(options.time * 0.65) * 0.03, now, 0.3);

    // Редкие пентатонические ноты (кото / сякухати) в созерцании и тишине
    this.noteTimer -= dt;
    if (this.noteTimer <= 0) {
      this.playPentatonicNote(options.inContemplation ? 0.14 : 0.06);
      this.noteTimer = options.inContemplation ? 4.5 + Math.random() * 5.0 : 12.0 + Math.random() * 14.0;
    }

    // Утренние птицы
    if (options.hour >= 5 && options.hour <= 11 && options.weather !== 'rain') {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.playBirdChirp();
        this.birdTimer = 6.0 + Math.random() * 10.0;
      }
    }
  }

  public playFootstep(surface: 'wood' | 'grass' | 'stone' | 'water'): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const freqMap = { wood: 145, stone: 240, grass: 95, water: 190 };
    osc.type = surface === 'water' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freqMap[surface] + Math.random() * 30, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.075);
    gain.gain.setValueAtTime(surface === 'water' ? 0.09 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playOarSplash(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.25);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playBell(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [146.8, 293.6, 440.0, 587.3, 880.0];
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, now + 6.0);
      const amp = 0.22 / (i + 1);
      gain.gain.setValueAtTime(amp, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 5.8 - i * 0.6);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 6.0);
    });
  }

  public playCatchChime(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const now = this.ctx!.currentTime + idx * 0.08;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.6);
    });
  }

  private playPentatonicNote(amp: number): void {
    if (!this.ctx || !this.masterGain) return;
    // Японская пентатоника (инсэн / мияко-буси)
    const scale = [293.66, 311.13, 392.0, 440.0, 466.16, 587.33];
    const f = scale[Math.floor(Math.random() * scale.length)];
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 3.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 3.4);
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const base = 1800 + Math.random() * 900;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.19);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }
}
