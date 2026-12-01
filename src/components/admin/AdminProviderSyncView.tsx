import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  RefreshCw,
  Save,
  Eye,
  EyeOff,
  Loader2,
  Wallet,
  Trash2,
  StopCircle,
  CheckCircle2,
  Server,
  Filter,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  PricingSettings,
  ProviderSettings,
  SmmService,
  SyncLog,
  SyncProgress,
  UserProfile,
} from '../../types/smm';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { smmApiClient } from '../../lib/apiClient';
import {
  cleanExistingCatalogBrands,
  parseBrandFilterTerms,
  syncProviderServices,
} from '../../lib/serviceSync';
import {
  calculateSellingRate,
  formatTimestamp,
  formatUsd,
  PLATFORMS,
} from '../../lib/platforms';

interface AdminProviderSyncViewProps {
  profile: UserProfile;
  pricing: PricingSettings;
  provider: ProviderSettings;
  services: SmmService[];
  syncLogs: SyncLog[];
  syncProgress: SyncProgress | null;
  onSyncProgress: (progress: SyncProgress | null) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AdminProviderSyncView({
  profile,
  pricing,
  provider,
  services,
  syncLogs,
  syncProgress,
  onSyncProgress,
  onToast,
}: AdminProviderSyncViewProps) {
  const [providerName, setProviderName] = useState(provider.providerName || 'SMMGen');
  const [apiUrl, setApiUrl] = useState(provider.apiUrl || 'https://my.smmgen.com/api/v2');
  const [apiKey, setApiKey] = useState(provider.apiKey || '');
  const [brandFilterWords, setBrandFilterWords] = useState(
    provider.brandFilterWords ?? 'SMMGen, smmgen.com, my.smmgen.com'
  );
  const [brandReplaceWith, setBrandReplaceWith] = useState(provider.brandReplaceWith ?? '');
  const [showKey, setShowKey] = useState(false);
  const [removeDiscontinued, setRemoveDiscontinued] = useState(true);

  const [serviceSearch, setServiceSearch] = useState('');
  const [onlyBrandMatches, setOnlyBrandMatches] = useState(false);
  const [visibleRows, setVisibleRows] = useState(50);

  const [savingCreds, setSavingCreds] = useState(false);
  const [checkingBalance, setCheckingBalance] = useState(false);
  const [cleaningBrands, setCleaningBrands] = useState(false);
  const [clearingCatalog, setClearingCatalog] = useState(false);
  const [serverEnvStatus, setServerEnvStatus] = useState<{
    hasServerEnv: boolean;
    hasRuntimeKey: boolean;
    configuredHost: string | null;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setProviderName(provider.providerName || 'SMMGen');
    if (provider.apiUrl) setApiUrl(provider.apiUrl);
    if (provider.apiKey) setApiKey(provider.apiKey);
    if (provider.brandFilterWords !== undefined) setBrandFilterWords(provider.brandFilterWords);
    if (provider.brandReplaceWith !== undefined) setBrandReplaceWith(provider.brandReplaceWith);
  }, [provider]);

  const activeFilterTerms = useMemo(
    () => parseBrandFilterTerms(brandFilterWords),
    [brandFilterWords]
  );

  const brandMatchedServices = useMemo(() => {
    if (activeFilterTerms.length === 0) return [];
    const lowerTerms = activeFilterTerms.map((t) => t.toLowerCase());
    return services.filter((svc) => {
      const hay = `${svc.name} ${svc.category}`.toLowerCase();
      return lowerTerms.some((term) => hay.includes(term));
    });
  }, [services, activeFilterTerms]);

  const filteredServices = useMemo(() => {
    const base = onlyBrandMatches ? brandMatchedServices : services;
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (svc) =>
        svc.name.toLowerCase().includes(q) ||
        svc.category.toLowerCase().includes(q) ||
        svc.providerServiceId.toLowerCase().includes(q) ||
        svc.platform.toLowerCase().includes(q)
    );
  }, [services, brandMatchedServices, onlyBrandMatches, serviceSearch]);

  useEffect(() => {
    smmApiClient
      .getConfigStatus()
      .then(setServerEnvStatus)
      .catch(() => {
        // Non-blocking check
      });
  }, []);

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = apiUrl.trim();
    const cleanKey = apiKey.trim();

    if (!cleanUrl.startsWith('https://')) {
      onToast('error', 'HTTPS required', 'Provider API URL must begin with https://');
      return;
    }

    setSavingCreds(true);
    try {
      const updated: ProviderSettings = {
        providerName: providerName.trim() || 'SMM Provider',
        apiUrl: cleanUrl,
        apiKey: cleanKey,
        brandFilterWords: brandFilterWords.trim(),
        brandReplaceWith: brandReplaceWith.trim(),
        lastBalance: provider.lastBalance || '',
        lastCurrency: provider.lastCurrency || 'USD',
        updatedAt: new Date().toISOString(),
      };

      try {
        await setDoc(doc(db, 'settings', 'provider'), updated, { merge: true });
      } catch (dbErr) {
        handleFirestoreError(dbErr, OperationType.WRITE, 'settings/provider');
      }

      // Register credentials automatically in server proxy and verify live provider balance
      if (cleanUrl && cleanKey) {
        await smmApiClient.registerRuntimeConfig(cleanUrl, cleanKey);
        const status = await smmApiClient.getConfigStatus();
        setServerEnvStatus(status);

        try {
          const bal = await smmApiClient.fetchBalance(cleanUrl, cleanKey);
          const balance = String(bal.balance ?? '0');
          const currency = String(bal.currency ?? 'USD');
          await setDoc(
            doc(db, 'settings', 'provider'),
            {
              lastBalance: balance,
              lastCurrency: currency,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          onToast(
            'success',
            'Provider connected automatically',
            `Saved to Admin Panel · Live balance: ${balance} ${currency}. Ready to sync services!`
          );
        } catch (balErr) {
          onToast(
            'warning',
            'Credentials saved, connection check failed',
            balErr instanceof Error
              ? balErr.message
              : 'Double-check your API URL and API Key, then test again.'
          );
        }
      } else {
        onToast('success', 'Provider settings saved', 'Enter your API key to connect and sync services.');
      }
    } catch (err) {
      onToast(
        'error',
        'Failed to save credentials',
        err instanceof Error ? err.message : 'Check your URL and permissions.'
      );
    } finally {
      setSavingCreds(false);
    }
  };

  const handleCheckBalance = async () => {
    setCheckingBalance(true);
    try {
      const res = await smmApiClient.fetchBalance(
        apiUrl.trim() || undefined,
        apiKey.trim() || undefined
      );
      const balance = String(res.balance ?? '0');
      const currency = String(res.currency ?? 'USD');

      await setDoc(
        doc(db, 'settings', 'provider'),
        {
          lastBalance: balance,
          lastCurrency: currency,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      onToast('success', 'Provider connected', `Current provider balance: ${balance} ${currency}`);
    } catch (err) {
      onToast(
        'error',
        'Balance check failed',
        err instanceof Error ? err.message : 'Could not reach provider API.'
      );
    } finally {
      setCheckingBalance(false);
    }
  };

  const handleStartSync = async () => {
    if (syncProgress?.active) return;

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await syncProviderServices({
        apiUrl: apiUrl.trim() || undefined,
        apiKey: apiKey.trim() || undefined,
        brandFilterWords: brandFilterWords.trim(),
        brandReplaceWith: brandReplaceWith.trim(),
        triggeredBy: profile.email,
        triggerType: 'manual',
        removeDiscontinued,
        signal: controller.signal,
        onProgress: (p) => onSyncProgress(p),
      });

      onToast(
        'success',
        'Catalog sync complete',
        `${result.total.toLocaleString()} services active (+${result.added} new, ${result.updated} updated, -${result.removed} removed).`
      );
    } catch (err) {
      onSyncProgress(null);
      onToast(
        'error',
        'Service sync failed',
        err instanceof Error ? err.message : 'Could not fetch services from provider.'
      );
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancelSync = () => {
    abortRef.current?.abort();
  };

  const handleToggleService = async (svc: SmmService) => {
    try {
      await updateDoc(doc(db, 'services', svc.serviceId), {
        enabled: !svc.enabled,
        updatedAt: Date.now(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `services/${svc.serviceId}`);
    }
  };

  const handleCleanCatalogBrands = async () => {
    if (!brandFilterWords.trim()) {
      onToast('warning', 'No filter words entered', 'Enter provider names to filter (e.g. SMMGen).');
      return;
    }
    setCleaningBrands(true);
    try {
      await setDoc(
        doc(db, 'settings', 'provider'),
        {
          brandFilterWords: brandFilterWords.trim(),
          brandReplaceWith: brandReplaceWith.trim(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      const count = await cleanExistingCatalogBrands(
        services,
        brandFilterWords.trim(),
        brandReplaceWith.trim()
      );
      onToast(
        count > 0 ? 'success' : 'info',
        count > 0 ? `Cleaned ${count} services` : 'Catalog is already clean',
        count > 0
          ? 'Provider brand names were automatically removed/replaced in your catalog.'
          : 'No services matched those provider names.'
      );
    } catch (err) {
      onToast(
        'error',
        'Brand cleanup failed',
        err instanceof Error ? err.message : 'Could not update services.'
      );
    } finally {
      setCleaningBrands(false);
    }
  };

  const handleClearAllServices = async () => {
    if (services.length === 0) return;
    setClearingCatalog(true);
    try {
      const BATCH_SIZE = 100;
      for (let i = 0; i < services.length; i += BATCH_SIZE) {
        const chunk = services.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((s) => batch.delete(doc(db, 'services', s.serviceId)));
        await batch.commit();
      }
      onToast('info', 'Catalog cleared', 'All synced services have been removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'services');
    } finally {
      setClearingCatalog(false);
    }
  };

  const progressPct =
    syncProgress && syncProgress.total > 0
      ? Math.min(100, Math.round((syncProgress.processed / syncProgress.total) * 100))
      : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            PerfectPanel v2 API (SMMGen compatible) · Auto-categorized by platform
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Provider API & Service Sync
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleCheckBalance}
            disabled={checkingBalance || Boolean(syncProgress?.active)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            {checkingBalance ? (
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
            ) : (
              <Wallet className="w-4 h-4 text-indigo-400" />
            )}
            Test Connection
          </button>

          {syncProgress?.active ? (
            <button
              type="button"
              onClick={handleCancelSync}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <StopCircle className="w-4 h-4" />
              Stop Import
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartSync}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Fetch & Sync All Services
            </button>
          )}
        </div>
      </div>

      {/* Live Gradual Import Progress Card */}
      {syncProgress && (
        <div className="glass-surface rounded-2xl p-6 space-y-5 border-indigo-500/35">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {syncProgress.active ? (
                <Loader2 className="w-5 h-5 text-indigo-400 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              )}
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {syncProgress.phase === 'fetching' && 'Fetching catalog from Provider API...'}
                  {syncProgress.phase === 'writing' && 'Importing services sequentially into Firestore...'}
                  {syncProgress.phase === 'cleaning' && 'Cleaning up discontinued provider services...'}
                  {syncProgress.phase === 'done' && 'Provider catalog sync finished'}
                </h2>
                <p className="text-xs text-slate-400 truncate max-w-xl mt-0.5">
                  {syncProgress.currentServiceName}
                </p>
              </div>
            </div>
            <div className="font-mono text-sm font-semibold text-indigo-300 tabular-nums shrink-0">
              {syncProgress.processed.toLocaleString()} / {syncProgress.total.toLocaleString()} ({progressPct}%)
            </div>
          </div>

          <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400 font-mono tabular-nums">
            <span className="text-emerald-400">+{syncProgress.added} Added</span>
            <span className="text-indigo-300">{syncProgress.updated} Price/Info Updated</span>
            <span className="text-rose-400">-{syncProgress.removed} Discontinued Removed</span>
          </div>

          {/* Live Platform Section Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-2 border-t border-slate-800/70">
            {PLATFORMS.map((p) => (
              <div
                key={p.key}
                className="rounded-xl bg-slate-900/80 border border-slate-800/80 px-3 py-2"
              >
                <p className={`text-[11px] font-medium ${p.accentClass}`}>{p.shortLabel}</p>
                <p className="font-mono text-sm font-semibold text-white tabular-nums mt-0.5">
                  {(syncProgress.platformCounts[p.key] || 0).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Provider Credentials & Server Proxy Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveCredentials}
          className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-5"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              SMM Provider Credentials
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Connect SMMGen or any PerfectPanel v2 compatible provider API. Stored in an
              admin-only document inaccessible to regular users.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prov-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Provider Name
              </label>
              <input
                id="prov-name"
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="SMMGen"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="prov-url" className="block text-xs font-medium text-slate-300 mb-1.5">
                API Endpoint URL (HTTPS)
              </label>
              <input
                id="prov-url"
                type="url"
                required
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://my.smmgen.com/api/v2"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prov-key" className="block text-xs font-medium text-slate-300 mb-1.5">
              Provider API Key
            </label>
            <div className="relative">
              <input
                id="prov-key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  serverEnvStatus?.hasServerEnv
                    ? 'Using SMM_API_KEY from server environment (or override here)'
                    : 'Paste your SMMGen / PerfectPanel v2 API key'
                }
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-3.5 pr-11 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-1"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Automatic Provider Brand Name Filter */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-indigo-400" />
                <span className="text-xs font-semibold text-white">
                  Provider Panel Name Auto-Filter
                </span>
              </div>
              {services.length > 0 && (
                <button
                  type="button"
                  onClick={handleCleanCatalogBrands}
                  disabled={cleaningBrands}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/35 text-[11px] font-semibold text-indigo-300 cursor-pointer whitespace-nowrap"
                >
                  {cleaningBrands ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  Clean Now ({brandMatchedServices.length} matches)
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label htmlFor="brand-filter" className="block text-[11px] text-slate-400 mb-1">
                  Provider names to remove automatically (comma separated)
                </label>
                <input
                  id="brand-filter"
                  type="text"
                  value={brandFilterWords}
                  onChange={(e) => setBrandFilterWords(e.target.value)}
                  placeholder="SMMGen, smmgen.com, my.smmgen.com"
                  className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="brand-replace" className="block text-[11px] text-slate-400 mb-1">
                  Replace with (leave empty to remove)
                </label>
                <input
                  id="brand-replace"
                  type="text"
                  value={brandReplaceWith}
                  onChange={(e) => setBrandReplaceWith(e.target.value)}
                  placeholder="e.g. Klorix (optional)"
                  className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3 text-xs text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={removeDiscontinued}
              onChange={(e) => setRemoveDiscontinued(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              Automatically delete services from Klorix Panel if they are discontinued or removed
              by the provider API during sync.
            </span>
          </label>

          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-4">
            <p className="text-xs text-slate-500">
              Last provider balance:{' '}
              <span className="font-mono text-slate-200">
                {provider.lastBalance ? `${provider.lastBalance} ${provider.lastCurrency || 'USD'}` : 'Not checked'}
              </span>
            </p>
            <button
              type="submit"
              disabled={savingCreds}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {savingCreds ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save & Connect Provider
            </button>
          </div>
        </form>

        {/* Proxy & Auto-Sync Status Info */}
        <div className="lg:col-span-5 glass-surface rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Server className="w-4 h-4 text-indigo-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Connection & Auto-Sync
            </h2>
          </div>

          <dl className="divide-y divide-slate-800/70 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Provider Source</dt>
              <dd
                className={
                  serverEnvStatus?.hasServerEnv || serverEnvStatus?.hasRuntimeKey || Boolean(provider.apiKey)
                    ? 'text-emerald-400 font-medium'
                    : 'text-amber-400'
                }
              >
                {serverEnvStatus?.hasServerEnv
                  ? 'Server Env + Admin Panel'
                  : serverEnvStatus?.hasRuntimeKey || provider.apiKey
                    ? 'Connected via Admin Panel'
                    : 'Awaiting API Key'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Active Proxy Host</dt>
              <dd className="font-mono text-slate-200 truncate max-w-[180px]">
                {serverEnvStatus?.configuredHost || '—'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Auto-Sync Schedule</dt>
              <dd className="text-slate-200">
                {pricing.autoSyncEnabled
                  ? `Every ${pricing.autoSyncIntervalDays} ${pricing.autoSyncIntervalDays === 1 ? 'day' : 'days'}`
                  : 'Disabled (Manual only)'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Last Completed Sync</dt>
              <dd className="font-mono text-slate-300 tabular-nums">
                {pricing.lastSyncedAt ? formatTimestamp(pricing.lastSyncedAt) : 'Never'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Active Selling Margin</dt>
              <dd className="font-mono text-indigo-300 tabular-nums">
                +{pricing.profitMarginPercent}%
              </dd>
            </div>
          </dl>

          <p className="text-xs text-slate-400 leading-relaxed">
            When you deploy to Vercel, add <span className="font-mono text-slate-200">SMM_API_URL</span>{' '}
            and <span className="font-mono text-slate-200">SMM_API_KEY</span> under Project Settings
            → Environment Variables so customer orders dispatch instantaneously without exposing your
            API key to browsers.
          </p>
        </div>
      </div>

      {/* Sync History Log */}
      <section className="glass-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-semibold text-white">
            Sync History ({syncLogs.length})
          </h2>
          {services.length > 0 && (
            <button
              type="button"
              onClick={handleClearAllServices}
              disabled={clearingCatalog}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 transition-colors cursor-pointer"
            >
              {clearingCatalog ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              Clear Catalog ({services.length})
            </button>
          )}
        </div>

        {syncLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No sync runs recorded yet. Click “Fetch & Sync All Services” above to import your
            provider catalog.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Time</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Triggered By</th>
                  <th className="py-3 px-4 text-right">Added</th>
                  <th className="py-3 px-4 text-right">Updated</th>
                  <th className="py-3 px-4 text-right">Removed</th>
                  <th className="py-3 px-6 text-right">Total Catalog</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {syncLogs.slice(0, 10).map((log) => (
                  <tr key={log.logId} className="hover:bg-slate-800/30">
                    <td className="py-3 px-6 text-slate-400 tabular-nums whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 capitalize text-indigo-300 font-medium">
                      {log.triggerType}
                    </td>
                    <td className="py-3 px-4 text-slate-300 truncate max-w-[180px]">
                      {log.triggeredBy}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-400 tabular-nums">
                      +{log.addedCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-300 tabular-nums">
                      {log.updatedCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-rose-400 tabular-nums">
                      -{log.removedCount}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-white tabular-nums">
                      {log.totalCount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Full Searchable & Filterable Synced Services Inspector */}
      {services.length > 0 && (
        <section className="glass-surface rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Synced Services List ({filteredServices.length.toLocaleString()} of {services.length.toLocaleString()})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect all services, filter by provider panel name, or toggle visibility (+{pricing.profitMarginPercent}% margin)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={serviceSearch}
                  onChange={(e) => {
                    setServiceSearch(e.target.value);
                    setVisibleRows(50);
                  }}
                  placeholder="Search service, category, ID..."
                  className="w-full rounded-xl bg-slate-950/80 border border-slate-800 pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setOnlyBrandMatches((prev) => !prev);
                  setVisibleRows(50);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer whitespace-nowrap ${
                  onlyBrandMatches
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                Provider Name Matches ({brandMatchedServices.length})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800/80 text-slate-400 font-medium">
                  <th className="py-2.5 px-6">ID</th>
                  <th className="py-2.5 px-4">Platform / Name</th>
                  <th className="py-2.5 px-4 text-right">Provider / 1K</th>
                  <th className="py-2.5 px-4 text-right">Your Selling / 1K</th>
                  <th className="py-2.5 px-6 text-right">Visibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {filteredServices.slice(0, visibleRows).map((svc) => (
                  <tr key={svc.serviceId} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-6 font-mono text-slate-400 tabular-nums">
                      #{svc.providerServiceId}
                    </td>
                    <td className="py-2.5 px-4 max-w-lg">
                      <p className="text-slate-200 truncate">{svc.name}</p>
                      <p className="text-[11px] text-slate-500 capitalize truncate">
                        {svc.platform} · {svc.category}
                      </p>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-400 tabular-nums">
                      {formatUsd(svc.providerRate, 4)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-emerald-400 font-medium tabular-nums">
                      {formatUsd(
                        calculateSellingRate(svc.providerRate, pricing.profitMarginPercent),
                        4
                      )}
                    </td>
                    <td className="py-2.5 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleService(svc)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                          svc.enabled
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                        }`}
                      >
                        {svc.enabled ? 'Enabled' : 'Hidden'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredServices.length > visibleRows && (
            <div className="p-4 border-t border-slate-800/80 text-center">
              <button
                type="button"
                onClick={() => setVisibleRows((prev) => prev + 100)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Load more ({filteredServices.length - visibleRows} remaining)
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
