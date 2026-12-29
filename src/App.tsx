import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Clapperboard,
  CreditCard,
  FolderOpen,
  History,
  ImagePlus,
  LayoutDashboard,
  Loader2,
  Menu,
  MessageSquare,
  Palette,
  Settings,
  Shield,
  SlidersHorizontal,
  Wand2,
  X,
} from 'lucide-react';
import { auth, authFetch } from './lib/firebase';
import type {
  CatalogData,
  CreditTransaction,
  GenerationItem,
  SendToImageToVideoPayload,
  StudioView,
  UserProfile,
} from './lib/types';
import { BrandMark } from './components/BrandMark';
import { AuthGate } from './components/AuthGate';
import { DashboardHome } from './components/DashboardHome';
import { TextToVideoStudio } from './components/TextToVideoStudio';
import { ImageToVideoStudio } from './components/ImageToVideoStudio';
import { MediaEditorStudio } from './components/MediaEditorStudio';
import { ImageGeneratorStudio } from './components/ImageGeneratorStudio';
import { PromptAssistantView } from './components/PromptAssistantView';
import { GalleryView, HistoryView } from './components/GalleryAndHistory';
import { BillingAndPlans } from './components/BillingAndPlans';
import { AdminConsole } from './components/AdminConsole';
import { ChatHub } from './components/ChatHub';
import { SettingsAndHelp } from './components/SettingsAndHelp';

const VIEW_LABELS: Record<StudioView, string> = {
  dashboard: 'Studio Home',
  text_to_video: 'Text to Video',
  image_to_video: 'Motion Director',
  editor: 'Photo & Video Editor',
  image_studio: 'Image Prompts',
  prompt_assistant: 'Prompt Assistant',
  gallery: 'My Creations',
  history: 'Generation History',
  billing: 'Credits & Plans',
  admin: 'Admin Console',
  chat: 'Messages',
  settings: 'Settings & Help',
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [generations, setGenerations] = useState<GenerationItem[]>([]);
  const [loadError, setLoadError] = useState('');

  const [view, setView] = useState<StudioView>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [seededPrompt, setSeededPrompt] = useState('');
  const [incomingI2V, setIncomingI2V] = useState<SendToImageToVideoPayload | null>(null);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) return;
      const data = (await res.json()) as CatalogData;
      setCatalog(data);
    } catch {
      // handled on workspace views
    }
  }, []);

  const loadUserWorkspace = useCallback(async () => {
    setLoadError('');
    try {
      const [meRes, genRes, unreadRes] = await Promise.all([
        authFetch('/api/me'),
        authFetch('/api/generations'),
        authFetch('/api/chat/unread'),
      ]);

      if (!meRes.ok) {
        const body = (await meRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not load your studio account.');
      }
      const meData = (await meRes.json()) as {
        user: UserProfile;
        transactions: CreditTransaction[];
      };
      setProfile(meData.user);
      setTransactions(meData.transactions ?? []);

      if (genRes.ok) {
        const genData = (await genRes.json()) as { generations: GenerationItem[] };
        setGenerations(genData.generations ?? []);
      }
      if (unreadRes.ok) {
        const unreadData = (await unreadRes.json()) as { unreadCount?: number };
        setUnreadChatCount(unreadData.unreadCount ?? 0);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to studio backend.');
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setGenerations([]);
        setTransactions([]);
        setUnreadChatCount(0);
      }
    });
    return unsub;
  }, [loadCatalog]);

  useEffect(() => {
    if (fbUser) {
      void loadUserWorkspace();
    }
  }, [fbUser, loadUserWorkspace]);

  const handleJobUpdated = useCallback(
    (item: GenerationItem, creditsRemaining?: number) => {
      setGenerations((prev) => {
        const exists = prev.some((g) => g.id === item.id);
        return exists ? prev.map((g) => (g.id === item.id ? item : g)) : [item, ...prev];
      });
      if (typeof creditsRemaining === 'number') {
        setProfile((prev) => (prev ? { ...prev, credits: creditsRemaining } : prev));
      } else if (item.status === 'failed' || item.status === 'completed') {
        void loadUserWorkspace();
      }
    },
    [loadUserWorkspace],
  );

  const handleDeleteGeneration = useCallback(async (id: number) => {
    const res = await authFetch(`/api/generations/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setGenerations((prev) => prev.filter((g) => g.id !== id));
    }
  }, []);

  function navigate(target: StudioView) {
    setView(target);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSendToVideo(payload: SendToImageToVideoPayload) {
    setIncomingI2V(payload);
    navigate('image_to_video');
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#07080B] flex items-center justify-center">
        <Loader2 className="h-6 w-6 text-indigo-400 animate-spin" />
      </div>
    );
  }

  if (!fbUser) {
    return <AuthGate />;
  }

  if (!profile || !catalog) {
    return (
      <div className="min-h-screen bg-[#07080B] flex flex-col items-center justify-center px-6 text-center">
        {loadError ? (
          <>
            <p className="text-sm font-medium text-white">Unable to open studio</p>
            <p className="mt-2 text-xs text-red-300 max-w-md">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadUserWorkspace()}
              className="mt-5 h-9 px-4 rounded-lg accent-btn text-xs font-medium text-white cursor-pointer"
            >
              Retry
            </button>
          </>
        ) : (
          <Loader2 className="h-6 w-6 text-indigo-400 animate-spin" />
        )}
      </div>
    );
  }

  const navItems: Array<{
    id: StudioView;
    label: string;
    icon: typeof LayoutDashboard;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Studio Home', icon: LayoutDashboard },
    { id: 'text_to_video', label: 'Text to Video', icon: Clapperboard },
    { id: 'image_to_video', label: 'Motion Director', icon: ImagePlus },
    { id: 'editor', label: 'Photo & Video Editor', icon: SlidersHorizontal },
    { id: 'image_studio', label: 'Image Prompts', icon: Palette },
    { id: 'prompt_assistant', label: 'Prompt Assistant', icon: Wand2 },
    { id: 'gallery', label: 'My Creations', icon: FolderOpen },
    { id: 'history', label: 'History', icon: History },
    { id: 'billing', label: 'Credits & Plans', icon: CreditCard },
    {
      id: 'chat',
      label: profile.role === 'admin' ? 'Client Chat' : 'Chat with Owner',
      icon: MessageSquare,
    },
    ...(profile.role === 'admin'
      ? [{ id: 'admin' as StudioView, label: 'Admin Console', icon: Shield, adminOnly: true }]
      : []),
    { id: 'settings', label: 'Settings & Help', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#07080B] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#1E212B] bg-[#0B0D12]">
        <div className="h-16 px-5 flex items-center border-b border-[#1E212B]">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="cursor-pointer"
          >
            <BrandMark />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full h-10 px-3 rounded-lg text-sm flex items-center gap-3 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#171B28] text-white font-medium'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-400' : ''}`} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'chat' && unreadChatCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-indigo-500 text-[10px] font-semibold text-white inline-flex items-center justify-center">
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1E212B] space-y-3">
          <button
            type="button"
            onClick={() => navigate('billing')}
            className="w-full rounded-lg bg-[#11141D] border border-[#1E212B] p-3 text-left hover:border-indigo-500/50 transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-slate-400">Available Credits</p>
            <p className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-white">
              {profile.credits.toLocaleString()}
            </p>
          </button>
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="w-full flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="h-8 w-8 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-xs font-medium text-indigo-200 shrink-0 overflow-hidden">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                (profile.displayName || profile.email).slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-white truncate">
                {profile.displayName || 'Creator'}
              </p>
              <p className="text-[11px] text-slate-400 truncate capitalize">
                {profile.planId} plan
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/70 backdrop-blur-sm"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] h-full bg-[#0B0D12] border-r border-[#1E212B] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#1E212B]">
              <BrandMark />
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="h-9 w-9 rounded-lg text-slate-300 hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full h-11 px-3 rounded-lg text-sm flex items-center gap-3 cursor-pointer ${
                      active
                        ? 'bg-[#171B28] text-white font-medium'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-400' : ''}`} />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.id === 'chat' && unreadChatCount > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-indigo-500 text-[10px] font-semibold text-white inline-flex items-center justify-center">
                        {unreadChatCount > 99 ? '99+' : unreadChatCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col">
        {/* Top Bar (compact <= 15% mobile height) */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-[#1E212B] bg-[#07080B]/90 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden h-9 w-9 rounded-lg border border-[#1E212B] text-slate-300 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-sm text-slate-400 truncate">
              <span className="hidden sm:inline">SMK AI Studio</span>
              <span className="hidden sm:inline mx-2 text-slate-600">/</span>
              <span className="text-white font-medium">{VIEW_LABELS[view]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('chat')}
              aria-label={profile.role === 'admin' ? 'Client Chat' : 'Chat with Owner'}
              className="relative h-9 w-9 rounded-lg border border-[#1E212B] text-slate-300 hover:text-white hover:border-indigo-500/50 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <MessageSquare className="h-4 w-4" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-indigo-500 text-[9px] font-semibold text-white inline-flex items-center justify-center">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('billing')}
              className="text-xs font-mono tabular-nums text-emerald-300 hover:text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {profile.credits.toLocaleString()} credits
            </button>
            <button
              type="button"
              onClick={() => navigate('text_to_video')}
              className="accent-btn h-9 px-3.5 sm:px-4 rounded-lg text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Generate Video
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {view === 'dashboard' && (
            <DashboardHome
              user={profile}
              generations={generations}
              onNavigate={navigate}
              onUseTemplate={({ targetView, prompt, sampleImage }) => {
                if (targetView === 'image_to_video' && sampleImage) {
                  setIncomingI2V(sampleImage);
                } else {
                  setSeededPrompt(prompt);
                }
                navigate(targetView);
              }}
            />
          )}

          {view === 'text_to_video' && (
            <TextToVideoStudio
              user={profile}
              catalog={catalog}
              initialPrompt={seededPrompt}
              onJobUpdated={handleJobUpdated}
              onOpenBilling={() => navigate('billing')}
            />
          )}

          {view === 'image_to_video' && (
            <ImageToVideoStudio
              user={profile}
              catalog={catalog}
              incomingPayload={incomingI2V}
              onClearIncoming={() => setIncomingI2V(null)}
              onJobUpdated={handleJobUpdated}
              onOpenBilling={() => navigate('billing')}
            />
          )}

          {view === 'editor' && (
            <MediaEditorStudio onSendToVideo={handleSendToVideo} />
          )}

          {view === 'image_studio' && (
            <ImageGeneratorStudio
              user={profile}
              catalog={catalog}
              initialPrompt={seededPrompt}
              onJobUpdated={handleJobUpdated}
              onSendToVideo={handleSendToVideo}
              onOpenBilling={() => navigate('billing')}
            />
          )}

          {view === 'prompt_assistant' && (
            <PromptAssistantView
              catalog={catalog}
              onUsePrompt={(target, p) => {
                setSeededPrompt(p);
                navigate(target);
              }}
            />
          )}

          {view === 'gallery' && (
            <GalleryView
              generations={generations}
              onDelete={handleDeleteGeneration}
              onSendToVideo={handleSendToVideo}
            />
          )}

          {view === 'history' && (
            <HistoryView generations={generations} onRefresh={loadUserWorkspace} />
          )}

          {view === 'billing' && (
            <BillingAndPlans
              user={profile}
              catalog={catalog}
              transactions={transactions}
            />
          )}

          {view === 'admin' && profile.role === 'admin' && (
            <AdminConsole catalog={catalog} onCatalogRefresh={loadCatalog} />
          )}

          {view === 'chat' && (
            <ChatHub profile={profile} onUnreadChange={setUnreadChatCount} />
          )}

          {view === 'settings' && (
            <SettingsAndHelp
              user={profile}
              onUserUpdated={(updated) => setProfile(updated)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
