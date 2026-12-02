import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff, Loader2, ArrowRight, ShieldCheck, Layers, Wallet } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

import type { BrandingSettings } from '../types/smm';
import { sanitizeSafeImageSrc } from '../lib/branding';
import klorixLogoImg from '../assets/klorix-logo.png';
import klorixIconImg from '../assets/klorix-icon.png';

interface AuthScreenProps {
  branding?: BrandingSettings;
  onAuthNotice?: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export function KlorixLogoMark({
  className = 'w-8 h-8',
  branding,
}: {
  className?: string;
  branding?: BrandingSettings;
}) {
  const src = sanitizeSafeImageSrc(branding?.iconUrl) || klorixIconImg;
  const alt = branding?.siteName || 'Klorix Panel';
  return (
    <img
      src={src}
      alt={alt}
      className={`${className} object-contain shrink-0 select-none`}
    />
  );
}

export function KlorixWordmark({
  className = 'h-7',
  branding,
}: {
  className?: string;
  branding?: BrandingSettings;
}) {
  const customLogo = sanitizeSafeImageSrc(branding?.logoUrl);
  const siteName = branding?.siteName?.trim() || 'Klorix Panel';
  const subtitle = branding?.siteSubtitle !== undefined ? branding.siteSubtitle.trim() : 'Panel';

  return (
    <span className="inline-flex items-center gap-2 shrink-0 select-none">
      <img
        src={customLogo || klorixLogoImg}
        alt={siteName}
        className={`${className} w-auto max-w-[160px] object-contain`}
      />
      {subtitle && (
        <span className="font-display text-xs font-semibold tracking-wider text-slate-400 uppercase whitespace-nowrap">
          {subtitle}
        </span>
      )}
    </span>
  );
}

export function AuthScreen({ branding, onAuthNotice }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mapFirebaseAuthError = (code: string, fallback: string): string => {
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password. Please double-check your credentials or create an account.';
      case 'auth/email-already-in-use':
        return 'This email is already registered. Switch to Sign In to access your panel.';
      case 'auth/weak-password':
        return 'Password must be at least 6 characters long.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled yet in Firebase Console (klorix-panel → Authentication → Sign-in method).';
      case 'auth/unauthorized-domain':
        return 'This preview domain must be added under Firebase Console → Authentication → Settings → Authorized domains.';
      case 'auth/popup-closed-by-user':
        return 'Sign-in popup was closed before completion.';
      default:
        return fallback;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both your email address and password.');
      return;
    }

    if (mode === 'register' && password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
        onAuthNotice?.('success', 'Account created', 'Setting up your Klorix Panel workspace...');
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        onAuthNotice?.('success', 'Welcome back', 'Signed in to Klorix Panel.');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : 'Authentication failed.';
      setErrorMessage(mapFirebaseAuthError(code, rawMsg));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onAuthNotice?.('success', 'Signed in with Google', 'Loading your workspace...');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMessage(mapFirebaseAuthError(code, rawMsg));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#07090F] text-slate-100 relative overflow-x-hidden grid grid-cols-1 lg:grid-cols-12">
      {/* Subtle atmospheric dark SaaS radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-40 left-0 w-[44rem] h-[44rem] rounded-full bg-indigo-600/14 blur-[130px]" />
        <div className="absolute bottom-0 right-0 w-[36rem] h-[36rem] rounded-full bg-violet-600/12 blur-[130px]" />
      </div>

      {/* Left Column: Full-Bleed Editorial Product Showcase */}
      <div className="relative z-10 lg:col-span-7 flex flex-col justify-between px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-24 py-8 sm:py-10 lg:py-14 bg-gradient-to-br from-[#0B1122]/90 via-[#07090F] to-[#0D1022]/85">
        <div className="flex items-center justify-between gap-4">
          <KlorixWordmark className="h-9 sm:h-10" branding={branding} />
          <span className="text-[11px] font-mono uppercase tracking-widest text-slate-400">
            SMM Workspace
          </span>
        </div>

        <div className="my-10 lg:my-14 space-y-8">
          <div className="space-y-4 max-w-2xl">
            <h1
              className="font-display text-3xl sm:text-4xl lg:text-5xl xl:text-[3.25rem] font-bold tracking-tight text-white leading-[1.08]"
              style={{ textWrap: 'balance' }}
            >
              Automated SMM ordering built for scale and margin control
            </h1>
            <p className="text-base xl:text-lg text-slate-400 leading-relaxed max-w-2xl">
              One unified workspace for both customers and administrators. Sync thousands of
              provider services across Facebook, Instagram, TikTok, and YouTube with real-time
              USD wallet billing and bKash/Nagad top-ups.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 xl:gap-6 pt-6 border-t border-slate-800/80">
            <div className="rounded-2xl bg-slate-900/45 border border-slate-800/80 p-5 space-y-2.5">
              <Layers className="w-5 h-5 text-indigo-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Platform-Sectioned Sync
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Gradual batch import separates Facebook, Instagram, TikTok &amp; more automatically
                and cleans dropped services.
              </p>
            </div>

            <div className="rounded-2xl bg-slate-900/45 border border-slate-800/80 p-5 space-y-2.5">
              <Wallet className="w-5 h-5 text-violet-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                USD Wallet via bKash &amp; Nagad
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Customers fund in BDT at your live exchange rate (default ৳135/$1) and spend in
                clean USD balances.
              </p>
            </div>

            <div className="rounded-2xl bg-slate-900/45 border border-slate-800/80 p-5 space-y-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                First-Account Admin Access
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                The very first email account registered on Klorix Panel automatically claims
                full Administrator control.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          <span>PerfectPanel v2 API Proxy</span>
          <span aria-hidden="true">·</span>
          <span>Firebase Auth &amp; Firestore</span>
          <span aria-hidden="true">·</span>
          <span>Vercel Ready</span>
        </div>
      </div>

      {/* Right Column: Full-Height Login / Register Panel */}
      <div className="relative z-10 lg:col-span-5 flex items-center justify-center px-6 sm:px-10 lg:px-12 xl:px-16 py-10 lg:py-14 bg-[#0B101D]/90 lg:border-l lg:border-slate-800/80">
        <div className="w-full max-w-md xl:max-w-lg glass-surface rounded-2xl p-7 sm:p-8 xl:p-9 shadow-2xl shadow-black/40">
          {/* Segmented Auth Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900/90 border border-slate-800 rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMessage(null);
                  }}
                  className={`py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMessage(null);
                  }}
                  className={`py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div className="mb-6">
                <h2 className="font-display text-xl font-semibold text-white">
                  {mode === 'login'
                    ? `Sign in to ${branding?.siteName?.trim() || 'Klorix Panel'}`
                    : 'Create your account'}
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  {mode === 'login'
                    ? 'Users and administrators sign in from the same portal.'
                    : 'First account created becomes Admin automatically. Subsequent accounts join as users.'}
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl bg-rose-500/10 border border-rose-500/25 px-4 py-3 text-xs text-rose-300 leading-relaxed"
                >
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Tariq Hasan"
                      autoComplete="name"
                      className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-3.5 pr-11 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors p-1"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-sm font-semibold text-white py-2.5 px-4 transition-colors cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                    </>
                  ) : (
                    <>
                      {mode === 'login' ? 'Sign In' : 'Create Account'}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-800" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-[#0F1422] px-3 text-slate-500">or continue with</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading || googleLoading}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 disabled:opacity-60 text-sm font-medium text-slate-200 py-2.5 px-4 transition-colors cursor-pointer"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                )}
                Continue with Google
              </button>
        </div>
      </div>
    </div>
  );
}
