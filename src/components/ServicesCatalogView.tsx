import { useMemo, useState } from 'react';
import { Search, ShoppingCart, Layers } from 'lucide-react';
import type { PlatformKey, PricingSettings, SmmService } from '../types/smm';
import {
  calculateSellingRate,
  formatUsd,
  PLATFORM_MAP,
  PLATFORMS,
} from '../lib/platforms';

interface ServicesCatalogViewProps {
  services: SmmService[];
  pricing: PricingSettings;
  isAdmin: boolean;
  onOrderService: (serviceId: string) => void;
}

export function ServicesCatalogView({
  services,
  pricing,
  isAdmin,
  onOrderService,
}: ServicesCatalogViewProps) {
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformKey | 'all'>('all');
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(120);

  const enabledServices = useMemo(() => services.filter((s) => s.enabled), [services]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enabledServices.filter((svc) => {
      if (selectedPlatform !== 'all' && svc.platform !== selectedPlatform) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.category.toLowerCase().includes(q) ||
        svc.providerServiceId.toLowerCase().includes(q)
      );
    });
  }, [enabledServices, selectedPlatform, search]);

  // Group cleanly by Platform -> Category for serial structured reading
  const groupedByCategory = useMemo(() => {
    const slice = filtered.slice(0, visibleLimit);
    const groups: { key: string; platform: PlatformKey; category: string; items: SmmService[] }[] =
      [];
    const indexMap = new Map<string, number>();

    for (const svc of slice) {
      const groupKey = `${svc.platform}::${svc.category}`;
      const existingIdx = indexMap.get(groupKey);
      if (existingIdx !== undefined) {
        groups[existingIdx].items.push(svc);
      } else {
        indexMap.set(groupKey, groups.length);
        groups.push({
          key: groupKey,
          platform: svc.platform,
          category: svc.category,
          items: [svc],
        });
      }
    }
    return groups;
  }, [filtered, visibleLimit]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            {enabledServices.length.toLocaleString()} active services · All rates listed in USD per 1,000
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Services Catalog
          </h1>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleLimit(120);
            }}
            placeholder="Filter by service, category, or ID..."
            className="w-full rounded-xl bg-slate-900/90 border border-slate-800 pl-10 pr-4 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </div>
      </div>

      {/* Platform Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800/90">
        <button
          type="button"
          onClick={() => {
            setSelectedPlatform('all');
            setVisibleLimit(120);
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
            selectedPlatform === 'all'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          All Platforms ({enabledServices.length})
        </button>
        {PLATFORMS.map((p) => {
          const count = enabledServices.filter((s) => s.platform === p.key).length;
          if (count === 0) return null;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                setSelectedPlatform(p.key);
                setVisibleLimit(120);
              }}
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

      {groupedByCategory.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center space-y-3">
          <Layers className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No matching services found</p>
          <p className="text-xs text-slate-500">
            {enabledServices.length === 0
              ? 'No services have been synced from the SMM provider yet.'
              : 'Try adjusting your platform tab or search keyword.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByCategory.map((group) => {
            const meta = PLATFORM_MAP[group.platform];
            return (
              <section
                key={group.key}
                className="glass-surface rounded-2xl overflow-hidden"
              >
                <div className="px-6 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 bg-slate-900/50">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`text-xs font-semibold ${meta.accentClass} shrink-0`}>
                      {meta.label}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      /
                    </span>
                    <h2 className="text-sm font-semibold text-white truncate">
                      {group.category}
                    </h2>
                  </div>
                  <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                    {group.items.length} {group.items.length === 1 ? 'service' : 'services'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800/70 text-xs font-medium text-slate-400">
                        <th className="py-2.5 px-6 w-24">ID</th>
                        <th className="py-2.5 px-4">Service Name</th>
                        <th className="py-2.5 px-4 text-right whitespace-nowrap">
                          Rate / 1K (USD)
                        </th>
                        {isAdmin && (
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">
                            Provider Cost
                          </th>
                        )}
                        <th className="py-2.5 px-4 text-right whitespace-nowrap">Min / Max</th>
                        <th className="py-2.5 px-6 text-right w-32">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50 text-xs sm:text-sm">
                      {group.items.map((svc) => {
                        const sellRate = calculateSellingRate(
                          svc.providerRate,
                          pricing.profitMarginPercent
                        );
                        return (
                          <tr
                            key={svc.serviceId}
                            className="hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="py-3 px-6 font-mono text-xs text-slate-400 tabular-nums">
                              #{svc.providerServiceId}
                            </td>
                            <td className="py-3 px-4">
                              <p className="text-slate-100 font-medium leading-snug">{svc.name}</p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {svc.type}
                                {svc.refill ? ' · Refill' : ''}
                                {svc.cancel ? ' · Cancelable' : ''}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-indigo-300 tabular-nums whitespace-nowrap">
                              {formatUsd(sellRate, 4)}
                            </td>
                            {isAdmin && (
                              <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                                {formatUsd(svc.providerRate, 4)}
                              </td>
                            )}
                            <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                              {svc.min.toLocaleString()} / {svc.max.toLocaleString()}
                            </td>
                            <td className="py-3 px-6 text-right">
                              <button
                                type="button"
                                onClick={() => onOrderService(svc.serviceId)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <ShoppingCart className="w-3.5 h-3.5" />
                                Order
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          {filtered.length > visibleLimit && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 120)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                Load more services ({(filtered.length - visibleLimit).toLocaleString()} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
