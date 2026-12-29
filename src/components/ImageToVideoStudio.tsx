import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  X,
} from 'lucide-react';
import { CameraCaptureModal } from './CameraCaptureModal';
import { authFetch } from '../lib/firebase';
import { ANIMATION_PRESETS, STUDIO_MEDIA } from '../lib/constants';
import type {
  CatalogData,
  GenerationItem,
  SendToImageToVideoPayload,
  StoryboardResult,
  UserProfile,
} from '../lib/types';
import { MediaImage } from './MediaImage';

interface ImageToVideoStudioProps {
  user: UserProfile;
  catalog: CatalogData;
  incomingPayload: SendToImageToVideoPayload | null;
  onClearIncoming: () => void;
  onJobUpdated: (item: GenerationItem, creditsRemaining?: number) => void;
  onOpenBilling: () => void;
}

const SAMPLE_FRAMES = [
  { label: 'Soundstage Portrait', src: STUDIO_MEDIA.portrait },
  { label: 'Contemporary Dancer', src: STUDIO_MEDIA.urbanDancer },
  { label: 'Atlantic Cliffs', src: STUDIO_MEDIA.oceanAerial },
  { label: 'Chronograph Watch', src: STUDIO_MEDIA.luxuryProduct },
];

export function ImageToVideoStudio({
  incomingPayload,
  onClearIncoming,
}: ImageToVideoStudioProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [dragging, setDragging] = useState(false);

  const [prompt, setPrompt] = useState('');
  const [animationPreset, setAnimationPreset] = useState(ANIMATION_PRESETS[0].id);
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [durationSec, setDurationSec] = useState(10);

  const [directing, setDirecting] = useState(false);
  const [storyboard, setStoryboard] = useState<StoryboardResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!incomingPayload) return;
    setError('');
    setPreviewUrl(incomingPayload.previewUrl);
    if (incomingPayload.promptHint) setPrompt(incomingPayload.promptHint);
    if (incomingPayload.sampleAssetPath) {
      void loadSampleAsFile(incomingPayload.sampleAssetPath);
    }
    onClearIncoming();
  }, [incomingPayload]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadSampleAsFile(url: string) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Could not load sample image.');
      const blob = await res.blob();
      const file = new File([blob], 'studio_sample.jpg', {
        type: blob.type || 'image/jpeg',
      });
      setSelectedFile(file);
      setPreviewUrl(url);
    } catch {
      setError('Unable to load starter frame. Please upload an image from your device.');
    }
  }

  function handlePickedFile(file: File | undefined) {
    if (!file) return;
    setError('');
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setError('Please upload a JPG, JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image must be 10 MB or smaller.');
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    handlePickedFile(e.dataTransfer.files?.[0]);
  }

  async function handleDirectMotionFree() {
    setError('');
    if (!selectedFile && !prompt.trim()) {
      setError('Upload an image or enter a motion description first.');
      return;
    }
    setDirecting(true);
    try {
      const formData = new FormData();
      formData.append(
        'prompt',
        `${prompt.trim() || 'Animate this still frame smoothly.'} Motion preset: ${animationPreset}.`,
      );
      formData.append('durationSec', String(durationSec));
      formData.append('aspectRatio', aspectRatio);
      formData.append('style', 'cinematic');
      if (selectedFile) {
        formData.append('image', selectedFile);
      }

      const res = await authFetch('/api/storyboard/generate', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { storyboard?: StoryboardResult; error?: string };
      if (!res.ok || !data.storyboard) {
        throw new Error(data.error || 'Could not analyze image.');
      }
      setStoryboard(data.storyboard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Motion direction failed.');
    } finally {
      setDirecting(false);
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Image to Motion Director
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Upload a JPG, PNG, or WebP photograph to generate a frame-aware camera and subject motion plan—completely free.
        </p>
      </div>

      <div className="grid xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 space-y-5 rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6">
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-slate-300">Source Image</label>
              {previewUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setPreviewUrl('');
                  }}
                  className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3 w-3" /> Clear
                </button>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => !previewUrl && fileInputRef.current?.click()}
              className={`relative rounded-lg border border-dashed transition-colors overflow-hidden ${
                dragging
                  ? 'border-indigo-400 bg-indigo-500/10'
                  : 'border-[#2A2F42] bg-[#07080B] hover:border-slate-500'
              } ${previewUrl ? 'aspect-video' : 'h-44 flex flex-col items-center justify-center cursor-pointer px-4 text-center'}`}
            >
              {previewUrl ? (
                <MediaImage
                  src={previewUrl}
                  alt="Uploaded source frame"
                  className="h-full w-full object-contain bg-black"
                />
              ) : (
                <>
                  <ImagePlus className="h-7 w-7 text-slate-500 mb-2" />
                  <p className="text-sm text-slate-200 font-medium">
                    Drag and drop an image, or click to browse
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    JPG, JPEG, PNG, or WebP · Max 10 MB
                  </p>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handlePickedFile(e.target.files?.[0])}
              />
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 rounded-lg border border-[#2A2F42] bg-[#07080B] text-xs text-slate-300 hover:border-indigo-500/60 hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Browse Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="h-9 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-xs text-indigo-200 hover:bg-indigo-500/20 hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{previewUrl ? 'Retake Photo' : 'Take Photo'}</span>
              </button>
            </div>

            <div className="mt-3">
              <p className="text-[11px] text-slate-500 mb-2">Or test with a studio frame:</p>
              <div className="grid grid-cols-4 gap-2">
                {SAMPLE_FRAMES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => void loadSampleAsFile(sample.src)}
                    className="overflow-hidden rounded-md border border-[#1E212B] hover:border-indigo-400 transition-colors aspect-square cursor-pointer"
                    title={sample.label}
                  >
                    <MediaImage
                      src={sample.src}
                      alt={sample.label}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Motion Preset
            </label>
            <select
              value={animationPreset}
              onChange={(e) => setAnimationPreset(e.target.value)}
              className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-xs text-white"
            >
              {ANIMATION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {ANIMATION_PRESETS.find((p) => p.id === animationPreset)?.hint}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Motion Direction
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Gentle camera push-in as the subject turns slowly toward the lens, soft wind moving fabric edges, preserve facial features and outfit..."
              className="w-full rounded-lg bg-[#07080B] border border-[#1E212B] p-3 text-sm text-white placeholder:text-slate-500 leading-relaxed resize-y"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Ratio</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="w-full h-9 rounded-lg bg-[#07080B] border border-[#1E212B] px-2.5 text-xs text-white font-mono"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="1:1">1:1</option>
                <option value="4:5">4:5</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Duration</label>
              <select
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full h-9 rounded-lg bg-[#07080B] border border-[#1E212B] px-2.5 text-xs text-white font-mono"
              >
                <option value={5}>5s</option>
                <option value={10}>10s</option>
                <option value={15}>15s</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 flex items-start gap-2 leading-relaxed">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Cost: <strong className="text-emerald-300 font-medium">Free (0 credits)</strong>
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {aspectRatio} · {durationSec}s
              </span>
            </div>
            <button
              type="button"
              onClick={handleDirectMotionFree}
              disabled={directing}
              className="w-full h-11 rounded-lg accent-btn text-sm font-medium text-white flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {directing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing frame...</span>
                </>
              ) : (
                <span>Generate Motion Plan</span>
              )}
            </button>
          </div>
        </div>

        <div className="xl:col-span-7 rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6 min-h-[460px] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-white">
              Motion Plan Output
            </h2>
            {storyboard && (
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {storyboard.shots.length} shots
              </span>
            )}
          </div>

          <div className="flex-1 flex flex-col justify-center">
            {!storyboard && !directing && (
              <div className="aspect-video rounded-lg border border-dashed border-[#262A39] bg-[#07080B] flex flex-col items-center justify-center text-center px-6">
                <ImagePlus className="h-8 w-8 text-slate-600 mb-3" />
                <p className="text-sm font-medium text-slate-300">
                  Upload a frame to analyze
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  Get a detailed, frame-aware camera movement plan, lighting cues, and ready-to-use animation prompts for free.
                </p>
              </div>
            )}

            {directing && (
              <div className="aspect-video rounded-lg border border-[#1E212B] bg-[#07080B] flex flex-col items-center justify-center text-center px-6">
                <Loader2 className="h-8 w-8 text-indigo-400 animate-spin mb-3" />
                <p className="text-sm font-medium text-white">Analyzing uploaded frame...</p>
              </div>
            )}

            {storyboard && !directing && (
              <div className="space-y-4">
                <div className="rounded-lg border border-[#1E212B] bg-[#07080B] p-4 space-y-2">
                  <h3 className="font-display text-lg font-semibold text-white">
                    {storyboard.title}
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {storyboard.logline}
                  </p>
                  <p className="text-xs text-slate-400">
                    Lighting: {storyboard.lighting} · Sound: {storyboard.soundDesign}
                  </p>
                </div>
                <div className="space-y-3">
                  {storyboard.shots.map((shot) => (
                    <div
                      key={shot.shotNumber}
                      className="rounded-lg border border-[#1E212B] bg-[#07080B] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-indigo-300">
                          Shot {shot.shotNumber} · {shot.framing}
                        </span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {shot.durationSec}s · {shot.cameraMove}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{shot.action}</p>
                      <div className="pt-1 flex items-start justify-between gap-3">
                        <p className="text-[11px] text-slate-500 leading-relaxed flex-1">
                          {shot.prompt}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopy(shot.prompt, `i2v-${shot.shotNumber}`)}
                          className="h-7 px-2.5 rounded border border-[#2A2F42] text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {copiedId === `i2v-${shot.shotNumber}` ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedId === `i2v-${shot.shotNumber}` ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => handlePickedFile(file)}
        title="Capture Photo for Motion"
      />
    </div>
  );
}
