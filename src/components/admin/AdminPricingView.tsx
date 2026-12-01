import React, { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Save, Loader2, Percent, DollarSign, Clock } from 'lucide-react';
import type { PricingSettings } from '../../types/smm';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  calculateSellingRate,
  formatBdt,
  formatUsd,
  usdToBdt,
} from '../../lib/platforms';

interface AdminPricingViewProps {
  pricing: PricingSettings;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AdminPricingView({ pricing, onToast }: AdminPricingViewProps) {
  const [usdToBdtRate, setUsdToBdtRate] = useState(String(pricing.usdToBdtRate));
  const [profitMarginPercent, setProfitMarginPercent] = useState(
    String(pricing.profitMarginPercent)
  );
  const [bkashNumber, setBkashNumber] = useState(pricing.bkashNumber);
  const [bkashType, setBkashType] = useState(pricing.bkashType);
  const [nagadNumber, setNagadNumber] = useState(pricing.nagadNumber);
  const [nagadType, setNagadType] = useState(pricing.nagadType);
  const [minDepositUsd, setMinDepositUsd] = useState(String(pricing.minDepositUsd));
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(pricing.autoSyncEnabled);
  const [autoSyncIntervalDays, setAutoSyncIntervalDays] = useState(
    String(pricing.autoSyncIntervalDays)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setUsdToBdtRate(String(pricing.usdToBdtRate));
    setProfitMarginPercent(String(pricing.profitMarginPercent));
    setBkashNumber(pricing.bkashNumber);
    setBkashType(pricing.bkashType);
    setNagadNumber(pricing.nagadNumber);
    setNagadType(pricing.nagadType);
    setMinDepositUsd(String(pricing.minDepositUsd));
    setAutoSyncEnabled(pricing.autoSyncEnabled);
    setAutoSyncIntervalDays(String(pricing.autoSyncIntervalDays));
  }, [pricing]);

  const parsedRate = Math.max(1, Number(usdToBdtRate) || 135);
  const parsedMargin = Math.max(0, Number(profitMarginPercent) || 0);
  const parsedMinDeposit = Math.max(0.1, Number(minDepositUsd) || 1);
  const parsedInterval = Math.max(1, Math.min(30, Math.floor(Number(autoSyncIntervalDays) || 3)));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Partial<PricingSettings> = {
        usdToBdtRate: parsedRate,
        profitMarginPercent: parsedMargin,
        bkashNumber: bkashNumber.trim().slice(0, 40) || '01700-000000',
        bkashType: bkashType.trim().slice(0, 60) || 'Send Money (Personal)',
        nagadNumber: nagadNumber.trim().slice(0, 40) || '01800-000000',
        nagadType: nagadType.trim().slice(0, 60) || 'Send Money (Personal)',
        minDepositUsd: parsedMinDeposit,
        autoSyncEnabled,
        autoSyncIntervalDays: parsedInterval,
        updatedAt: new Date().toISOString(),
      };

      try {
        await setDoc(doc(db, 'settings', 'pricing'), payload, { merge: true });
      } catch (dbErr) {
        handleFirestoreError(dbErr, OperationType.WRITE, 'settings/pricing');
      }

      onToast(
        'success',
        'Pricing & rates updated live',
        `Markup is now +${parsedMargin}% and exchange rate is $1 = ${formatBdt(parsedRate)}.`
      );
    } catch (err) {
      onToast(
        'error',
        'Save failed',
        err instanceof Error ? err.message : 'Unable to save settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-slate-400">
          Changes apply instantaneously across all services and the bKash/Nagad calculator
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          Pricing, Profit Margin & Payments
        </h1>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Profit Margin Card */}
          <div className="glass-surface rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <Percent className="w-4 h-4 text-emerald-400" />
              <h2 className="font-display text-base font-semibold text-white">
                Dynamic Profit Margin (%)
              </h2>
            </div>

            <div>
              <label
                htmlFor="profit-margin"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Global Markup Percentage
              </label>
              <div className="relative">
                <input
                  id="profit-margin"
                  type="number"
                  step="0.5"
                  min="0"
                  max="500"
                  required
                  value={profitMarginPercent}
                  onChange={(e) => setProfitMarginPercent(e.target.value)}
                  className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-3.5 pr-10 py-2.5 text-base font-mono font-semibold text-white tabular-nums focus:outline-none focus:border-indigo-500"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400">
                  %
                </span>
              </div>

              <div className="flex flex-wrap gap-2 mt-3">
                {[0, 5, 10, 15, 25, 50].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setProfitMarginPercent(String(pct))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                      parsedMargin === pct
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300'
                    }`}
                  >
                    +{pct}%
                  </button>
                ))}
              </div>
            </div>

            {/* Live Margin Simulation Table */}
            <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-4 space-y-2.5">
              <p className="text-xs font-medium text-slate-400">
                Live Selling Price Preview (per 1,000 units)
              </p>
              <div className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
                {[0.5, 1, 5, 10].map((base) => {
                  const sell = calculateSellingRate(base, parsedMargin);
                  const profit = sell - base;
                  return (
                    <div key={base} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-400">API {formatUsd(base, 2)}</span>
                      <span className="text-white font-semibold">Sell {formatUsd(sell, 4)}</span>
                      <span className="text-emerald-400">+{formatUsd(profit, 4)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Exchange Rate Card */}
          <div className="glass-surface rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <DollarSign className="w-4 h-4 text-indigo-400" />
              <h2 className="font-display text-base font-semibold text-white">
                USD to BDT Exchange Rate
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="usd-bdt-rate"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  BDT per $1.00 USD
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400">
                    ৳
                  </span>
                  <input
                    id="usd-bdt-rate"
                    type="number"
                    step="0.5"
                    min="1"
                    max="10000"
                    required
                    value={usdToBdtRate}
                    onChange={(e) => setUsdToBdtRate(e.target.value)}
                    className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-8 pr-3.5 py-2.5 text-base font-mono font-semibold text-white tabular-nums focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="min-deposit"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Min Deposit (USD)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400">
                    $
                  </span>
                  <input
                    id="min-deposit"
                    type="number"
                    step="0.5"
                    min="0.1"
                    required
                    value={minDepositUsd}
                    onChange={(e) => setMinDepositUsd(e.target.value)}
                    className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-8 pr-3.5 py-2.5 text-base font-mono font-semibold text-white tabular-nums focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[120, 125, 130, 135, 140].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setUsdToBdtRate(String(r))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                    parsedRate === r
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300'
                  }`}
                >
                  ৳{r}
                </button>
              ))}
            </div>

            <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-4 space-y-2.5">
              <p className="text-xs font-medium text-slate-400">
                Customer Top-Up Conversion Preview
              </p>
              <div className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
                {[1, 5, 10, 50].map((usd) => (
                  <div key={usd} className="py-2 flex items-center justify-between gap-2">
                    <span className="text-emerald-400">${usd}.00 USD Wallet Credit</span>
                    <span className="text-white font-semibold">
                      {formatBdt(usdToBdt(usd, parsedRate))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* bKash & Nagad Numbers + Auto-Sync Interval */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-surface rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              bKash & Nagad Payment Numbers
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bkash-num" className="block text-xs font-medium text-slate-300 mb-1.5">
                  bKash Number
                </label>
                <input
                  id="bkash-num"
                  type="text"
                  required
                  value={bkashNumber}
                  onChange={(e) => setBkashNumber(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="bkash-type" className="block text-xs font-medium text-slate-300 mb-1.5">
                  bKash Account Type
                </label>
                <input
                  id="bkash-type"
                  type="text"
                  value={bkashType}
                  onChange={(e) => setBkashType(e.target.value)}
                  placeholder="Send Money (Personal)"
                  className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="nagad-num" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nagad Number
                </label>
                <input
                  id="nagad-num"
                  type="text"
                  required
                  value={nagadNumber}
                  onChange={(e) => setNagadNumber(e.target.value)}
                  placeholder="018XXXXXXXX"
                  className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="nagad-type" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nagad Account Type
                </label>
                <input
                  id="nagad-type"
                  type="text"
                  value={nagadType}
                  onChange={(e) => setNagadType(e.target.value)}
                  placeholder="Send Money (Personal)"
                  className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          <div className="glass-surface rounded-2xl p-6 space-y-5 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-violet-400" />
                <h2 className="font-display text-base font-semibold text-white">
                  Automatic Price & Service Refresh
                </h2>
              </div>

              <label className="flex items-start gap-3 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncEnabled}
                  onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                  className="mt-0.5 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  Automatically refresh service prices from your SMM Provider API and delete
                  discontinued services whenever the schedule interval elapses.
                </span>
              </label>

              <div>
                <label
                  htmlFor="auto-sync-days"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Auto-Sync Interval (Days)
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 5, 7].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setAutoSyncIntervalDays(String(days))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                        parsedInterval === days
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300'
                      }`}
                    >
                      {days}d
                    </button>
                  ))}
                  <input
                    id="auto-sync-days"
                    type="number"
                    min="1"
                    max="30"
                    value={autoSyncIntervalDays}
                    onChange={(e) => setAutoSyncIntervalDays(e.target.value)}
                    className="w-20 rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-1.5 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800/80 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save All Settings
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
