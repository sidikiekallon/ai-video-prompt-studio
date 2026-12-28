import { useState } from 'react';
import {
  Download,
  ImagePlus,
  Search,
  Trash2,
  X,
  Film,
  Loader2,
} from 'lucide-react';
import { formatRelativeDate, formatTypeLabel } from '../lib/constants';
import type { GenerationItem, SendToImageToVideoPayload } from '../lib/types';
import { MediaImage } from './MediaImage';

interface GalleryViewProps {
  generations: GenerationItem[];
  onDelete: (id: number) => Promise<void>;
  onSendToVideo: (payload: SendToImageToVideoPayload) => void;
}

export function GalleryView({
  generations,
  onDelete,
  onSendToVideo,
}: GalleryViewProps) {
  const [filterType, setFilterType] = useState<'all' | 'text_to_video' | 'image_to_video' | 'text_to_image'>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<GenerationItem | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const visible = generations.filter((g) => {
    if (g.status !== 'completed' || g.assets.length === 0) return false;
    if (filterType !== 'all' && g.type !== filterType) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        g.prompt.toLowerCase().includes(q) ||
        g.model.toLowerCase().includes(q) ||
        g.provider.toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await onDelete(id);
      if (selected?.id === id) setSelected(null);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            My Creations
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Browse, download, animate, or manage every video and image you have generated.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search prompts or models"
            className="w-full h-10 rounded-lg bg-[#0E1016] border border-[#1E212B] pl-9 pr-3 text-sm text-white placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Interactive Filter Segmented Control */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0E1016] border border-[#1E212B]">
        {(
          [
            ['all', 'All Creations'],
            ['text_to_video', 'Text to Video'],
            ['image_to_video', 'Image to Video'],
            ['text_to_image', 'AI Images'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilterType(id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              filterType === id
                ? 'bg-[#1D2130] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] px-6 py-16 text-center">
          <Film className="h-8 w-8 text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-white">No matching creations found</p>
          <p className="mt-1 text-xs text-slate-500">
            Completed videos and images will appear in your personal library here.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {visible.map((item) => {
            const first = item.assets[0];
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-xl border border-[#1E212B] bg-[#0E1016] flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setSelected(item)}
                  className="aspect-video bg-black overflow-hidden block w-full text-left cursor-pointer"
                >
                  {first.kind === 'video' ? (
                    <video
                      src={first.url}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <MediaImage
                      src={first.url}
                      alt={item.prompt}
                      className="h-full w-full object-cover"
                    />
                  )}
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-400 truncate">
                      {formatTypeLabel(item.type)} <span aria-hidden="true">·</span>{' '}
                      {item.resolution} <span aria-hidden="true">·</span>{' '}
                      {formatRelativeDate(item.createdAt)}
                    </p>
                    <p className="mt-1.5 text-sm text-slate-100 line-clamp-2 leading-snug">
                      {item.prompt}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E212B]">
                    <div className="flex items-center gap-2">
                      <a
                        href={first.downloadUrl}
                        download
                        className="h-8 px-2.5 rounded-md border border-[#2A2F42] text-xs text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </a>
                      {first.kind === 'image' && (
                        <button
                          type="button"
                          onClick={() =>
                            onSendToVideo({
                              sourceGenerationId: item.id,
                              sourceAssetFilename: first.filename,
                              previewUrl: first.url,
                              promptHint: item.prompt,
                            })
                          }
                          className="h-8 px-2.5 rounded-md bg-indigo-500/15 border border-indigo-500/35 text-xs text-indigo-200 hover:bg-indigo-500/25 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                          <span>Animate</span>
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => void handleDelete(item.id)}
                      aria-label="Delete creation"
                      className="h-8 w-8 rounded-md text-slate-500 hover:text-red-400 hover:bg-red-500/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Lightbox */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#232736] bg-[#0E1016] p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-400">
                  {formatTypeLabel(selected.type)} <span aria-hidden="true">·</span>{' '}
                  {selected.model} <span aria-hidden="true">·</span>{' '}
                  {selected.aspectRatio} <span aria-hidden="true">·</span>{' '}
                  {formatRelativeDate(selected.createdAt)}
                </p>
                <p className="mt-1.5 text-sm text-white leading-relaxed">{selected.prompt}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close preview"
                className="h-9 w-9 rounded-lg border border-[#1E212B] text-slate-300 hover:bg-white/5 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              {selected.assets.map((asset) => (
                <div key={asset.filename} className="space-y-2">
                  <div className="rounded-lg overflow-hidden bg-black border border-[#1E212B]">
                    {asset.kind === 'video' ? (
                      <video
                        src={asset.url}
                        controls
                        autoPlay
                        loop
                        playsInline
                        className="w-full max-h-[60vh] object-contain mx-auto"
                      />
                    ) : (
                      <MediaImage
                        src={asset.url}
                        alt={selected.prompt}
                        className="w-full max-h-[60vh] object-contain mx-auto"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">{asset.label}</span>
                    <a
                      href={asset.downloadUrl}
                      download
                      className="h-9 px-4 rounded-lg border border-[#2C3142] text-xs font-medium text-white hover:bg-white/5 inline-flex items-center gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface HistoryViewProps {
  generations: GenerationItem[];
  onRefresh: () => Promise<void>;
}

export function HistoryView({ generations, onRefresh }: HistoryViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'processing' | 'completed' | 'failed'>('all');

  const rows = generations.filter(
    (g) => statusFilter === 'all' || g.status === statusFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Generation History
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Track job statuses, provider routes, credit deductions, and automatic refunds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="h-9 px-4 rounded-lg border border-[#2A2F42] text-xs font-medium text-slate-200 hover:bg-white/5 cursor-pointer"
        >
          Refresh
        </button>
      </div>

      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0E1016] border border-[#1E212B]">
        {(['all', 'processing', 'completed', 'failed'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
              statusFilter === st ? 'bg-[#1D2130] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#1E212B] bg-[#0E1016]">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="border-b border-[#1E212B] text-xs text-slate-400 font-medium">
              <th className="py-3 px-4">Job</th>
              <th className="py-3 px-4">Workspace</th>
              <th className="py-3 px-4">Model</th>
              <th className="py-3 px-4">Prompt</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Credits</th>
              <th className="py-3 px-4 text-right">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E212B] text-xs">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-500">
                  No generation records match this filter.
                </td>
              </tr>
            ) : (
              rows.map((g) => (
                <tr key={g.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-300">#{g.id}</td>
                  <td className="py-3 px-4 text-slate-200 whitespace-nowrap">
                    {formatTypeLabel(g.type)}
                  </td>
                  <td className="py-3 px-4 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                    {g.model}
                  </td>
                  <td className="py-3 px-4 text-slate-200 max-w-xs truncate">
                    {g.prompt}
                    {g.errorMessage && (
                      <span className="block text-[11px] text-red-300 truncate mt-0.5">
                        {g.errorMessage}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap capitalize">
                    <span
                      className={
                        g.status === 'completed'
                          ? 'text-emerald-400'
                          : g.status === 'failed'
                            ? 'text-red-400'
                            : 'text-indigo-300'
                      }
                    >
                      {g.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    <span className="text-slate-200">{g.creditsCost}</span>
                    {g.creditsRefunded && (
                      <span className="block text-[11px] text-emerald-400">Refunded</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-400 font-mono tabular-nums whitespace-nowrap">
                    {formatRelativeDate(g.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
