import type { VideoBackdrop, VideoCameraMove, VideoScriptResult } from './types';

export interface RenderVideoOptions {
  script: VideoScriptResult;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5';
  resolution: '480p' | '720p' | '1080p';
  includeCaptions: boolean;
  includeAudio: boolean;
  letterbox: boolean;
  referenceImage?: HTMLImageElement | null;
  canvas: HTMLCanvasElement;
  audioContext?: AudioContext | null;
  signal?: AbortSignal;
  onProgress?: (progress: number, statusText: string) => void;
}

export interface RenderedVideoOutput {
  blob: Blob;
  url: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  durationSec: number;
  width: number;
  height: number;
}

const DIMENSIONS: Record<
  RenderVideoOptions['aspectRatio'],
  Record<RenderVideoOptions['resolution'], { width: number; height: number }>
> = {
  '16:9': {
    '480p': { width: 854, height: 480 },
    '720p': { width: 1280, height: 720 },
    '1080p': { width: 1920, height: 1080 },
  },
  '9:16': {
    '480p': { width: 480, height: 854 },
    '720p': { width: 720, height: 1280 },
    '1080p': { width: 1080, height: 1920 },
  },
  '1:1': {
    '480p': { width: 480, height: 480 },
    '720p': { width: 720, height: 720 },
    '1080p': { width: 1080, height: 1080 },
  },
  '4:5': {
    '480p': { width: 480, height: 600 },
    '720p': { width: 720, height: 900 },
    '1080p': { width: 1080, height: 1350 },
  },
};

export const CINEMA_PLATES: Record<VideoBackdrop, string[]> = {
  city_night: [
    '/src/assets/images/plate_city_neon_1798465385861.jpg',
    '/src/assets/images/plate_neon_alley_1798465418465.jpg',
    '/src/assets/images/plate_city_skyline_1798465386330.jpg',
    '/src/assets/images/plate_highway_night_1798465420295.jpg',
    '/src/assets/images/studio_hero_reel_1798454988880.jpg',
  ],
  ocean: [
    '/src/assets/images/plate_ocean_waves_1798465405784.jpg',
    '/src/assets/images/preset_ocean_aerial_1798454989048.jpg',
    '/src/assets/images/plate_highway_night_1798465420295.jpg',
  ],
  mountains: [
    '/src/assets/images/plate_mountains_mist_1798465386155.jpg',
    '/src/assets/images/plate_abstract_aurora_1798465405167.jpg',
    '/src/assets/images/plate_forest_rays_1798465386887.jpg',
  ],
  forest: [
    '/src/assets/images/plate_forest_rays_1798465386887.jpg',
    '/src/assets/images/plate_mountains_mist_1798465386155.jpg',
    '/src/assets/images/plate_ocean_waves_1798465405784.jpg',
  ],
  desert: [
    '/src/assets/images/plate_desert_dunes_1798465405099.jpg',
    '/src/assets/images/plate_mountains_mist_1798465386155.jpg',
    '/src/assets/images/plate_highway_night_1798465420295.jpg',
  ],
  space: [
    '/src/assets/images/plate_space_cosmos_1798465405115.jpg',
    '/src/assets/images/plate_abstract_aurora_1798465405167.jpg',
    '/src/assets/images/plate_city_skyline_1798465386330.jpg',
  ],
  studio: [
    '/src/assets/images/plate_studio_stage_1798465406027.jpg',
    '/src/assets/images/preset_product_luxury_1798454989076.jpg',
    '/src/assets/images/preset_cinematic_portrait_1798454988084.jpg',
    '/src/assets/images/preset_urban_dancer_1798454989103.jpg',
  ],
  abstract: [
    '/src/assets/images/plate_abstract_aurora_1798465405167.jpg',
    '/src/assets/images/plate_space_cosmos_1798465405115.jpg',
    '/src/assets/images/plate_highway_night_1798465420295.jpg',
  ],
};

function selectShotPlateUrls(script: VideoScriptResult): string[] {
  const pool = [...(CINEMA_PLATES[script.backdrop] ?? CINEMA_PLATES.city_night)];
  const contextText = `${script.title} ${script.logline} ${script.shots.map((s) => s.action).join(' ')}`.toLowerCase();

  // Promote keyword-matched plates to the front for stronger prompt relevance
  const boostRules: Array<{ keywords: string[]; url: string }> = [
    { keywords: ['alley', 'ramen', 'puddle', 'steam', 'crimson', 'backstreet'], url: '/src/assets/images/plate_neon_alley_1798465418465.jpg' },
    { keywords: ['highway', 'traffic', 'car', 'drive', 'bridge', 'road', 'headlight'], url: '/src/assets/images/plate_highway_night_1798465420295.jpg' },
    { keywords: ['skyline', 'tower', 'skyscraper', 'rooftop', 'drone', 'aerial'], url: '/src/assets/images/plate_city_skyline_1798465386330.jpg' },
    { keywords: ['dancer', 'dance', 'choreography', 'streetwear'], url: '/src/assets/images/preset_urban_dancer_1798454989103.jpg' },
    { keywords: ['portrait', 'face', 'woman', 'man', 'close-up', 'person'], url: '/src/assets/images/preset_cinematic_portrait_1798454988084.jpg' },
    { keywords: ['product', 'luxury', 'bottle', 'watch', 'commercial', 'perfume'], url: '/src/assets/images/preset_product_luxury_1798454989076.jpg' },
    { keywords: ['aurora', 'northern lights', 'lake', 'iceland'], url: '/src/assets/images/plate_abstract_aurora_1798465405167.jpg' },
    { keywords: ['wave', 'ocean', 'sea', 'storm', 'moonlight'], url: '/src/assets/images/plate_ocean_waves_1798465405784.jpg' },
    { keywords: ['beach', 'coast', 'turquoise', 'island'], url: '/src/assets/images/preset_ocean_aerial_1798454989048.jpg' },
    { keywords: ['desert', 'dune', 'sand', 'sahara'], url: '/src/assets/images/plate_desert_dunes_1798465405099.jpg' },
    { keywords: ['forest', 'woods', 'tree', 'jungle', 'sunbeam'], url: '/src/assets/images/plate_forest_rays_1798465386887.jpg' },
    { keywords: ['mountain', 'peak', 'snow', 'alpine', 'summit'], url: '/src/assets/images/plate_mountains_mist_1798465386155.jpg' },
    { keywords: ['space', 'planet', 'orbit', 'galaxy', 'nebula', 'star'], url: '/src/assets/images/plate_space_cosmos_1798465405115.jpg' },
    { keywords: ['stage', 'spotlight', 'studio', 'suit', 'silhouette'], url: '/src/assets/images/plate_studio_stage_1798465406027.jpg' },
  ];

  const boosted: string[] = [];
  for (const rule of boostRules) {
    if (rule.keywords.some((k) => contextText.includes(k))) {
      if (!boosted.includes(rule.url)) boosted.push(rule.url);
    }
  }

  const ordered = [...boosted, ...pool.filter((u) => !boosted.includes(u))];
  return ordered.length > 0 ? ordered : CINEMA_PLATES.city_night;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function createUnlockedAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

function getRecorderCandidates(
  withAudio: boolean,
): Array<{ mimeType: string; extension: 'mp4' | 'webm' }> {
  const list: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = withAudio
    ? [
        { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4', extension: 'mp4' },
      ]
    : [
        { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
        { mimeType: 'video/mp4', extension: 'mp4' },
      ];

  const supported: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [];
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const c of list) {
      try {
        if (MediaRecorder.isTypeSupported(c.mimeType)) {
          supported.push(c);
        }
      } catch {
        // skip unsupported mime query
      }
    }
  }
  supported.push({ mimeType: '', extension: 'webm' });
  return supported;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * Math.max(0, Math.min(1, t))) - 1) / 2;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(99, 102, 241, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

interface SceneAssets {
  particles: Particle[];
  grainCanvas: HTMLCanvasElement;
}

function buildSceneAssets(script: VideoScriptResult): SceneAssets {
  const rand = seededRandom(script.title.length * 9173 + script.backdrop.length * 419);
  const particles: Particle[] = [];
  const pCount =
    script.atmosphere === 'rain'
      ? 110
      : script.atmosphere === 'snow'
        ? 85
        : script.atmosphere === 'embers'
          ? 55
          : script.atmosphere === 'bokeh'
            ? 14
            : script.atmosphere === 'mist'
              ? 10
              : 45;

  for (let i = 0; i < pCount; i++) {
    particles.push({
      x: rand(),
      y: rand(),
      vx: (rand() - 0.5) * 0.04,
      vy:
        script.atmosphere === 'rain'
          ? 1.1 + rand() * 0.75
          : script.atmosphere === 'snow'
            ? 0.06 + rand() * 0.06
            : script.atmosphere === 'embers'
              ? -(0.09 + rand() * 0.14)
              : (rand() - 0.5) * 0.02,
      size:
        script.atmosphere === 'bokeh'
          ? 0.03 + rand() * 0.06
          : script.atmosphere === 'mist'
            ? 0.25 + rand() * 0.22
            : 0.0012 + rand() * 0.0028,
      alpha: 0.14 + rand() * 0.42,
      phase: rand() * Math.PI * 2,
    });
  }

  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = 160;
  grainCanvas.height = 160;
  const gctx = grainCanvas.getContext('2d');
  if (gctx) {
    const img = gctx.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(rand() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 18;
    }
    gctx.putImageData(img, 0, 0);
  }

  return { particles, grainCanvas };
}

function getCameraTransform(
  move: VideoCameraMove,
  t: number,
  w: number,
  h: number,
  globalTime: number,
  shotIndex: number,
) {
  const e = easeInOutSine(t);
  // Subtle organic Steadicam breathing motion so frames never look rigidly frozen
  const breatheX = Math.sin(globalTime * 0.75 + shotIndex * 2.1) * w * 0.004;
  const breatheY = Math.cos(globalTime * 0.6 + shotIndex * 1.3) * h * 0.003;

  switch (move) {
    case 'zoom_in':
      return { scale: 1.06 + e * 0.14, tx: breatheX, ty: -e * h * 0.014 + breatheY };
    case 'zoom_out':
      return { scale: 1.2 - e * 0.14, tx: breatheX, ty: (1 - e) * -h * 0.01 + breatheY };
    case 'pan_left':
      return { scale: 1.15, tx: (0.5 - e) * w * 0.08 + breatheX, ty: breatheY };
    case 'pan_right':
      return { scale: 1.15, tx: (e - 0.5) * w * 0.08 + breatheX, ty: breatheY };
    case 'tilt_up':
      return { scale: 1.14, tx: breatheX, ty: (e - 0.5) * h * 0.06 + breatheY };
    case 'tilt_down':
      return { scale: 1.14, tx: breatheX, ty: (0.5 - e) * h * 0.06 + breatheY };
    case 'dolly':
      return { scale: 1.05 + e * 0.17, tx: (e - 0.5) * w * 0.035 + breatheX, ty: -e * h * 0.018 + breatheY };
    case 'static':
    default:
      return { scale: 1.05 + Math.sin(e * Math.PI) * 0.035, tx: breatheX * 1.2, ty: breatheY * 1.2 };
  }
}

function drawCoverPhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  ctx.restore();
}

function drawAtmosphericOverlay(
  ctx: CanvasRenderingContext2D,
  script: VideoScriptResult,
  assets: SceneAssets,
  w: number,
  h: number,
  globalTime: number,
) {
  const mode = script.atmosphere;

  // Subtle drifting anamorphic light flare sweep
  const flareX = w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(globalTime * 0.35)));
  const flareY = h * 0.34;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const streak = ctx.createRadialGradient(flareX, flareY, 0, flareX, flareY, w * 0.42);
  streak.addColorStop(0, hexToRgba(script.palette.glow, 0.11));
  streak.addColorStop(0.35, hexToRgba(script.palette.accent, 0.05));
  streak.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  if (mode === 'none' || mode === 'stars') return;

  if (mode === 'rain') {
    ctx.save();
    ctx.lineCap = 'round';
    for (const p of assets.particles) {
      const px = ((p.x + globalTime * 0.09) % 1.15) * w;
      const py = ((p.y + globalTime * p.vy) % 1.2) * h - h * 0.08;
      ctx.strokeStyle = `rgba(220, 236, 255, ${p.alpha * 0.55})`;
      ctx.lineWidth = Math.max(0.9, w * 0.0009);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - w * 0.011, py + h * 0.055);
      ctx.stroke();
    }
    ctx.restore();
  } else if (mode === 'snow' || mode === 'dust' || mode === 'embers') {
    ctx.save();
    ctx.globalCompositeOperation = mode === 'embers' ? 'screen' : 'source-over';
    for (const p of assets.particles) {
      const px = (((p.x + Math.sin(globalTime * 0.7 + p.phase) * 0.02 + globalTime * p.vx) % 1) + 1) % 1 * w;
      const py = (((p.y + globalTime * p.vy) % 1) + 1) % 1 * h;
      const radius = Math.max(1, p.size * w);
      ctx.fillStyle =
        mode === 'embers'
          ? `rgba(255, 160, 75, ${p.alpha * 0.85})`
          : mode === 'snow'
            ? `rgba(241, 245, 249, ${p.alpha * 0.65})`
            : `rgba(255, 245, 225, ${p.alpha * 0.42})`;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (mode === 'bokeh' || mode === 'mist') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const p of assets.particles) {
      const px = (((p.x + Math.sin(globalTime * 0.22 + p.phase) * 0.045) % 1) + 1) % 1 * w;
      const py = (((p.y + Math.cos(globalTime * 0.18 + p.phase) * 0.03) % 1) + 1) % 1 * h;
      const r = p.size * Math.min(w, h);
      const bg = ctx.createRadialGradient(px, py, 0, px, py, r);
      const color = mode === 'mist' ? '#CBD5E1' : script.palette.accent;
      bg.addColorStop(0, hexToRgba(color, mode === 'mist' ? 0.075 : p.alpha * 0.16));
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

async function createAmbientAudio(
  script: VideoScriptResult,
  totalDurationSec: number,
  providedCtx?: AudioContext | null,
): Promise<{ stream: MediaStream; cleanup: () => void } | null> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ownsContext = !providedCtx;
    const ctx = providedCtx && providedCtx.state !== 'closed' ? providedCtx : new AudioCtx();
    if (ctx.state === 'suspended') {
      try {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((r) => window.setTimeout(r, 250)),
        ]);
      } catch {
        // ignore resume error
      }
    }

    if (ctx.state !== 'running') {
      if (ownsContext) {
        try {
          void ctx.close();
        } catch {
          // ignore
        }
      }
      return null;
    }

    const dest = ctx.createMediaStreamDestination();
    const master = ctx.createGain();
    const now = ctx.currentTime;

    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.24, now + 0.8);
    master.gain.setValueAtTime(0.24, Math.max(now + 0.9, now + totalDurationSec - 1.2));
    master.gain.exponentialRampToValueAtTime(0.0001, now + totalDurationSec);
    master.connect(dest);

    const chords: Record<VideoScriptResult['mood'], number[]> = {
      nocturnal: [110, 164.81, 196, 261.63],
      warm: [130.81, 164.81, 196, 246.94],
      dramatic: [98, 146.83, 196, 233.08],
      serene: [146.83, 220, 261.63, 329.63],
      energetic: [123.47, 185, 246.94, 293.66],
      suspense: [92.5, 130.81, 174.61, 220],
    };
    const freqs = chords[script.mood] ?? chords.nocturnal;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = script.mood === 'suspense' ? 420 : 680;
    filter.connect(master);

    const stopNodes: AudioScheduledSourceNode[] = [];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      osc.detune.value = (idx - 1.5) * 4;
      g.gain.value = idx === 0 ? 0.16 : 0.08;
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + totalDurationSec + 0.25);
      stopNodes.push(osc);
    });

    if (script.atmosphere === 'rain' || script.backdrop === 'ocean' || script.atmosphere === 'mist') {
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.025 * white) / 1.025;
        lastOut = output[i];
        output[i] *= 2.2;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;
      const nFilter = ctx.createBiquadFilter();
      nFilter.type = script.atmosphere === 'rain' ? 'bandpass' : 'lowpass';
      nFilter.frequency.value = script.atmosphere === 'rain' ? 1400 : 520;
      const ng = ctx.createGain();
      ng.gain.value = 0.22;
      noise.connect(nFilter);
      nFilter.connect(ng);
      ng.connect(master);
      noise.start(now);
      noise.stop(now + totalDurationSec + 0.25);
      stopNodes.push(noise);
    }

    return {
      stream: dest.stream,
      cleanup: () => {
        for (const n of stopNodes) {
          try {
            n.stop();
          } catch {
            // already stopped
          }
        }
        try {
          master.disconnect();
        } catch {
          // ignore
        }
        if (ownsContext) {
          try {
            void ctx.close();
          } catch {
            // ignore
          }
        }
      },
    };
  } catch {
    return null;
  }
}

function createMediaRecorderSafe(
  stream: MediaStream,
  candidateMime: string,
  videoBitsPerSecond: number,
): MediaRecorder {
  if (candidateMime) {
    try {
      return new MediaRecorder(stream, { mimeType: candidateMime, videoBitsPerSecond });
    } catch {
      // fall through
    }
  }
  return new MediaRecorder(stream);
}

interface SinglePassConfig {
  canvas: HTMLCanvasElement;
  dims: { width: number; height: number };
  script: VideoScriptResult;
  totalDurationSec: number;
  withAudio: boolean;
  mimeCandidate: { mimeType: string; extension: 'mp4' | 'webm' };
  videoBitsPerSecond: number;
  audioContext?: AudioContext | null;
  renderFrame: (elapsedSec: number) => void;
  windows: Array<{ start: number; end: number }>;
  signal?: AbortSignal;
  onProgress?: (progress: number, statusText: string) => void;
}

async function runSingleRecordPass(cfg: SinglePassConfig): Promise<RenderedVideoOutput> {
  const {
    canvas,
    dims,
    script,
    totalDurationSec,
    withAudio,
    mimeCandidate,
    videoBitsPerSecond,
    audioContext,
    renderFrame,
    windows,
    signal,
    onProgress,
  } = cfg;

  renderFrame(0);
  await new Promise<void>((r) => requestAnimationFrame(() => r()));

  const audioBundle = withAudio
    ? await createAmbientAudio(script, totalDurationSec, audioContext)
    : null;

  const canvasStream = canvas.captureStream(30);
  const videoTracks = canvasStream.getVideoTracks();
  const primaryVideoTrack = videoTracks[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined;

  const combinedStream = new MediaStream();
  videoTracks.forEach((track) => combinedStream.addTrack(track));
  if (audioBundle) {
    audioBundle.stream.getAudioTracks().forEach((track) => combinedStream.addTrack(track));
  }

  const recorder = createMediaRecorderSafe(
    combinedStream,
    mimeCandidate.mimeType,
    videoBitsPerSecond,
  );
  const resolvedMime = recorder.mimeType || mimeCandidate.mimeType || 'video/webm';
  const resolvedExt: 'mp4' | 'webm' = resolvedMime.includes('mp4') ? 'mp4' : 'webm';
  const chunks: Blob[] = [];

  return new Promise<RenderedVideoOutput>((resolve, reject) => {
    let timerId = 0;
    let settled = false;
    let stopping = false;

    const cleanup = () => {
      if (timerId) {
        window.clearInterval(timerId);
        timerId = 0;
      }
      audioBundle?.cleanup();
      canvasStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      reject(err);
    };

    const onAbort = () => fail(new Error('Video rendering cancelled.'));
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    recorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) {
        chunks.push(evt.data);
      }
    };

    recorder.onerror = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
      fail(new Error('Browser video encoder encountered an error.'));
    };

    recorder.onstop = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (settled) return;
      settled = true;
      cleanup();
      const blob = new Blob(chunks, { type: resolvedMime });
      if (blob.size === 0) {
        reject(new Error('EMPTY_RECORDED_VIDEO'));
        return;
      }
      const url = URL.createObjectURL(blob);
      onProgress?.(100, 'Video ready');
      resolve({
        blob,
        url,
        mimeType: resolvedMime,
        extension: resolvedExt,
        durationSec: Math.round(totalDurationSec),
        width: dims.width,
        height: dims.height,
      });
    };

    try {
      recorder.start(250);
    } catch (err) {
      if (signal) signal.removeEventListener('abort', onAbort);
      cleanup();
      reject(err instanceof Error ? err : new Error('Could not start video recorder.'));
      return;
    }

    const startTime = performance.now();
    const drawTick = () => {
      if (settled || stopping) return;
      const elapsedSec = (performance.now() - startTime) / 1000;
      renderFrame(elapsedSec);
      if (primaryVideoTrack && typeof primaryVideoTrack.requestFrame === 'function') {
        try {
          primaryVideoTrack.requestFrame();
        } catch {
          // ignore
        }
      }

      const pct = Math.min(99, Math.round((elapsedSec / totalDurationSec) * 100));
      const activeIdx =
        windows.findIndex((win) => elapsedSec >= win.start && elapsedSec < win.end) + 1 ||
        windows.length;
      onProgress?.(pct, `Compositing shot ${activeIdx} of ${windows.length}...`);

      if (elapsedSec >= totalDurationSec) {
        stopping = true;
        if (timerId) {
          window.clearInterval(timerId);
          timerId = 0;
        }
        window.setTimeout(() => {
          if (settled) return;
          if (recorder.state === 'recording') {
            try {
              recorder.requestData();
            } catch {
              // ignore
            }
            window.setTimeout(() => {
              if (!settled && recorder.state !== 'inactive') {
                try {
                  recorder.stop();
                } catch {
                  // ignore
                }
              }
            }, 120);
          }
        }, 80);
      }
    };

    drawTick();
    timerId = window.setInterval(drawTick, 33);
  });
}

export async function renderPromptVideo(options: RenderVideoOptions): Promise<RenderedVideoOutput> {
  const {
    script,
    aspectRatio,
    resolution,
    includeCaptions,
    includeAudio,
    letterbox,
    referenceImage,
    canvas,
    audioContext,
    signal,
    onProgress,
  } = options;

  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
    throw new Error('This browser does not support video recording. Please try Chrome, Edge, or Firefox.');
  }

  const rawDims = DIMENSIONS[aspectRatio][resolution];
  const dims = {
    width: rawDims.width - (rawDims.width % 2),
    height: rawDims.height - (rawDims.height % 2),
  };
  canvas.width = dims.width;
  canvas.height = dims.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video canvas.');
  }

  onProgress?.(0, 'Loading cinematic film plates...');

  // Preload distinct photorealistic film plates for every shot
  const plateUrls = selectShotPlateUrls(script);
  const loadedPlates: HTMLImageElement[] = [];

  if (referenceImage && referenceImage.complete && referenceImage.naturalWidth > 0) {
    loadedPlates.push(referenceImage);
  } else {
    const needed = Math.min(plateUrls.length, Math.max(2, script.shots.length));
    const results = await Promise.all(plateUrls.slice(0, needed).map((u) => loadImage(u)));
    for (const img of results) {
      if (img) loadedPlates.push(img);
    }
    if (loadedPlates.length === 0) {
      const fallback = await loadImage('/src/assets/images/plate_city_neon_1798465385861.jpg');
      if (fallback) loadedPlates.push(fallback);
    }
  }

  const assets = buildSceneAssets(script);
  const grainPattern = ctx.createPattern(assets.grainCanvas, 'repeat');
  const totalDurationSec = Math.max(
    4,
    script.shots.reduce((sum, sh) => sum + sh.durationSec, 0),
  );

  const windows: Array<{
    shot: VideoScriptResult['shots'][number];
    start: number;
    end: number;
    index: number;
    plate: HTMLImageElement | null;
  }> = [];
  let cursor = 0;
  script.shots.forEach((shot, index) => {
    windows.push({
      shot,
      start: cursor,
      end: cursor + shot.durationSec,
      index,
      plate: loadedPlates.length > 0 ? loadedPlates[index % loadedPlates.length] : null,
    });
    cursor += shot.durationSec;
  });

  const videoBitsPerSecond =
    resolution === '1080p' ? 6_000_000 : resolution === '720p' ? 3_500_000 : 1_800_000;

  const CROSSFADE_SEC = 0.75;

  const drawShotLayer = (
    win: (typeof windows)[number],
    localT: number,
    elapsedSec: number,
    alpha: number,
  ) => {
    const w = dims.width;
    const h = dims.height;
    ctx.save();
    ctx.globalAlpha = alpha;
    const cam = getCameraTransform(win.shot.cameraMove, localT, w, h, elapsedSec, win.index);
    ctx.translate(w / 2 + cam.tx, h / 2 + cam.ty);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-w / 2, -h / 2);

    if (win.plate) {
      drawCoverPhoto(ctx, win.plate, w, h, 1);
    } else {
      ctx.fillStyle = script.palette.bgTop;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  };

  const renderFrame = (elapsedSec: number) => {
    const w = dims.width;
    const h = dims.height;
    const clamped = Math.max(0, Math.min(totalDurationSec, elapsedSec));
    const currentIdx = Math.max(
      0,
      windows.findIndex((win) => clamped >= win.start && clamped < win.end),
    );
    const current = windows[currentIdx] ?? windows[windows.length - 1];
    const shotElapsed = clamped - current.start;
    const shotDur = Math.max(0.5, current.shot.durationSec);
    const localT = Math.max(0, Math.min(1, shotElapsed / shotDur));

    ctx.fillStyle = '#040509';
    ctx.fillRect(0, 0, w, h);

    // True dual-plate cross-dissolve between consecutive cinema frames
    const prev = currentIdx > 0 ? windows[currentIdx - 1] : null;
    if (prev && current.shot.transition === 'crossfade' && shotElapsed < CROSSFADE_SEC) {
      const mix = easeInOutSine(shotElapsed / CROSSFADE_SEC);
      drawShotLayer(prev, 1, clamped, 1);
      drawShotLayer(current, localT, clamped, mix);
    } else {
      drawShotLayer(current, localT, clamped, 1);
    }

    // Subtle cinema color grade harmonization (keeps photographic realism intact)
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const grade = ctx.createLinearGradient(0, 0, w, h);
    grade.addColorStop(0, hexToRgba(script.palette.primary, 0.22));
    grade.addColorStop(1, hexToRgba(script.palette.accent, 0.14));
    ctx.fillStyle = grade;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    drawAtmosphericOverlay(ctx, script, assets, w, h, clamped);

    // Authentic subtle 35mm film grain
    if (grainPattern) {
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.translate((Math.sin(clamped * 47) * 80) | 0, (Math.cos(clamped * 37) * 80) | 0);
      ctx.fillStyle = grainPattern;
      ctx.fillRect(-100, -100, w + 200, h + 200);
      ctx.restore();
    }

    // Deep optical lens vignette
    const vig = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.34,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.78,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    if (includeCaptions) {
      const bot = ctx.createLinearGradient(0, h * 0.68, 0, h);
      bot.addColorStop(0, 'rgba(0,0,0,0)');
      bot.addColorStop(1, 'rgba(0,0,0,0.62)');
      ctx.fillStyle = bot;
      ctx.fillRect(0, h * 0.68, w, h * 0.32);
    }

    // Understated opening title card (refined film-festival style, never blocking focal subject)
    if (includeCaptions && clamped < 2.6) {
      const titleAlpha =
        clamped < 0.55 ? clamped / 0.55 : clamped > 2.0 ? Math.max(0, 1 - (clamped - 2.0) / 0.6) : 1;
      ctx.save();
      ctx.globalAlpha = titleAlpha;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F8FAFC';
      const titleSize = Math.round(Math.min(w, h) * 0.044);
      ctx.font = `500 ${titleSize}px "Outfit", system-ui, sans-serif`;
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 16;
      const lines = wrapText(ctx, script.title, w * 0.78);
      const startY = h * 0.22;
      lines.forEach((line, idx) => {
        ctx.fillText(line.toUpperCase(), w / 2, startY + idx * titleSize * 1.25);
      });
      ctx.restore();
    }

    // Crisp lower-third subtitle caption
    if (includeCaptions && current.shot.caption) {
      const fadeIn = Math.min(1, shotElapsed / 0.4);
      const fadeOut = Math.min(1, (shotDur - shotElapsed) / 0.4);
      const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      const fontSize = Math.round(Math.min(w, h) * 0.032);
      ctx.font = `400 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 10;
      const lines = wrapText(ctx, current.shot.caption, w * 0.8);
      const bottomOffset = letterbox && aspectRatio === '16:9' ? h * 0.135 : h * 0.085;
      lines.forEach((line, idx) => {
        const y = h - bottomOffset - (lines.length - 1 - idx) * (fontSize * 1.32);
        ctx.fillText(line, w / 2, y);
      });
      ctx.restore();
    }

    if (current.shot.transition === 'dip_black') {
      const edge = Math.min(shotElapsed, shotDur - shotElapsed);
      if (edge < 0.35 && clamped > 0.35 && clamped < totalDurationSec - 0.35) {
        ctx.fillStyle = `rgba(0,0,0,${Math.max(0, 1 - edge / 0.35)})`;
        ctx.fillRect(0, 0, w, h);
      }
    }

    if (letterbox && aspectRatio === '16:9') {
      const barH = Math.round(h * 0.075);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }

    if (clamped < 0.45) {
      ctx.fillStyle = `rgba(0,0,0,${1 - clamped / 0.45})`;
      ctx.fillRect(0, 0, w, h);
    } else if (totalDurationSec - clamped < 0.65) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, 1 - (totalDurationSec - clamped) / 0.65)})`;
      ctx.fillRect(0, 0, w, h);
    }
  };

  const primaryCandidates = getRecorderCandidates(includeAudio);
  const attempts: Array<{ withAudio: boolean; mime: { mimeType: string; extension: 'mp4' | 'webm' } }> = [];
  if (primaryCandidates[0]) {
    attempts.push({ withAudio: includeAudio, mime: primaryCandidates[0] });
  }
  attempts.push({
    withAudio: false,
    mime: getRecorderCandidates(false)[0] ?? { mimeType: '', extension: 'webm' },
  });
  if (attempts[attempts.length - 1].mime.mimeType !== '') {
    attempts.push({ withAudio: false, mime: { mimeType: '', extension: 'webm' } });
  }

  let lastError: Error | null = null;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (signal?.aborted) {
      throw new Error('Video rendering cancelled.');
    }
    if (i > 0) {
      onProgress?.(0, 'Retrying with compatible video format...');
    }
    try {
      return await runSingleRecordPass({
        canvas,
        dims,
        script,
        totalDurationSec,
        withAudio: attempt.withAudio,
        mimeCandidate: attempt.mime,
        videoBitsPerSecond,
        audioContext,
        renderFrame,
        windows,
        signal,
        onProgress,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Encoding failed.';
      if (msg.toLowerCase().includes('cancelled')) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(msg);
      if (msg !== 'EMPTY_RECORDED_VIDEO' && i === attempts.length - 1) {
        throw lastError;
      }
    }
  }

  throw new Error(
    lastError?.message === 'EMPTY_RECORDED_VIDEO'
      ? 'Your browser could not encode video frames. Try turning off Ambient Audio, selecting 720p, or using Chrome/Edge.'
      : lastError?.message || 'Could not encode video in this browser.',
  );
}
