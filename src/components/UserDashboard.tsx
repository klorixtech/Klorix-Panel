import { ArrowUpRight, PlusCircle, Wallet, Layers, Clock } from 'lucide-react';
import type {
  OrderRecord,
  PlatformKey,
  PricingSettings,
  SmmService,
  TabKey,
  UserProfile,
} from '../types/smm';
import {
  formatBdt,
  formatTimestamp,
  formatUsd,
  formatUsdCompact,
  getStatusStyle,
  PLATFORMS,
} from '../lib/platforms';

interface UserDashboardProps {
  profile: UserProfile;
  pricing: PricingSettings;
  services: SmmService[];
  orders: OrderRecord[];
  onNavigate: (tab: TabKey) => void;
  onSelectPlatformOrder: (platform: PlatformKey) => void;
}

export function UserDashboard({
  profile,
  pricing,
  services,
  orders,
  onNavigate,
  onSelectPlatformOrder,
}: UserDashboardProps) {
  const enabledServices = services.filter((s) => s.enabled);
  const activeOrdersCount = orders.filter((o) =>
    ['pending', 'in progress', 'processing', 'queued'].includes(o.status.toLowerCase())
  ).length;
  const completedOrdersCount = orders.filter(
    (o) => o.status.toLowerCase() === 'completed'
  ).length;

  const platformCounts = PLATFORMS.map((p) => ({
    ...p,
    count: enabledServices.filter((s) => s.platform === p.key).length,
  })).filter((p) => p.count > 0 || ['facebook', 'instagram', 'tiktok', 'youtube'].includes(p.key));

  const recentOrders = orders.slice(0, 6);

  return (
    <div className="space-y-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            USD Wallet · Live top-up rate $1.00 = {formatBdt(pricing.usdToBdtRate)}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Welcome back, {profile.displayName || 'Member'}
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('add-funds')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-sm font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Wallet className="w-4 h-4 text-indigo-400" />
            Add Funds
          </button>
          <button
            type="button"
            onClick={() => onNavigate('new-order')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            New Order
          </button>
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Available Balance (USD)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {formatUsdCompact(profile.balanceUsd)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Fund via bKash or Nagad at {formatBdt(pricing.usdToBdtRate)}/$1
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Total Spent (USD)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {formatUsdCompact(profile.totalSpentUsd)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Across {profile.totalOrders.toLocaleString()} lifetime orders
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Active Orders</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-indigo-400 tabular-nums">
            {activeOrdersCount.toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {completedOrdersCount.toLocaleString()} completed successfully
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-400">Available Services</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {enabledServices.length.toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Organized across {platformCounts.filter((p) => p.count > 0).length || 0} platforms
          </p>
        </div>
      </div>

      {/* Platform Quick-Launch Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Browse by Platform
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select a social platform section to start an order immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('services')}
            className="text-xs font-medium text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            Full Catalog
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {platformCounts.map((platform) => (
            <button
              key={platform.key}
              type="button"
              onClick={() => onSelectPlatformOrder(platform.key)}
              className="group glass-surface-subtle hover:border-indigo-500/40 rounded-xl p-4 text-left transition-all duration-150 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-sm font-semibold ${platform.accentClass}`}>
                  {platform.label}
                </span>
                <ArrowUpRight className="w-4 h-4 text-slate-600 group-hover:text-indigo-400 transition-colors" />
              </div>
              <p className="mt-2 text-xs text-slate-400 font-mono tabular-nums">
                {platform.count.toLocaleString()} {platform.count === 1 ? 'service' : 'services'}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Orders Table */}
      <section className="glass-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-indigo-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Recent Orders
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer"
          >
            View All Orders
          </button>
        </div>

        {recentOrders.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Layers className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No orders placed yet</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Top up your USD wallet via bKash or Nagad and launch your first campaign in seconds.
            </p>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('new-order')}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Place First Order
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Order ID</th>
                  <th className="py-3 px-4">Service</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Charge (USD)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {recentOrders.map((order) => {
                  const st = getStatusStyle(order.status);
                  return (
                    <tr
                      key={order.orderId}
                      className="hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3.5 px-6 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        #{order.providerOrderId || order.orderId.slice(-6)}
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="text-slate-200 truncate font-medium text-xs sm:text-sm">
                          {order.serviceName}
                        </p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{order.link}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-200 tabular-nums">
                        {order.quantity.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-white tabular-nums">
                        {formatUsd(order.chargeUsd, 4)}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${st.textClass}`}>
                        {st.label}
                      </td>
                      <td className="py-3.5 px-6 text-right text-xs text-slate-400 whitespace-nowrap tabular-nums">
                        {formatTimestamp(order.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
