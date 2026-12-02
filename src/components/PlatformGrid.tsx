import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { PlatformKey, SmmService } from '../types/smm';
import { PLATFORM_MAP, PLATFORMS, resolveServicePlatform } from '../lib/platforms';
import { PlatformIcon } from './PlatformIcon';

interface PlatformGridProps {
  services: SmmService[];
  selectedPlatform: PlatformKey | 'all';
  onSelect: (platform: PlatformKey | 'all') => void;
  showEmptyPlatforms?: boolean;
}

export function PlatformGrid({
  services,
  selectedPlatform,
  onSelect,
  showEmptyPlatforms = true,
}: PlatformGridProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const counts = new Map<PlatformKey, number>();
  for (const s of services) {
    const p = resolveServicePlatform(s);
    counts.set(p, (counts.get(p) || 0) + 1);
  }

  const visiblePlatforms = showEmptyPlatforms
    ? PLATFORMS
    : PLATFORMS.filter((p) => (counts.get(p.key) || 0) > 0);

  // Mobile displays 16 compact icon tiles (Everything + 15 platforms) in 4x4 grid, expandable via "All platforms"
  const mobileSlice = mobileExpanded ? visiblePlatforms : visiblePlatforms.slice(0, 15);
  const hasMoreMobile = visiblePlatforms.length > 15;

  const activeLabel =
    selectedPlatform === 'all'
      ? 'Everything'
      : PLATFORM_MAP[selectedPlatform]?.label || selectedPlatform;

  return (
    <div className="glass-surface rounded-2xl p-3 sm:p-4 w-full">
      {/* Desktop & Tablet Grid: Icon + Platform Name Only (Zero count clutter) */}
      <div className="hidden sm:grid sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-2">
        <button
          type="button"
          onClick={() => onSelect('all')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap border ${
            selectedPlatform === 'all'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/50 shadow-md shadow-indigo-600/20'
              : 'bg-[#121829] hover:bg-[#19223a] text-slate-100 border-slate-800/90 hover:border-slate-700'
          }`}
        >
          <PlatformIcon platform="all" className="w-4 h-4 shrink-0" />
          <span className="truncate">Everything</span>
        </button>

        {visiblePlatforms.map((platform) => {
          const active = selectedPlatform === platform.key;
          return (
            <button
              key={platform.key}
              type="button"
              onClick={() => onSelect(platform.key)}
              title={platform.label}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap border ${
                active
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/50 shadow-md shadow-indigo-600/20'
                  : 'bg-[#121829] hover:bg-[#19223a] text-slate-100 border-slate-800/90 hover:border-slate-700'
              }`}
            >
              <PlatformIcon
                platform={platform.key}
                className={`w-4 h-4 shrink-0 ${active ? 'text-white' : platform.accentClass}`}
              />
              <span className="truncate">{platform.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile Grid (< sm): Clean 4-Column Icon Tiles + "All platforms" toggle (matching mobile layout) */}
      <div className="sm:hidden space-y-2.5">
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onSelect('all')}
            aria-label="Everything"
            className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl transition-all cursor-pointer border ${
              selectedPlatform === 'all'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/50 shadow-md shadow-indigo-600/20'
                : 'bg-[#121829] active:bg-[#19223a] text-slate-100 border-slate-800/90'
            }`}
          >
            <PlatformIcon platform="all" className="w-5 h-5" />
          </button>

          {mobileSlice.map((platform) => {
            const active = selectedPlatform === platform.key;
            return (
              <button
                key={platform.key}
                type="button"
                onClick={() => onSelect(platform.key)}
                aria-label={platform.label}
                title={platform.label}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl transition-all cursor-pointer border ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/50 shadow-md shadow-indigo-600/20'
                    : 'bg-[#121829] active:bg-[#19223a] text-slate-100 border-slate-800/90'
                }`}
              >
                <PlatformIcon
                  platform={platform.key}
                  className={`w-5 h-5 ${active ? 'text-white' : platform.accentClass}`}
                />
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-400 truncate">
            Selected: <strong className="text-white font-semibold">{activeLabel}</strong>
          </span>
          {hasMoreMobile && (
            <button
              type="button"
              onClick={() => setMobileExpanded((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#121829] hover:bg-[#19223a] border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
            >
              <span>{mobileExpanded ? 'Show less' : 'All platforms'}</span>
              {mobileExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
