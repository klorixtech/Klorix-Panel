import type { PlatformKey, SmmService } from '../types/smm';
import { PLATFORMS } from '../lib/platforms';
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
  const counts = new Map<PlatformKey, number>();
  for (const s of services) {
    counts.set(s.platform, (counts.get(s.platform) || 0) + 1);
  }

  const visiblePlatforms = showEmptyPlatforms
    ? PLATFORMS
    : PLATFORMS.filter((p) => (counts.get(p.key) || 0) > 0);

  return (
    <div className="glass-surface rounded-2xl p-3 sm:p-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-9 gap-2">
        {/* Everything Tile */}
        <button
          type="button"
          onClick={() => onSelect('all')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap border ${
            selectedPlatform === 'all'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/50 shadow-lg shadow-indigo-600/20'
              : 'bg-[#121829] hover:bg-[#192138] text-slate-200 border-slate-800/90 hover:border-slate-700'
          }`}
        >
          <PlatformIcon platform="all" className="w-4 h-4 shrink-0" />
          <span className="truncate">Everything</span>
        </button>

        {visiblePlatforms.map((platform) => {
          const count = counts.get(platform.key) || 0;
          const active = selectedPlatform === platform.key;
          return (
            <button
              key={platform.key}
              type="button"
              onClick={() => onSelect(platform.key)}
              title={`${platform.label} (${count} services)`}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap border ${
                active
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/50 shadow-lg shadow-indigo-600/20'
                  : 'bg-[#121829] hover:bg-[#192138] text-slate-200 border-slate-800/90 hover:border-slate-700'
              }`}
            >
              <PlatformIcon
                platform={platform.key}
                className={`w-4 h-4 shrink-0 ${active ? 'text-white' : platform.accentClass}`}
              />
              <span className="truncate">{platform.shortLabel}</span>
              {count > 0 && (
                <span
                  className={`font-mono text-[10px] tabular-nums shrink-0 ${
                    active ? 'text-indigo-100' : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
