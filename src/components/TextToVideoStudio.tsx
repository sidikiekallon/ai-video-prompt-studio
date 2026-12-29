import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Film,
  ImagePlus,
  Loader2,
  RefreshCw,
  Square,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { CameraCaptureModal } from './CameraCaptureModal';
import { authFetch } from '../lib/firebase';
import {
  createUnlockedAudioContext,
  renderPromptVideo,
  type RenderedVideoOutput,
} from '../lib/videoRenderer';
import type {
  CatalogData,
  GenerationItem,
  UserProfile,
  VideoScriptResult,
} from '../lib/types';

interface TextToVideoStudioProps {
  user: UserProfile;
  catalog: CatalogData;
  initialPrompt?: string;
  onJobUpdated: (item: GenerationItem, creditsRemaining?: number) => void;
  onOpenBilling: () => void;
}

const ASPECT_RATIOS = ['16:9', '9:16', '1:1', '4:5'] as const;
const DURATIONS = [5, 10, 15, 30] as const;
const RESOLUTIONS = ['480p', '720p', '1080p'] as const;

const SAMPLE_FRAMES = [
  { id: 'city', label: 'Neon Street', url: '/src/assets/images/plate_city_neon_1798465385861.jpg' },
  { id: 'alley', label: 'Rain Alley', url: '/src/assets/images/plate_neon_alley_1798465418465.jpg' },
  { id: 'skyline', label: 'Skyline', url: '/src/assets/images/plate_city_skyline_1798465386330.jpg' },
  { id: 'ocean', label: 'Ocean', url: '/src/assets/images/plate_ocean_waves_1798465405784.jpg' },
  { id: 'mountains', label: 'Mountains', url: '/src/assets/images/plate_mountains_mist_1798465386155.jpg' },
  { id: 'forest', label: 'Forest', url: '/src/assets/images/plate_forest_rays_1798465386887.jpg' },
  { id: 'desert', label: 'Desert', url: '/src/assets/images/plate_desert_dunes_1798465405099.jpg' },
  { id: 'space', label: 'Space', url: '/src/assets/images/plate_space_cosmos_1798465405115.jpg' },
];

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load reference image.'));
    img.src = src;
  });
}

export function TextToVideoStudio({
  catalog,
  initialPrompt = '',
  onJobUpdated,
}: TextToVideoStudioProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [enhanceStyle, setEnhanceStyle] = useState('cinematic');
  const [enhancing, setEnhancing] = useState(false);

  const [aspectRatio, setAspectRatio] = useState<(typeof ASPECT_RATIOS)[number]>('16:9');
  const [durationSec, setDurationSec] = useState<number>(10);
  const [resolution, setResolution] = useState<(typeof RESOLUTIONS)[number]>('720p');

  const [includeCaptions, setIncludeCaptions] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [letterbox, setLetterbox] = useState(true);

  const [refFile, setRefFile] = useState<File | null>(null);
  const [refPreviewUrl, setRefPreviewUrl] = useState<string | null>(null);
  const [refLabel, setRefLabel] = useState('');

  const [stage, setStage] = useState<'idle' | 'scripting' | 'rendering' | 'done'>('idle');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [script, setScript] = useState<VideoScriptResult | null>(null);
  const [renderedVideo, setRenderedVideo] = useState<RenderedVideoOutput | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToLibrary, setSavedToLibrary] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const renderedUrlRef = useRef<string | null>(null);
  const uploadObjectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
      if (renderedUrlRef.current) URL.revokeObjectURL(renderedUrlRef.current);
      if (uploadObjectUrlRef.current) URL.revokeObjectURL(uploadObjectUrlRef.current);
    };
  }, []);

  function clearReference() {
    if (uploadObjectUrlRef.current) {
      URL.revokeObjectURL(uploadObjectUrlRef.current);
      uploadObjectUrlRef.current = null;
    }
    setRefFile(null);
    setRefPreviewUrl(null);
    setRefLabel('');
  }

  function handleFilePicked(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Reference image must be under 10 MB.');
      return;
    }
    setError('');
    if (uploadObjectUrlRef.current) URL.revokeObjectURL(uploadObjectUrlRef.current);
    const url = URL.createObjectURL(file);
    uploadObjectUrlRef.current = url;
    setRefFile(file);
    setRefPreviewUrl(url);
    setRefLabel(file.name);
  }

  function handleSelectSample(sample: (typeof SAMPLE_FRAMES)[number]) {
    if (uploadObjectUrlRef.current) {
      URL.revokeObjectURL(uploadObjectUrlRef.current);
      uploadObjectUrlRef.current = null;
    }
    setRefFile(null);
    setRefPreviewUrl(sample.url);
    setRefLabel(sample.label);
  }

  async function handleEnhancePrompt() {
    if (prompt.trim().length < 3) {
      setError('Enter a short scene idea before enhancing your prompt.');
      return;
    }
    setError('');
    setNotice('');
    setEnhancing(true);
    try {
      const res = await authFetch('/api/prompts/enhance', {
        method: 'POST',
        body: JSON.stringify({ prompt, style: enhanceStyle, modality: 'video' }),
      });
      const data = (await res.json()) as { enhancedPrompt?: string; error?: string };
      if (!res.ok || !data.enhancedPrompt) {
        throw new Error(data.error || 'Could not enhance prompt.');
      }
      setPrompt(data.enhancedPrompt);
      setNotice('Prompt enhanced with cinematography details.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prompt enhancement failed.');
    } finally {
      setEnhancing(false);
    }
  }

  async function runCanvasRender(targetScript: VideoScriptResult) {
    const canvas = canvasRef.current;
    if (!canvas) {
      throw new Error('Video canvas is not ready yet.');
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (renderedUrlRef.current) {
      URL.revokeObjectURL(renderedUrlRef.current);
      renderedUrlRef.current = null;
    }
    setRenderedVideo(null);
    setSavedToLibrary(false);
    setStage('rendering');
    setProgress(0);
    setStatusText('Preparing renderer...');

    // Allow React to commit the visible canvas before captureStream starts
    await new Promise<void>((r) => window.setTimeout(r, 40));

    let refImg: HTMLImageElement | null = null;
    if (refPreviewUrl) {
      try {
        refImg = await loadHtmlImage(refPreviewUrl);
      } catch {
        refImg = null;
      }
    }

    const output = await renderPromptVideo({
      script: targetScript,
      aspectRatio,
      resolution,
      includeCaptions,
      includeAudio,
      letterbox,
      referenceImage: refImg,
      canvas,
      audioContext: includeAudio ? audioCtxRef.current : null,
      signal: controller.signal,
      onProgress: (pct, text) => {
        setProgress(pct);
        setStatusText(text);
      },
    });

    renderedUrlRef.current = output.url;
    setRenderedVideo(output);
    setStage('done');
    setNotice(
      `Video rendered (${output.width}×${output.height} · ${output.durationSec}s · ${output.extension.toUpperCase()}).`,
    );
  }

  async function handleGenerateVideo() {
    setError('');
    setNotice('');
    if (prompt.trim().length < 3) {
      setError('Enter a scene prompt to generate a video.');
      return;
    }

    // Unlock Web Audio synchronously within the click gesture before any async fetch
    if (includeAudio && (!audioCtxRef.current || audioCtxRef.current.state === 'closed')) {
      audioCtxRef.current = createUnlockedAudioContext();
    } else if (includeAudio && audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }

    setStage('scripting');
    setProgress(0);
    setStatusText('AI director is writing your scene script and camera moves...');

    try {
      let res: Response;
      if (refFile) {
        const form = new FormData();
        form.append('prompt', prompt.trim());
        form.append('durationSec', String(durationSec));
        form.append('aspectRatio', aspectRatio);
        form.append('style', enhanceStyle);
        form.append('image', refFile);
        res = await authFetch('/api/video/script', {
          method: 'POST',
          body: form,
        });
      } else {
        res = await authFetch('/api/video/script', {
          method: 'POST',
          body: JSON.stringify({
            prompt: prompt.trim(),
            durationSec,
            aspectRatio,
            style: enhanceStyle,
          }),
        });
      }

      const data = (await res.json()) as { script?: VideoScriptResult; error?: string };
      if (!res.ok || !data.script) {
        throw new Error(data.error || 'Could not generate video script.');
      }

      setScript(data.script);
      await runCanvasRender(data.script);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video generation failed.';
      if (msg.toLowerCase().includes('cancelled')) {
        setStage(script ? 'done' : 'idle');
        setStatusText('');
      } else {
        setStage('idle');
        setError(msg);
      }
    }
  }

  async function handleRerender() {
    if (!script) return;
    setError('');
    setNotice('');
    if (includeAudio && (!audioCtxRef.current || audioCtxRef.current.state === 'closed')) {
      audioCtxRef.current = createUnlockedAudioContext();
    } else if (includeAudio && audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    try {
      await runCanvasRender(script);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Re-render failed.';
      if (msg.toLowerCase().includes('cancelled')) {
        setStage(renderedVideo ? 'done' : 'idle');
      } else {
        setStage('idle');
        setError(msg);
      }
    }
  }

  function handleCancelRender() {
    abortRef.current?.abort();
    setStage(renderedVideo ? 'done' : 'idle');
    setStatusText('');
  }

  async function handleSaveToLibrary() {
    if (!renderedVideo || savedToLibrary) return;
    setError('');
    setSaving(true);
    try {
      const form = new FormData();
      form.append(
        'video',
        renderedVideo.blob,
        `smk_video_${Date.now()}.${renderedVideo.extension}`,
      );
      form.append('prompt', prompt.trim());
      form.append('aspectRatio', aspectRatio);
      form.append('durationSec', String(renderedVideo.durationSec));
      form.append('resolution', resolution);
      form.append('style', enhanceStyle);
      form.append('mode', refPreviewUrl ? 'image_to_video' : 'text_to_video');

      const res = await authFetch('/api/video/save', {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as {
        generation?: GenerationItem;
        creditsRemaining?: number;
        error?: string;
      };
      if (!res.ok || !data.generation) {
        throw new Error(data.error || 'Could not save video to My Creations.');
      }
      setSavedToLibrary(true);
      onJobUpdated(data.generation, data.creditsRemaining);
      setNotice('Saved to My Creations.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save video.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // clipboard unavailable
    }
  }

  const busy = stage === 'scripting' || stage === 'rendering';
  const aspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-w-[300px] mx-auto'
      : aspectRatio === '1:1'
        ? 'aspect-square max-w-[420px] mx-auto'
        : aspectRatio === '4:5'
          ? 'aspect-[4/5] max-w-[340px] mx-auto'
          : 'aspect-video w-full';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Text to Video Studio
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Turn any text prompt into a real downloadable animated cinema video with AI-directed scenes, camera motion, captions, and ambient sound—free at 0 credits.
        </p>
      </div>

      <div className="grid xl:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <div className="xl:col-span-5 space-y-5 rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label htmlFor="t2v-prompt" className="text-xs font-medium text-slate-300">
                Scene Prompt
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {prompt.length}/2000
              </span>
            </div>
            <textarea
              id="t2v-prompt"
              rows={4}
              maxLength={2000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A cinematic tracking shot through a rain-soaked neon city street at night, glowing reflections on wet pavement, calm reflective mood..."
              className="w-full rounded-lg bg-[#07080B] border border-[#1E212B] p-3.5 text-sm text-white placeholder:text-slate-500 leading-relaxed resize-y focus:border-indigo-500"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <select
                value={enhanceStyle}
                onChange={(e) => setEnhanceStyle(e.target.value)}
                aria-label="Direction style"
                className="h-9 rounded-lg bg-[#141720] border border-[#232736] px-2.5 text-xs text-slate-200"
              >
                {catalog.promptStyles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleEnhancePrompt}
                disabled={enhancing || busy}
                className="h-9 px-3.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {enhancing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>Enhance Prompt</span>
              </button>
            </div>
          </div>

          <div className="h-px bg-[#1E212B]" />

          {/* Optional Reference Frame */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-medium text-slate-300">
                Scene Image <span className="text-slate-500 font-normal">(optional)</span>
              </p>
              {refPreviewUrl && (
                <button
                  type="button"
                  onClick={clearReference}
                  className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  <span>Auto-match cinema scenes</span>
                </button>
              )}
            </div>
            {refPreviewUrl ? (
              <div className="flex items-center gap-3 rounded-lg border border-[#1E212B] bg-[#07080B] p-2.5">
                <img
                  src={refPreviewUrl}
                  alt={refLabel || 'Reference frame'}
                  className="h-12 w-16 rounded object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-white truncate">{refLabel}</p>
                  <p className="text-[11px] text-slate-500">
                    Camera pans smoothly across this frame
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="h-8 px-2.5 rounded-lg border border-[#2B3042] text-[11px] text-slate-200 hover:border-indigo-500/60 hover:text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Retake</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-9 rounded-lg border border-dashed border-[#2B3042] bg-[#07080B] text-xs text-slate-300 hover:border-indigo-500/60 hover:text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Frame</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="w-full h-9 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-xs text-indigo-200 hover:bg-indigo-500/20 hover:text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Take Photo</span>
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {SAMPLE_FRAMES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleSelectSample(sample)}
                      className="group relative h-11 rounded overflow-hidden border border-[#1E212B] bg-[#07080B] hover:border-indigo-500/70 transition-colors cursor-pointer"
                    >
                      <img
                        src={sample.url}
                        alt={sample.label}
                        className="absolute inset-0 h-full w-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                      />
                      <span className="absolute inset-x-0 bottom-0 z-10 block px-1 py-0.5 text-[9px] font-medium text-white bg-black/60 backdrop-blur-[1px] truncate">
                        {sample.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => handleFilePicked(e.target.files?.[0])}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-slate-300 mb-2">Aspect Ratio</p>
              <div className="grid grid-cols-2 gap-1.5">
                {ASPECT_RATIOS.map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`h-8 rounded-lg text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                      aspectRatio === ratio
                        ? 'border-indigo-500 bg-indigo-500/15 text-white'
                        : 'border-[#1E212B] bg-[#07080B] text-slate-400 hover:text-white'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-300 mb-2">Duration</p>
              <div className="grid grid-cols-2 gap-1.5">
                {DURATIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationSec(sec)}
                    className={`h-8 rounded-lg text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                      durationSec === sec
                        ? 'border-indigo-500 bg-indigo-500/15 text-white'
                        : 'border-[#1E212B] bg-[#07080B] text-slate-400 hover:text-white'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-300 mb-2">Resolution</p>
            <div className="grid grid-cols-3 gap-2">
              {RESOLUTIONS.map((resOpt) => (
                <button
                  key={resOpt}
                  type="button"
                  onClick={() => setResolution(resOpt)}
                  className={`h-8 rounded-lg text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                    resolution === resOpt
                      ? 'border-indigo-500 bg-indigo-500/15 text-white'
                      : 'border-[#1E212B] bg-[#07080B] text-slate-400 hover:text-white'
                  }`}
                >
                  {resOpt}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCaptions}
                onChange={(e) => setIncludeCaptions(e.target.checked)}
                className="accent-indigo-500"
              />
              <span>Subtitles</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAudio}
                onChange={(e) => setIncludeAudio(e.target.checked)}
                className="accent-indigo-500"
              />
              <span>Ambient Audio</span>
            </label>
            {aspectRatio === '16:9' && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={letterbox}
                  onChange={(e) => setLetterbox(e.target.checked)}
                  className="accent-indigo-500"
                />
                <span>Cinema Bars</span>
              </label>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 flex items-start gap-2 leading-relaxed">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{notice}</span>
            </div>
          )}

          <div className="pt-2 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Cost: <strong className="text-emerald-300 font-medium">Free (0 credits)</strong>
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {aspectRatio} · {durationSec}s · {resolution}
              </span>
            </div>

            {busy ? (
              <div className="flex items-center gap-2">
                <div className="flex-1 h-11 rounded-lg bg-[#141720] border border-[#232736] px-4 flex items-center gap-2.5 text-xs text-slate-200">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-400 shrink-0" />
                  <span className="truncate">{statusText || 'Working...'}</span>
                </div>
                {stage === 'rendering' && (
                  <button
                    type="button"
                    onClick={handleCancelRender}
                    className="h-11 px-3.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs font-medium text-red-200 hover:bg-red-500/20 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGenerateVideo}
                className="w-full h-11 rounded-lg accent-btn text-sm font-medium text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Film className="h-4 w-4" />
                <span>Generate Video</span>
              </button>
            )}
          </div>
        </div>

        {/* Preview & Storyboard Output Column */}
        <div className="xl:col-span-7 space-y-6">
          <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white">
                Video Preview
              </h2>
              {renderedVideo && (
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {renderedVideo.width}×{renderedVideo.height} · {renderedVideo.durationSec}s ·{' '}
                  {renderedVideo.extension.toUpperCase()}
                </span>
              )}
            </div>

            <div className={`${aspectClass} rounded-lg overflow-hidden bg-[#07080B] border border-[#1E212B] relative flex items-center justify-center`}>
              {/* Keep canvas mounted with real layout bounds so captureStream never emits 0 frames */}
              <canvas
                ref={canvasRef}
                className={
                  stage === 'rendering'
                    ? 'relative z-10 w-full h-full object-contain block'
                    : 'absolute inset-0 w-full h-full opacity-0 pointer-events-none'
                }
              />

              {stage === 'idle' && (
                <div className="text-center px-6 py-10">
                  <ImagePlus className="h-8 w-8 text-slate-600 mx-auto mb-3" />
                  <p className="text-sm font-medium text-slate-300">
                    Ready to generate your video
                  </p>
                  <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                    Write a scene prompt and click Generate Video. The AI director builds a styled storyboard sequence and renders a real downloadable video with camera movement and ambient sound.
                  </p>
                </div>
              )}

              {stage === 'scripting' && (
                <div className="text-center px-6 py-10">
                  <Loader2 className="h-8 w-8 text-indigo-400 animate-spin mx-auto mb-3" />
                  <p className="text-sm font-medium text-white">Directing your scenes...</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Choosing palette, camera moves, atmosphere, and captions
                  </p>
                </div>
              )}

              {stage === 'rendering' && (
                <div className="absolute inset-x-0 bottom-0 z-20 p-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent">
                  <div className="flex items-center justify-between text-[11px] text-slate-200 mb-1.5">
                    <span>{statusText}</span>
                    <span className="font-mono tabular-nums">{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-[width] duration-150"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {stage === 'done' && renderedVideo && (
                <video
                  src={renderedVideo.url}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              )}
            </div>

            {stage === 'done' && renderedVideo && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={renderedVideo.url}
                    download={`smk-studio-${Date.now()}.${renderedVideo.extension}`}
                    className="h-9 px-4 rounded-lg accent-btn text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download {renderedVideo.extension.toUpperCase()}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleSaveToLibrary}
                    disabled={saving || savedToLibrary}
                    className="h-9 px-3.5 rounded-lg border border-[#2A2F42] bg-[#141720] text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 disabled:opacity-70 whitespace-nowrap cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : savedToLibrary ? (
                      <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <BookmarkPlus className="h-3.5 w-3.5" />
                    )}
                    <span>{savedToLibrary ? 'Saved' : 'Save to My Creations'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleRerender}
                  className="h-9 px-3 rounded-lg border border-[#232736] text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Re-render</span>
                </button>
              </div>
            )}
          </div>

          {/* Storyboard & Copy-Ready Shot Prompts */}
          {script && (
            <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {script.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    {script.logline}
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Lighting: {script.lighting} · Sound: {script.soundDesign}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                  {script.shots.length} shots
                </span>
              </div>

              <div className="space-y-3">
                {script.shots.map((shot) => (
                  <div
                    key={shot.shotNumber}
                    className="rounded-lg border border-[#1E212B] bg-[#07080B] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-indigo-300">
                        Shot {shot.shotNumber} · {shot.framing}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {shot.durationSec}s · {shot.cameraMove.replace('_', ' ')}
                      </span>
                    </div>
                    {shot.caption && (
                      <p className="text-xs text-white italic">&ldquo;{shot.caption}&rdquo;</p>
                    )}
                    <p className="text-xs text-slate-300 leading-relaxed">{shot.action}</p>
                    <div className="pt-1 flex items-start justify-between gap-3">
                      <p className="text-[11px] text-slate-500 leading-relaxed flex-1">
                        {shot.prompt}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopy(shot.prompt, `shot-${shot.shotNumber}`)}
                        className="h-7 px-2.5 rounded border border-[#2A2F42] text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedId === `shot-${shot.shotNumber}` ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === `shot-${shot.shotNumber}` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => handleFilePicked(file)}
        title="Capture Photo for Video"
      />
    </div>
  );
}
