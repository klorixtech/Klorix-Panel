import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { BarChart3, Loader2, Menu, PlusCircle, RefreshCw } from 'lucide-react';
import type {
  BrandingSettings,
  DepositRequest,
  OrderRecord,
  PlatformKey,
  PricingSettings,
  ProviderSettings,
  SmmService,
  SyncLog,
  SyncProgress,
  TabKey,
  ToastItem,
  UserProfile,
} from './types/smm';
import {
  auth,
  db,
  DEFAULT_PRICING_SETTINGS,
  ensureUserProfile,
  isPermissionDeniedError,
  testFirestoreConnection,
} from './lib/firebase';
import {
  applyBrandingToDocument,
  DEFAULT_BRANDING_SETTINGS,
  readLocalBrandingCache,
  writeLocalBrandingCache,
} from './lib/branding';
import { formatUsdCompact } from './lib/platforms';
import { syncProviderServices } from './lib/serviceSync';
import { loadCatalogServices } from './lib/catalogStore';
import { runOrderAutoSyncCycle } from './lib/orderAutoSync';
import { smmApiClient } from './lib/apiClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ToastContainer';
import { AuthScreen, KlorixLogoMark } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { FloatingSupportWidget } from './components/FloatingSupportWidget';
import { NewOrderView } from './components/NewOrderView';
import { ServicesCatalogView } from './components/ServicesCatalogView';
import { OrdersView } from './components/OrdersView';
import { AddFundsView } from './components/AddFundsView';
import { ApiDocsView } from './components/ApiDocsView';
import { AdminOverviewView } from './components/admin/AdminOverviewView';
import { AdminProviderSyncView } from './components/admin/AdminProviderSyncView';
import { AdminPricingView } from './components/admin/AdminPricingView';
import { AdminDepositsView } from './components/admin/AdminDepositsView';
import { AdminOrdersView } from './components/admin/AdminOrdersView';
import { AdminUsersView } from './components/admin/AdminUsersView';
import { AdminBrandingSeoView } from './components/admin/AdminBrandingSeoView';
import { AdminFirebaseSetupView } from './components/admin/AdminFirebaseSetupView';

const TAB_LABELS: Record<TabKey, string> = {
  dashboard: 'New Order',
  'new-order': 'New Order',
  services: 'Services Catalog',
  orders: 'My Orders',
  'add-funds': 'Add Funds',
  'api-docs': 'Reseller API',
  'admin-overview': 'Admin / Dashboard',
  'admin-provider': 'Admin / Provider & Sync',
  'admin-pricing': 'Admin / Pricing & Rates',
  'admin-deposits': 'Admin / Deposits',
  'admin-orders': 'Admin / Manage Orders',
  'admin-users': 'Admin / Users',
  'admin-branding': 'Admin / Site, SEO & Support',
  'admin-firebase': 'Admin / Firebase & Deploy',
};

function KlorixAppInner() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [pricing, setPricing] = useState<PricingSettings>(DEFAULT_PRICING_SETTINGS);
  const [branding, setBranding] = useState<BrandingSettings>(() => readLocalBrandingCache());
  const [provider, setProvider] = useState<ProviderSettings>({
    providerName: 'SMMGen',
    apiUrl: 'https://my.smmgen.com/api/v2',
    apiKey: '',
    brandFilterWords: 'SMMGen, smmgen.com, my.smmgen.com',
    brandReplaceWith: '',
    updatedAt: '',
  });
  const [services, setServices] = useState<SmmService[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>('new-order');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [initialOrderPlatform] = useState<PlatformKey | 'all'>('all');
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const autoSyncTriggeredRef = useRef(false);
  const orderSyncBusyRef = useRef(false);
  const latestOrdersRef = useRef<OrderRecord[]>([]);
  const latestProviderRef = useRef<ProviderSettings>(provider);

  useEffect(() => {
    latestOrdersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    latestProviderRef.current = provider;
  }, [provider]);

  const addToast = useCallback(
    (type: ToastItem['type'], title: string, message?: string) => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 5000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Apply dynamic website title, favicon, meta description, OpenGraph & Schema.org SEO
  useEffect(() => {
    applyBrandingToDocument(branding);
  }, [branding]);

  // Subscribe to public website branding & SEO settings even before login
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'settings', 'branding'),
      (snap) => {
        if (snap.exists()) {
          const merged: BrandingSettings = {
            ...DEFAULT_BRANDING_SETTINGS,
            ...(snap.data() as Partial<BrandingSettings>),
          };
          setBranding(merged);
          writeLocalBrandingCache(merged);
        }
      },
      (err) => {
        if (!isPermissionDeniedError(err)) console.error(err);
      }
    );
    return () => unsub();
  }, []);

  // Boot Firestore connectivity verification
  useEffect(() => {
    testFirestoreConnection().then((res) => {
      if (res.offline) {
        addToast(
          'warning',
          'Firestore offline',
          'Could not reach klorix-panel Firestore server. Check your internet connection.'
        );
      }
    });
  }, [addToast]);

  // Listen to Firebase Auth state & atomically bootstrap first user as Admin
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setProfileError(null);

      if (!user) {
        setProfile(null);
        setServices([]);
        setOrders([]);
        setDeposits([]);
        setAllUsers([]);
        setSyncLogs([]);
        setAuthReady(true);
        return;
      }

      try {
        const { profile: ensured, isFirstAdminClaim } = await ensureUserProfile(user);
        setProfile(ensured);
        if (ensured.role === 'admin') {
          setActiveTab('admin-overview');
        }
        if (isFirstAdminClaim) {
          addToast(
            'success',
            'Administrator access granted',
            'As the first account registered on Klorix Panel, you have full Admin control.'
          );
        }
      } catch (err) {
        console.error('Failed to bootstrap profile:', err);
        const msg = isPermissionDeniedError(err)
          ? 'Firestore security rules blocked profile creation on klorix-panel. Please publish the Klorix Panel firestore.rules in Firebase Console.'
          : err instanceof Error
            ? err.message
            : 'Unable to initialize your user profile.';
        setProfileError(msg);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [addToast]);

  // Live Firestore subscriptions once authenticated & profile ready
  useEffect(() => {
    if (!firebaseUser || !profile) return;

    const uid = firebaseUser.uid;
    const isAdmin = profile.role === 'admin';
    const unsubs: (() => void)[] = [];

    // 1. Live User Profile (balanceUsd & role updates instantaneously)
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserProfile);
          }
        },
        (err) => {
          if (!isPermissionDeniedError(err)) console.error(err);
        }
      )
    );

    // 2. Live Pricing Settings (USD/BDT rate, profit margin %, bKash/Nagad, auto-sync)
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'pricing'),
        (snap) => {
          if (snap.exists()) {
            setPricing({ ...DEFAULT_PRICING_SETTINGS, ...(snap.data() as Partial<PricingSettings>) });
          }
        },
        (err) => {
          if (!isPermissionDeniedError(err)) console.error(err);
        }
      )
    );

    // 3. Services Catalog is loaded cleanly via compact `catalogChunks` + localStorage cache
    // (reduces Firestore reads from 8,000+ per page load down to 0-14 reads!)

    // 4. Orders (All orders for Admin, strictly own orders for Member)
    const ordersQuery = isAdmin
      ? collection(db, 'orders')
      : query(collection(db, 'orders'), where('userId', '==', uid));
    unsubs.push(
      onSnapshot(
        ordersQuery,
        (snap) => {
          const list: OrderRecord[] = [];
          snap.forEach((docSnap) => list.push(docSnap.data() as OrderRecord));
          list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          setOrders(list);
        },
        (err) => {
          if (!isPermissionDeniedError(err)) console.error(err);
        }
      )
    );

    // 5. Deposits (All deposits for Admin, strictly own deposits for Member)
    const depositsQuery = isAdmin
      ? collection(db, 'deposits')
      : query(collection(db, 'deposits'), where('userId', '==', uid));
    unsubs.push(
      onSnapshot(
        depositsQuery,
        (snap) => {
          const list: DepositRequest[] = [];
          snap.forEach((docSnap) => list.push(docSnap.data() as DepositRequest));
          list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          setDeposits(list);
        },
        (err) => {
          if (!isPermissionDeniedError(err)) console.error(err);
        }
      )
    );

    // 6. Admin-only subscriptions (Provider credentials, Users list, Sync logs)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          doc(db, 'settings', 'provider'),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as ProviderSettings;
              setProvider(data);
              // Keep local runtime proxy primed for immediate orders during session
              if (data.apiUrl && data.apiKey) {
                smmApiClient.registerRuntimeConfig(data.apiUrl, data.apiKey).catch(() => {});
              }
            }
          },
          (err) => {
            if (!isPermissionDeniedError(err)) console.error(err);
          }
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            const list: UserProfile[] = [];
            snap.forEach((docSnap) => list.push(docSnap.data() as UserProfile));
            list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setAllUsers(list);
          },
          (err) => {
            if (!isPermissionDeniedError(err)) console.error(err);
          }
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'syncLogs'),
          (snap) => {
            const list: SyncLog[] = [];
            snap.forEach((docSnap) => list.push(docSnap.data() as SyncLog));
            list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            setSyncLogs(list);
          },
          (err) => {
            if (!isPermissionDeniedError(err)) console.error(err);
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, profile?.uid, profile?.role]);

  // Quota-safe Services Catalog loader (0 Firestore reads on cache hit, ~14 reads when Admin syncs)
  useEffect(() => {
    if (!firebaseUser || !profile) return;
    let cancelled = false;

    loadCatalogServices(pricing.lastSyncedAt || undefined)
      .then((list) => {
        if (!cancelled) {
          setServices(list);
        }
      })
      .catch((err) => {
        if (!cancelled && !isPermissionDeniedError(err)) {
          console.error('Failed to load catalog chunks:', err);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, profile?.uid, pricing.lastSyncedAt]);

  // Automatic Scheduled Price & Catalog Sync every N days when Admin opens panel
  useEffect(() => {
    if (!profile || profile.role !== 'admin') return;
    if (!pricing.autoSyncEnabled || !pricing.lastSyncedAt) return;
    if (autoSyncTriggeredRef.current || syncProgress?.active) return;

    const intervalMs = Math.max(1, pricing.autoSyncIntervalDays) * 24 * 60 * 60 * 1000;
    const elapsed = Date.now() - pricing.lastSyncedAt;

    if (elapsed >= intervalMs && (provider.apiKey || provider.apiUrl)) {
      autoSyncTriggeredRef.current = true;
      addToast(
        'info',
        'Scheduled auto-sync started',
        `Refreshing provider prices and cleaning discontinued services (${pricing.autoSyncIntervalDays}-day interval).`
      );

      syncProviderServices({
        apiUrl: provider.apiUrl || undefined,
        apiKey: provider.apiKey || undefined,
        brandFilterWords: provider.brandFilterWords,
        brandReplaceWith: provider.brandReplaceWith,
        triggeredBy: `Auto-Sync (${profile.email})`,
        triggerType: 'auto',
        removeDiscontinued: true,
        onProgress: setSyncProgress,
      })
        .then((res) => {
          setServices(res.services);
          addToast(
            'success',
            'Scheduled auto-sync complete',
            `${res.total.toLocaleString()} services synced (+${res.added} new, ${res.updated} updated, -${res.removed} removed).`
          );
        })
        .catch(() => {
          setSyncProgress(null);
        });
    }
  }, [profile, pricing, provider, syncProgress?.active, addToast]);

  // Automatic Background Order Retry (Pending orders awaiting provider funds) & Live Provider Status Mirroring
  useEffect(() => {
    if (!profile) return;
    const isAdminUser = profile.role === 'admin';
    const intervalMs = 45_000;

    const tick = async () => {
      if (orderSyncBusyRef.current) return;
      const currentOrders = latestOrdersRef.current;
      if (currentOrders.length === 0) return;

      orderSyncBusyRef.current = true;
      try {
        const res = await runOrderAutoSyncCycle({
          orders: currentOrders,
          isAdmin: isAdminUser,
          provider: latestProviderRef.current,
          maxBatch: isAdminUser ? 25 : 15,
        });
        if (isAdminUser && res.dispatched > 0) {
          addToast(
            'success',
            `${res.dispatched} pending order${res.dispatched > 1 ? 's' : ''} confirmed`,
            'Auto-retry successfully dispatched waiting orders to the SMM provider.'
          );
        }
        if (isAdminUser && res.canceledRefunded > 0) {
          addToast(
            'info',
            `${res.canceledRefunded} canceled order${res.canceledRefunded > 1 ? 's' : ''} refunded`,
            'Automatically refunded client USD wallet for provider-canceled orders.'
          );
        }
      } catch {
        // Silently retry on next interval
      } finally {
        orderSyncBusyRef.current = false;
      }
    };

    // Initial check 3s after login, then every 30s
    const bootTimer = setTimeout(() => {
      void tick();
    }, 3_000);
    const loop = setInterval(() => {
      void tick();
    }, intervalMs);

    return () => {
      clearTimeout(bootTimer);
      clearInterval(loop);
    };
  }, [profile?.uid, profile?.role, addToast]);

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveTab('new-order');
    addToast('info', 'Signed out', `You have been signed out of ${branding.siteName || 'Klorix Panel'}.`);
  };

  const handleOrderFromCatalog = (serviceId: string) => {
    setPreselectedServiceId(serviceId);
    setActiveTab('new-order');
  };

  // Loading Splash
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#07090F] flex flex-col items-center justify-center gap-4 text-slate-300">
        <KlorixLogoMark className="w-12 h-12" branding={branding} />
        <div className="flex items-center gap-2 text-sm font-medium text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
          <span>Loading {branding.siteName || 'Klorix Panel'}...</span>
        </div>
      </div>
    );
  }

  // Unauthenticated View
  if (!firebaseUser) {
    return (
      <>
        <AuthScreen branding={branding} onAuthNotice={addToast} />
        <FloatingSupportWidget branding={branding} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Profile Initialization Error Recovery (e.g. Firestore rules not yet published on klorix-panel)
  if (profileError || !profile) {
    return (
      <div className="min-h-screen bg-[#07090F] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full glass-surface rounded-2xl p-8 space-y-5">
          <h1 className="font-display text-xl font-bold text-white">
            Firestore Setup Needed on klorix-panel
          </h1>
          <p className="text-sm text-rose-300 leading-relaxed">
            {profileError || 'Could not load your user profile from Firestore.'}
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Open your Firebase Console for project <span className="font-mono text-indigo-300">klorix-panel</span>,
            ensure Cloud Firestore is created, and publish the <span className="font-mono text-slate-200">firestore.rules</span>{' '}
            included in this repository.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  const isAdmin = profile.role === 'admin';
  const myOrders = isAdmin ? orders.filter((o) => o.userId === profile.uid) : orders;
  const myDeposits = isAdmin ? deposits.filter((d) => d.userId === profile.uid) : deposits;
  const pendingDepositsCount = deposits.filter((d) => d.status === 'pending').length;

  // Guard admin tabs for members; remove Add Funds for Admin & land Admin on Admin Dashboard
  const safeTab: TabKey =
    !isAdmin && activeTab.startsWith('admin-')
      ? 'new-order'
      : isAdmin && activeTab === 'add-funds'
        ? 'admin-overview'
        : activeTab === 'dashboard'
          ? isAdmin
            ? 'admin-overview'
            : 'new-order'
          : activeTab;

  return (
    <div className="min-h-screen bg-[#07090F] text-slate-100 w-full overflow-x-hidden">
      <Sidebar
        profile={profile}
        branding={branding}
        activeTab={safeTab}
        onSelectTab={setActiveTab}
        pendingDepositsCount={pendingDepositsCount}
        servicesCount={services.filter((s) => s.enabled).length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        onSignOut={handleSignOut}
      />

      {/* Full-Width Edge-to-Edge Main Content Shell */}
      <div
        className={`min-h-screen flex flex-col transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[252px]'
        }`}
      >
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-[#07090F]/90 backdrop-blur-md border-b border-slate-800/80 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <KlorixLogoMark className="lg:hidden w-6 h-6" branding={branding} />
            <span className="text-sm font-semibold text-slate-200 truncate">
              {TAB_LABELS[safeTab]}
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
            {syncProgress?.active && (
              <button
                type="button"
                onClick={() => setActiveTab('admin-provider')}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs text-indigo-300 hover:text-indigo-200 font-mono tabular-nums cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Syncing {syncProgress.processed}/{syncProgress.total}
              </button>
            )}

            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('admin-overview')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('new-order')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Free Order
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('add-funds')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/20 border border-indigo-500/35 text-xs font-mono font-semibold text-indigo-200 hover:bg-indigo-600/30 transition-colors tabular-nums cursor-pointer whitespace-nowrap"
                >
                  USD {formatUsdCompact(profile.balanceUsd)}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('new-order')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  New Order
                </button>
              </>
            )}
          </div>
        </header>

        {/* Full-Width Responsive Active View Viewport (Zero Empty Left/Right Dead Space) */}
        <main className="flex-1 w-full px-3 sm:px-5 lg:px-6 py-4 sm:py-5">
          {safeTab === 'new-order' && (
            <NewOrderView
              profile={profile}
              pricing={pricing}
              branding={branding}
              services={services}
              initialPlatform={initialOrderPlatform}
              preselectedServiceId={preselectedServiceId}
              onClearPreselect={() => setPreselectedServiceId(null)}
              onNavigate={setActiveTab}
              onToast={addToast}
            />
          )}

          {safeTab === 'services' && (
            <ServicesCatalogView
              services={services}
              pricing={pricing}
              isAdmin={isAdmin}
              onOrderService={handleOrderFromCatalog}
            />
          )}

          {safeTab === 'orders' && <OrdersView orders={myOrders} onToast={addToast} />}

          {safeTab === 'add-funds' && (
            <AddFundsView
              profile={profile}
              pricing={pricing}
              deposits={myDeposits}
              onToast={addToast}
            />
          )}

          {safeTab === 'api-docs' && (
            <ApiDocsView profile={profile} pricing={pricing} onToast={addToast} />
          )}

          {safeTab === 'admin-overview' && isAdmin && (
            <AdminOverviewView
              pricing={pricing}
              services={services}
              allOrders={orders}
              allDeposits={deposits}
              allUsers={allUsers}
              onNavigate={setActiveTab}
            />
          )}

          {safeTab === 'admin-provider' && isAdmin && (
            <AdminProviderSyncView
              profile={profile}
              pricing={pricing}
              provider={provider}
              services={services}
              syncLogs={syncLogs}
              syncProgress={syncProgress}
              onSyncProgress={setSyncProgress}
              onServicesUpdated={setServices}
              onToast={addToast}
            />
          )}

          {safeTab === 'admin-pricing' && isAdmin && (
            <AdminPricingView pricing={pricing} onToast={addToast} />
          )}

          {safeTab === 'admin-deposits' && isAdmin && (
            <AdminDepositsView profile={profile} deposits={deposits} onToast={addToast} />
          )}

          {safeTab === 'admin-orders' && isAdmin && (
            <AdminOrdersView orders={orders} provider={provider} onToast={addToast} />
          )}

          {safeTab === 'admin-users' && isAdmin && (
            <AdminUsersView currentAdmin={profile} users={allUsers} onToast={addToast} />
          )}

          {safeTab === 'admin-branding' && isAdmin && (
            <AdminBrandingSeoView
              branding={branding}
              onBrandingSaved={(next) => {
                setBranding(next);
                writeLocalBrandingCache(next);
              }}
              onToast={addToast}
            />
          )}

          {safeTab === 'admin-firebase' && isAdmin && (
            <AdminFirebaseSetupView onToast={addToast} />
          )}
        </main>
      </div>

      <FloatingSupportWidget branding={branding} />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KlorixAppInner />
    </ErrorBoundary>
  );
}
