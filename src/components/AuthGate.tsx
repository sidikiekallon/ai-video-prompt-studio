import { useState, type FormEvent } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import {
  loginWithEmail,
  registerWithEmail,
  resetPassword,
  signInWithGoogle,
} from '../lib/firebase';
import { STUDIO_MEDIA } from '../lib/constants';
import { BrandMark } from './BrandMark';
import { MediaImage } from './MediaImage';

type AuthMode = 'login' | 'register' | 'reset';

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err && 'code' in err
      ? String((err as { code?: string }).code)
      : '';
  if (code.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Email/password sign-in is not yet enabled in Firebase Console for this project. Please continue with Google Sign-In.';
  }
  if (code.includes('invalid-credential') || code.includes('wrong-password')) {
    return 'Invalid email address or password.';
  }
  if (code.includes('email-already-in-use')) {
    return 'An account with this email already exists.';
  }
  if (code.includes('weak-password')) {
    return 'Password should be at least 6 characters long.';
  }
  if (code.includes('user-not-found')) {
    return 'No account found with that email address.';
  }
  if (code.includes('invalid-email')) {
    return 'Please enter a valid email address.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

export function AuthGate() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleGoogle() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email.trim(), password);
      } else if (mode === 'register') {
        await registerWithEmail(email.trim(), password, displayName);
      } else {
        await resetPassword(email.trim());
        setNotice('Password reset instructions have been sent if that email is registered.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#07080B] text-slate-100 grid lg:grid-cols-12 items-stretch">
      {/* Left cinematic showcase column */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden border-r border-[#1E212B]">
        <MediaImage
          src={STUDIO_MEDIA.heroReel}
          alt="Rain-soaked city street film frame"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(7,8,11,0.58) 0%, rgba(7,8,11,0.35) 42%, rgba(7,8,11,0.92) 100%)',
          }}
        />
        <div className="relative z-10 p-10">
          <BrandMark />
        </div>
        <div className="relative z-10 p-10 max-w-2xl">
          <p className="text-sm text-indigo-300 font-medium mb-3">
            Cinema-Grade AI Production Suite
          </p>
          <h1 className="font-display text-4xl xl:text-5xl font-semibold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
            Direct cinematic videos and animate still frames from one studio.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-300 max-w-xl">
            Transform scripts into high-resolution video clips, bring portraits and product
            photographs to life, refine prompts with an intelligent assistant, and manage
            every creation in your private PostgreSQL-backed library.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span>Text to Video</span>
            <span aria-hidden="true">·</span>
            <span>Image to Video</span>
            <span aria-hidden="true">·</span>
            <span>AI Image Studio</span>
            <span aria-hidden="true">·</span>
            <span>Prompt Assistant</span>
            <span aria-hidden="true">·</span>
            <span>Multi-Provider Adapters</span>
          </div>
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 xl:px-16">
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden mb-8">
            <BrandMark />
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            {mode === 'login' && 'Sign in to your studio'}
            {mode === 'register' && 'Create your studio account'}
            {mode === 'reset' && 'Reset your password'}
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            {mode === 'login' && 'Access your generations, credits, and production workspaces.'}
            {mode === 'register' && 'New accounts start with 6,000 complimentary studio credits.'}
            {mode === 'reset' && 'Enter your email address to receive a recovery link.'}
          </p>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="mt-7 w-full h-11 rounded-lg bg-white text-[#0B0D12] font-medium text-sm flex items-center justify-center gap-2.5 hover:bg-slate-200 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          <div className="my-6 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-[#1E212B]" />
            <span>or use email</span>
            <span className="h-px flex-1 bg-[#1E212B]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="w-full h-11 rounded-lg bg-[#0E1016] border border-[#1E212B] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com"
                className="w-full h-11 rounded-lg bg-[#0E1016] border border-[#1E212B] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setNotice('');
                        setMode('reset');
                      }}
                      className="text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-11 rounded-lg bg-[#0E1016] border border-[#1E212B] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500"
                />
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed">
                {error}
              </div>
            )}

            {notice && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 leading-relaxed">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-lg accent-btn text-white text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {mode === 'login' && 'Sign in'}
                    {mode === 'register' && 'Create account'}
                    {mode === 'reset' && 'Send reset link'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 text-center text-xs text-slate-400">
            {mode === 'login' && (
              <>
                New to SMK AI Studio?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('register');
                  }}
                  className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
                >
                  Create an account
                </button>
              </>
            )}
            {mode === 'register' && (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('login');
                  }}
                  className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setNotice('');
                  setMode('login');
                }}
                className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
              >
                Back to sign in
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
