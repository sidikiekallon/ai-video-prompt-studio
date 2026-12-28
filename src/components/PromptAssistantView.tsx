import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clapperboard,
  Copy,
  Loader2,
  Palette,
  Wand2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatRelativeDate } from '../lib/constants';
import type { CatalogData, PromptEnhancementRecord, StudioView } from '../lib/types';

interface PromptAssistantViewProps {
  catalog: CatalogData;
  onUsePrompt: (view: StudioView, prompt: string) => void;
}

export function PromptAssistantView({ catalog, onUsePrompt }: PromptAssistantViewProps) {
  const [input, setInput] = useState('');
  const [style, setStyle] = useState(catalog.promptStyles[0]?.id ?? 'cinematic');
  const [modality, setModality] = useState<'video' | 'image'>('video');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [history, setHistory] = useState<PromptEnhancementRecord[]>([]);

  async function loadHistory() {
    try {
      const res = await authFetch('/api/prompts/history');
      if (!res.ok) return;
      const data = (await res.json()) as { history: PromptEnhancementRecord[] };
      setHistory(data.history ?? []);
    } catch {
      // silent
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);

  async function handleExpand() {
    setError('');
    if (input.trim().length < 3) {
      setError('Enter a simple scene idea (at least 3 characters).');
      return;
    }
    setBusy(true);
    try {
      const res = await authFetch('/api/prompts/enhance', {
        method: 'POST',
        body: JSON.stringify({ prompt: input.trim(), style, modality }),
      });
      const data = (await res.json()) as {
        enhancedPrompt?: string;
        record?: PromptEnhancementRecord;
        error?: string;
      };
      if (!res.ok || !data.enhancedPrompt) {
        throw new Error(data.error || 'Prompt expansion failed.');
      }
      setResult(data.enhancedPrompt);
      if (data.record) {
        setHistory((prev) => [data.record!, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prompt enhancement failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          AI Prompt Assistant
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Turn simple ideas into production-ready cinematography prompts across ten filmmaking styles.
        </p>
      </div>

      <div className="grid xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 space-y-5 rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Your Scene Idea
            </label>
            <textarea
              rows={4}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="A man walking in the rain."
              className="w-full rounded-lg bg-[#07080B] border border-[#1E212B] p-3.5 text-sm text-white placeholder:text-slate-500 leading-relaxed resize-y"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Target Output
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['video', 'image'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModality(m)}
                    className={`h-10 rounded-lg text-xs font-medium border capitalize transition-colors cursor-pointer ${
                      modality === m
                        ? 'border-indigo-500 bg-indigo-500/15 text-white'
                        : 'border-[#1E212B] bg-[#07080B] text-slate-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Direction Style
              </label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-xs text-white"
              >
                {catalog.promptStyles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleExpand}
            disabled={busy}
            className="w-full h-11 rounded-lg accent-btn text-sm font-medium text-white flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Expanding prompt...</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                <span>Expand into Production Prompt</span>
              </>
            )}
          </button>
        </div>

        <div className="xl:col-span-6 rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6 min-h-[300px] flex flex-col">
          <h2 className="font-display text-base font-semibold text-white mb-3">
            Enhanced Output
          </h2>
          {result ? (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <p className="rounded-lg bg-[#07080B] border border-[#1E212B] p-4 text-sm text-slate-100 leading-relaxed">
                {result}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(result, 'latest')}
                  className="h-9 px-3.5 rounded-lg border border-[#2C3142] text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId === 'latest' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === 'latest' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUsePrompt('text_to_video', result)}
                  className="h-9 px-3.5 rounded-lg bg-indigo-500/15 border border-indigo-500/40 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Clapperboard className="h-3.5 w-3.5" />
                  <span>Send to Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUsePrompt('image_studio', result)}
                  className="h-9 px-3.5 rounded-lg border border-[#2C3142] text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span>Send to Image</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 rounded-lg border border-dashed border-[#262A39] bg-[#07080B] flex items-center justify-center px-6 py-10 text-center">
              <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                Enhanced prompts add lens choice, camera movement, lighting motivation,
                atmosphere, and realistic pacing tailored to your chosen genre.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Persisted Prompt History */}
      <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 sm:p-6">
        <h2 className="font-display text-base font-semibold text-white mb-4">
          Saved Prompt History
        </h2>
        {history.length === 0 ? (
          <p className="text-sm text-slate-400">
            Expanded prompts will automatically appear here for reuse.
          </p>
        ) : (
          <div className="divide-y divide-[#1E212B]">
            {history.map((item) => (
              <div key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="capitalize">
                    {item.stylePreset.replace('_', ' ')} <span aria-hidden="true">·</span>{' '}
                    {formatRelativeDate(item.createdAt)}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.enhancedPrompt, String(item.id))}
                      className="text-slate-300 hover:text-white cursor-pointer"
                    >
                      {copiedId === String(item.id) ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUsePrompt('text_to_video', item.enhancedPrompt)}
                      className="text-indigo-400 hover:text-indigo-300 cursor-pointer"
                    >
                      Use in Video
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-500">Original: {item.originalPrompt}</p>
                <p className="text-sm text-slate-200 leading-relaxed">{item.enhancedPrompt}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
