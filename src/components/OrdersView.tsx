import { useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { RefreshCw, Search, RotateCcw, ClipboardList, ExternalLink } from 'lucide-react';
import type { OrderRecord } from '../types/smm';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { smmApiClient } from '../lib/apiClient';
import { formatTimestamp, formatUsd, getStatusStyle, PLATFORM_MAP } from '../lib/platforms';

interface OrdersViewProps {
  orders: OrderRecord[];
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

const STATUS_FILTERS = ['all', 'Pending', 'In progress', 'Processing', 'Completed', 'Partial', 'Canceled'];

export function OrdersView({ orders, onToast }: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [refillingId, setRefillingId] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        order.serviceName.toLowerCase().includes(q) ||
        order.link.toLowerCase().includes(q) ||
        order.providerOrderId.toLowerCase().includes(q) ||
        order.orderId.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const handleRefreshStatus = async (order: OrderRecord) => {
    if (!order.providerOrderId) {
      onToast(
        'info',
        'Awaiting provider dispatch',
        'This order is queued and does not have a provider order ID yet.'
      );
      return;
    }

    setRefreshingId(order.orderId);
    try {
      const res = await smmApiClient.checkOrderStatus(order.providerOrderId);
      const nextStatus = res.status || order.status;
      const nextStart = res.start_count !== undefined ? String(res.start_count) : order.startCount;
      const nextRemains = res.remains !== undefined ? String(res.remains) : order.remains;

      try {
        await updateDoc(doc(db, 'orders', order.orderId), {
          status: nextStatus,
          startCount: nextStart,
          remains: nextRemains,
          updatedAt: Date.now(),
        });
      } catch (dbErr) {
        handleFirestoreError(dbErr, OperationType.UPDATE, `orders/${order.orderId}`);
      }

      onToast(
        'success',
        `Order #${order.providerOrderId} updated`,
        `Current status: ${nextStatus} · Remains: ${nextRemains}`
      );
    } catch (err) {
      onToast(
        'error',
        'Status refresh failed',
        err instanceof Error ? err.message : 'Unable to reach provider API.'
      );
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRefill = async (order: OrderRecord) => {
    if (!order.providerOrderId) return;
    setRefillingId(order.orderId);
    try {
      await smmApiClient.requestRefill(order.providerOrderId);
      onToast('success', 'Refill requested', `Sent refill request for order #${order.providerOrderId}.`);
    } catch (err) {
      onToast(
        'error',
        'Refill unavailable',
        err instanceof Error ? err.message : 'Provider declined the refill request.'
      );
    } finally {
      setRefillingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            {orders.length.toLocaleString()} total orders · Real-time provider sync
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            My Orders
          </h1>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID, link, or service..."
            className="w-full rounded-xl bg-slate-900/90 border border-slate-800 pl-10 pr-4 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800/90">
        {STATUS_FILTERS.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === st
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {st === 'all' ? 'All Orders' : st}
          </button>
        ))}
      </div>

      <div className="glass-surface rounded-2xl overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <ClipboardList className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No orders found</p>
            <p className="text-xs text-slate-500">
              {orders.length === 0
                ? 'Orders you submit will appear here with live start count and remaining quantity.'
                : 'No orders match the current status or search filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Order ID</th>
                  <th className="py-3 px-4">Service & Link</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Start / Remains</th>
                  <th className="py-3 px-4 text-right">Charge (USD)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                {filteredOrders.map((order) => {
                  const st = getStatusStyle(order.status);
                  const platformLabel = PLATFORM_MAP[order.platform]?.shortLabel || 'SMM';
                  const safeHref = /^https?:\/\//i.test(order.link) ? order.link : undefined;
                  return (
                    <tr
                      key={order.orderId}
                      className="hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3.5 px-6 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        <div>#{order.providerOrderId || order.orderId.slice(-6)}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {formatTimestamp(order.createdAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="text-slate-100 font-medium truncate">
                          {platformLabel} · {order.serviceName}
                        </p>
                        <div className="flex items-center gap-1 text-xs text-slate-500 mt-0.5 truncate">
                          <span className="truncate">{order.link}</span>
                          {safeHref && (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-indigo-400 hover:text-indigo-300 shrink-0"
                              aria-label="Open target link"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-200 tabular-nums">
                        {order.quantity.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {order.startCount || '0'} / {order.remains || '0'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-white font-medium tabular-nums whitespace-nowrap">
                        {formatUsd(order.chargeUsd, 4)}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${st.textClass}`}>
                        {st.label}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRefreshStatus(order)}
                            disabled={refreshingId === order.orderId}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                            title="Refresh live status from provider"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                refreshingId === order.orderId ? 'animate-spin text-indigo-400' : ''
                              }`}
                            />
                            Sync
                          </button>
                          {order.providerOrderId && order.status.toLowerCase() === 'completed' && (
                            <button
                              type="button"
                              onClick={() => handleRefill(order)}
                              disabled={refillingId === order.orderId}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                              title="Request refill"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Refill
                            </button>
                          )}
                        </div>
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
