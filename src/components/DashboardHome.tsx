import { ArrowUpRight, Clapperboard, ImagePlus, Palette, Play } from 'lucide-react';
import {
  formatRelativeDate,
  formatTypeLabel,
  SHOWCASE_TEMPLATES,
  STUDIO_MEDIA,
} from '../lib/constants';
import type { GenerationItem, SendToImageToVideoPayload, StudioView, UserProfile } from '../lib/types';
import { MediaImage } from './MediaImage';

interface DashboardHomeProps {
  user: UserProfile;
  generations: GenerationItem[];
  onNavigate: (view: StudioView) => void;
  onUseTemplate: (template: {
    targetView: StudioView;
    prompt: string;
    sampleImage?: SendToImageToVideoPayload;
  }) => void;
}

export function DashboardHome({
  user,
  generations,
  onNavigate,
  onUseTemplate,
}: DashboardHomeProps) {
  const recentCompleted = generations
    .filter((g) => g.status === 'completed' && g.assets.length > 0)
    .slice(0, 4);

  return (
    <div className="space-y-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-xl border border-[#1E212B] min-h-[290px] sm:min-h-[340px] flex items-end">
        <MediaImage
          src={STUDIO_MEDIA.heroReel}
          alt="Cinematic nocturnal street shot"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="studio-hero-scrim absolute inset-0" />
        <div className="relative z-10 p-6 sm:p-10 max-w-2xl">
          <p className="text-xs font-medium text-indigo-300 tracking-wide">
            SMK AI Studio · Free Creative Suite
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
            Turn text prompts into downloadable animated videos for free.
          </h1>
          <p className="mt-3 text-sm sm:text-[15px] text-slate-300 leading-relaxed max-w-xl">
            Generate AI-directed cinema sequences with camera movement, atmosphere,
            subtitles, and ambient sound—plus shot lists, motion planning, and prompt enhancement.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('text_to_video')}
              className="accent-btn h-10 px-5 rounded-lg text-sm font-medium text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-4 w-4" />
              <span>Generate Free Video</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('image_to_video')}
              className="h-10 px-5 rounded-lg border border-white/20 bg-black/40 backdrop-blur-sm text-sm font-medium text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Plan Image Motion
            </button>
          </div>
        </div>
      </section>

      {/* Studio stats row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1E212B] border border-[#1E212B] rounded-xl overflow-hidden">
        <div className="bg-[#0E1016] p-5">
          <p className="text-xs text-slate-400">Available Credits</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-white">
            {user.credits.toLocaleString()}
          </p>
        </div>
        <div className="bg-[#0E1016] p-5">
          <p className="text-xs text-slate-400">Current Plan</p>
          <p className="mt-2 font-display text-2xl font-semibold text-emerald-300">
            Free
          </p>
        </div>
        <div className="bg-[#0E1016] p-5">
          <p className="text-xs text-slate-400">Tool Cost</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-white">
            0
          </p>
        </div>
        <div className="bg-[#0E1016] p-5">
          <p className="text-xs text-slate-400">Library Items</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-white">
            {generations.length}
          </p>
        </div>
      </section>

      {/* Primary Workspace Launchers */}
      <section>
        <div className="flex items-end justify-between gap-4 mb-4">
          <h2 className="font-display text-xl font-semibold text-white">
            Free Creative Workspaces
          </h2>
          <span className="text-xs text-slate-400 hidden sm:inline">
            Everything here runs free
          </span>
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('text_to_video')}
            className="group text-left rounded-xl border border-[#1E212B] bg-[#0E1016] p-6 hover:border-indigo-500/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <Clapperboard className="h-5 w-5 text-indigo-400" />
              <ArrowUpRight className="h-4 w-4 text-slate-500 group-hover:text-white transition-colors" />
            </div>
            <h3 className="mt-5 font-display text-lg font-semibold text-white">
              Text to Video Studio
            </h3>
            <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
              Generate downloadable animated videos with AI-directed scenes, camera motion, and sound.
            </p>
            <p className="mt-4 text-xs text-emerald-300">
              Free · 480p / 720p / 1080p
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('image_to_video')}
            className="group text-left rounded-xl border border-[#1E212B] bg-[#0E1016] p-6 hover:border-indigo-500/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <ImagePlus className="h-5 w-5 text-blue-400" />
              <ArrowUpRight className="h-4 w-4 text-slate-500 group-hover:text-white transition-colors" />
            </div>
            <h3 className="mt-5 font-display text-lg font-semibold text-white">
              Image to Motion Director
            </h3>
            <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
              Upload any JPG, PNG, or WebP photo to plan natural camera and subject movement.
            </p>
            <p className="mt-4 text-xs text-emerald-300">
              Free · Vision frame analysis
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('image_studio')}
            className="group text-left rounded-xl border border-[#1E212B] bg-[#0E1016] p-6 hover:border-indigo-500/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <Palette className="h-5 w-5 text-violet-400" />
              <ArrowUpRight className="h-4 w-4 text-slate-500 group-hover:text-white transition-colors" />
            </div>
            <h3 className="mt-5 font-display text-lg font-semibold text-white">
              Image Art Direction
            </h3>
            <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
              Build detailed visual briefs and copy-ready prompts tailored to your artistic style.
            </p>
            <p className="mt-4 text-xs text-emerald-300">
              Free · 9 visual styles
            </p>
          </button>
        </div>
      </section>

      {/* Starter Visual Templates */}
      <section>
        <div className="flex items-end justify-between gap-4 mb-4">
          <h2 className="font-display text-xl font-semibold text-white">
            Director Templates
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('prompt_assistant')}
            className="text-xs text-indigo-400 hover:text-indigo-300 whitespace-nowrap cursor-pointer"
          >
            Open Prompt Assistant
          </button>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {SHOWCASE_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                if (tpl.category === 'Image to Video') {
                  onUseTemplate({
                    targetView: 'image_to_video',
                    prompt: tpl.prompt,
                    sampleImage: {
                      previewUrl: tpl.image,
                      sampleAssetPath: tpl.image,
                      promptHint: tpl.prompt,
                    },
                  });
                } else if (tpl.category === 'AI Image') {
                  onUseTemplate({
                    targetView: 'image_studio',
                    prompt: tpl.prompt,
                  });
                } else {
                  onUseTemplate({
                    targetView: 'text_to_video',
                    prompt: tpl.prompt,
                  });
                }
              }}
              className="group text-left overflow-hidden rounded-xl border border-[#1E212B] bg-[#0E1016] hover:border-slate-600 transition-colors cursor-pointer"
            >
              <div className="relative aspect-[16/10] overflow-hidden">
                <MediaImage
                  src={tpl.image}
                  alt={tpl.title}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div className="studio-card-scrim absolute inset-0" />
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-400">
                  {tpl.category} <span aria-hidden="true">·</span> {tpl.aspect}{' '}
                  <span aria-hidden="true">·</span> {tpl.duration}
                </p>
                <h3 className="mt-1 font-display text-[15px] font-semibold text-white truncate">
                  {tpl.title}
                </h3>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Creations */}
      {recentCompleted.length > 0 && (
        <section>
          <div className="flex items-end justify-between gap-4 mb-4">
            <h2 className="font-display text-xl font-semibold text-white">
              Recent Creations
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('gallery')}
              className="text-xs text-indigo-400 hover:text-indigo-300 whitespace-nowrap cursor-pointer"
            >
              View Library
            </button>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {recentCompleted.map((item) => {
              const first = item.assets[0];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate('gallery')}
                  className="text-left overflow-hidden rounded-xl border border-[#1E212B] bg-[#0E1016] hover:border-slate-600 transition-colors cursor-pointer"
                >
                  <div className="aspect-[16/10] bg-[#07080B] overflow-hidden">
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
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-400 truncate">
                      {formatTypeLabel(item.type)} <span aria-hidden="true">·</span>{' '}
                      {formatRelativeDate(item.createdAt)}
                    </p>
                    <p className="mt-1 text-sm text-white truncate">{item.prompt}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
