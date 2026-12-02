import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { RefreshCw, Search, RotateCcw, ClipboardList, ExternalLink } from 'lucide-react';
import type { OrderRecord } from '../types/smm';
import { db } from '../lib/firebase';
import { smmApiClient } from '../lib/apiClient';
import { formatTimestamp, formatUsd, getStatusStyle, PLATFORM_MAP } from '../lib/platforms';
import { formatCustomerOrderId } from '../lib/branding';
import {
  isFinalOrderStatus,
  retryWaitingOrderDispatch,
  runOrderAutoSyncCycle,
} from '../lib/orderAutoSync';

interface OrdersViewProps {
  orders: OrderRecord[];
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

const STATUS_FILTERS = ['all', 'Pending', 'In progress', 'Processing', 'Completed', 'Partial', 'Canceled'];

export function OrdersView({ orders, onToast }: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [refillingId, setRefillingId] = useState<string | null>(null);

  const initialMountSyncRef = useRef(false);

  // Immediately mirror live provider statuses & retry waiting orders when customer opens My Orders
  useEffect(() => {
    if (initialMountSyncRef.current || orders.length === 0) return;
    const hasActive = orders.some((o) => !isFinalOrderStatus(o.status));
    if (!hasActive) return;

    initialMountSyncRef.current = true;
    void runOrderAutoSyncCycle({
      orders,
      isAdmin: false,
      maxBatch: 20,
    }).catch(() => {});
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      const customerId = formatCustomerOrderId(order).toLowerCase();
      return (
        order.serviceName.toLowerCase().includes(q) ||
        order.link.toLowerCase().includes(q) ||
        customerId.includes(q) ||
        `#${customerId}`.includes(q) ||
        order.orderId.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const handleSyncAll = async () => {
    if (syncingAll) return;
    const activeCount = orders.filter((o) => !isFinalOrderStatus(o.status)).length;
    if (activeCount === 0) {
      onToast('info', 'All orders are up to date', 'No pending or in-progress orders to refresh.');
      return;
    }

    setSyncingAll(true);
    try {
      const res = await runOrderAutoSyncCycle({
        orders,
        isAdmin: false,
        maxBatch: 25,
      });

      if (res.dispatched > 0 || res.statusUpdated > 0) {
        onToast(
          'success',
          'Orders synced with live server',
          `${res.statusUpdated} status update${res.statusUpdated === 1 ? '' : 's'}${
            res.dispatched > 0 ? ` · ${res.dispatched} pending order${res.dispatched === 1 ? '' : 's'} started` : ''
          }.`
        );
      } else {
        onToast(
          'info',
          'Orders checked',
          res.stillPending > 0
            ? `${res.stillPending} order${res.stillPending === 1 ? ' is' : 's are'} still Pending in the queue.`
            : 'All active orders are currently up to date.'
        );
      }
    } catch (err) {
      onToast(
        'error',
        'Could not sync orders',
        err instanceof Error ? err.message : 'Unable to check live order statuses right now.'
      );
    } finally {
      setSyncingAll(false);
    }
  };

  const handleRefreshStatus = async (order: OrderRecord) => {
    setRefreshingId(order.orderId);
    const labelId = formatCustomerOrderId(order);
    try {
      // Order is still queued locally -> quietly retry ONLY if not paused/locked by Admin
      if (!order.providerOrderId) {
        if (isFinalOrderStatus(order.status) || order.autoRetryDisabled === true) {
          onToast('info', `Order #${labelId} is ${order.status}`);
          return;
        }
        const retry = await retryWaitingOrderDispatch(order);
        if (retry.dispatched) {
          onToast(
            'success',
            `Order #${labelId} confirmed`,
            'Your order has been accepted and is now processing.'
          );
        } else {
          // Never show internal provider balance error to customer—keep cleanly Pending!
          onToast(
            'info',
            `Order #${labelId} is Pending`,
            'Your order is in the processing queue and will start automatically.'
          );
        }
        return;
      }

      // Respect manual Admin status override so customer Sync does not revert Admin decisions
      if (order.manualStatusOverride === true || isFinalOrderStatus(order.status)) {
        onToast('info', `Order #${labelId} is ${order.status}`);
        return;
      }

      // Order already dispatched -> fetch live status from provider API
      const res = await smmApiClient.checkOrderStatus(order.providerOrderId);
      const nextStatus = (res.status || order.status).trim();
      const nextStart =
        res.start_count !== undefined && res.start_count !== null
          ? String(res.start_count)
          : order.startCount;
      const nextRemains =
        res.remains !== undefined && res.remains !== null ? String(res.remains) : order.remains;

      await updateDoc(doc(db, 'orders', order.orderId), {
        status: nextStatus,
        startCount: nextStart,
        remains: nextRemains,
        updatedAt: Date.now(),
      });

      onToast(
        'success',
        `Order #${labelId} updated`,
        `Current status: ${nextStatus} · Remains: ${nextRemains}`
      );
    } catch (err) {
      const errCode = (err as { code?: string })?.code;
      if (errCode === 'PROVIDER_RULES_NEED_UPDATE') {
        onToast(
          'warning',
          'Live sync setup required',
          'Please publish the latest firebase/firestore.rules in Firebase Console to enable live status sync.'
        );
      } else {
        onToast(
          'error',
          'Status refresh failed',
          err instanceof Error ? err.message : 'Unable to reach provider API.'
        );
      }
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRefill = async (order: OrderRecord) => {
    if (!order.providerOrderId) return;
    const labelId = formatCustomerOrderId(order);
    setRefillingId(order.orderId);
    try {
      await smmApiClient.requestRefill(order.providerOrderId);
      onToast('success', 'Refill requested', `Sent refill request for order #${labelId}.`);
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
            {orders.length.toLocaleString()} total orders · Real-time provider sync every 30s
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            My Orders
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncingAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            {syncingAll ? 'Syncing...' : 'Sync All'}
          </button>

          <div className="relative flex-1 sm:w-72">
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
                        <div className="font-semibold text-white">#{formatCustomerOrderId(order)}</div>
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
