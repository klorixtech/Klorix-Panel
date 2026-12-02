import React, { useEffect, useMemo, useState } from 'react';
import { doc, runTransaction } from 'firebase/firestore';
import {
  Loader2,
  Search,
  ShoppingCart,
  Wallet,
  AlertCircle,
  CheckCircle2,
  ListChecks,
  User,
  TrendingUp,
  Package,
} from 'lucide-react';
import type {
  BrandingSettings,
  OrderRecord,
  PlatformKey,
  PricingSettings,
  SmmService,
  TabKey,
  UserProfile,
} from '../types/smm';
import { db, isPermissionDeniedError } from '../lib/firebase';
import { smmApiClient } from '../lib/apiClient';
import {
  calculateOrderCharge,
  calculateSellingRate,
  formatBdt,
  formatUsd,
  formatUsdCompact,
  PLATFORM_MAP,
  resolveServicePlatform,
  sortServicesPopularFirst,
} from '../lib/platforms';
import { sanitizeOrderPrefix } from '../lib/branding';
import { isPermanentProviderRejection } from '../lib/orderAutoSync';
import { PlatformGrid } from './PlatformGrid';
import { PlatformIcon } from './PlatformIcon';

interface NewOrderViewProps {
  profile: UserProfile;
  pricing: PricingSettings;
  branding: BrandingSettings;
  services: SmmService[];
  initialPlatform: PlatformKey | 'all';
  preselectedServiceId: string | null;
  onClearPreselect: () => void;
  onNavigate: (tab: TabKey) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

interface ParsedMassLine {
  lineNumber: number;
  service: SmmService | null;
  providerServiceId: string;
  link: string;
  quantity: number;
  chargeUsd: number;
  costUsd: number;
  error?: string;
}

export function NewOrderView({
  profile,
  pricing,
  branding,
  services,
  initialPlatform,
  preselectedServiceId,
  onClearPreselect,
  onNavigate,
  onToast,
}: NewOrderViewProps) {
  const enabledServices = useMemo(
    () =>
      sortServicesPopularFirst(
        services
          .filter((s) => s.enabled)
          .map((s) => ({ ...s, platform: resolveServicePlatform(s) }))
      ),
    [services]
  );

  const [orderMode, setOrderMode] = useState<'single' | 'mass'>('single');
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformKey | 'all'>(initialPlatform);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [link, setLink] = useState('');
  const [quantity, setQuantity] = useState<string>('');
  const [massText, setMassText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedPlatform(initialPlatform);
  }, [initialPlatform]);

  useEffect(() => {
    if (!preselectedServiceId) return;
    const found = enabledServices.find((s) => s.serviceId === preselectedServiceId);
    if (found) {
      setOrderMode('single');
      setSelectedPlatform(found.platform);
      setSelectedCategory(found.category);
      setSelectedServiceId(found.serviceId);
      setQuantity(String(found.min));
      onClearPreselect();
    }
  }, [preselectedServiceId, enabledServices, onClearPreselect]);

  const platformFilteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enabledServices.filter((svc) => {
      if (selectedPlatform !== 'all' && svc.platform !== selectedPlatform) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.category.toLowerCase().includes(q) ||
        svc.providerServiceId.toLowerCase().includes(q)
      );
    });
  }, [enabledServices, selectedPlatform, searchQuery]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    platformFilteredServices.forEach((s) => set.add(s.category));
    return Array.from(set);
  }, [platformFilteredServices]);

  useEffect(() => {
    if (categories.length === 0) {
      setSelectedCategory('');
      return;
    }
    if (!categories.includes(selectedCategory)) {
      setSelectedCategory(categories[0]);
    }
  }, [categories, selectedCategory]);

  const categoryServices = useMemo(() => {
    if (!selectedCategory) return platformFilteredServices;
    return platformFilteredServices.filter((s) => s.category === selectedCategory);
  }, [platformFilteredServices, selectedCategory]);

  useEffect(() => {
    if (categoryServices.length === 0) {
      setSelectedServiceId('');
      return;
    }
    if (!categoryServices.some((s) => s.serviceId === selectedServiceId)) {
      const first = categoryServices[0];
      setSelectedServiceId(first.serviceId);
      setQuantity(String(first.min));
    }
  }, [categoryServices, selectedServiceId]);

  const activeService = useMemo(
    () => enabledServices.find((s) => s.serviceId === selectedServiceId) || null,
    [enabledServices, selectedServiceId]
  );

  const sellingRatePer1k = activeService
    ? calculateSellingRate(activeService.providerRate, pricing.profitMarginPercent)
    : 0;

  const numericQty = Math.floor(Number(quantity) || 0);
  const totalChargeUsd = activeService
    ? calculateOrderCharge(numericQty, sellingRatePer1k)
    : 0;
  const providerCostUsd = activeService
    ? calculateOrderCharge(numericQty, activeService.providerRate)
    : 0;
  const profitUsd = Math.max(0, Number((totalChargeUsd - providerCostUsd).toFixed(6)));

  const isAdmin = profile.role === 'admin';
  const hasEnoughBalance = isAdmin
    ? activeService !== null && numericQty > 0
    : profile.balanceUsd >= totalChargeUsd && totalChargeUsd > 0;
  const isQtyValid =
    activeService !== null &&
    numericQty >= activeService.min &&
    numericQty <= activeService.max;

  // Mass order parser: service_id | link | quantity
  const parsedMassOrders = useMemo<ParsedMassLine[]>(() => {
    const lines = massText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const byProviderId = new Map(enabledServices.map((s) => [s.providerServiceId, s]));

    return lines.map((line, idx) => {
      const parts = line.split('|').map((p) => p.trim());
      if (parts.length < 3) {
        return {
          lineNumber: idx + 1,
          service: null,
          providerServiceId: parts[0] || '',
          link: parts[1] || '',
          quantity: 0,
          chargeUsd: 0,
          costUsd: 0,
          error: 'Format must be: service_id | link | quantity',
        };
      }
      const [svcId, targetLink, qtyRaw] = parts;
      const svc = byProviderId.get(svcId) || null;
      const qty = Math.floor(Number(qtyRaw) || 0);
      if (!svc) {
        return {
          lineNumber: idx + 1,
          service: null,
          providerServiceId: svcId,
          link: targetLink,
          quantity: qty,
          chargeUsd: 0,
          costUsd: 0,
          error: `Service #${svcId} not found`,
        };
      }
      if (targetLink.length < 4) {
        return {
          lineNumber: idx + 1,
          service: svc,
          providerServiceId: svcId,
          link: targetLink,
          quantity: qty,
          chargeUsd: 0,
          costUsd: 0,
          error: 'Invalid target link',
        };
      }
      if (qty < svc.min || qty > svc.max) {
        return {
          lineNumber: idx + 1,
          service: svc,
          providerServiceId: svcId,
          link: targetLink,
          quantity: qty,
          chargeUsd: 0,
          costUsd: 0,
          error: `Qty must be ${svc.min} - ${svc.max}`,
        };
      }
      const sellRate = calculateSellingRate(svc.providerRate, pricing.profitMarginPercent);
      return {
        lineNumber: idx + 1,
        service: svc,
        providerServiceId: svcId,
        link: targetLink,
        quantity: qty,
        chargeUsd: calculateOrderCharge(qty, sellRate),
        costUsd: calculateOrderCharge(qty, svc.providerRate),
      };
    });
  }, [massText, enabledServices, pricing.profitMarginPercent]);

  const validMassOrders = parsedMassOrders.filter((l) => !l.error && l.service);
  const invalidMassOrders = parsedMassOrders.filter((l) => Boolean(l.error));
  const massTotalChargeUsd = validMassOrders.reduce((sum, l) => sum + l.chargeUsd, 0);

  const submitSingleOrderRecord = async (
    svc: SmmService,
    targetLink: string,
    qty: number
  ): Promise<{ displayOrderId: string; providerOrderId: string; chargeUsd: number }> => {
    const sellRate = calculateSellingRate(svc.providerRate, pricing.profitMarginPercent);
    const charge = calculateOrderCharge(qty, sellRate);
    const cost = calculateOrderCharge(qty, svc.providerRate);
    const profit = Math.max(0, Number((charge - cost).toFixed(6)));

    let providerOrderId = '';
    let initialStatus = 'Pending';
    let needsDispatch = false;
    let providerError = '';

    try {
      const res = await smmApiClient.placeOrder({
        service: svc.providerServiceId,
        link: targetLink,
        quantity: qty,
      });
      if (res && res.order !== undefined && res.order !== null) {
        providerOrderId = String(res.order);
        initialStatus = 'Pending';
      } else {
        // Queue cleanly as Pending so auto-retry dispatches it
        needsDispatch = true;
      }
    } catch (apiErr: unknown) {
      const rawMsg = apiErr instanceof Error ? apiErr.message : 'Provider temporarily unavailable';
      if (isPermanentProviderRejection(rawMsg)) {
        // Permanent input issue (e.g. invalid/private link) -> inform client before charging
        throw apiErr;
      }
      // Insufficient provider funds / temporary provider error -> accept order cleanly as Pending!
      // Admin auto-retry engine will automatically submit it once provider balance is topped up.
      providerOrderId = '';
      initialStatus = 'Pending';
      needsDispatch = true;
      providerError = rawMsg.slice(0, 240);
    }

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const orderId = `ord_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const userRef = doc(db, 'users', profile.uid);
    const orderRef = doc(db, 'orders', orderId);
    const counterRef = doc(db, 'settings', 'orderCounter');
    const prefix = sanitizeOrderPrefix(branding.orderIdPrefix);
    const startBase = Math.max(1, Math.floor(Number(branding.orderStartNumber) || 100001));
    let assignedDisplayOrderId = `${prefix}${startBase}`;

    const buildOrderRecord = (displayOrderId: string): OrderRecord => ({
      orderId,
      displayOrderId,
      userId: profile.uid,
      userEmail: profile.email,
      serviceId: svc.serviceId,
      providerServiceId: svc.providerServiceId,
      serviceName: svc.name,
      platform: svc.platform,
      link: targetLink,
      quantity: qty,
      ratePer1kUsd: sellRate,
      providerRatePer1kUsd: svc.providerRate,
      costUsd: cost,
      chargeUsd: Math.max(charge, 0.0001),
      profitUsd: isAdmin ? 0 : profit,
      providerOrderId,
      status: initialStatus,
      startCount: '0',
      remains: String(qty),
      source: 'web',
      needsDispatch,
      autoRetryDisabled: false,
      manualStatusOverride: false,
      providerError,
      retryCount: 0,
      refunded: false,
      adminFreeOrder: isAdmin,
      createdAt: now,
      updatedAt: now,
    });

    const runOrderCommit = async (useSequentialCounter: boolean) => {
      await runTransaction(db, async (tx) => {
        const userSnap = await tx.get(userRef);
        const counterSnap = useSequentialCounter ? await tx.get(counterRef) : null;

        if (!userSnap.exists()) throw new Error('User wallet profile not found.');
        const currentBalance = Number(userSnap.data().balanceUsd) || 0;
        const currentSpent = Number(userSnap.data().totalSpentUsd) || 0;
        const currentOrders = Number(userSnap.data().totalOrders) || 0;

        if (!isAdmin && currentBalance < charge) {
          throw new Error('Insufficient USD balance to complete this order.');
        }

        let displayId: string;
        if (useSequentialCounter) {
          const assignedNumber =
            counterSnap && counterSnap.exists()
              ? Math.max(1, Math.floor(Number(counterSnap.data().nextNumber) || startBase))
              : startBase;
          displayId = `${prefix}${assignedNumber}`;
          if (counterSnap && counterSnap.exists()) {
            tx.update(counterRef, {
              nextNumber: assignedNumber + 1,
              updatedAt: nowIso,
            });
          } else {
            tx.set(counterRef, {
              nextNumber: assignedNumber + 1,
              updatedAt: nowIso,
            });
          }
        } else {
          // Graceful fallback if Firestore rules for settings/orderCounter are not published yet
          const fallbackNum = Math.max(100001, Number(String(now).slice(-6)) || 100001);
          displayId = `${prefix}${fallbackNum}`;
        }

        assignedDisplayOrderId = displayId;

        if (isAdmin) {
          // Admin places orders freely without deducting wallet balance or needing Add Funds
          tx.update(userRef, {
            totalOrders: currentOrders + 1,
            updatedAt: nowIso,
          });
        } else {
          tx.update(userRef, {
            balanceUsd: Number((currentBalance - charge).toFixed(6)),
            totalSpentUsd: Number((currentSpent + charge).toFixed(6)),
            totalOrders: currentOrders + 1,
            updatedAt: nowIso,
          });
        }

        tx.set(orderRef, buildOrderRecord(displayId));
      });
    };

    try {
      await runOrderCommit(true);
    } catch (dbErr) {
      if (isPermissionDeniedError(dbErr)) {
        // Fallback smoothly without counter write so orders never break before Firestore rules are republished
        try {
          await runOrderCommit(false);
        } catch (fallbackErr) {
          const rawFallback = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
          throw new Error(rawFallback || 'Could not save order to database.');
        }
      } else {
        const raw = dbErr instanceof Error ? dbErr.message : String(dbErr);
        if (/quota|resource-exhausted/i.test(raw)) {
          throw new Error(
            'Firebase Firestore daily free quota is temporarily full. It resets automatically at midnight PT (or upgrade Firebase to Blaze plan).'
          );
        }
        throw new Error(raw || 'Could not save order to database.');
      }
    }

    return { displayOrderId: assignedDisplayOrderId, providerOrderId, chargeUsd: charge };
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeService) {
      onToast('error', 'Select a service', 'Please choose a service before placing an order.');
      return;
    }

    const trimmedLink = link.trim();
    if (trimmedLink.length < 4) {
      onToast('error', 'Invalid target link', 'Enter a valid post, video, or profile URL.');
      return;
    }

    if (!isQtyValid) {
      onToast(
        'error',
        'Invalid quantity',
        `Quantity must be between ${activeService.min.toLocaleString()} and ${activeService.max.toLocaleString()}.`
      );
      return;
    }

    if (!isAdmin && profile.balanceUsd < totalChargeUsd) {
      onToast(
        'warning',
        'Insufficient USD balance',
        `You need ${formatUsd(totalChargeUsd, 4)} but your balance is ${formatUsd(profile.balanceUsd, 4)}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const { displayOrderId } = await submitSingleOrderRecord(
        activeService,
        trimmedLink,
        numericQty
      );
      setLink('');
      onToast(
        'success',
        `Order #${displayOrderId} placed`,
        isAdmin
          ? `Submitted free for ${numericQty.toLocaleString()} units (Admin Free Access).`
          : `Charged ${formatUsd(totalChargeUsd, 4)} for ${numericQty.toLocaleString()} units.`
      );
      onNavigate(isAdmin ? 'admin-orders' : 'orders');
    } catch (err) {
      onToast(
        'error',
        'Order failed',
        err instanceof Error ? err.message : 'Could not complete order.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceMassOrders = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validMassOrders.length === 0) {
      onToast('error', 'No valid orders', 'Enter at least one valid line: service_id | link | quantity');
      return;
    }
    if (invalidMassOrders.length > 0) {
      onToast(
        'warning',
        'Fix invalid lines first',
        `Line ${invalidMassOrders[0].lineNumber}: ${invalidMassOrders[0].error}`
      );
      return;
    }
    if (!isAdmin && profile.balanceUsd < massTotalChargeUsd) {
      onToast(
        'warning',
        'Insufficient USD balance',
        `Total mass order cost is ${formatUsd(massTotalChargeUsd, 4)}. Please add funds first.`
      );
      return;
    }

    setSubmitting(true);
    let placed = 0;
    try {
      for (const item of validMassOrders) {
        if (!item.service) continue;
        await submitSingleOrderRecord(item.service, item.link, item.quantity);
        placed += 1;
      }
      setMassText('');
      onToast(
        'success',
        `${placed} mass orders placed`,
        isAdmin
          ? 'Submitted free (Admin Free Access — no balance deducted).'
          : `Total charged: ${formatUsd(massTotalChargeUsd, 4)} USD.`
      );
      onNavigate(isAdmin ? 'admin-orders' : 'orders');
    } catch (err) {
      onToast(
        'error',
        `Stopped after ${placed} orders`,
        err instanceof Error ? err.message : 'Mass order submission interrupted.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 w-full">
      {/* Top 4-Column Full-Width Account Stat Strip (2x2 on Mobile, 4-col on Desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="glass-surface rounded-2xl p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3.5">
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName || 'Profile'}
              referrerPolicy="no-referrer"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover shrink-0 ring-1 ring-indigo-500/40"
            />
          ) : (
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-400" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-white truncate">
              {profile.displayName || profile.email.split('@')[0]}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">Username</p>
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <p className="font-mono text-sm sm:text-base font-bold text-white tabular-nums truncate">
                {isAdmin ? 'Unlimited' : formatUsdCompact(profile.balanceUsd)}
              </p>
              <p className="text-[11px] sm:text-xs text-slate-400">
                {isAdmin ? 'Admin Free Access' : 'Balance'}
              </p>
            </div>
          </div>
          {!isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('add-funds')}
              className="hidden xl:inline-flex text-xs font-medium text-indigo-400 hover:text-indigo-300 whitespace-nowrap cursor-pointer"
            >
              + Top Up
            </button>
          )}
        </div>

        <div className="glass-surface rounded-2xl p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3.5">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-violet-400" />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-sm sm:text-base font-bold text-white tabular-nums truncate">
              {formatUsdCompact(profile.totalSpentUsd)}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-400">Total Spent</p>
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3.5">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center shrink-0">
            <Package className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400" />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-sm sm:text-base font-bold text-white tabular-nums">
              {profile.totalOrders.toLocaleString()}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-400">Your Orders</p>
          </div>
        </div>
      </div>

      {/* Full-Width Responsive Platform Tile Grid */}
      <PlatformGrid
        services={enabledServices}
        selectedPlatform={selectedPlatform}
        onSelect={(p) => {
          setSelectedPlatform(p);
          setOrderMode('single');
        }}
        showEmptyPlatforms={true}
      />

      {enabledServices.length === 0 ? (
        <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
          <ShoppingCart className="w-8 h-8 text-slate-600 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">
            No services imported yet
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {profile.role === 'admin'
              ? 'Go to Admin → Provider & Sync to import services from your SMM provider API.'
              : 'Services are currently being updated by the administrator. Please check back shortly.'}
          </p>
          {profile.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin-provider')}
              className="mt-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              Open Provider & Sync
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Panel (7 cols): Single Order / Mass Order Form */}
          <div className="lg:col-span-7 glass-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              {/* New Order | Mass Order Segmented Tabs */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOrderMode('single')}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    orderMode === 'single'
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/20'
                      : 'bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300'
                  }`}
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  New Order
                </button>
                <button
                  type="button"
                  onClick={() => setOrderMode('mass')}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    orderMode === 'mass'
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/20'
                      : 'bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  Mass Order
                </button>
              </div>

              {orderMode === 'single' ? (
                <form id="single-order-form" onSubmit={handlePlaceOrder} className="space-y-4">
                  {/* Search */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="order-search"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search service name, category, or ID..."
                      className="w-full rounded-xl bg-slate-950/75 border border-slate-800 pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  {/* Category */}
                  <div>
                    <label
                      htmlFor="order-category"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Category
                    </label>
                    <select
                      id="order-category"
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      className="w-full rounded-xl bg-slate-950/85 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 transition-colors"
                    >
                      {categories.length === 0 ? (
                        <option value="">No categories available for this platform</option>
                      ) : (
                        categories.map((cat) => (
                          <option key={cat} value={cat} className="bg-slate-950 text-slate-100">
                            {cat}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  {/* Service */}
                  <div>
                    <label
                      htmlFor="order-service"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Service
                    </label>
                    <select
                      id="order-service"
                      value={selectedServiceId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedServiceId(id);
                        const found = enabledServices.find((s) => s.serviceId === id);
                        if (found) setQuantity(String(found.min));
                      }}
                      className="w-full rounded-xl bg-slate-950/85 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 transition-colors"
                    >
                      {categoryServices.length === 0 ? (
                        <option value="">No services found</option>
                      ) : (
                        categoryServices.map((svc) => {
                          const rate = calculateSellingRate(
                            svc.providerRate,
                            pricing.profitMarginPercent
                          );
                          return (
                            <option
                              key={svc.serviceId}
                              value={svc.serviceId}
                              className="bg-slate-950 text-slate-100"
                            >
                              #{svc.providerServiceId} - {svc.name} - {formatUsd(rate, 4)} per 1000
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>

                  {/* Link */}
                  <div>
                    <label
                      htmlFor="order-link"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Link
                    </label>
                    <input
                      id="order-link"
                      type="url"
                      required
                      value={link}
                      onChange={(e) => setLink(e.target.value)}
                      placeholder="https://www.facebook.com/... or profile/post URL"
                      className="w-full rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  {/* Quantity */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="order-qty" className="text-xs font-semibold text-slate-300">
                        Quantity
                      </label>
                      {activeService && (
                        <span className="text-xs text-slate-400 font-mono tabular-nums">
                          Min: {activeService.min.toLocaleString()} - Max: {activeService.max.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <input
                      id="order-qty"
                      type="number"
                      required
                      min={activeService?.min ?? 1}
                      max={activeService?.max ?? 1000000}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full rounded-xl bg-slate-950/75 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-100 tabular-nums focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>

                  {/* Insufficient funds banner (Members only — Admin orders for free) */}
                  {!isAdmin && activeService && totalChargeUsd > 0 && !hasEnoughBalance && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs text-amber-200 leading-relaxed">
                          Need {formatUsd(totalChargeUsd, 4)} USD ({formatUsd(profile.balanceUsd, 4)} available).
                          Top up via bKash/Nagad at {formatBdt(pricing.usdToBdtRate)}/$1.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('add-funds')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Add Funds
                      </button>
                    </div>
                  )}

                  {/* Charge Box & Submit */}
                  <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-400">
                        {isAdmin ? 'Admin Free Order (No wallet balance required)' : 'Charge (USD)'}
                      </p>
                      <p className="font-mono text-2xl font-bold text-white tabular-nums mt-0.5">
                        {isAdmin ? (
                          <span className="text-emerald-400">Free</span>
                        ) : (
                          formatUsd(totalChargeUsd, 4)
                        )}
                      </p>
                      {isAdmin && activeService && (
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                          API base cost: {formatUsd(providerCostUsd, 4)} USD
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !activeService || !isQtyValid || !hasEnoughBalance}
                      className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white transition-all cursor-pointer whitespace-nowrap shadow-lg shadow-indigo-600/20"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="w-4 h-4" />
                          {isAdmin ? 'Submit Free Order' : 'Submit Order'}
                        </>
                      )}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handlePlaceMassOrders} className="space-y-4">
                  <div>
                    <label
                      htmlFor="mass-orders-input"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      One order per line in format: service_id | link | quantity
                    </label>
                    <textarea
                      id="mass-orders-input"
                      rows={8}
                      value={massText}
                      onChange={(e) => setMassText(e.target.value)}
                      placeholder={`15841 | https://facebook.com/post/123 | 1000\n15841 | https://facebook.com/post/456 | 500`}
                      className="w-full rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 leading-relaxed"
                    />
                  </div>

                  {parsedMassOrders.length > 0 && (
                    <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-slate-300">
                        <span>
                          Valid lines: <strong className="text-emerald-400">{validMassOrders.length}</strong>
                          {invalidMassOrders.length > 0 && (
                            <>
                              {' '}· Errors: <strong className="text-rose-400">{invalidMassOrders.length}</strong>
                            </>
                          )}
                        </span>
                        <span className="font-mono text-white font-semibold tabular-nums">
                          {isAdmin ? 'Admin Free' : `Total: ${formatUsd(massTotalChargeUsd, 4)}`}
                        </span>
                      </div>
                      {invalidMassOrders.slice(0, 3).map((errLine) => (
                        <p key={errLine.lineNumber} className="text-rose-400 font-mono text-[11px]">
                          Line {errLine.lineNumber}: {errLine.error}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-400">
                        {isAdmin ? 'Admin Mass Order (Free Access)' : 'Mass Order Total (USD)'}
                      </p>
                      <p className="font-mono text-2xl font-bold text-white tabular-nums mt-0.5">
                        {isAdmin ? (
                          <span className="text-emerald-400">Free</span>
                        ) : (
                          formatUsd(massTotalChargeUsd, 4)
                        )}
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        validMassOrders.length === 0 ||
                        invalidMassOrders.length > 0 ||
                        (!isAdmin && profile.balanceUsd < massTotalChargeUsd)
                      }
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-sm font-semibold text-white transition-all cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        <>
                          <ListChecks className="w-4 h-4" />
                          Submit {validMassOrders.length} Orders
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Right Panel (5 cols): SMMGen-Style Service Info & Description Panel */}
          <div className="lg:col-span-5 glass-surface rounded-2xl overflow-hidden flex flex-col">
            {activeService ? (
              <>
                {/* Vibrant Gradient Header Banner */}
                <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-700 px-6 py-5 text-center space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-mono text-xs font-bold tabular-nums">
                    #{activeService.providerServiceId}
                  </div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-white leading-snug">
                    {activeService.name}
                  </h2>
                  <p className="font-mono text-xs text-indigo-100 tabular-nums">
                    {formatUsd(sellingRatePer1k, 4)} per 1,000
                  </p>
                </div>

                <div className="p-6 space-y-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <PlatformIcon
                        platform={activeService.platform}
                        className={`w-4 h-4 ${PLATFORM_MAP[activeService.platform]?.accentClass}`}
                      />
                      <span>Service Specifications</span>
                    </div>

                    <dl className="divide-y divide-slate-800/70 text-xs">
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-400">Platform</dt>
                        <dd className="font-medium text-slate-100">
                          {PLATFORM_MAP[activeService.platform]?.label}
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-400">Category</dt>
                        <dd className="text-slate-200 text-right truncate max-w-[220px]">
                          {activeService.category}
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-400">Rate per 1,000</dt>
                        <dd className="font-mono font-semibold text-indigo-300 tabular-nums">
                          {formatUsd(sellingRatePer1k, 4)} USD
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-400">Minimum / Maximum</dt>
                        <dd className="font-mono text-slate-200 tabular-nums">
                          {activeService.min.toLocaleString()} / {activeService.max.toLocaleString()}
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-400">Refill Guarantee</dt>
                        <dd className={activeService.refill ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                          {activeService.refill ? 'Refill Supported' : 'No Refill'}
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-400">Cancel Option</dt>
                        <dd className={activeService.cancel ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                          {activeService.cancel ? 'Cancelable' : 'Non-Cancelable'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="pt-4 border-t border-slate-800/80 space-y-2 text-xs text-slate-400 leading-relaxed">
                    <p className="flex items-center gap-1.5 text-slate-200 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      Important Notes
                    </p>
                    <ul className="space-y-1.5 list-disc list-inside text-slate-400">
                      <li>Target profile, page, or post must be Public before ordering.</li>
                      <li>Avoid placing a second order on the same link until the active order finishes.</li>
                      <li>Track live start count and remaining units anytime in My Orders.</li>
                    </ul>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 my-auto">
                Select a platform and service to inspect pricing, delivery rules, and refill details.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
