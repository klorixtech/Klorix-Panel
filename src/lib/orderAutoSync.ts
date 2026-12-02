import { doc, runTransaction, updateDoc } from 'firebase/firestore';
import type { OrderRecord, ProviderSettings } from '../types/smm';
import { db } from './firebase';
import { smmApiClient } from './apiClient';

const FINAL_STATUSES = new Set(['completed', 'canceled', 'cancelled', 'refunded']);

/**
 * Determines whether an upstream SMM provider rejection is permanent
 * (e.g. bad link, private account, disabled service) vs retryable
 * (e.g. provider has $0 balance, temporary timeout, rate limit).
 */
export function isPermanentProviderRejection(errorMessage: string): boolean {
  const msg = (errorMessage || '').toLowerCase();
  if (!msg) return false;
  // Balance / fund / network / config issues are ALWAYS retryable!
  if (
    /not enough funds|insufficient|balance|low funds|credit|timeout|timed out|network|econn|502|503|504|429|provider_not_configured|not configured/i.test(
      msg
    )
  ) {
    return false;
  }
  return /invalid link|bad link|incorrect link|private|disabled service|incorrect service|service not found|active order with this link|duplicate|wrong link|invalid url/i.test(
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
 * (only if the order is not already canceled).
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
    if (isCanceledStatus(current.status)) return;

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
 * Background order engine:
 * 1. (Admin) Automatically retries any Pending orders that couldn't dispatch earlier
 *    (e.g. when provider account had $0 balance) until the provider accepts them.
 * 2. (Admin & User) Automatically polls live provider status for active orders
 *    so Pending / Processing / In progress / Completed / Canceled always match the API.
 */
export async function runOrderAutoSyncCycle(params: {
  orders: OrderRecord[];
  isAdmin: boolean;
  provider?: ProviderSettings;
  maxBatch?: number;
}): Promise<AutoSyncCycleResult> {
  const { orders, isAdmin, provider, maxBatch = 15 } = params;
  const result: AutoSyncCycleResult = {
    dispatched: 0,
    statusUpdated: 0,
    canceledRefunded: 0,
    stillPending: 0,
  };

  const apiUrl = isAdmin && provider?.apiUrl ? provider.apiUrl : undefined;
  const apiKey = isAdmin && provider?.apiKey ? provider.apiKey : undefined;

  // Phase 1: Admin auto-retry for Pending/Queued orders waiting on upstream provider funds
  if (isAdmin) {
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
      const now = Date.now();
      try {
        const res = await smmApiClient.placeOrder({
          service: order.providerServiceId,
          link: order.link,
          quantity: order.quantity,
          apiUrl,
          apiKey,
        });

        if (res && res.order !== undefined && res.order !== null) {
          await updateDoc(doc(db, 'orders', order.orderId), {
            providerOrderId: String(res.order),
            status: 'Pending',
            needsDispatch: false,
            providerError: '',
            lastRetryAt: now,
            updatedAt: now,
          });
          result.dispatched += 1;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Provider dispatch retry failed';
        if (isPermanentProviderRejection(msg)) {
          const refunded = await cancelAndRefundOrderAtomic(order.orderId, order.userId, msg).catch(
            () => false
          );
          if (refunded) result.canceledRefunded += 1;
        } else {
          // Keep as Pending and auto-retry again next cycle once provider funds are recharged!
          result.stillPending += 1;
          await updateDoc(doc(db, 'orders', order.orderId), {
            status: 'Pending',
            needsDispatch: true,
            providerError: msg.slice(0, 240),
            retryCount: (Number(order.retryCount) || 0) + 1,
            lastRetryAt: now,
            updatedAt: now,
          }).catch(() => {});
        }
      }
    }
  }

  // Phase 2: Live provider status mirroring for dispatched active orders
  const activeDispatched = orders
    .filter((o) => Boolean(o.providerOrderId) && !isFinalOrderStatus(o.status))
    .slice(0, maxBatch);

  for (const order of activeDispatched) {
    try {
      const res = await smmApiClient.checkOrderStatus(order.providerOrderId, apiUrl, apiKey);
      const nextStatus = (res.status || order.status).trim();
      const nextStart =
        res.start_count !== undefined && res.start_count !== null
          ? String(res.start_count)
          : order.startCount;
      const nextRemains =
        res.remains !== undefined && res.remains !== null ? String(res.remains) : order.remains;

      const changed =
        nextStatus !== order.status ||
        nextStart !== order.startCount ||
        nextRemains !== order.remains;

      if (!changed) continue;

      if (isAdmin && isCanceledStatus(nextStatus) && !isCanceledStatus(order.status)) {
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
      // Silently skip individual transient errors; will retry next interval
    }
  }

  return result;
}
