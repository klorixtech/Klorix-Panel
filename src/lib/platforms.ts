import type { PlatformKey } from '../types/smm';

export interface PlatformMeta {
  key: PlatformKey;
  label: string;
  shortLabel: string;
  accentClass: string;
  keywords: string[];
}

export const PLATFORMS: PlatformMeta[] = [
  {
    key: 'instagram',
    label: 'Instagram',
    shortLabel: 'Instagram',
    accentClass: 'text-pink-400',
    keywords: ['instagram', 'insta', 'ig ', 'ig-', 'ig_', 'igtv', 'instagram.com'],
  },
  {
    key: 'facebook',
    label: 'Facebook',
    shortLabel: 'Facebook',
    accentClass: 'text-blue-400',
    keywords: ['facebook', 'fb ', 'fb-', 'fb_', 'fb.', 'facebook.com', 'page likes', 'fb reels'],
  },
  {
    key: 'youtube',
    label: 'YouTube',
    shortLabel: 'YouTube',
    accentClass: 'text-red-400',
    keywords: ['youtube', 'yt ', 'yt-', 'shorts', 'watch time', 'youtube.com', 'youtu.be'],
  },
  {
    key: 'twitter',
    label: 'Twitter / X',
    shortLabel: 'Twitter',
    accentClass: 'text-sky-300',
    keywords: ['twitter', 'tweet', 'retweet', 'x.com', 'x followers', 'x likes', 'x views'],
  },
  {
    key: 'spotify',
    label: 'Spotify',
    shortLabel: 'Spotify',
    accentClass: 'text-emerald-400',
    keywords: ['spotify', 'apple music', 'audiomack', 'deezer'],
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    accentClass: 'text-cyan-400',
    keywords: ['tiktok', 'tik tok', 'tik-tok', 'tt ', 'tiktok.com'],
  },
  {
    key: 'telegram',
    label: 'Telegram',
    shortLabel: 'Telegram',
    accentClass: 'text-sky-400',
    keywords: ['telegram', 'tg ', 't.me', 'channel members'],
  },
  {
    key: 'linkedin',
    label: 'LinkedIn',
    shortLabel: 'LinkedIn',
    accentClass: 'text-blue-300',
    keywords: ['linkedin', 'linked in'],
  },
  {
    key: 'discord',
    label: 'Discord',
    shortLabel: 'Discord',
    accentClass: 'text-indigo-400',
    keywords: ['discord', 'server boost', 'nitro'],
  },
  {
    key: 'threads',
    label: 'Threads',
    shortLabel: 'Threads',
    accentClass: 'text-slate-200',
    keywords: ['threads', 'threads.net'],
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    shortLabel: 'WhatsApp',
    accentClass: 'text-green-400',
    keywords: ['whatsapp', 'wa channel'],
  },
  {
    key: 'snapchat',
    label: 'Snapchat',
    shortLabel: 'Snapchat',
    accentClass: 'text-yellow-300',
    keywords: ['snapchat', 'snap '],
  },
  {
    key: 'twitch',
    label: 'Twitch',
    shortLabel: 'Twitch',
    accentClass: 'text-purple-400',
    keywords: ['twitch', 'kick '],
  },
  {
    key: 'pinterest',
    label: 'Pinterest',
    shortLabel: 'Pinterest',
    accentClass: 'text-rose-400',
    keywords: ['pinterest', 'pin '],
  },
  {
    key: 'soundcloud',
    label: 'SoundCloud',
    shortLabel: 'SoundCloud',
    accentClass: 'text-orange-400',
    keywords: ['soundcloud'],
  },
  {
    key: 'reddit',
    label: 'Reddit',
    shortLabel: 'Reddit',
    accentClass: 'text-orange-300',
    keywords: ['reddit', 'upvote', 'subreddit'],
  },
  {
    key: 'website',
    label: 'Website Traffic',
    shortLabel: 'Website Traffic',
    accentClass: 'text-teal-300',
    keywords: ['website traffic', 'web traffic', 'google traffic', 'seo', 'organic traffic', 'visitors'],
  },
  {
    key: 'other',
    label: 'Others',
    shortLabel: 'Others',
    accentClass: 'text-slate-300',
    keywords: [],
  },
];

export const PLATFORM_MAP: Record<PlatformKey, PlatformMeta> = PLATFORMS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<PlatformKey, PlatformMeta>
);

export function emptyPlatformCounts(): Record<PlatformKey, number> {
  return {
    instagram: 0,
    facebook: 0,
    youtube: 0,
    twitter: 0,
    spotify: 0,
    tiktok: 0,
    telegram: 0,
    linkedin: 0,
    discord: 0,
    threads: 0,
    whatsapp: 0,
    snapchat: 0,
    twitch: 0,
    pinterest: 0,
    soundcloud: 0,
    reddit: 0,
    website: 0,
    other: 0,
  };
}

/**
 * Classifies an SMM provider service into a clean platform section
 * (Instagram, Facebook, YouTube, Twitter, Spotify, TikTok, Telegram, LinkedIn, etc.).
 */
export function detectPlatform(category: string, name: string): PlatformKey {
  const haystack = `${category} ${name}`.toLowerCase();

  if (/\b(instagram|insta|ig|igtv)\b|instagram/i.test(haystack)) return 'instagram';
  if (/\b(facebook|fb)\b|facebook/i.test(haystack)) return 'facebook';
  if (/\b(youtube|yt)\b|youtube/i.test(haystack)) return 'youtube';
  if (/\b(tiktok|tik\s?tok)\b|tiktok/i.test(haystack)) return 'tiktok';
  if (/\b(telegram|tg)\b|telegram/i.test(haystack)) return 'telegram';
  if (/\b(twitter|tweet|retweet)\b|\bx\s+(followers|likes|views|retweets|comments|impressions)\b/i.test(haystack)) {
    return 'twitter';
  }
  if (/\b(spotify|apple\s?music|deezer|audiomack)\b|spotify/i.test(haystack)) return 'spotify';
  if (/\b(linkedin)\b|linkedin/i.test(haystack)) return 'linkedin';
  if (/\b(discord)\b|discord/i.test(haystack)) return 'discord';
  if (/\b(threads)\b|threads\.net/i.test(haystack)) return 'threads';
  if (/\b(whatsapp)\b|whatsapp/i.test(haystack)) return 'whatsapp';
  if (/\b(snapchat)\b|snapchat/i.test(haystack)) return 'snapchat';
  if (/\b(twitch|kick)\b|twitch/i.test(haystack)) return 'twitch';
  if (/\b(pinterest)\b|pinterest/i.test(haystack)) return 'pinterest';
  if (/\b(soundcloud)\b|soundcloud/i.test(haystack)) return 'soundcloud';
  if (/\b(reddit|subreddit)\b|reddit/i.test(haystack)) return 'reddit';
  if (/\b(website\s?traffic|web\s?traffic|seo|google\s?traffic)\b/i.test(haystack)) return 'website';

  for (const p of PLATFORMS) {
    if (p.key === 'other') continue;
    if (p.keywords.some((kw) => haystack.includes(kw))) {
      return p.key;
    }
  }

  return 'other';
}

export function calculateSellingRate(providerRate: number, profitMarginPercent: number): number {
  const safeBase = Number.isFinite(providerRate) && providerRate >= 0 ? providerRate : 0;
  const safeMargin = Number.isFinite(profitMarginPercent) && profitMarginPercent >= 0 ? profitMarginPercent : 0;
  return Number((safeBase * (1 + safeMargin / 100)).toFixed(6));
}

export function calculateOrderCharge(quantity: number, ratePer1kUsd: number): number {
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const safeRate = Number.isFinite(ratePer1kUsd) && ratePer1kUsd >= 0 ? ratePer1kUsd : 0;
  return Number(((safeQty / 1000) * safeRate).toFixed(6));
}

export function formatUsd(amount: number, decimals = 4): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: Math.min(2, decimals),
    maximumFractionDigits: decimals,
  })}`;
}

export function formatUsdCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`;
}

export function formatBdt(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `৳${safe.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function bdtToUsd(bdt: number, usdToBdtRate: number): number {
  if (!Number.isFinite(bdt) || !Number.isFinite(usdToBdtRate) || usdToBdtRate <= 0) {
    return 0;
  }
  return Number((bdt / usdToBdtRate).toFixed(4));
}

export function usdToBdt(usd: number, usdToBdtRate: number): number {
  if (!Number.isFinite(usd) || !Number.isFinite(usdToBdtRate) || usdToBdtRate <= 0) {
    return 0;
  }
  return Number((usd * usdToBdtRate).toFixed(2));
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  return cleaned || `id_${Date.now()}`;
}

export function formatTimestamp(ts: number | string | undefined): string {
  if (!ts) return '—';
  const date = typeof ts === 'number' ? new Date(ts) : new Date(ts);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getStatusStyle(status: string): { textClass: string; label: string } {
  const s = status.toLowerCase();
  if (s === 'completed' || s === 'approved' || s === 'success') {
    return { textClass: 'text-emerald-400', label: status };
  }
  if (s === 'in progress' || s === 'processing') {
    return { textClass: 'text-indigo-400', label: status };
  }
  if (s === 'pending' || s === 'queued' || s === 'partial') {
    return { textClass: 'text-amber-400', label: status };
  }
  if (s === 'canceled' || s === 'cancelled' || s === 'rejected' || s === 'refunded' || s === 'error') {
    return { textClass: 'text-rose-400', label: status };
  }
  return { textClass: 'text-slate-300', label: status };
}
