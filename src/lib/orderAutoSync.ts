import { doc, runTransaction, updateDoc } from 'firebase/firestore';
import type { OrderRecord, ProviderSettings } from '../types/smm';
import { db } from './firebase';
import { smmApiClient, type ProviderOrderStatusResult } from './apiClient';

const FINAL_STATUSES = new Set(['completed', 'canceled', 'cancelled', 'refunded']);

/**
 * Determines whether an upstream SMM provider rejection is strictly a bad-input
 * error (e.g. invalid link format or private account) vs a retryable error
 * (e.g. $0 provider balance, low funds, money, API config, rate limit, timeout).
 *
 * CRITICAL: Low provider balance / insufficient funds MUST ALWAYS return false
 * so the customer's order stays cleanly "Pending" and auto-retries once funded!
 */
export function isPermanentProviderRejection(errorMessage: string): boolean {
  const msg = (errorMessage || '').toLowerCase();
  if (!msg) return false;

  // Any balance / fund / money / credit / key / network / config / server error is ALWAYS retryable!
  if (
    /fund|balance|money|credit|insufficient|not enough|low |recharge|deposit|key|auth|permission|rule|config|timeout|timed out|network|fetch|econn|500|502|503|504|429|401|403|unavailable|temporar/i.test(
      msg
    )
  ) {
    return false;
  }

  return /invalid link|bad link|incorrect link|wrong link|invalid url|private account|private profile|private page|active order with this link|duplicate order/i.test(
    msg
  );
}

export function isCanceledStatus(status: string): boolean {
  const s = (status || '').trim().toLowerCase();
  return s === 'canceled' || s === 'cancelled' || s === 'refunded';
}

export function isFinalOrderStatus(status: string): boolean {
  return FINAL_STATUSES.has((status || '').trim().toLowerCase());
}

/**
 * Atomically marks an order Canceled and refunds the client's USD wallet
 * exactly once (guarded by `refunded !== true`).
 */
export async function cancelAndRefundOrderAtomic(
  orderId: string,
  userId: string,
  providerError?: string
): Promise<boolean> {
  const orderRef = doc(db, 'orders', orderId);
  const userRef = doc(db, 'users', userId);
  const now = Date.now();
  let refunded = false;

  await runTransaction(db, async (tx) => {
    const [oSnap, uSnap] = await Promise.all([tx.get(orderRef), tx.get(userRef)]);
    if (!oSnap.exists()) return;
    const current = oSnap.data() as OrderRecord;
    if (current.refunded === true) return;

    if (uSnap.exists()) {
      const curBal = Number(uSnap.data().balanceUsd) || 0;
      const curSpent = Number(uSnap.data().totalSpentUsd) || 0;
      tx.update(userRef, {
        balanceUsd: Number((curBal + current.chargeUsd).toFixed(6)),
        totalSpentUsd: Math.max(0, Number((curSpent - current.chargeUsd).toFixed(6))),
        updatedAt: new Date(now).toISOString(),
      });
    }

    tx.update(orderRef, {
      status: 'Canceled',
      refunded: true,
      needsDispatch: false,
      providerError: providerError ?? current.providerError ?? '',
      updatedAt: now,
    });
    refunded = true;
  });

  return refunded;
}

export interface AutoSyncCycleResult {
  dispatched: number;
  statusUpdated: number;
  canceledRefunded: number;
  stillPending: number;
}

/**
 * Attempts to dispatch a single waiting Pending order to the upstream provider.
 * NEVER cancels the order if provider has $0 balance or temporary errors—keeps it Pending.
 */
export async function retryWaitingOrderDispatch(
  order: OrderRecord,
  apiUrl?: string,
  apiKey?: string
): Promise<{ dispatched: boolean; providerOrderId?: string; error?: string }> {
  const now = Date.now();
  try {
    const res = await smmApiClient.placeOrder({
      service: order.providerServiceId,
      link: order.link,
      quantity: order.quantity,
      apiUrl,
      apiKey,
    });

    if (res && res.order !== undefined && res.order !== null && String(res.order).trim() !== '') {
      const providerOrderId = String(res.order).trim();
      await updateDoc(doc(db, 'orders', order.orderId), {
        providerOrderId,
        status: 'Pending',
        needsDispatch: false,
        providerError: '',
        retryCount: (Number(order.retryCount) || 0) + 1,
        lastRetryAt: now,
        updatedAt: now,
      });
      return { dispatched: true, providerOrderId };
    }

    return { dispatched: false, error: 'Provider did not return an order ID yet.' };
  } catch (err) {
    const msg = (err instanceof Error ? err.message : 'Provider dispatch retry pending').slice(0, 240);
    // ALWAYS keep as Pending on retry (never auto-cancel waiting orders due to $0 provider balance!).
    // Only write to Firestore when the error message changes to preserve Spark free tier writes.
    if (order.providerError !== msg || order.needsDispatch !== true) {
      await updateDoc(doc(db, 'orders', order.orderId), {
        providerOrderId: '',
        status: 'Pending',
        needsDispatch: true,
        providerError: msg,
        retryCount: (Number(order.retryCount) || 0) + 1,
        lastRetryAt: now,
        updatedAt: now,
      }).catch(() => {});
    }
    return { dispatched: false, error: msg };
  }
}

/**
 * Background & manual order engine (runs for BOTH Admin & Customers):
 * 1. Automatically retries waiting Pending orders (queued when provider had $0 balance)
 *    every 30s until the provider accepts them. Never cancels due to low API balance!
 * 2. Mirrors real-time order statuses (Pending / Processing / In progress / Completed /
 *    Partial / Canceled) directly from the provider API in fast batch calls.
 * 3. (Admin) Automatically refunds canceled provider orders once (tracked via `refunded`).
 */
export async function runOrderAutoSyncCycle(params: {
  orders: OrderRecord[];
  isAdmin: boolean;
  provider?: ProviderSettings;
  maxBatch?: number;
}): Promise<AutoSyncCycleResult> {
  const { orders, isAdmin, provider, maxBatch = 25 } = params;
  const result: AutoSyncCycleResult = {
    dispatched: 0,
    statusUpdated: 0,
    canceledRefunded: 0,
    stillPending: 0,
  };

  const apiUrl = isAdmin && provider?.apiUrl ? provider.apiUrl : undefined;
  const apiKey = isAdmin && provider?.apiKey ? provider.apiKey : undefined;

  // Phase 1: Auto-retry waiting Pending orders (works for BOTH Admin & Customer sessions!)
  const waitingOrders = orders
    .filter(
      (o) =>
        !o.providerOrderId &&
        !isFinalOrderStatus(o.status) &&
        (o.needsDispatch === true ||
          o.status.toLowerCase() === 'pending' ||
          o.status.toLowerCase() === 'queued')
    )
    .slice(0, maxBatch);

  for (const order of waitingOrders) {
    const outcome = await retryWaitingOrderDispatch(order, apiUrl, apiKey);
    if (outcome.dispatched) {
      result.dispatched += 1;
    } else {
      result.stillPending += 1;
    }
  }

  // Phase 2: Live provider status mirroring for all dispatched non-final orders
  const activeDispatched = orders
    .filter((o) => Boolean(o.providerOrderId) && !isFinalOrderStatus(o.status))
    .slice(0, maxBatch);

  if (activeDispatched.length > 0) {
    const statusMap = new Map<string, ProviderOrderStatusResult>();

    // Use fast PerfectPanel v2 multi-order batch check when > 1 active order
    if (activeDispatched.length > 1) {
      try {
        const ids = activeDispatched.map((o) => o.providerOrderId);
        const batchRes = await smmApiClient.checkOrdersStatusBatch(ids, apiUrl, apiKey);
        if (batchRes && typeof batchRes === 'object') {
          for (const [k, v] of Object.entries(batchRes)) {
            if (v && typeof v === 'object' && !v.error) {
              statusMap.set(String(k), v);
            }
          }
        }
      } catch {
        // Fallback to single checks below
      }
    }

    for (const order of activeDispatched) {
      try {
        let live = statusMap.get(String(order.providerOrderId));
        if (!live) {
          live = await smmApiClient.checkOrderStatus(order.providerOrderId, apiUrl, apiKey);
        }
        if (!live || live.error) continue;

        const nextStatus = (live.status || order.status).trim();
        const nextStart =
          live.start_count !== undefined && live.start_count !== null
            ? String(live.start_count)
            : order.startCount;
        const nextRemains =
          live.remains !== undefined && live.remains !== null
            ? String(live.remains)
            : order.remains;

        const changed =
          nextStatus !== order.status ||
          nextStart !== order.startCount ||
          nextRemains !== order.remains;

        if (!changed) continue;

        if (isAdmin && isCanceledStatus(nextStatus) && order.refunded !== true) {
          const refunded = await cancelAndRefundOrderAtomic(
            order.orderId,
            order.userId,
            'Canceled by provider'
          ).catch(() => false);
          if (refunded) result.canceledRefunded += 1;
          result.statusUpdated += 1;
        } else {
          await updateDoc(doc(db, 'orders', order.orderId), {
            status: nextStatus,
            startCount: nextStart,
            remains: nextRemains,
            updatedAt: Date.now(),
          });
          result.statusUpdated += 1;
        }
      } catch {
        // Silently retry on next interval
      }
    }
  }

  // Phase 3 (Admin-only): Refund any provider-canceled orders that were mirrored while Admin was offline
  if (isAdmin) {
    const unrefundedCanceled = orders
      .filter((o) => Boolean(o.providerOrderId) && isCanceledStatus(o.status) && o.refunded !== true)
      .slice(0, maxBatch);

    for (const order of unrefundedCanceled) {
      const refunded = await cancelAndRefundOrderAtomic(
        order.orderId,
        order.userId,
        'Canceled by provider (auto-refunded)'
      ).catch(() => false);
      if (refunded) result.canceledRefunded += 1;
    }
  }

  return result;
}
