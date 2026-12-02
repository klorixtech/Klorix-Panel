import React from 'react';
import {
  ShoppingCart,
  Layers,
  ClipboardList,
  Wallet,
  Code2,
  BarChart3,
  RefreshCw,
  Sliders,
  CreditCard,
  PackageCheck,
  Users,
  Database,
  Palette,
  LogOut,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import type { BrandingSettings, TabKey, UserProfile } from '../types/smm';
import { formatUsdCompact } from '../lib/platforms';
import { KlorixLogoMark, KlorixWordmark } from './AuthScreen';

interface SidebarProps {
  profile: UserProfile;
  branding: BrandingSettings;
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  pendingDepositsCount: number;
  servicesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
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
  branding,
  activeTab,
  onSelectTab,
  pendingDepositsCount,
  servicesCount,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
  onSignOut,
}: SidebarProps) {
  const isAdmin = profile.role === 'admin';

  // Standard Member navigation
  const memberItems: NavItem[] = [
    { key: 'new-order', label: 'New Order', icon: ShoppingCart },
    {
      key: 'services',
      label: 'Services',
      icon: Layers,
      meta: servicesCount > 0 ? String(servicesCount) : undefined,
    },
    { key: 'orders', label: 'My Orders', icon: ClipboardList },
    { key: 'add-funds', label: 'Add Funds', icon: Wallet },
    { key: 'api-docs', label: 'Reseller API', icon: Code2 },
  ];

  // Dedicated Admin Panel navigation (Admin Dashboard first, NO Add Funds)
  const adminItems: NavItem[] = [
    { key: 'admin-overview', label: 'Admin Dashboard', icon: BarChart3 },
    { key: 'admin-orders', label: 'Manage Orders', icon: PackageCheck },
    {
      key: 'admin-deposits',
      label: 'Deposits',
      icon: CreditCard,
      meta: pendingDepositsCount > 0 ? String(pendingDepositsCount) : undefined,
    },
    { key: 'admin-provider', label: 'Provider & Sync', icon: RefreshCw },
    { key: 'admin-pricing', label: 'Pricing & Rates', icon: Sliders },
    { key: 'admin-users', label: 'Users', icon: Users },
    { key: 'admin-branding', label: 'Site, SEO & Support', icon: Palette },
    { key: 'admin-firebase', label: 'Firebase & Deploy', icon: Database },
  ];

  // Admin Quick Ordering Tools (Free ordering without Add Funds)
  const adminQuickTools: NavItem[] = [
    { key: 'new-order', label: 'Place Free Order', icon: ShoppingCart },
    {
      key: 'services',
      label: 'Services',
      icon: Layers,
      meta: servicesCount > 0 ? String(servicesCount) : undefined,
    },
    { key: 'orders', label: 'My Orders', icon: ClipboardList },
  ];

  const handleNav = (tab: TabKey) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const initials = (profile.displayName || profile.email || 'K')
    .slice(0, 2)
    .toUpperCase();

  const renderNavSection = (title: string, items: NavItem[], isCompact: boolean) => (
    <div className="space-y-1">
      {!isCompact && (
        <p className="px-3 pb-1.5 text-[11px] font-semibold text-slate-500 tracking-wide">
          {title}
        </p>
      )}
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.key;
        return (
          <button
            key={item.key}
            type="button"
            title={isCompact ? item.label : undefined}
            onClick={() => handleNav(item.key)}
            className={`w-full flex items-center ${
              isCompact ? 'justify-center px-2' : 'justify-between px-3'
            } gap-2.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/20'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0 truncate">
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`}
              />
              {!isCompact && <span className="truncate">{item.label}</span>}
            </span>
            {!isCompact && item.meta && (
              <span
                className={`text-xs font-mono tabular-nums shrink-0 ${
                  active
                    ? 'text-indigo-100 font-semibold'
                    : item.key === 'admin-deposits'
                      ? 'text-amber-400 font-semibold'
                      : 'text-slate-500'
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

  const buildSidebarContent = (isCompact: boolean) => (
    <div
      className={`h-full flex flex-col bg-[#0B0F1A] border-r border-slate-800/80 transition-all duration-200 relative ${
        isCompact ? 'w-[76px]' : 'w-[252px]'
      }`}
    >
      {/* Desktop Collapse Toggle Button */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
        className="hidden lg:flex items-center justify-center w-6 h-6 rounded-full bg-[#141B2D] hover:bg-indigo-600 border border-slate-700 text-slate-300 hover:text-white absolute -right-3 top-5 z-40 transition-colors cursor-pointer shadow-md"
      >
        {isCompact ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
      </button>

      {/* Brand Header */}
      <div
        className={`h-16 flex items-center border-b border-slate-800/70 shrink-0 ${
          isCompact ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {isCompact ? (
          <KlorixLogoMark className="w-8 h-8" branding={branding} />
        ) : (
          <KlorixWordmark className="h-7" branding={branding} />
        )}
        {!isCompact && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Compact Profile Card (Admin sees Free Admin badge; Members see USD Balance) */}
      <div className={`${isCompact ? 'px-2 py-3' : 'px-3.5 py-3.5'} border-b border-slate-800/70 shrink-0`}>
        {isCompact ? (
          isAdmin ? (
            <button
              type="button"
              onClick={() => handleNav('admin-overview')}
              title="Administrator Panel — Free Order Access"
              className="w-full py-2 rounded-xl bg-indigo-600/20 border border-indigo-500/35 flex items-center justify-center text-indigo-300 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('add-funds')}
              title={`Balance: ${formatUsdCompact(profile.balanceUsd)} USD`}
              className="w-full py-2 rounded-xl bg-slate-900 border border-slate-800 text-center font-mono text-[10px] font-bold text-amber-400 tabular-nums cursor-pointer"
            >
              ${profile.balanceUsd.toFixed(2)}
            </button>
          )
        ) : (
          <div className="rounded-xl bg-[#111728] border border-slate-800/90 p-3.5 text-center space-y-2">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName || 'Profile'}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-12 h-12 rounded-full object-cover mx-auto ring-2 ring-indigo-500/40"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 mx-auto flex items-center justify-center font-display font-bold text-sm text-white">
                {initials}
              </div>
            )}
            <div>
              {isAdmin ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold">
                  <ShieldCheck className="w-3 h-3" />
                  Admin · Free Access
                </span>
              ) : (
                <span className="inline-block px-3 py-0.5 rounded-md bg-amber-400 text-slate-950 font-mono text-xs font-bold tabular-nums">
                  {formatUsdCompact(profile.balanceUsd)}
                </span>
              )}
              <p className="text-xs font-semibold text-white truncate mt-1.5">
                {profile.displayName || profile.email.split('@')[0]}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {isAdmin ? 'Administrator' : 'Member'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Navigation Links */}
      <nav className={`flex-1 overflow-y-auto ${isCompact ? 'px-2' : 'px-3'} py-4 space-y-5`}>
        {isAdmin ? (
          <>
            {renderNavSection('Admin Panel', adminItems, isCompact)}
            {renderNavSection('Free Order Tools', adminQuickTools, isCompact)}
          </>
        ) : (
          renderNavSection('Client Panel', memberItems, isCompact)
        )}
      </nav>

      {/* Sign Out Footer */}
      <div className={`${isCompact ? 'p-2' : 'p-3.5'} border-t border-slate-800/70 shrink-0`}>
        <button
          type="button"
          onClick={onSignOut}
          title={isCompact ? 'Sign Out' : undefined}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!isCompact && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30">
        {buildSidebarContent(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{buildSidebarContent(false)}</div>
        </div>
      )}
    </>
  );
}
