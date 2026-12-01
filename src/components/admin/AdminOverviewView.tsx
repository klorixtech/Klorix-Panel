import { useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { RefreshCw, CreditCard, Sliders, ArrowUpRight } from 'lucide-react';
import type {
  DepositRequest,
  OrderRecord,
  PricingSettings,
  SmmService,
  TabKey,
  UserProfile,
} from '../../types/smm';
import {
  formatBdt,
  formatTimestamp,
  formatUsd,
  formatUsdCompact,
  PLATFORMS,
} from '../../lib/platforms';

interface AdminOverviewViewProps {
  pricing: PricingSettings;
  services: SmmService[];
  allOrders: OrderRecord[];
  allDeposits: DepositRequest[];
  allUsers: UserProfile[];
  onNavigate: (tab: TabKey) => void;
}

export function AdminOverviewView({
  pricing,
  services,
  allOrders,
  allDeposits,
  allUsers,
  onNavigate,
}: AdminOverviewViewProps) {
  const totalRevenueUsd = useMemo(
    () => allOrders.reduce((sum, o) => sum + (Number(o.chargeUsd) || 0), 0),
    [allOrders]
  );

  const totalProfitUsd = useMemo(
    () => allOrders.reduce((sum, o) => sum + (Number(o.profitUsd) || 0), 0),
    [allOrders]
  );

  const pendingDeposits = useMemo(
    () => allDeposits.filter((d) => d.status === 'pending'),
    [allDeposits]
  );

  const pendingDepositUsd = useMemo(
    () => pendingDeposits.reduce((sum, d) => sum + (Number(d.amountUsd) || 0), 0),
    [pendingDeposits]
  );

  const totalUserBalancesUsd = useMemo(
    () => allUsers.reduce((sum, u) => sum + (Number(u.balanceUsd) || 0), 0),
    [allUsers]
  );

  // Build 7-day revenue & profit chart dataset
  const chartData = useMemo(() => {
    const days: { dateKey: string; label: string; revenue: number; profit: number; orders: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({
        dateKey: key,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        revenue: 0,
        profit: 0,
        orders: 0,
      });
    }

    const byKey = new Map(days.map((d) => [d.dateKey, d]));
    for (const ord of allOrders) {
      const key = new Date(ord.createdAt).toISOString().slice(0, 10);
      const bucket = byKey.get(key);
      if (bucket) {
        bucket.revenue = Number((bucket.revenue + (ord.chargeUsd || 0)).toFixed(4));
        bucket.profit = Number((bucket.profit + (ord.profitUsd || 0)).toFixed(4));
        bucket.orders += 1;
      }
    }
    return days;
  }, [allOrders]);

  const platformSummary = useMemo(() => {
    return PLATFORMS.map((p) => ({
      ...p,
      count: services.filter((s) => s.platform === p.key).length,
    })).filter((p) => p.count > 0);
  }, [services]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Margin: +{pricing.profitMarginPercent}% · Rate: {formatBdt(pricing.usdToBdtRate)}/$1 USD · Last sync:{' '}
            {pricing.lastSyncedAt ? formatTimestamp(pricing.lastSyncedAt) : 'Not synced yet'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Admin Overview
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('admin-pricing')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-indigo-400" />
            Pricing & Rate
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin-provider')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Provider API
          </button>
        </div>
      </div>

      {/* Pending deposits callout if any */}
      {pendingDeposits.length > 0 && (
        <div className="glass-surface rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-amber-500/30">
          <div className="flex items-center gap-3">
            <CreditCard className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-white">
                {pendingDeposits.length} pending bKash/Nagad{' '}
                {pendingDeposits.length === 1 ? 'deposit' : 'deposits'} awaiting review
              </p>
              <p className="text-xs text-slate-400">
                Total requested credit: {formatUsd(pendingDepositUsd, 2)} USD
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin-deposits')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            Review Deposits
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4-column Admin KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Total Sales Revenue (USD)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {formatUsdCompact(totalRevenueUsd)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {allOrders.length.toLocaleString()} orders placed
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Net Profit Earned (USD)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            {formatUsdCompact(totalProfitUsd)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Active markup: +{pricing.profitMarginPercent}% on provider rates
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Registered Users</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {allUsers.length.toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Combined wallet liability: {formatUsdCompact(totalUserBalancesUsd)}
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Synced Catalog Services</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-indigo-400 tabular-nums">
            {services.length.toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Auto-sync: {pricing.autoSyncEnabled ? `Every ${pricing.autoSyncIntervalDays}d` : 'Manual'}
          </p>
        </div>
      </div>

      {/* Analytics Chart + Platform Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 glass-surface rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                7-Day Revenue & Profit (USD)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Daily customer spend vs. your net profit margin
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="text-indigo-400 font-medium">Revenue</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400 font-medium">Net Profit</span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F1422',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue (USD)"
                  stroke="#6366F1"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#revGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  name="Profit (USD)"
                  stroke="#10B981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#profitGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 glass-surface rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Catalog by Platform
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Auto-classified sections from your SMM provider
            </p>

            {platformSummary.length === 0 ? (
              <p className="text-xs text-slate-500 mt-6">
                No services synced yet. Connect your SMMGen / PerfectPanel v2 API key to populate
                platform sections automatically.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {platformSummary.map((p) => {
                  const pct =
                    services.length > 0 ? Math.round((p.count / services.length) * 100) : 0;
                  return (
                    <div key={p.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className={`font-medium ${p.accentClass}`}>{p.label}</span>
                        <span className="font-mono text-slate-300 tabular-nums">
                          {p.count.toLocaleString()} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800/80 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-500"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('admin-provider')}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            Manage Provider Sync
          </button>
        </div>
      </div>
    </div>
  );
}
