import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Eye,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Loader2,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  RotateCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Type,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Crop,
  Palette,
} from 'lucide-react';
import { CameraCaptureModal } from './CameraCaptureModal';
import { STUDIO_MEDIA } from '../lib/constants';
import type { SendToImageToVideoPayload } from '../lib/types';

interface MediaEditorStudioProps {
  onSendToVideo: (payload: SendToImageToVideoPayload) => void;
}

type EditorTab = 'adjust' | 'styles' | 'crop' | 'text' | 'video';
type MediaKind = 'image' | 'video';
type AspectPreset = 'original' | '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | '21:9';
type TextPosition = 'top' | 'center' | 'bottom';

interface Adjustments {
  exposure: number; // -50..50
  brilliance: number; // -50..50
  contrast: number; // -50..50
  brightness: number; // -50..50
  saturation: number; // -100..100
  vibrance: number; // -50..50
  warmth: number; // -50..50
  tint: number; // -50..50
  fade: number; // 0..60
  vignette: number; // 0..80
  grain: number; // 0..50
  sharpness: number; // 0..50
  blur: number; // 0..12
}

interface EditorState {
  adjustments: Adjustments;
  styleId: string;
  styleIntensity: number; // 0..100
  aspect: AspectPreset;
  rotate90: number; // 0, 90, 180, 270
  straighten: number; // -45..45
  flipH: boolean;
  flipV: boolean;
  textContent: string;
  textColor: string;
  textSize: number; // 18..96
  textPosition: TextPosition;
  textBackdrop: boolean;
}

interface PhotoStylePreset {
  id: string;
  label: string;
  swatch: string;
  delta: Partial<Adjustments>;
  grayscale?: number;
  sepia?: number;
  hueRotate?: number;
}

const DEFAULT_ADJUSTMENTS: Adjustments = {
  exposure: 0,
  brilliance: 0,
  contrast: 0,
  brightness: 0,
  saturation: 0,
  vibrance: 0,
  warmth: 0,
  tint: 0,
  fade: 0,
  vignette: 0,
  grain: 0,
  sharpness: 0,
  blur: 0,
};

const DEFAULT_STATE: EditorState = {
  adjustments: { ...DEFAULT_ADJUSTMENTS },
  styleId: 'original',
  styleIntensity: 100,
  aspect: 'original',
  rotate90: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  textContent: '',
  textColor: '#ffffff',
  textSize: 44,
  textPosition: 'bottom',
  textBackdrop: true,
};

const PHOTO_STYLES: PhotoStylePreset[] = [
  { id: 'original', label: 'Original', swatch: 'from-slate-600 to-slate-800', delta: {} },
  {
    id: 'vivid',
    label: 'Vivid',
    swatch: 'from-sky-400 to-indigo-600',
    delta: { contrast: 14, saturation: 28, vibrance: 18, brilliance: 10 },
  },
  {
    id: 'vivid_warm',
    label: 'Vivid Warm',
    swatch: 'from-amber-400 to-rose-500',
    delta: { contrast: 12, saturation: 24, warmth: 24, brilliance: 8 },
  },
  {
    id: 'vivid_cool',
    label: 'Vivid Cool',
    swatch: 'from-cyan-400 to-blue-700',
    delta: { contrast: 14, saturation: 22, warmth: -22, brilliance: 8 },
  },
  {
    id: 'dramatic',
    label: 'Dramatic',
    swatch: 'from-slate-500 to-zinc-950',
    delta: { contrast: 28, exposure: -8, saturation: -14, vignette: 24, sharpness: 16 },
  },
  {
    id: 'dramatic_warm',
    label: 'Dramatic Warm',
    swatch: 'from-orange-500 to-stone-900',
    delta: { contrast: 26, warmth: 22, exposure: -6, vignette: 26, fade: 8 },
  },
  {
    id: 'dramatic_cool',
    label: 'Dramatic Cool',
    swatch: 'from-blue-400 to-slate-950',
    delta: { contrast: 26, warmth: -24, exposure: -6, vignette: 28, saturation: -10 },
  },
  {
    id: 'golden',
    label: 'Golden Hour',
    swatch: 'from-yellow-300 to-orange-600',
    delta: { warmth: 36, brilliance: 14, saturation: 14, fade: 10, vignette: 14 },
  },
  {
    id: 'teal_orange',
    label: 'Teal & Orange',
    swatch: 'from-teal-400 to-amber-500',
    delta: { contrast: 20, saturation: 20, warmth: 10, tint: -12, vignette: 18 },
    hueRotate: -6,
  },
  {
    id: 'matte',
    label: 'Matte Cinema',
    swatch: 'from-zinc-400 to-neutral-800',
    delta: { fade: 28, contrast: -8, warmth: 8, grain: 14, vignette: 16 },
  },
  {
    id: 'mono',
    label: 'Mono',
    swatch: 'from-zinc-200 to-zinc-700',
    delta: { contrast: 12 },
    grayscale: 1,
  },
  {
    id: 'silvertone',
    label: 'Silvertone',
    swatch: 'from-slate-100 to-slate-600',
    delta: { contrast: 18, brilliance: 14, fade: 10, sharpness: 12 },
    grayscale: 1,
  },
  {
    id: 'noir',
    label: 'Noir',
    swatch: 'from-neutral-400 to-black',
    delta: { contrast: 38, exposure: -12, vignette: 42, grain: 18 },
    grayscale: 1,
  },
  {
    id: 'pastel',
    label: 'Pastel Film',
    swatch: 'from-pink-200 to-sky-300',
    delta: { brightness: 10, fade: 22, saturation: -12, warmth: 6 },
    sepia: 0.12,
  },
];

const ASPECT_OPTIONS: Array<{ id: AspectPreset; label: string; ratio: number | null }> = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '21:9', label: '21:9', ratio: 21 / 9 },
];

const STARTER_PHOTOS = [
  { label: 'Portrait', url: STUDIO_MEDIA.portrait },
  { label: 'Ocean', url: STUDIO_MEDIA.oceanAerial },
  { label: 'Product', url: STUDIO_MEDIA.luxuryProduct },
  { label: 'City Night', url: STUDIO_MEDIA.heroReel },
];

const ADJUST_CONTROLS: Array<{
  key: keyof Adjustments;
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'exposure', label: 'Exposure', min: -50, max: 50 },
  { key: 'brilliance', label: 'Brilliance', min: -50, max: 50 },
  { key: 'contrast', label: 'Contrast', min: -50, max: 50 },
  { key: 'brightness', label: 'Brightness', min: -50, max: 50 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
  { key: 'vibrance', label: 'Vibrance', min: -50, max: 50 },
  { key: 'warmth', label: 'Warmth', min: -50, max: 50 },
  { key: 'tint', label: 'Tint', min: -50, max: 50 },
  { key: 'fade', label: 'Fade', min: 0, max: 60 },
  { key: 'sharpness', label: 'Definition', min: 0, max: 50 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 80 },
  { key: 'grain', label: 'Film Grain', min: 0, max: 50 },
  { key: 'blur', label: 'Soft Blur', min: 0, max: 12 },
];

function computeEffective(state: EditorState) {
  const style = PHOTO_STYLES.find((s) => s.id === state.styleId) ?? PHOTO_STYLES[0];
  const factor = state.styleId === 'original' ? 0 : state.styleIntensity / 100;
  const eff: Adjustments = { ...state.adjustments };

  for (const key of Object.keys(DEFAULT_ADJUSTMENTS) as Array<keyof Adjustments>) {
    const delta = style.delta[key] ?? 0;
    eff[key] = eff[key] + delta * factor;
  }

  const brightness = Math.max(
    0.2,
    1 + eff.exposure * 0.012 + eff.brightness * 0.01 + eff.brilliance * 0.006,
  );
  const contrast = Math.max(
    0.25,
    1 + eff.contrast * 0.012 + eff.sharpness * 0.004 - eff.fade * 0.006,
  );
  const saturate = Math.max(0, 1 + eff.saturation * 0.01 + eff.vibrance * 0.008);
  const sepia = Math.min(1, Math.max(0, (style.sepia ?? 0) * factor + Math.max(0, eff.warmth) * 0.009));
  const hueRotate =
    (style.hueRotate ?? 0) * factor +
    eff.tint * 0.5 +
    (eff.warmth < 0 ? eff.warmth * 0.35 : 0);
  const grayscale = Math.min(1, Math.max(0, (style.grayscale ?? 0) * factor));

  const filterParts = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];
  if (grayscale > 0.01) filterParts.push(`grayscale(${grayscale.toFixed(3)})`);
  if (sepia > 0.01) filterParts.push(`sepia(${sepia.toFixed(3)})`);
  if (Math.abs(hueRotate) > 0.5) filterParts.push(`hue-rotate(${hueRotate.toFixed(1)}deg)`);
  if (eff.blur > 0.1) filterParts.push(`blur(${eff.blur.toFixed(1)}px)`);

  return {
    filter: filterParts.join(' '),
    fade: Math.max(0, Math.min(60, eff.fade)),
    vignette: Math.max(0, Math.min(90, eff.vignette)),
    grain: Math.max(0, Math.min(60, eff.grain)),
    warmth: eff.warmth,
  };
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function MediaEditorStudio({ onSendToVideo }: MediaEditorStudioProps) {
  const [tab, setTab] = useState<EditorTab>('adjust');
  const [mediaKind, setMediaKind] = useState<MediaKind>('image');
  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [mediaName, setMediaName] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);

  const [state, setState] = useState<EditorState>(() => structuredClone(DEFAULT_STATE));
  const [history, setHistory] = useState<EditorState[]>([]);
  const [future, setFuture] = useState<EditorState[]>([]);
  const [comparing, setComparing] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Export settings
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>(
    'image/jpeg',
  );
  const [exportQuality, setExportQuality] = useState(92);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [statusNote, setStatusNote] = useState('');
  const [error, setError] = useState('');

  // Video playback & trim
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoTime, setVideoTime] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const effective = useMemo(() => computeEffective(state), [state]);

  const commitState = useCallback((updater: (prev: EditorState) => EditorState) => {
    setState((prev) => {
      const next = updater(prev);
      setHistory((h) => [...h.slice(-29), structuredClone(prev)]);
      setFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [structuredClone(state), ...f.slice(0, 29)]);
      setState(previous);
      return h.slice(0, -1);
    });
  }, [state]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-29), structuredClone(state)]);
      setState(next);
      return f.slice(1);
    });
  }, [state]);

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  function loadMediaFile(file: File | undefined) {
    if (!file) return;
    setError('');
    setStatusNote('');

    const isVideo = file.type.startsWith('video/');
    const isImage = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
      file.type.toLowerCase(),
    );
    if (!isVideo && !isImage) {
      setError('Please choose a JPG, PNG, WebP photo or an MP4, WebM, or MOV video.');
      return;
    }
    const maxBytes = isVideo ? 150 * 1024 * 1024 : 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(isVideo ? 'Video must be under 150 MB.' : 'Photo must be under 25 MB.');
      return;
    }

    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;

    setMediaKind(isVideo ? 'video' : 'image');
    setMediaUrl(url);
    setMediaName(file.name);
    setState(structuredClone(DEFAULT_STATE));
    setHistory([]);
    setFuture([]);
    setPlaying(false);
    setVideoDuration(0);
    setVideoTime(0);
    setTrimStart(0);
    setTrimEnd(0);
    if (isVideo) setTab('video');
    else if (tab === 'video') setTab('adjust');
  }

  function loadStarterPhoto(url: string, label: string) {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setError('');
    setStatusNote('');
    setMediaKind('image');
    setMediaUrl(url);
    setMediaName(`${label.toLowerCase().replace(/\s+/g, '-')}.jpg`);
    setState(structuredClone(DEFAULT_STATE));
    setHistory([]);
    setFuture([]);
    if (tab === 'video') setTab('adjust');
  }

  // Sync video element playbackRate & mute
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
    vid.muted = muted;
  }, [playbackRate, muted, mediaUrl]);

  // Draw the current frame (photo or video) with ALL transforms, crop, color grade, vignette, grain & text
  const renderToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      source: HTMLImageElement | HTMLVideoElement,
      srcW: number,
      srcH: number,
      overrideCompare = false,
      targetMaxDim = 2400,
    ) => {
      if (srcW <= 0 || srcH <= 0) return;

      const rotatedQuarter = state.rotate90 % 180 !== 0;
      const baseW = rotatedQuarter ? srcH : srcW;
      const baseH = rotatedQuarter ? srcW : srcH;

      const aspectSpec = ASPECT_OPTIONS.find((a) => a.id === state.aspect);
      let outW = baseW;
      let outH = baseH;
      if (!overrideCompare && aspectSpec?.ratio) {
        const targetRatio = aspectSpec.ratio;
        const srcRatio = baseW / baseH;
        if (srcRatio > targetRatio) {
          outW = Math.round(baseH * targetRatio);
          outH = baseH;
        } else {
          outW = baseW;
          outH = Math.round(baseW / targetRatio);
        }
      }

      const scale = Math.min(1, targetMaxDim / Math.max(outW, outH));
      outW = Math.max(2, Math.round((outW * scale) / 2) * 2);
      outH = Math.max(2, Math.round((outH * scale) / 2) * 2);

      canvas.width = outW;
      canvas.height = outH;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, outW, outH);

      if (overrideCompare) {
        ctx.filter = 'none';
        ctx.drawImage(source, 0, 0, outW, outH);
        ctx.restore();
        return;
      }

      // Compute zoom needed when straightening so corners never show black wedges
      const rad = (state.straighten * Math.PI) / 180;
      const absCos = Math.abs(Math.cos(rad));
      const absSin = Math.abs(Math.sin(rad));
      const straightenZoom =
        state.straighten === 0
          ? 1
          : Math.max(
              (outW * absCos + outH * absSin) / outW,
              (outW * absSin + outH * absCos) / outH,
            );

      const drawScale = Math.max(outW / baseW, outH / baseH) * straightenZoom;

      ctx.filter = effective.filter;
      ctx.translate(outW / 2, outH / 2);
      ctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
      ctx.rotate(((state.rotate90 + state.straighten) * Math.PI) / 180);
      ctx.drawImage(
        source,
        (-srcW * drawScale) / 2,
        (-srcH * drawScale) / 2,
        srcW * drawScale,
        srcH * drawScale,
      );
      ctx.restore();

      // Cool/warm subtle color wash for authentic temperature feel
      if (Math.abs(effective.warmth) > 2) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle =
          effective.warmth > 0
            ? `rgba(255, 165, 65, ${Math.min(0.28, effective.warmth * 0.005)})`
            : `rgba(70, 160, 255, ${Math.min(0.28, Math.abs(effective.warmth) * 0.005)})`;
        ctx.fillRect(0, 0, outW, outH);
        ctx.restore();
      }

      // Fade (lifted blacks)
      if (effective.fade > 0.5) {
        ctx.save();
        ctx.fillStyle = `rgba(34, 34, 38, ${(effective.fade / 100) * 0.72})`;
        ctx.fillRect(0, 0, outW, outH);
        ctx.restore();
      }

      // Vignette
      if (effective.vignette > 0.5) {
        ctx.save();
        const r = Math.hypot(outW, outH) * 0.58;
        const grad = ctx.createRadialGradient(
          outW / 2,
          outH / 2,
          r * 0.35,
          outW / 2,
          outH / 2,
          r,
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, effective.vignette / 85)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, outW, outH);
        ctx.restore();
      }

      // Film grain
      if (effective.grain > 1) {
        ctx.save();
        const alpha = (effective.grain / 100) * 0.4;
        const count = Math.min(2800, Math.round((outW * outH) / 500));
        for (let i = 0; i < count; i++) {
          const x = Math.random() * outW;
          const y = Math.random() * outH;
          const v = Math.random() > 0.5 ? 255 : 0;
          ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
          ctx.fillRect(x, y, 2, 2);
        }
        ctx.restore();
      }

      // Markup / Title Text overlay
      const text = state.textContent.trim();
      if (text) {
        ctx.save();
        const fontSize = Math.round(state.textSize * (Math.min(outW, outH) / 720));
        ctx.font = `700 ${Math.max(14, fontSize)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const metrics = ctx.measureText(text);
        const y =
          state.textPosition === 'top'
            ? outH * 0.12
            : state.textPosition === 'center'
              ? outH * 0.5
              : outH * 0.88;
        if (state.textBackdrop) {
          const padX = Math.max(12, fontSize * 0.5);
          const padY = Math.max(6, fontSize * 0.3);
          const boxW = Math.min(outW * 0.92, metrics.width + padX * 2);
          const boxH = fontSize + padY * 2;
          ctx.fillStyle = 'rgba(7, 8, 11, 0.62)';
          ctx.beginPath();
          ctx.roundRect(outW / 2 - boxW / 2, y - boxH / 2, boxW, boxH, 10);
          ctx.fill();
        }
        ctx.fillStyle = state.textColor;
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 10;
        ctx.fillText(text, outW / 2, y, outW * 0.88);
        ctx.restore();
      }
    },
    [state, effective],
  );

  // Re-render photo preview canvas whenever state changes
  useEffect(() => {
    if (mediaKind !== 'image' || !mediaUrl) return;
    const img = imageRef.current;
    const canvas = previewCanvasRef.current;
    if (!img || !canvas || !img.complete || img.naturalWidth === 0) return;
    renderToCanvas(canvas, img, img.naturalWidth, img.naturalHeight, comparing, 1600);
  }, [mediaKind, mediaUrl, state, comparing, renderToCanvas]);

  // Re-render video preview canvas smoothly
  useEffect(() => {
    if (mediaKind !== 'video' || !mediaUrl) return;
    let rafId = 0;

    function tick() {
      const vid = videoRef.current;
      const canvas = previewCanvasRef.current;
      if (vid && canvas && vid.readyState >= 2 && vid.videoWidth > 0) {
        if (trimEnd > trimStart && vid.currentTime >= trimEnd) {
          vid.currentTime = trimStart;
        }
        renderToCanvas(canvas, vid, vid.videoWidth, vid.videoHeight, comparing, 1280);
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mediaKind, mediaUrl, comparing, trimStart, trimEnd, renderToCanvas]);

  function handleAutoEnhance() {
    commitState((prev) => ({
      ...prev,
      adjustments: {
        ...prev.adjustments,
        exposure: 6,
        brilliance: 14,
        contrast: 12,
        vibrance: 18,
        saturation: 8,
        sharpness: 14,
        warmth: 4,
      },
    }));
    setStatusNote('Auto Enhance applied.');
  }

  function handleResetAll() {
    commitState(() => structuredClone(DEFAULT_STATE));
    if (mediaKind === 'video') {
      setTrimStart(0);
      setTrimEnd(videoDuration);
      setPlaybackRate(1);
    }
    setStatusNote('All edits reset to original.');
  }

  function togglePlay() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      if (vid.currentTime < trimStart || (trimEnd > trimStart && vid.currentTime >= trimEnd)) {
        vid.currentTime = trimStart;
      }
      void vid.play().catch(() => {});
      setPlaying(true);
    } else {
      vid.pause();
      setPlaying(false);
    }
  }

  async function handleExportPhoto() {
    const img = imageRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;
    setExporting(true);
    setError('');
    try {
      const outCanvas = document.createElement('canvas');
      renderToCanvas(outCanvas, img, img.naturalWidth, img.naturalHeight, false, 3840);
      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob(resolve, exportFormat, exportQuality / 100),
      );
      if (!blob) throw new Error('Could not encode edited photo.');
      const ext =
        exportFormat === 'image/png' ? 'png' : exportFormat === 'image/webp' ? 'webp' : 'jpg';
      const baseName = mediaName.replace(/\.[^.]+$/, '') || 'edited-photo';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}-edited.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusNote(`Saved ${baseName}-edited.${ext}`);
    } catch {
      setError('Could not export the edited photo. Try PNG or JPG.');
    } finally {
      setExporting(false);
    }
  }

  async function handleSendEditedToMotion() {
    const img = imageRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;
    setExporting(true);
    setError('');
    try {
      const outCanvas = document.createElement('canvas');
      renderToCanvas(outCanvas, img, img.naturalWidth, img.naturalHeight, false, 1920);
      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob(resolve, 'image/jpeg', 0.92),
      );
      if (!blob) throw new Error('Could not prepare photo.');
      const previewUrl = URL.createObjectURL(blob);
      onSendToVideo({
        previewUrl,
        promptHint: 'Smooth cinematic motion preserving lighting and color grade.',
      });
    } catch {
      setError('Could not send photo to Motion Director.');
    } finally {
      setExporting(false);
    }
  }

  async function handleExportVideo() {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0) return;
    setExporting(true);
    setExportProgress(0);
    setError('');
    setStatusNote('');

    const start = Math.max(0, trimStart);
    const end = trimEnd > start ? trimEnd : vid.duration || 5;
    const clipLen = Math.max(0.5, end - start);

    try {
      const outCanvas = document.createElement('canvas');
      renderToCanvas(outCanvas, vid, vid.videoWidth, vid.videoHeight, false, 1280);

      const stream = outCanvas.captureStream(30);
      const candidates = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4',
      ];
      const mimeType =
        candidates.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ||
        '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
          if (blob.size < 100) reject(new Error('Rendered video was empty.'));
          else resolve(blob);
        };
        recorder.onerror = () => reject(new Error('Video export failed.'));
      });

      const wasMuted = vid.muted;
      vid.pause();
      vid.muted = true;
      vid.playbackRate = playbackRate;
      vid.currentTime = start;
      await new Promise<void>((res) => {
        vid.onseeked = () => res();
      });

      recorder.start(250);
      await vid.play();
      setPlaying(true);

      const loop = () => {
        renderToCanvas(outCanvas, vid, vid.videoWidth, vid.videoHeight, false, 1280);
        const pct = Math.min(100, Math.round(((vid.currentTime - start) / clipLen) * 100));
        setExportProgress(pct);
      };
      const timer = window.setInterval(loop, 33);

      await new Promise<void>((resolve) => {
        const check = window.setInterval(() => {
          if (vid.currentTime >= end || vid.ended) {
            window.clearInterval(check);
            resolve();
          }
        }, 80);
      });

      window.clearInterval(timer);
      vid.pause();
      setPlaying(false);
      vid.muted = wasMuted;
      if (recorder.state === 'recording') {
        recorder.requestData();
        recorder.stop();
      }

      const blob = await done;
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      const baseName = mediaName.replace(/\.[^.]+$/, '') || 'edited-video';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}-edited.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setExportProgress(100);
      setStatusNote(`Exported ${baseName}-edited.${ext}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export edited video.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Photo &amp; Video Editor
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-400">
            Pro non-destructive color grading, photographic styles, crop, straighten, text, and video trimming — completely free.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-3 rounded-lg border border-[#2A2F42] bg-[#0E1016] text-xs text-slate-200 hover:border-indigo-500/50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Open File</span>
          </button>
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="h-9 px-3 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-xs text-indigo-200 hover:bg-indigo-500/20 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Take Photo</span>
          </button>
          {mediaUrl && (
            <>
              <button
                type="button"
                onClick={handleAutoEnhance}
                className="h-9 px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 hover:bg-amber-500/20 inline-flex items-center gap-1.5 cursor-pointer"
                title="Auto Enhance"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Auto</span>
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.length === 0}
                className="h-9 w-9 rounded-lg border border-[#2A2F42] bg-[#0E1016] text-slate-300 hover:text-white disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                title="Undo (Ctrl+Z)"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={future.length === 0}
                className="h-9 w-9 rounded-lg border border-[#2A2F42] bg-[#0E1016] text-slate-300 hover:text-white disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                title="Redo (Ctrl+Shift+Z)"
              >
                <Redo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onMouseDown={() => setComparing(true)}
                onMouseUp={() => setComparing(false)}
                onMouseLeave={() => setComparing(false)}
                onTouchStart={() => setComparing(true)}
                onTouchEnd={() => setComparing(false)}
                className={`h-9 px-3 rounded-lg border text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                  comparing
                    ? 'border-indigo-400 bg-indigo-500/20 text-white'
                    : 'border-[#2A2F42] bg-[#0E1016] text-slate-300 hover:text-white'
                }`}
                title="Hold to compare original"
              >
                <Eye className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{comparing ? 'Original' : 'Compare'}</span>
              </button>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={(e) => loadMediaFile(e.target.files?.[0])}
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}
      {statusNote && !error && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
          {statusNote}
        </div>
      )}

      {/* Main Editor Grid */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Live Canvas Viewport */}
        <div className="lg:col-span-8 space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              loadMediaFile(e.dataTransfer.files?.[0]);
            }}
            className={`relative rounded-2xl border overflow-hidden min-h-[360px] sm:min-h-[460px] max-h-[68vh] flex items-center justify-center bg-[#050608] ${
              dragging ? 'border-indigo-400 bg-indigo-500/10' : 'border-[#1E212B]'
            }`}
          >
            {!mediaUrl ? (
              <div className="p-8 text-center max-w-md space-y-4">
                <div className="h-14 w-14 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
                  <SlidersHorizontal className="h-7 w-7 text-indigo-300" />
                </div>
                <div>
                  <p className="font-display text-lg font-semibold text-white">
                    Drop a photo or video to edit
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Supports JPG, PNG, WebP photos and MP4, WebM, MOV videos — or snap a photo directly with your camera.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="accent-btn h-10 px-5 rounded-xl text-xs font-medium text-white inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Choose Photo / Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="h-10 px-5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Take Photo</span>
                  </button>
                </div>

                <div className="pt-3">
                  <p className="text-[11px] text-slate-500 mb-2">Or try editing a studio sample:</p>
                  <div className="grid grid-cols-4 gap-2">
                    {STARTER_PHOTOS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => loadStarterPhoto(s.url, s.label)}
                        className="group relative h-14 rounded-lg overflow-hidden border border-[#1E212B] hover:border-indigo-400 cursor-pointer"
                      >
                        <img
                          src={s.url}
                          alt={s.label}
                          className="h-full w-full object-cover opacity-85 group-hover:opacity-100"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-black/65 text-[9px] text-white py-0.5 truncate">
                          {s.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <canvas
                  ref={previewCanvasRef}
                  className="max-w-full max-h-[65vh] w-auto h-auto object-contain block"
                />
                {comparing && (
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/75 border border-white/15 text-[11px] font-medium text-white">
                    Original
                  </span>
                )}
                {exporting && mediaKind === 'video' && (
                  <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-3">
                    <Loader2 className="h-6 w-6 text-indigo-400 animate-spin" />
                    <p className="text-xs font-medium text-white">
                      Exporting edited video… {exportProgress}%
                    </p>
                    <div className="w-48 h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 transition-all"
                        style={{ width: `${exportProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Hidden source media elements */}
            {mediaUrl && mediaKind === 'image' && (
              <img
                ref={imageRef}
                src={mediaUrl}
                alt="Editor source"
                crossOrigin="anonymous"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
                  if (previewCanvasRef.current) {
                    renderToCanvas(
                      previewCanvasRef.current,
                      img,
                      img.naturalWidth,
                      img.naturalHeight,
                      comparing,
                      1600,
                    );
                  }
                }}
                className="hidden"
              />
            )}
            {mediaUrl && mediaKind === 'video' && (
              <video
                ref={videoRef}
                src={mediaUrl}
                playsInline
                crossOrigin="anonymous"
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  setNaturalSize({ width: vid.videoWidth, height: vid.videoHeight });
                  setVideoDuration(vid.duration || 0);
                  setTrimStart(0);
                  setTrimEnd(vid.duration || 0);
                }}
                onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
                onEnded={() => setPlaying(false)}
                className="hidden"
              />
            )}
          </div>

          {/* Video Transport Bar */}
          {mediaUrl && mediaKind === 'video' && (
            <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] px-4 py-3 flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                className="h-9 w-9 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              <span className="font-mono text-xs text-slate-300 tabular-nums w-10">
                {formatSeconds(videoTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, videoDuration)}
                step={0.05}
                value={videoTime}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setVideoTime(t);
                  if (videoRef.current) videoRef.current.currentTime = t;
                }}
                className="flex-1 accent-indigo-500"
              />
              <span className="font-mono text-xs text-slate-400 tabular-nums w-10 text-right">
                {formatSeconds(videoDuration)}
              </span>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="h-8 w-8 rounded-lg border border-[#232736] text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                title={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          )}

          {/* Export Bar */}
          {mediaUrl && (
            <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                {naturalSize.width > 0 && (
                  <span className="font-mono tabular-nums">
                    {naturalSize.width}×{naturalSize.height}
                  </span>
                )}
                {mediaKind === 'image' && (
                  <>
                    <select
                      value={exportFormat}
                      onChange={(e) =>
                        setExportFormat(
                          e.target.value as 'image/jpeg' | 'image/png' | 'image/webp',
                        )
                      }
                      className="h-8 rounded-lg bg-[#07080B] border border-[#232736] px-2.5 text-xs text-white"
                    >
                      <option value="image/jpeg">JPG</option>
                      <option value="image/png">PNG</option>
                      <option value="image/webp">WebP</option>
                    </select>
                    {exportFormat !== 'image/png' && (
                      <label className="flex items-center gap-1.5">
                        <span>Quality {exportQuality}%</span>
                        <input
                          type="range"
                          min={60}
                          max={100}
                          value={exportQuality}
                          onChange={(e) => setExportQuality(Number(e.target.value))}
                          className="w-20 accent-indigo-500"
                        />
                      </label>
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {mediaKind === 'image' && (
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleSendEditedToMotion()}
                    className="h-9 px-3.5 rounded-lg border border-[#2A2F42] text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Animate</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() =>
                    void (mediaKind === 'video' ? handleExportVideo() : handleExportPhoto())
                  }
                  className="accent-btn h-9 px-4 rounded-lg text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {exporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {mediaKind === 'video' ? 'Export Video' : 'Download Photo'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Controls Inspector */}
        <aside className="lg:col-span-4 rounded-2xl border border-[#1E212B] bg-[#0B0D12] overflow-hidden flex flex-col max-h-[76vh]">
          {/* Tool Tabs */}
          <div className="grid grid-cols-5 border-b border-[#1E212B] bg-[#0E1016]">
            {(
              [
                ['adjust', 'Adjust', SlidersHorizontal],
                ['styles', 'Styles', Palette],
                ['crop', 'Crop', Crop],
                ['text', 'Text', Type],
                ['video', 'Video', Film],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                disabled={id === 'video' && mediaKind !== 'video'}
                onClick={() => setTab(id)}
                className={`py-2.5 flex flex-col items-center gap-1 text-[10px] font-medium border-b-2 transition-colors disabled:opacity-35 cursor-pointer ${
                  tab === id
                    ? 'border-indigo-500 text-white bg-white/[0.03]'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="p-4 overflow-y-auto flex-1 space-y-4">
            {tab === 'adjust' && (
              <div className="space-y-3.5">
                {ADJUST_CONTROLS.map((ctrl) => {
                  const val = state.adjustments[ctrl.key];
                  return (
                    <div key={ctrl.key}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-300">{ctrl.label}</span>
                        <button
                          type="button"
                          onClick={() =>
                            commitState((prev) => ({
                              ...prev,
                              adjustments: { ...prev.adjustments, [ctrl.key]: 0 },
                            }))
                          }
                          className="font-mono tabular-nums text-[11px] text-slate-400 hover:text-white cursor-pointer"
                          title="Reset slider"
                        >
                          {val > 0 ? `+${val}` : val}
                        </button>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={1}
                        value={val}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          setState((prev) => ({
                            ...prev,
                            adjustments: { ...prev.adjustments, [ctrl.key]: nextVal },
                          }));
                        }}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'styles' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {PHOTO_STYLES.map((style) => {
                    const active = state.styleId === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() =>
                          commitState((prev) => ({ ...prev, styleId: style.id }))
                        }
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-indigo-500 bg-indigo-500/15'
                            : 'border-[#1E212B] bg-[#0E1016] hover:border-slate-600'
                        }`}
                      >
                        <div className={`h-8 rounded-lg bg-gradient-to-br ${style.swatch}`} />
                        <p className="mt-1.5 text-xs font-medium text-white truncate">
                          {style.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
                {state.styleId !== 'original' && (
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-300">Style Intensity</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {state.styleIntensity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={state.styleIntensity}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          styleIntensity: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>
                )}
              </div>
            )}

            {tab === 'crop' && (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-slate-300 mb-2">Aspect Ratio</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {ASPECT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          commitState((prev) => ({ ...prev, aspect: opt.id }))
                        }
                        className={`h-8 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          state.aspect === opt.id
                            ? 'border-indigo-500 bg-indigo-500/15 text-white'
                            : 'border-[#1E212B] bg-[#0E1016] text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-300 mb-2">Rotate &amp; Flip</p>
                  <div className="grid grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        commitState((prev) => ({
                          ...prev,
                          rotate90: (prev.rotate90 + 270) % 360,
                        }))
                      }
                      className="h-10 rounded-lg border border-[#232736] bg-[#0E1016] text-slate-200 hover:border-indigo-500/50 inline-flex items-center justify-center cursor-pointer"
                      title="Rotate Left 90°"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitState((prev) => ({
                          ...prev,
                          rotate90: (prev.rotate90 + 90) % 360,
                        }))
                      }
                      className="h-10 rounded-lg border border-[#232736] bg-[#0E1016] text-slate-200 hover:border-indigo-500/50 inline-flex items-center justify-center cursor-pointer"
                      title="Rotate Right 90°"
                    >
                      <RotateCw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitState((prev) => ({ ...prev, flipH: !prev.flipH }))
                      }
                      className={`h-10 rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                        state.flipH
                          ? 'border-indigo-500 bg-indigo-500/15 text-white'
                          : 'border-[#232736] bg-[#0E1016] text-slate-200 hover:border-indigo-500/50'
                      }`}
                      title="Flip Horizontal"
                    >
                      <FlipHorizontal2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitState((prev) => ({ ...prev, flipV: !prev.flipV }))
                      }
                      className={`h-10 rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                        state.flipV
                          ? 'border-indigo-500 bg-indigo-500/15 text-white'
                          : 'border-[#232736] bg-[#0E1016] text-slate-200 hover:border-indigo-500/50'
                      }`}
                      title="Flip Vertical"
                    >
                      <FlipVertical2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-300">Straighten</span>
                    <button
                      type="button"
                      onClick={() =>
                        commitState((prev) => ({ ...prev, straighten: 0 }))
                      }
                      className="font-mono text-[11px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      {state.straighten}°
                    </button>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={0.5}
                    value={state.straighten}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        straighten: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-500"
                  />
                </div>
              </div>
            )}

            {tab === 'text' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Title / Watermark Text
                  </label>
                  <input
                    type="text"
                    value={state.textContent}
                    onChange={(e) =>
                      setState((prev) => ({ ...prev, textContent: e.target.value }))
                    }
                    placeholder="e.g. SMK AI Studio"
                    maxLength={80}
                    className="w-full h-10 rounded-lg bg-[#07080B] border border-[#232736] px-3 text-xs text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Color
                    </label>
                    <input
                      type="color"
                      value={state.textColor}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, textColor: e.target.value }))
                      }
                      className="w-full h-9 rounded-lg bg-[#07080B] border border-[#232736] p-1 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Size ({state.textSize}px)
                    </label>
                    <input
                      type="range"
                      min={18}
                      max={96}
                      value={state.textSize}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, textSize: Number(e.target.value) }))
                      }
                      className="w-full mt-2 accent-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-300 mb-1.5">Position</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['top', 'center', 'bottom'] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() =>
                          commitState((prev) => ({ ...prev, textPosition: pos }))
                        }
                        className={`h-8 rounded-lg border text-xs capitalize cursor-pointer ${
                          state.textPosition === pos
                            ? 'border-indigo-500 bg-indigo-500/15 text-white'
                            : 'border-[#1E212B] bg-[#0E1016] text-slate-400 hover:text-white'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.textBackdrop}
                    onChange={(e) =>
                      commitState((prev) => ({ ...prev, textBackdrop: e.target.checked }))
                    }
                    className="h-4 w-4 accent-indigo-500"
                  />
                  <span>Show dark pill backdrop behind text</span>
                </label>
              </div>
            )}

            {tab === 'video' && (
              <div className="space-y-4">
                {mediaKind !== 'video' ? (
                  <p className="text-xs text-slate-400">
                    Open a video file to use trimming, speed, and audio controls.
                  </p>
                ) : (
                  <>
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-300">Trim Start</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatSeconds(trimStart)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0.5, trimEnd - 0.5)}
                        step={0.1}
                        value={trimStart}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setTrimStart(v);
                          if (videoRef.current) videoRef.current.currentTime = v;
                        }}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-300">Trim End</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatSeconds(trimEnd)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={Math.min(videoDuration, trimStart + 0.5)}
                        max={Math.max(0.5, videoDuration)}
                        step={0.1}
                        value={trimEnd}
                        onChange={(e) => setTrimEnd(Number(e.target.value))}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Clip length:{' '}
                      <span className="font-mono text-white">
                        {Math.max(0, trimEnd - trimStart).toFixed(1)}s
                      </span>
                    </p>
                    <div>
                      <p className="text-xs font-medium text-slate-300 mb-2">
                        Playback Speed
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[0.5, 0.75, 1, 1.25, 1.5, 2].map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => setPlaybackRate(spd)}
                            className={`h-8 rounded-lg border text-xs font-mono cursor-pointer ${
                              playbackRate === spd
                                ? 'border-indigo-500 bg-indigo-500/15 text-white'
                                : 'border-[#1E212B] bg-[#0E1016] text-slate-400 hover:text-white'
                            }`}
                          >
                            {spd}×
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Bottom Reset */}
          <div className="p-3 border-t border-[#1E212B] bg-[#0E1016]">
            <button
              type="button"
              onClick={handleResetAll}
              className="w-full h-9 rounded-lg border border-[#2A2F42] text-xs text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
            >
              Reset All Adjustments
            </button>
          </div>
        </aside>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => loadMediaFile(file)}
        title="Capture Photo to Edit"
      />
    </div>
  );
}
