import { useMemo, useState } from 'react';
import { doc, runTransaction, updateDoc } from 'firebase/firestore';
import { RefreshCw, Send, RotateCcw, Search, PackageCheck, Loader2 } from 'lucide-react';
import type { OrderRecord, ProviderSettings } from '../../types/smm';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { smmApiClient } from '../../lib/apiClient';
import { formatTimestamp, formatUsd, getStatusStyle } from '../../lib/platforms';

interface AdminOrdersViewProps {
  orders: OrderRecord[];
  provider: ProviderSettings;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

const STATUS_TABS = ['all', 'Queued', 'Pending', 'In progress', 'Completed', 'Canceled'];

export function AdminOrdersView({ orders, provider, onToast }: AdminOrdersViewProps) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'all' && o.status.toLowerCase() !== filter.toLowerCase()) return false;
      if (!q) return true;
      return (
        o.userEmail.toLowerCase().includes(q) ||
        o.serviceName.toLowerCase().includes(q) ||
        o.link.toLowerCase().includes(q) ||
        o.providerOrderId.toLowerCase().includes(q) ||
        o.orderId.toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const handleDispatch = async (order: OrderRecord) => {
    setBusyId(order.orderId);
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
        updatedAt: Date.now(),
      });

      onToast('success', 'Order dispatched', `Provider accepted order as #${providerOrderId}.`);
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
    try {
      const res = await smmApiClient.checkOrderStatus(
        order.providerOrderId,
        provider.apiUrl || undefined,
        provider.apiKey || undefined
      );
      await updateDoc(doc(db, 'orders', order.orderId), {
        status: res.status || order.status,
        startCount: res.start_count !== undefined ? String(res.start_count) : order.startCount,
        remains: res.remains !== undefined ? String(res.remains) : order.remains,
        updatedAt: Date.now(),
      });
      onToast('success', `Order #${order.providerOrderId} synced`, `Status: ${res.status || order.status}`);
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

  const handleCancelAndRefund = async (order: OrderRecord) => {
    if (order.status.toLowerCase() === 'canceled') return;
    setBusyId(order.orderId);
    const orderRef = doc(db, 'orders', order.orderId);
    const userRef = doc(db, 'users', order.userId);
    const now = Date.now();

    try {
      await runTransaction(db, async (tx) => {
        const [oSnap, uSnap] = await Promise.all([tx.get(orderRef), tx.get(userRef)]);
        if (!oSnap.exists()) throw new Error('Order no longer exists.');
        const current = oSnap.data() as OrderRecord;
        if (current.status.toLowerCase() === 'canceled') {
          throw new Error('Order is already canceled.');
        }

        if (uSnap.exists()) {
          const curBal = Number(uSnap.data().balanceUsd) || 0;
          tx.update(userRef, {
            balanceUsd: Number((curBal + current.chargeUsd).toFixed(6)),
            updatedAt: new Date(now).toISOString(),
          });
        }

        tx.update(orderRef, {
          status: 'Canceled',
          updatedAt: now,
        });
      });

      onToast(
        'success',
        'Order canceled & refunded',
        `Refunded ${formatUsd(order.chargeUsd, 4)} USD to ${order.userEmail}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `orders/${order.orderId}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            {orders.length.toLocaleString()} total customer orders · Live cost & profit tracking
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Manage All Orders
          </h1>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user email, link, or order ID..."
            className="w-full rounded-xl bg-slate-900/90 border border-slate-800 pl-10 pr-4 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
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
                  <th className="py-3 px-6">Order & User</th>
                  <th className="py-3 px-4">Service & Target</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Charge / Profit</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filtered.map((ord) => {
                  const st = getStatusStyle(ord.status);
                  const isBusy = busyId === ord.orderId;
                  return (
                    <tr key={ord.orderId} className="hover:bg-slate-800/30">
                      <td className="py-3.5 px-6 whitespace-nowrap">
                        <p className="font-mono text-slate-200 font-medium">
                          #{ord.providerOrderId || ord.orderId.slice(-6)}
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
                        <div className="text-white font-medium">{formatUsd(ord.chargeUsd, 4)}</div>
                        <div className="text-[11px] text-emerald-400">
                          +{formatUsd(ord.profitUsd, 4)} profit
                        </div>
                      </td>
                      <td className={`py-3.5 px-4 font-medium whitespace-nowrap ${st.textClass}`}>
                        <div>{st.label}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Rem: {ord.remains || '0'}
                        </div>
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!ord.providerOrderId && ord.status.toLowerCase() !== 'canceled' && (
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
                          {ord.status.toLowerCase() !== 'canceled' &&
                            ord.status.toLowerCase() !== 'completed' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCancelAndRefund(ord)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Refund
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
