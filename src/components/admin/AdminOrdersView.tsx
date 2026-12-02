import { useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import {
  RefreshCw,
  Send,
  RotateCcw,
  Search,
  PackageCheck,
  Loader2,
  Clock,
  Lock,
  Play,
  Pause,
} from 'lucide-react';
import type { OrderRecord, ProviderSettings } from '../../types/smm';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { smmApiClient } from '../../lib/apiClient';
import { formatTimestamp, formatUsd, getStatusStyle } from '../../lib/platforms';
import { formatCustomerOrderId } from '../../lib/branding';
import {
  cancelAndRefundOrderAtomic,
  isCanceledStatus,
  runOrderAutoSyncCycle,
} from '../../lib/orderAutoSync';

interface AdminOrdersViewProps {
  orders: OrderRecord[];
  provider: ProviderSettings;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

const STATUS_TABS = ['all', 'Pending', 'Processing', 'In progress', 'Completed', 'Partial', 'Canceled'];
const EDITABLE_STATUSES = ['Pending', 'Processing', 'In progress', 'Completed', 'Partial', 'Canceled'];

function normalizeSelectStatus(raw: string): string {
  const lower = (raw || '').trim().toLowerCase();
  const matched = EDITABLE_STATUSES.find((s) => s.toLowerCase() === lower);
  if (matched) return matched;
  if (lower === 'cancelled' || lower === 'refunded' || lower === 'failed') return 'Canceled';
  return 'Pending';
}

export function AdminOrdersView({ orders, provider, onToast }: AdminOrdersViewProps) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const awaitingDispatchCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          !o.providerOrderId &&
          o.autoRetryDisabled !== true &&
          !isCanceledStatus(o.status) &&
          o.status.toLowerCase() !== 'completed'
      ).length,
    [orders]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'all' && o.status.toLowerCase() !== filter.toLowerCase()) return false;
      if (!q) return true;
      const customerId = formatCustomerOrderId(o).toLowerCase();
      return (
        o.userEmail.toLowerCase().includes(q) ||
        o.serviceName.toLowerCase().includes(q) ||
        o.link.toLowerCase().includes(q) ||
        customerId.includes(q) ||
        `#${customerId}`.includes(q) ||
        o.providerOrderId.toLowerCase().includes(q) ||
        o.orderId.toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const handleDispatch = async (order: OrderRecord) => {
    setBusyId(order.orderId);
    const labelId = formatCustomerOrderId(order);
    try {
      const res = await smmApiClient.placeOrder({
        service: order.providerServiceId,
        link: order.link,
        quantity: order.quantity,
        apiUrl: provider.apiUrl || undefined,
        apiKey: provider.apiKey || undefined,
      });

      const providerOrderId = String(res.order ?? '');
      if (!providerOrderId) {
        throw new Error('Provider did not return an order ID.');
      }

      await updateDoc(doc(db, 'orders', order.orderId), {
        providerOrderId,
        status: 'Pending',
        needsDispatch: false,
        autoRetryDisabled: false,
        manualStatusOverride: false,
        providerError: '',
        updatedAt: Date.now(),
      });

      onToast(
        'success',
        `Order #${labelId} dispatched`,
        `Submitted to provider API (API #${providerOrderId}).`
      );
    } catch (err) {
      onToast(
        'error',
        'Dispatch failed',
        err instanceof Error ? err.message : 'Unable to send order to provider.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncStatus = async (order: OrderRecord) => {
    if (!order.providerOrderId) return;
    setBusyId(order.orderId);
    const labelId = formatCustomerOrderId(order);
    try {
      const res = await smmApiClient.checkOrderStatus(
        order.providerOrderId,
        provider.apiUrl || undefined,
        provider.apiKey || undefined
      );
      const nextStatus = res.status || order.status;
      if (isCanceledStatus(nextStatus) && !isCanceledStatus(order.status)) {
        await cancelAndRefundOrderAtomic(order.orderId, order.userId, 'Canceled by provider');
        onToast(
          'warning',
          `Order #${labelId} canceled by provider`,
          `Automatically refunded ${formatUsd(order.chargeUsd, 4)} USD to ${order.userEmail}.`
        );
      } else {
        await updateDoc(doc(db, 'orders', order.orderId), {
          status: nextStatus,
          manualStatusOverride: false,
          startCount: res.start_count !== undefined ? String(res.start_count) : order.startCount,
          remains: res.remains !== undefined ? String(res.remains) : order.remains,
          updatedAt: Date.now(),
        });
        onToast('success', `Order #${labelId} synced`, `Live API status: ${nextStatus}`);
      }
    } catch (err) {
      onToast(
        'error',
        'Sync failed',
        err instanceof Error ? err.message : 'Could not fetch order status.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleManualStatusChange = async (order: OrderRecord, nextStatus: string) => {
    const currentNormalized = normalizeSelectStatus(order.status);
    if (nextStatus === currentNormalized) return;

    const labelId = formatCustomerOrderId(order);
    setBusyId(order.orderId);
    try {
      if (nextStatus === 'Canceled') {
        await cancelAndRefundOrderAtomic(order.orderId, order.userId, 'Canceled by admin');
        onToast(
          'success',
          `Order #${labelId} canceled & locked`,
          order.refunded
            ? 'Status set to Canceled. Auto-retry permanently disabled.'
            : `Refunded ${formatUsd(order.chargeUsd, 4)} USD to ${order.userEmail}. Auto-retry permanently disabled.`
        );
        return;
      }

      const isLocalQueued = !order.providerOrderId;
      if (nextStatus === 'Pending') {
        await updateDoc(doc(db, 'orders', order.orderId), {
          status: 'Pending',
          manualStatusOverride: false,
          updatedAt: Date.now(),
        });
        onToast(
          'info',
          `Order #${labelId} set to Pending`,
          isLocalQueued && order.autoRetryDisabled
            ? 'Auto-retry is currently paused. Click Resume Auto if you want it sent to API.'
            : 'Status updated to Pending.'
        );
      } else {
        await updateDoc(doc(db, 'orders', order.orderId), {
          status: nextStatus,
          manualStatusOverride: true,
          needsDispatch: false,
          autoRetryDisabled: isLocalQueued ? true : Boolean(order.autoRetryDisabled),
          updatedAt: Date.now(),
        });
        onToast(
          'success',
          `Order #${labelId} set to ${nextStatus}`,
          isLocalQueued
            ? 'Manual status locked. Auto-retry disabled so it will not auto-send to API.'
            : 'Manual status applied and protected from background overwrite.'
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `orders/${order.orderId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAutoRetry = async (order: OrderRecord) => {
    if (order.providerOrderId || isCanceledStatus(order.status)) return;
    const labelId = formatCustomerOrderId(order);
    const willDisable = order.autoRetryDisabled !== true;

    setBusyId(order.orderId);
    try {
      await updateDoc(doc(db, 'orders', order.orderId), {
        autoRetryDisabled: willDisable,
        needsDispatch: !willDisable,
        status: willDisable ? order.status : 'Pending',
        manualStatusOverride: willDisable ? Boolean(order.manualStatusOverride) : false,
        updatedAt: Date.now(),
      });
      onToast(
        willDisable ? 'warning' : 'success',
        willDisable ? `Auto-retry paused for #${labelId}` : `Auto-retry resumed for #${labelId}`,
        willDisable
          ? 'This queued order will NOT auto-send to the API even after funds are added.'
          : 'This order will automatically submit to the API once provider balance is available.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `orders/${order.orderId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryAndSyncAll = async () => {
    if (syncingAll) return;
    setSyncingAll(true);
    try {
      const res = await runOrderAutoSyncCycle({
        orders,
        isAdmin: true,
        provider,
        maxBatch: 30,
      });
      onToast(
        'success',
        'Orders retried & synced',
        `Dispatched: ${res.dispatched} · Status updated: ${res.statusUpdated} · Still awaiting funds: ${res.stillPending}${
          res.canceledRefunded > 0 ? ` · Auto-refunded: ${res.canceledRefunded}` : ''
        }`
      );
    } catch (err) {
      onToast(
        'error',
        'Auto-sync error',
        err instanceof Error ? err.message : 'Could not complete order sync cycle.'
      );
    } finally {
      setSyncingAll(false);
    }
  };

  const handleCancelAndRefund = async (order: OrderRecord) => {
    if (isCanceledStatus(order.status)) return;
    const labelId = formatCustomerOrderId(order);
    setBusyId(order.orderId);
    try {
      await cancelAndRefundOrderAtomic(order.orderId, order.userId, 'Canceled by admin');
      onToast(
        'success',
        `Order #${labelId} canceled & refunded`,
        `Refunded ${formatUsd(order.chargeUsd, 4)} USD to ${order.userEmail}. Permanently locked from auto-retry.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `orders/${order.orderId}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            {orders.length.toLocaleString()} total orders · Full manual status control &amp; permanent auto-retry lock
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Manage All Orders
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRetryAndSyncAll}
            disabled={syncingAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            {syncingAll
              ? 'Retrying & Syncing...'
              : awaitingDispatchCount > 0
                ? `Retry ${awaitingDispatchCount} Queued & Sync`
                : 'Sync Live Statuses'}
          </button>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, link, order ID, or API ID..."
              className="w-full rounded-xl bg-slate-900/90 border border-slate-800 pl-10 pr-4 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800/90 w-fit">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              filter === tab
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {tab === 'all' ? 'All' : tab}
          </button>
        ))}
      </div>

      <div className="glass-surface rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <PackageCheck className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No orders found</p>
            <p className="text-xs text-slate-500">Customer orders will appear here in real time.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Order &amp; User</th>
                  <th className="py-3 px-4">Service &amp; Target</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Charge / Profit</th>
                  <th className="py-3 px-4">Status Control</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filtered.map((ord) => {
                  const st = getStatusStyle(ord.status);
                  const isBusy = busyId === ord.orderId;
                  const labelId = formatCustomerOrderId(ord);
                  const isCanceled = isCanceledStatus(ord.status);
                  const isCompleted = ord.status.toLowerCase() === 'completed';
                  const isQueuedLocally = !ord.providerOrderId;
                  const isAutoPaused = ord.autoRetryDisabled === true;
                  const currentStatusValue = normalizeSelectStatus(ord.status);

                  return (
                    <tr key={ord.orderId} className="hover:bg-slate-800/30">
                      <td className="py-3.5 px-6 whitespace-nowrap">
                        <p className="font-mono text-white font-semibold">#{labelId}</p>
                        <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                          {ord.providerOrderId ? `API #${ord.providerOrderId}` : 'Local Queue'}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate max-w-[170px] mt-0.5">
                          {ord.userEmail}
                        </p>
                        <p className="text-[10px] text-slate-500 tabular-nums">
                          {formatTimestamp(ord.createdAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="text-slate-100 font-medium truncate">{ord.serviceName}</p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{ord.link}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-200 tabular-nums">
                        {ord.quantity.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {ord.adminFreeOrder ? (
                          <>
                            <div className="text-emerald-400 font-semibold">Admin Free</div>
                            <div className="text-[11px] text-slate-500">
                              API {formatUsd(ord.costUsd, 4)}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="text-white font-medium">{formatUsd(ord.chargeUsd, 4)}</div>
                            <div className="text-[11px] text-emerald-400">
                              +{formatUsd(ord.profitUsd, 4)} profit
                            </div>
                          </>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          aria-label={`Change status for order #${labelId}`}
                          disabled={isBusy}
                          value={currentStatusValue}
                          onChange={(e) => handleManualStatusChange(ord, e.target.value)}
                          className={`rounded-lg bg-slate-950/90 border border-slate-700/90 px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-indigo-500 cursor-pointer disabled:opacity-60 ${st.textClass}`}
                        >
                          {EDITABLE_STATUSES.map((opt) => (
                            <option
                              key={opt}
                              value={opt}
                              className="bg-slate-950 text-slate-100 font-medium"
                            >
                              {opt}
                            </option>
                          ))}
                        </select>

                        <div className="text-[11px] text-slate-500 font-mono mt-1">
                          Rem: {ord.remains || '0'}
                        </div>

                        {isQueuedLocally && !isCanceled && !isCompleted && (
                          isAutoPaused ? (
                            <div
                              title="Auto-retry is locked. This order will never auto-send to the API."
                              className="inline-flex items-center gap-1 text-[10px] text-rose-400 mt-0.5"
                            >
                              <Lock className="w-3 h-3 shrink-0" />
                              Auto-retry locked
                            </div>
                          ) : (
                            <div
                              title={ord.providerError || 'Waiting for provider balance - auto-retrying'}
                              className="inline-flex items-center gap-1 text-[10px] text-amber-400 mt-0.5 max-w-[160px] truncate"
                            >
                              <Clock className="w-3 h-3 shrink-0" />
                              Auto-retry{ord.retryCount ? ` #${ord.retryCount}` : ''}
                            </div>
                          )
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isQueuedLocally && !isCanceled && !isCompleted && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleAutoRetry(ord)}
                                title={
                                  isAutoPaused
                                    ? 'Resume automatic dispatch when API has funds'
                                    : 'Pause automatic dispatch so it stays local'
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                                  isAutoPaused
                                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-300'
                                    : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/30 text-amber-300'
                                }`}
                              >
                                {isAutoPaused ? (
                                  <>
                                    <Play className="w-3 h-3" />
                                    Resume Auto
                                  </>
                                ) : (
                                  <>
                                    <Pause className="w-3 h-3" />
                                    Pause Auto
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDispatch(ord)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition-colors cursor-pointer"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Send className="w-3.5 h-3.5" />
                                )}
                                Dispatch
                              </button>
                            </>
                          )}
                          {ord.providerOrderId && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSyncStatus(ord)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin text-indigo-400' : ''}`}
                              />
                              Sync
                            </button>
                          )}
                          {ord.refunded === true ? (
                            <span className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-medium text-emerald-400">
                              Refunded
                            </span>
                          ) : (
                            !isCompleted && !isCanceled && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCancelAndRefund(ord)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Cancel &amp; Refund
                              </button>
                            )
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
