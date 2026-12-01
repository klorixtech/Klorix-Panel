import React from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Layers,
  ClipboardList,
  Wallet,
  BarChart3,
  RefreshCw,
  Sliders,
  CreditCard,
  PackageCheck,
  Users,
  Database,
  LogOut,
  X,
} from 'lucide-react';
import type { TabKey, UserProfile } from '../types/smm';
import { formatUsdCompact } from '../lib/platforms';
import { KlorixLogoMark } from './AuthScreen';

interface SidebarProps {
  profile: UserProfile;
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  pendingDepositsCount: number;
  servicesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSignOut: () => void;
}

interface NavItem {
  key: TabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  meta?: string;
}

export function Sidebar({
  profile,
  activeTab,
  onSelectTab,
  pendingDepositsCount,
  servicesCount,
  mobileOpen,
  onCloseMobile,
  onSignOut,
}: SidebarProps) {
  const isAdmin = profile.role === 'admin';

  const userItems: NavItem[] = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'new-order', label: 'New Order', icon: ShoppingCart },
    {
      key: 'services',
      label: 'Services',
      icon: Layers,
      meta: servicesCount > 0 ? String(servicesCount) : undefined,
    },
    { key: 'orders', label: 'My Orders', icon: ClipboardList },
    { key: 'add-funds', label: 'Add Funds', icon: Wallet },
  ];

  const adminItems: NavItem[] = [
    { key: 'admin-overview', label: 'Admin Overview', icon: BarChart3 },
    { key: 'admin-provider', label: 'Provider & Sync', icon: RefreshCw },
    { key: 'admin-pricing', label: 'Pricing & Rates', icon: Sliders },
    {
      key: 'admin-deposits',
      label: 'Deposits',
      icon: CreditCard,
      meta: pendingDepositsCount > 0 ? String(pendingDepositsCount) : undefined,
    },
    { key: 'admin-orders', label: 'Manage Orders', icon: PackageCheck },
    { key: 'admin-users', label: 'Users', icon: Users },
    { key: 'admin-firebase', label: 'Firebase & Deploy', icon: Database },
  ];

  const handleNav = (tab: TabKey) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const renderNavSection = (title: string, items: NavItem[]) => (
    <div className="space-y-1">
      <p className="px-3 pb-1.5 text-xs font-medium text-slate-500">{title}</p>
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.key;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => handleNav(item.key)}
            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-indigo-600/18 text-white border border-indigo-500/30'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0 truncate">
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-400' : 'text-slate-500'}`}
              />
              <span className="truncate">{item.label}</span>
            </span>
            {item.meta && (
              <span
                className={`text-xs font-mono tabular-nums shrink-0 ${
                  item.key === 'admin-deposits' ? 'text-amber-400 font-semibold' : 'text-slate-500'
                }`}
              >
                {item.meta}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#0B0F1A] border-r border-slate-800/80 w-[264px]">
      {/* Brand header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/70 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <KlorixLogoMark className="w-8 h-8 shrink-0" />
          <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap">
            Klorix Panel
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* USD Wallet Balance Box */}
      <div className="px-4 py-4 border-b border-slate-800/70 shrink-0">
        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Wallet Balance</span>
            <span className="font-mono text-indigo-400">USD</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-semibold text-white tabular-nums">
              {formatUsdCompact(profile.balanceUsd)}
            </span>
            <button
              type="button"
              onClick={() => handleNav('add-funds')}
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors whitespace-nowrap cursor-pointer"
            >
              + Add Funds
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {renderNavSection('Client Panel', userItems)}
        {isAdmin && renderNavSection('Admin Control', adminItems)}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-slate-800/70 shrink-0 space-y-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-100 truncate">
            {profile.displayName || 'Account'}
          </p>
          <p className="text-xs text-slate-400 truncate mt-0.5">
            {profile.email} · {isAdmin ? 'Admin' : 'Member'}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30">{sidebarContent}</aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
