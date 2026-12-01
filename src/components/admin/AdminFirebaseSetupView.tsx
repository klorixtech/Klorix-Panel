import { useState } from 'react';
import { Copy, Check, Database, ShieldCheck, Globe } from 'lucide-react';
import { FIRESTORE_RULES_SNIPPET } from '../../lib/firestoreRulesText';

interface AdminFirebaseSetupViewProps {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AdminFirebaseSetupView({ onToast }: AdminFirebaseSetupViewProps) {
  const [copiedRules, setCopiedRules] = useState(false);

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_SNIPPET);
      setCopiedRules(true);
      setTimeout(() => setCopiedRules(false), 2500);
      onToast(
        'success',
        'Firestore rules copied',
        'Paste into Firebase Console → Firestore Database → Rules and click Publish.'
      );
    } catch {
      onToast('error', 'Copy failed', 'Select the rules block manually to copy.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-slate-400">
          Firebase Project: <span className="font-mono text-indigo-300">klorix-panel</span> · Vercel
          Serverless Proxy Ready
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          Firebase & Vercel Deployment Guide
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-indigo-400" />
            <h2 className="font-display text-base font-semibold text-white">
              1. Deploy to Vercel (GitHub)
            </h2>
          </div>
          <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
            <li>Push this repository to your GitHub account.</li>
            <li>
              Import the repository in <strong className="text-white">Vercel</strong> (Vite
              framework preset is pre-configured via <span className="font-mono">vercel.json</span>).
            </li>
            <li>
              In Vercel → Project Settings → Environment Variables, add:
              <div className="mt-2 rounded-xl bg-slate-950/80 border border-slate-800 p-3 font-mono text-[11px] text-indigo-300 space-y-1">
                <div>SMM_API_URL=https://my.smmgen.com/api/v2</div>
                <div>SMM_API_KEY=your_provider_api_key</div>
                <div>FIREBASE_CLIENT_EMAIL=firebase-adminsdk-...@klorix-panel.iam.gserviceaccount.com</div>
                <div>FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"</div>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                (<span className="font-mono">FIREBASE_CLIENT_EMAIL</span> &amp;{' '}
                <span className="font-mono">FIREBASE_PRIVATE_KEY</span> power external Reseller API{' '}
                <span className="font-mono">/api/v2</span> requests from child panels.)
              </p>
            </li>
            <li>
              Add your deployed Vercel domain (e.g. <span className="font-mono">your-app.vercel.app</span>)
              to Firebase Console → Authentication → Settings → <strong className="text-white">Authorized domains</strong>.
            </li>
          </ol>
        </div>

        <div className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="font-display text-base font-semibold text-white">
              2. Firebase Console Checklist (klorix-panel)
            </h2>
          </div>
          <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed list-disc list-inside">
            <li>
              <strong className="text-white">Authentication:</strong> Enable{' '}
              <span className="font-mono text-indigo-300">Email/Password</span> (and optionally{' '}
              <span className="font-mono text-indigo-300">Google</span>) under Sign-in method.
            </li>
            <li>
              <strong className="text-white">Cloud Firestore:</strong> Create a Firestore database
              in your preferred region.
            </li>
            <li>
              <strong className="text-white">Security Rules:</strong> Publish the hardened ruleset
              below so regular users cannot read <span className="font-mono">settings/provider</span>{' '}
              or inflate their own USD balance.
            </li>
            <li>
              <strong className="text-white">First-User Admin:</strong> The very first account
              registered atomically claims Admin status in{' '}
              <span className="font-mono">settings/system</span> and{' '}
              <span className="font-mono">admins/&#123;uid&#125;</span>.
            </li>
          </ul>
        </div>
      </div>

      {/* Copyable Hardened Firestore Security Rules */}
      <section className="glass-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Database className="w-4 h-4 text-indigo-400" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Production Firestore Security Rules
              </h2>
              <p className="text-xs text-slate-400">
                Review and publish in Firebase Console → Firestore Database → Rules
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyRules}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedRules ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copied Rules
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy firestore.rules
              </>
            )}
          </button>
        </div>

        <pre className="p-6 overflow-x-auto text-[11px] leading-relaxed font-mono text-slate-300 max-h-96 bg-slate-950/80">
          <code>{FIRESTORE_RULES_SNIPPET}</code>
        </pre>
      </section>
    </div>
  );
}
