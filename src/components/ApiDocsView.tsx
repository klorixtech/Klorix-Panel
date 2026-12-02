import { useEffect, useState } from 'react';
import { doc, runTransaction } from 'firebase/firestore';
import {
  Copy,
  Check,
  KeyRound,
  RefreshCw,
  Eye,
  EyeOff,
  Code2,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type { PricingSettings, UserProfile } from '../types/smm';
import { db, isPermissionDeniedError } from '../lib/firebase';

interface ApiDocsViewProps {
  profile: UserProfile;
  pricing: PricingSettings;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

function generateSecureHexKey(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function ApiDocsView({ profile, pricing, onToast }: ApiDocsViewProps) {
  const [localKey, setLocalKey] = useState<string>(profile.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    if (profile.apiKey) {
      setLocalKey(profile.apiKey);
    }
  }, [profile.apiKey]);

  const activeKey = localKey || profile.apiKey || '';

  const apiEndpoint =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/v2`
      : 'https://klorixpanel.vercel.app/api/v2';

  const copyText = async (text: string, id: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
      onToast('info', `${label} copied`, 'Ready to paste into your SMM panel provider settings.');
    } catch {
      onToast('error', 'Copy failed', 'Please select and copy manually.');
    }
  };

  const handleGenerateKey = async () => {
    setGenerating(true);
    setErrorBanner(null);

    const nextKey = generateSecureHexKey();
    const oldKey = activeKey;
    const nowIso = new Date().toISOString();

    try {
      await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', profile.uid);
        const newKeyRef = doc(db, 'apiKeys', nextKey);

        if (oldKey && oldKey !== nextKey) {
          const oldKeyRef = doc(db, 'apiKeys', oldKey);
          const oldSnap = await tx.get(oldKeyRef);
          if (oldSnap.exists()) {
            tx.delete(oldKeyRef);
          }
        }

        tx.set(newKeyRef, {
          apiKey: nextKey,
          userId: profile.uid,
          userEmail: profile.email,
          createdAt: nowIso,
        });

        tx.update(userRef, {
          apiKey: nextKey,
          updatedAt: nowIso,
        });
      });

      setLocalKey(nextKey);
      setShowKey(true);
      onToast(
        'success',
        oldKey ? 'New API key generated' : 'API key created',
        'Your new Reseller API key is ready to copy.'
      );
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const msg =
          'Firestore security rules need to be updated before generating API keys. Please copy the latest rules from firebase/firestore.rules and click Publish in Firebase Console → Firestore Database → Rules.';
        setErrorBanner(msg);
        onToast('error', 'Firestore rules update needed', msg);
      } else {
        const msg =
          err instanceof Error ? err.message : 'Unable to generate API key right now. Please try again.';
        setErrorBanner(msg);
        onToast('error', 'Could not generate API key', msg);
      }
    } finally {
      setGenerating(false);
    }
  };

  const sampleServicesResponse = `[
  {
    "service": 15841,
    "name": "Facebook Post Likes ~ Instant",
    "type": "Default",
    "category": "Facebook - Post Reactions",
    "rate": "0.0686",
    "min": "50",
    "max": "1000000",
    "refill": false,
    "cancel": false
  }
]`;

  const sampleAddResponse = `{
  "order": "ord_1742081234567_a9x2k"
}`;

  const sampleStatusResponse = `{
  "charge": "0.0686",
  "start_count": "120",
  "status": "In progress",
  "remains": "450",
  "currency": "USD"
}`;

  const sampleBalanceResponse = `{
  "balance": "12.4500",
  "currency": "USD"
}`;

  return (
    <div className="space-y-6 w-full">
      <div>
        <p className="text-xs text-slate-400">
          PerfectPanel v2 Compatible · Connect Klorix Panel as an API provider on any reseller panel
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          Reseller API Documentation
        </h1>
      </div>

      {/* API Endpoint & Key Credentials Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-indigo-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Your Reseller API Credentials
            </h2>
          </div>

          <div className="space-y-4">
            {/* API URL */}
            <div>
              <p className="text-xs font-medium text-slate-400 mb-1.5">API URL (HTTP POST)</p>
              <div className="flex items-center gap-2">
                <div className="flex-1 rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-indigo-300 truncate">
                  {apiEndpoint}
                </div>
                <button
                  type="button"
                  onClick={() => copyText(apiEndpoint, 'url', 'API URL')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 cursor-pointer shrink-0"
                >
                  {copiedId === 'url' ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  Copy
                </button>
              </div>
            </div>

            {/* API Key */}
            <div>
              <p className="text-xs font-medium text-slate-400 mb-1.5">Your API Key</p>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <div className="flex-1 min-w-0 rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-slate-100 flex items-center justify-between gap-2">
                  <span className="truncate">
                    {activeKey
                      ? showKey
                        ? activeKey
                        : '••••••••••••••••••••••••••••••••••••••••'
                      : 'No API key generated yet'}
                  </span>
                  {activeKey && (
                    <button
                      type="button"
                      onClick={() => setShowKey((prev) => !prev)}
                      aria-label={showKey ? 'Hide key' : 'Show key'}
                      className="text-slate-400 hover:text-white shrink-0 p-0.5 cursor-pointer"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  )}
                </div>

                {activeKey && (
                  <button
                    type="button"
                    onClick={() => copyText(activeKey, 'key', 'API Key')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 cursor-pointer shrink-0"
                  >
                    {copiedId === 'key' ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    Copy
                  </button>
                )}

                <button
                  type="button"
                  disabled={generating}
                  onClick={handleGenerateKey}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  {activeKey ? 'Regenerate' : 'Generate Key'}
                </button>
              </div>

              {errorBanner && (
                <div
                  role="alert"
                  className="mt-3 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2 leading-relaxed"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{errorBanner}</span>
                </div>
              )}

              <p className="text-[11px] text-slate-500 mt-2">
                Keep your API key secret. Regenerating a new key immediately revokes the previous key.
              </p>
            </div>
          </div>
        </div>

        {/* Overview Specs */}
        <div className="lg:col-span-5 glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Code2 className="w-4 h-4 text-violet-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Quick Integration Specs
            </h2>
          </div>
          <dl className="divide-y divide-slate-800/70 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">HTTP Method</dt>
              <dd className="font-mono text-white">POST (JSON or Form-URLEncoded)</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Response Format</dt>
              <dd className="font-mono text-emerald-400">JSON</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Billing Currency</dt>
              <dd className="font-mono text-white">USD ($)</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Panel Compatibility</dt>
              <dd className="text-slate-200">PerfectPanel v2 / Child Panels</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Live Catalog Pricing</dt>
              <dd className="text-indigo-300">Auto-synced ({pricing.profitMarginPercent}% tier)</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* API Actions Documentation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="glass-surface rounded-2xl p-6 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">
            1. Service List (<span className="font-mono text-indigo-300">action=services</span>)
          </h3>
          <p className="text-xs text-slate-400">
            Returns all active Klorix Panel services with live USD rates per 1,000.
          </p>
          <div className="text-xs font-mono text-slate-300 bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <div>key: YOUR_API_KEY</div>
            <div>action: services</div>
          </div>
          <pre className="text-[11px] font-mono text-emerald-300 bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 overflow-x-auto">
            <code>{sampleServicesResponse}</code>
          </pre>
        </section>

        <section className="glass-surface rounded-2xl p-6 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">
            2. Place Order (<span className="font-mono text-indigo-300">action=add</span>)
          </h3>
          <p className="text-xs text-slate-400">
            Deducts USD from your Klorix wallet and dispatches the order immediately.
          </p>
          <div className="text-xs font-mono text-slate-300 bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <div>key: YOUR_API_KEY</div>
            <div>action: add</div>
            <div>service: Service ID (e.g. 15841)</div>
            <div>link: Target URL</div>
            <div>quantity: Order quantity</div>
          </div>
          <pre className="text-[11px] font-mono text-emerald-300 bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 overflow-x-auto">
            <code>{sampleAddResponse}</code>
          </pre>
        </section>

        <section className="glass-surface rounded-2xl p-6 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">
            3. Order Status (<span className="font-mono text-indigo-300">action=status</span>)
          </h3>
          <p className="text-xs text-slate-400">
            Fetch real-time start count, status, and remaining quantity for an API order.
          </p>
          <div className="text-xs font-mono text-slate-300 bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <div>key: YOUR_API_KEY</div>
            <div>action: status</div>
            <div>order: Order ID returned by add</div>
          </div>
          <pre className="text-[11px] font-mono text-emerald-300 bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 overflow-x-auto">
            <code>{sampleStatusResponse}</code>
          </pre>
        </section>

        <section className="glass-surface rounded-2xl p-6 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">
            4. Account Balance (<span className="font-mono text-indigo-300">action=balance</span>)
          </h3>
          <p className="text-xs text-slate-400">
            Returns your current Klorix Panel USD wallet balance.
          </p>
          <div className="text-xs font-mono text-slate-300 bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <div>key: YOUR_API_KEY</div>
            <div>action: balance</div>
          </div>
          <pre className="text-[11px] font-mono text-emerald-300 bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 overflow-x-auto">
            <code>{sampleBalanceResponse}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
