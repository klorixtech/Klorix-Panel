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
import {
  RefreshCw,
  CreditCard,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  XCircle,
  Package,
  TrendingUp,
  DollarSign,
  Users,
  ShoppingCart,
  MessageCircle,
} from 'lucide-react';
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
  getStatusStyle,
  PLATFORMS,
} from '../../lib/platforms';
import { formatCustomerOrderId } from '../../lib/branding';
import { isCanceledStatus } from '../../lib/orderAutoSync';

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
  const orderStats = useMemo(() => {
    let completed = 0;
    let canceled = 0;
    let pendingOrActive = 0;
    let totalSalesUsd = 0;
    let totalProfitUsd = 0;
    let totalProviderCostUsd = 0;
    let todayOrders = 0;
    let todaySalesUsd = 0;
    let todayProfitUsd = 0;

    const todayKey = new Date().toISOString().slice(0, 10);

    for (const o of allOrders) {
      const st = (o.status || '').trim().toLowerCase();
      const isCanceled = isCanceledStatus(st);
      const isCompleted = st === 'completed';

      if (isCompleted) {
        completed += 1;
      } else if (isCanceled) {
        canceled += 1;
      } else {
        pendingOrActive += 1;
      }

      const createdKey = o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 10) : '';
      if (createdKey === todayKey) {
        todayOrders += 1;
      }

      // Count real sales & profit only from non-canceled, paid customer orders
      if (!isCanceled && !o.adminFreeOrder) {
        const charge = Number(o.chargeUsd) || 0;
        const profit = Number(o.profitUsd) || 0;
        const cost = Number(o.costUsd) || 0;
        totalSalesUsd += charge;
        totalProfitUsd += profit;
        totalProviderCostUsd += cost;

        if (createdKey === todayKey) {
          todaySalesUsd += charge;
          todayProfitUsd += profit;
        }
      }
    }

    const total = allOrders.length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      completed,
      pendingOrActive,
      canceled,
      completionRate,
      totalSalesUsd,
      totalProfitUsd,
      totalProviderCostUsd,
      todayOrders,
      todaySalesUsd,
      todayProfitUsd,
    };
  }, [allOrders]);

  const pendingDeposits = useMemo(
    () => allDeposits.filter((d) => d.status === 'pending'),
    [allDeposits]
  );

  const pendingDepositUsd = useMemo(
    () => pendingDeposits.reduce((sum, d) => sum + (Number(d.amountUsd) || 0), 0),
    [pendingDeposits]
  );

  const totalUserBalancesUsd = useMemo(
    () =>
      allUsers
        .filter((u) => u.role !== 'admin')
        .reduce((sum, u) => sum + (Number(u.balanceUsd) || 0), 0),
    [allUsers]
  );

  const customerCount = useMemo(
    () => allUsers.filter((u) => u.role !== 'admin').length,
    [allUsers]
  );

  // Build 7-day sales & profit chart dataset (excluding canceled & admin free orders)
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
        bucket.orders += 1;
        if (!isCanceledStatus(ord.status) && !ord.adminFreeOrder) {
          bucket.revenue = Number((bucket.revenue + (ord.chargeUsd || 0)).toFixed(4));
          bucket.profit = Number((bucket.profit + (ord.profitUsd || 0)).toFixed(4));
        }
      }
    }
    return days;
  }, [allOrders]);

  const platformSummary = useMemo(() => {
    return PLATFORMS.map((p) => ({
      ...p,
      count: services.filter((s) => s.platform === p.key).length,
    }))
      .filter((p) => p.count > 0)
      .slice(0, 8);
  }, [services]);

  const recentOrders = useMemo(() => allOrders.slice(0, 6), [allOrders]);
  const bdtRate = Number(pricing.usdToBdtRate) || 120;

  return (
    <div className="space-y-6">
      {/* Header + Quick Admin Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Margin: +{pricing.profitMarginPercent}% · Rate: {formatBdt(bdtRate)}/$1 USD · Last sync:{' '}
            {pricing.lastSyncedAt ? formatTimestamp(pricing.lastSyncedAt) : 'Not synced yet'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Admin Dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('new-order')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-xs font-semibold text-emerald-300 transition-colors cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Place Free Order
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin-branding')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5 text-sky-400" />
            WhatsApp / Telegram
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
                {pendingDeposits.length === 1 ? 'deposit' : 'deposits'} awaiting approval
              </p>
              <p className="text-xs text-slate-400">
                Total requested credit: {formatUsd(pendingDepositUsd, 2)} USD (
                {formatBdt(pendingDepositUsd * bdtRate)})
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

      {/* Row 1: Financial & Business KPIs (Sales, Net Profit, Users, Services) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-surface rounded-2xl p-5 border-indigo-500/20">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Total Service Sales</p>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center">
              <DollarSign className="w-4 h-4 text-indigo-400" />
            </div>
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold text-white tabular-nums">
            {formatUsdCompact(orderStats.totalSalesUsd)}
          </p>
          <p className="mt-1 text-xs font-mono text-indigo-300 tabular-nums">
            ≈ {formatBdt(orderStats.totalSalesUsd * bdtRate)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Today: {formatUsdCompact(orderStats.todaySalesUsd)} · API Cost:{' '}
            {formatUsdCompact(orderStats.totalProviderCostUsd)}
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5 border-emerald-500/20">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Net Profit Earned</p>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            </div>
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {formatUsdCompact(orderStats.totalProfitUsd)}
          </p>
          <p className="mt-1 text-xs font-mono text-emerald-300/90 tabular-nums">
            ≈ {formatBdt(orderStats.totalProfitUsd * bdtRate)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Today: +{formatUsdCompact(orderStats.todayProfitUsd)} · Margin +{pricing.profitMarginPercent}%
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Registered Customers</p>
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/25 flex items-center justify-center">
              <Users className="w-4 h-4 text-sky-400" />
            </div>
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold text-white tabular-nums">
            {customerCount.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Total accounts: {allUsers.length.toLocaleString()}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Client wallet balance: {formatUsdCompact(totalUserBalancesUsd)}
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Active Services Catalog</p>
            <div className="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-500/25 flex items-center justify-center">
              <Package className="w-4 h-4 text-violet-400" />
            </div>
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold text-violet-300 tabular-nums">
            {services.length.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {platformSummary.length} active platforms
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Auto-sync: {pricing.autoSyncEnabled ? `Every ${pricing.autoSyncIntervalDays}d` : 'Manual'}
          </p>
        </div>
      </div>

      {/* Row 2: Dedicated Order Status Breakdown Cards (Total, Completed, Pending/Active, Canceled) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('admin-orders')}
          className="glass-surface hover:border-indigo-500/40 rounded-2xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Total Orders</span>
            <Package className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {orderStats.total.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {orderStats.todayOrders} placed today
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('admin-orders')}
          className="glass-surface hover:border-emerald-500/40 rounded-2xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Completed Orders</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {orderStats.completed.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {orderStats.completionRate}% completion rate
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('admin-orders')}
          className="glass-surface hover:border-amber-500/40 rounded-2xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Pending / Active</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {orderStats.pendingOrActive.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            In queue, processing, or partial
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('admin-orders')}
          className="glass-surface hover:border-rose-500/40 rounded-2xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Canceled Orders</span>
            <XCircle className="w-4 h-4 text-rose-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-rose-400 tabular-nums">
            {orderStats.canceled.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Excluded from net sales &amp; profit
          </p>
        </button>
      </div>

      {/* Analytics Chart + Platform Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 glass-surface rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                7-Day Sales Revenue &amp; Net Profit (USD)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Daily completed &amp; active customer sales vs. your net profit
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="text-indigo-400 font-medium">Sales</span>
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
                  name="Sales (USD)"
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
                No services synced yet. Connect your SMM provider API key to populate platform
                sections automatically.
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

      {/* Recent Orders Quick Snapshot */}
      <div className="glass-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Recent Orders</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Latest customer &amp; admin orders across your panel
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin-orders')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-400 hover:text-indigo-300 cursor-pointer whitespace-nowrap"
          >
            Manage All Orders
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No orders placed yet. Orders will appear here in real time.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800/70 text-slate-400 font-medium">
                  <th className="py-3 px-6">Order ID</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Service</th>
                  <th className="py-3 px-4 text-right">Sale / Profit</th>
                  <th className="py-3 px-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentOrders.map((ord) => {
                  const st = getStatusStyle(ord.status);
                  return (
                    <tr key={ord.orderId} className="hover:bg-slate-800/25">
                      <td className="py-3 px-6 font-mono text-white font-semibold whitespace-nowrap">
                        #{formatCustomerOrderId(ord)}
                        {ord.adminFreeOrder && (
                          <span className="ml-1.5 text-[10px] font-sans font-medium text-emerald-400">
                            (Admin Free)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-[160px] truncate">
                        {ord.userEmail}
                      </td>
                      <td className="py-3 px-4 text-slate-200 max-w-xs truncate">
                        {ord.serviceName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {ord.adminFreeOrder ? (
                          <span className="text-emerald-400">Free</span>
                        ) : (
                          <>
                            <span className="text-white">{formatUsd(ord.chargeUsd, 4)}</span>
                            <span className="text-emerald-400 ml-1.5">
                              (+{formatUsd(ord.profitUsd, 4)})
                            </span>
                          </>
                        )}
                      </td>
                      <td className={`py-3 px-6 text-right font-semibold whitespace-nowrap ${st.textClass}`}>
                        {st.label}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
