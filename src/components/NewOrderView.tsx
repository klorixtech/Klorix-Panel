import React, { useEffect, useMemo, useState } from 'react';
import { doc, runTransaction } from 'firebase/firestore';
import { Loader2, Search, ShoppingCart, Wallet, AlertCircle, CheckCircle2 } from 'lucide-react';
import type {
  OrderRecord,
  PlatformKey,
  PricingSettings,
  SmmService,
  TabKey,
  UserProfile,
} from '../types/smm';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { smmApiClient } from '../lib/apiClient';
import {
  calculateOrderCharge,
  calculateSellingRate,
  formatUsd,
  formatUsdCompact,
  PLATFORM_MAP,
  PLATFORMS,
} from '../lib/platforms';

interface NewOrderViewProps {
  profile: UserProfile;
  pricing: PricingSettings;
  services: SmmService[];
  initialPlatform: PlatformKey | 'all';
  preselectedServiceId: string | null;
  onClearPreselect: () => void;
  onNavigate: (tab: TabKey) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function NewOrderView({
  profile,
  pricing,
  services,
  initialPlatform,
  preselectedServiceId,
  onClearPreselect,
  onNavigate,
  onToast,
}: NewOrderViewProps) {
  const enabledServices = useMemo(() => services.filter((s) => s.enabled), [services]);

  const [selectedPlatform, setSelectedPlatform] = useState<PlatformKey | 'all'>(initialPlatform);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [link, setLink] = useState('');
  const [quantity, setQuantity] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Sync external platform selection
  useEffect(() => {
    setSelectedPlatform(initialPlatform);
  }, [initialPlatform]);

  // Apply preselected service jumped from Services Catalog
  useEffect(() => {
    if (!preselectedServiceId) return;
    const found = enabledServices.find((s) => s.serviceId === preselectedServiceId);
    if (found) {
      setSelectedPlatform(found.platform);
      setSelectedCategory(found.category);
      setSelectedServiceId(found.serviceId);
      setQuantity(String(found.min));
      onClearPreselect();
    }
  }, [preselectedServiceId, enabledServices, onClearPreselect]);

  // Services matching active platform + search query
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

  // Unique categories within filtered platform
  const categories = useMemo(() => {
    const set = new Set<string>();
    platformFilteredServices.forEach((s) => set.add(s.category));
    return Array.from(set);
  }, [platformFilteredServices]);

  // Auto-select valid category when filters change
  useEffect(() => {
    if (categories.length === 0) {
      setSelectedCategory('');
      return;
    }
    if (!categories.includes(selectedCategory)) {
      setSelectedCategory(categories[0]);
    }
  }, [categories, selectedCategory]);

  // Services within the active category
  const categoryServices = useMemo(() => {
    if (!selectedCategory) return platformFilteredServices;
    return platformFilteredServices.filter((s) => s.category === selectedCategory);
  }, [platformFilteredServices, selectedCategory]);

  // Auto-select valid service when category changes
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

  const hasEnoughBalance = profile.balanceUsd >= totalChargeUsd && totalChargeUsd > 0;
  const isQtyValid =
    activeService !== null &&
    numericQty >= activeService.min &&
    numericQty <= activeService.max;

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

    if (profile.balanceUsd < totalChargeUsd) {
      onToast(
        'warning',
        'Insufficient USD balance',
        `You need ${formatUsd(totalChargeUsd, 4)} but your balance is ${formatUsd(profile.balanceUsd, 4)}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      // 1. Dispatch order to SMM Provider API through secure /api/smm proxy
      let providerOrderId = '';
      let initialStatus = 'Pending';

      try {
        const res = await smmApiClient.placeOrder({
          service: activeService.providerServiceId,
          link: trimmedLink,
          quantity: numericQty,
        });
        if (res && res.order !== undefined && res.order !== null) {
          providerOrderId = String(res.order);
          initialStatus = 'Pending';
        }
      } catch (apiErr: unknown) {
        const code = (apiErr as { code?: string })?.code;
        if (code === 'PROVIDER_NOT_CONFIGURED') {
          // Queue order cleanly so Admin can dispatch once server env key is configured
          providerOrderId = '';
          initialStatus = 'Queued';
        } else {
          throw apiErr;
        }
      }

      // 2. Atomically deduct USD balance & record order in Firestore
      const now = Date.now();
      const orderId = `ord_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const userRef = doc(db, 'users', profile.uid);
      const orderRef = doc(db, 'orders', orderId);

      try {
        await runTransaction(db, async (tx) => {
          const userSnap = await tx.get(userRef);
          if (!userSnap.exists()) {
            throw new Error('User wallet profile not found.');
          }
          const currentBalance = Number(userSnap.data().balanceUsd) || 0;
          const currentSpent = Number(userSnap.data().totalSpentUsd) || 0;
          const currentOrders = Number(userSnap.data().totalOrders) || 0;

          if (currentBalance < totalChargeUsd) {
            throw new Error('Insufficient USD balance to complete this order.');
          }

          const updatedBalance = Number((currentBalance - totalChargeUsd).toFixed(6));
          const updatedSpent = Number((currentSpent + totalChargeUsd).toFixed(6));

          tx.update(userRef, {
            balanceUsd: updatedBalance,
            totalSpentUsd: updatedSpent,
            totalOrders: currentOrders + 1,
            updatedAt: new Date(now).toISOString(),
          });

          const newOrder: OrderRecord = {
            orderId,
            userId: profile.uid,
            userEmail: profile.email,
            serviceId: activeService.serviceId,
            providerServiceId: activeService.providerServiceId,
            serviceName: activeService.name,
            platform: activeService.platform,
            link: trimmedLink,
            quantity: numericQty,
            ratePer1kUsd: sellingRatePer1k,
            providerRatePer1kUsd: activeService.providerRate,
            costUsd: providerCostUsd,
            chargeUsd: totalChargeUsd,
            profitUsd,
            providerOrderId,
            status: initialStatus,
            startCount: '0',
            remains: String(numericQty),
            createdAt: now,
            updatedAt: now,
          };

          tx.set(orderRef, newOrder);
        });
      } catch (dbErr) {
        handleFirestoreError(dbErr, OperationType.WRITE, `orders/${orderId}`);
      }

      setLink('');
      onToast(
        'success',
        providerOrderId
          ? `Order #${providerOrderId} placed`
          : 'Order submitted to queue',
        `Charged ${formatUsd(totalChargeUsd, 4)} for ${numericQty.toLocaleString()} units.`
      );
      onNavigate('orders');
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

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-slate-400">
          Wallet Balance: <span className="font-mono text-white tabular-nums">{formatUsdCompact(profile.balanceUsd)}</span>
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          Place New Order
        </h1>
      </div>

      {/* Platform Segmented Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800/90">
        <button
          type="button"
          onClick={() => setSelectedPlatform('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
            selectedPlatform === 'all'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          All ({enabledServices.length})
        </button>
        {PLATFORMS.map((p) => {
          const count = enabledServices.filter((s) => s.platform === p.key).length;
          if (count === 0 && !['facebook', 'instagram', 'tiktok', 'youtube', 'telegram'].includes(p.key)) {
            return null;
          }
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => setSelectedPlatform(p.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                selectedPlatform === p.key
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {p.shortLabel} ({count})
            </button>
          );
        })}
      </div>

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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Order Form */}
          <form
            onSubmit={handlePlaceOrder}
            className="lg:col-span-8 glass-surface rounded-2xl p-6 space-y-5"
          >
            {/* Quick service search */}
            <div>
              <label
                htmlFor="order-search"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Search Service or ID
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="order-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Facebook followers, Instagram likes, TikTok views, or service ID..."
                  className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
            </div>

            {/* Category dropdown */}
            <div>
              <label
                htmlFor="order-category"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Category
              </label>
              <select
                id="order-category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 transition-colors"
              >
                {categories.length === 0 ? (
                  <option value="">No categories match your filter</option>
                ) : (
                  categories.map((cat) => (
                    <option key={cat} value={cat} className="bg-slate-950 text-slate-100">
                      {cat}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Service dropdown */}
            <div>
              <label
                htmlFor="order-service"
                className="block text-xs font-medium text-slate-300 mb-1.5"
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
                className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 transition-colors"
              >
                {categoryServices.length === 0 ? (
                  <option value="">No services available</option>
                ) : (
                  categoryServices.map((svc) => {
                    const rate = calculateSellingRate(svc.providerRate, pricing.profitMarginPercent);
                    return (
                      <option
                        key={svc.serviceId}
                        value={svc.serviceId}
                        className="bg-slate-950 text-slate-100"
                      >
                        #{svc.providerServiceId} — {svc.name} — {formatUsd(rate, 4)} / 1K
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            {/* Target Link */}
            <div>
              <label
                htmlFor="order-link"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Target Link
              </label>
              <input
                id="order-link"
                type="url"
                required
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://www.instagram.com/username/ or post URL"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
              />
            </div>

            {/* Quantity */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="order-qty" className="text-xs font-medium text-slate-300">
                  Quantity
                </label>
                {activeService && (
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    Min: {activeService.min.toLocaleString()} · Max: {activeService.max.toLocaleString()}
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
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-100 tabular-nums focus:outline-none focus:border-indigo-500 transition-colors"
              />
            </div>

            {/* Insufficient funds banner */}
            {activeService && totalChargeUsd > 0 && !hasEnoughBalance && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-200 leading-relaxed">
                    Insufficient balance for this order ({formatUsd(totalChargeUsd, 4)} needed ·{' '}
                    {formatUsd(profile.balanceUsd, 4)} available). Add USD funds via bKash or Nagad.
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

            {/* Live Charge Summary & Submit */}
            <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-400">Total Charge (USD)</p>
                <p className="font-mono text-2xl font-bold text-white tabular-nums mt-0.5">
                  {formatUsd(totalChargeUsd, 4)}
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting || !activeService || !isQtyValid || !hasEnoughBalance}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Submitting Order...
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4" />
                    Confirm Order
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Service Specification Sidebar */}
          <div className="lg:col-span-4 glass-surface rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-white">
              Service Details
            </h2>

            {activeService ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-slate-500">
                    {PLATFORM_MAP[activeService.platform]?.label} · ID #{activeService.providerServiceId}
                  </p>
                  <p className="text-sm font-medium text-slate-100 mt-1 leading-snug">
                    {activeService.name}
                  </p>
                </div>

                <dl className="divide-y divide-slate-800/70 text-xs">
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-400">Rate per 1,000</dt>
                    <dd className="font-mono font-semibold text-indigo-300 tabular-nums">
                      {formatUsd(sellingRatePer1k, 4)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-400">Minimum Quantity</dt>
                    <dd className="font-mono text-slate-200 tabular-nums">
                      {activeService.min.toLocaleString()}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-400">Maximum Quantity</dt>
                    <dd className="font-mono text-slate-200 tabular-nums">
                      {activeService.max.toLocaleString()}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-400">Refill Support</dt>
                    <dd className={activeService.refill ? 'text-emerald-400' : 'text-slate-500'}>
                      {activeService.refill ? 'Available' : 'No refill'}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-400">Cancel Support</dt>
                    <dd className={activeService.cancel ? 'text-emerald-400' : 'text-slate-500'}>
                      {activeService.cancel ? 'Supported' : 'Not supported'}
                    </dd>
                  </div>
                </dl>

                <div className="pt-2 space-y-1.5 text-xs text-slate-400">
                  <p className="flex items-center gap-1.5 text-slate-300 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    Before ordering
                  </p>
                  <p className="leading-relaxed">
                    Ensure the target account or post is set to Public. Do not place duplicate
                    orders for the exact same link while a previous order is still in progress.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Select a service on the left to inspect its live rate, quantity bounds, and refill
                eligibility.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
