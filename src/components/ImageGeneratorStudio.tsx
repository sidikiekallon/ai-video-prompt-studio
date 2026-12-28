import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  Palette,
  Wand2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { IMAGE_STYLES } from '../lib/constants';
import type {
  CatalogData,
  GenerationItem,
  SendToImageToVideoPayload,
  UserProfile,
} from '../lib/types';

interface ImageGeneratorStudioProps {
  user: UserProfile;
  catalog: CatalogData;
  initialPrompt?: string;
  onJobUpdated: (item: GenerationItem, creditsRemaining?: number) => void;
  onSendToVideo: (payload: SendToImageToVideoPayload) => void;
  onOpenBilling: () => void;
}

const IMAGE_RATIOS = ['16:9', '9:16', '1:1', '4:5', '4:3', '3:4'] as const;

export function ImageGeneratorStudio({
  initialPrompt = '',
}: ImageGeneratorStudioProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [aspectRatio, setAspectRatio] = useState<(typeof IMAGE_RATIOS)[number]>('16:9');
  const [style, setStyle] = useState<string>('Cinematic 35mm film still');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt]);

  async function handleGenerateArtDirection() {
    setError('');
    if (prompt.trim().length < 3) {
      setError('Please describe the visual concept you want to direct.');
      return;
    }
    setBusy(true);
    try {
      const styleNote = style && style !== 'none' ? `Style: ${style}.` : '';
      const res = await authFetch('/api/prompts/enhance', {
        method: 'POST',
        body: JSON.stringify({
          prompt: `${prompt.trim()}. Aspect ratio: ${aspectRatio}. ${styleNote}`,
          style: 'realistic',
          modality: 'image',
        }),
      });
      const data = (await res.json()) as { enhancedPrompt?: string; error?: string };
      if (!res.ok || !data.enhancedPrompt) {
        throw new Error(data.error || 'Could not generate image art direction.');
      }
      setResult(data.enhancedPrompt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Art direction generation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Image Art Direction Studio
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Craft detailed, photorealistic image briefs with composition, lens, lighting, and surface details—completely free.
        </p>
      </div>

      <div className="grid xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 space-y-5 rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Visual Concept
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Minimalist architectural interior with dark basalt walls, warm afternoon light shaft across concrete floor, editorial Leica 35mm..."
              className="w-full rounded-lg bg-[#07080B] border border-[#1E212B] p-3.5 text-sm text-white placeholder:text-slate-500 leading-relaxed resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Artistic Style
            </label>
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-xs text-white"
            >
              {IMAGE_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-300 mb-2">Target Dimensions</p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {IMAGE_RATIOS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`h-9 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
                    aspectRatio === r
                      ? 'border-indigo-500 bg-indigo-500/15 text-white'
                      : 'border-[#1E212B] bg-[#07080B] text-slate-400 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 flex items-start gap-2 leading-relaxed">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Cost: <strong className="text-emerald-300 font-medium">Free (0 credits)</strong>
              </span>
              <span className="font-mono text-[11px] text-slate-500">{aspectRatio}</span>
            </div>
            <button
              type="button"
              onClick={handleGenerateArtDirection}
              disabled={busy}
              className="w-full h-11 rounded-lg accent-btn text-sm font-medium text-white flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Crafting prompt...</span>
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  <span>Generate Art Direction Prompt</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="xl:col-span-7 rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6 min-h-[420px] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-white">
              Art Direction Output
            </h2>
            {result && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="h-8 px-3 rounded-lg border border-[#2C3142] text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Prompt'}</span>
              </button>
            )}
          </div>

          <div className="flex-1 flex flex-col justify-center">
            {!result && !busy && (
              <div className="aspect-video rounded-lg border border-dashed border-[#262A39] bg-[#07080B] flex flex-col items-center justify-center text-center px-6">
                <Palette className="h-8 w-8 text-slate-600 mb-3" />
                <p className="text-sm font-medium text-slate-300">
                  Ready to design your visual brief
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  Enter a concept and style on the left to produce a rich, camera-ready image prompt saved automatically to your Prompt History.
                </p>
              </div>
            )}

            {busy && (
              <div className="aspect-video rounded-lg border border-[#1E212B] bg-[#07080B] flex flex-col items-center justify-center">
                <Loader2 className="h-8 w-8 text-indigo-400 animate-spin mb-3" />
                <p className="text-sm font-medium text-white">Writing art direction...</p>
              </div>
            )}

            {result && !busy && (
              <div className="rounded-lg border border-[#1E212B] bg-[#07080B] p-5 space-y-3">
                <p className="text-xs text-slate-400">
                  {style === 'none' ? 'Natural Style' : style} · {aspectRatio}
                </p>
                <p className="text-[15px] text-slate-100 leading-relaxed">{result}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
