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

function matchPlatformInText(raw: string): PlatformKey | null {
  const text = raw.toLowerCase();
  if (!text.trim()) return null;

  // 1. Website Traffic ALWAYS wins first (e.g. "Website Traffic from Facebook / Instagram / Argentina")
  if (
    /\b(website\s?traffic|web\s?traffic|traffic\s+from|organic\s+traffic|direct\s+traffic|search\s+traffic|referral\s+traffic|social\s+traffic|website\s+visitors|targeted\s+traffic|google\s+traffic|seo\s+traffic|alexa\s+rank|backlinks)\b/i.test(
      text
    ) ||
    text.includes('website traffic')
  ) {
    return 'website';
  }

  // 2. Explicit niche / other platforms MUST NOT leak into Instagram/Facebook
  if (
    /\b(kwai|likee|quora|vkontakte|vk\.com|vk\s|roblox|shopee|clubhouse|dailymotion|vimeo|imdb|trustpilot|tripadvisor|audiomack|deezer|shazam|mixcloud|tidal|apple\s?music|tumblr|flickr|medium\.com|kick\.com|kick\s|bigo|rumble|trovo|odnoklassniki|ok\.ru|yandex|amazon|ebay|etsy|google\s+(maps|review|reviews|play|business|my)|play\s?store|app\s?store|android\s+app|ios\s+app)\b/i.test(
      text
    )
  ) {
    return 'other';
  }

  // 3. Primary social media platforms (strict word-boundary checks)
  if (/\b(instagram|insta|igtv)\b|\big\s+(followers|likes|views|reels|story|comments|saves|impressions|reach|live)\b/i.test(text)) {
    return 'instagram';
  }
  if (/\b(facebook)\b|\bfb\s+(followers|likes|page|post|views|reels|video|group|share|shares|comment|comments|live|reaction|reactions|watch)\b/i.test(text)) {
    return 'facebook';
  }
  if (/\b(youtube|youtu\.be)\b|\byt\s+(views|subscribers|likes|watch|shorts|comments|live)\b/i.test(text)) {
    return 'youtube';
  }
  if (/\b(tiktok|tik\s?tok|tik-tok)\b/i.test(text)) {
    return 'tiktok';
  }
  if (/\b(telegram|t\.me)\b|\btg\s+(members|views|reactions|subscribers|post|channel|votes)\b/i.test(text)) {
    return 'telegram';
  }
  if (
    /\b(twitter|tweet|tweets|retweet|retweets|x\.com)\b|twitter\s*\/\s*x|\bx\s*[-|:•]\s*(followers|likes|views|retweets|comments|impressions|poll|space|bookmark)|\bx\s+(followers|likes|views|retweets|comments|impressions|poll|space|bookmarks)\b/i.test(
      text
    )
  ) {
    return 'twitter';
  }
  if (/\b(spotify)\b/i.test(text)) return 'spotify';
  if (/\b(linkedin|linked\s+in)\b/i.test(text)) return 'linkedin';
  if (/\b(discord)\b/i.test(text)) return 'discord';
  if (/\b(threads|threads\.net)\b/i.test(text)) return 'threads';
  if (/\b(whatsapp)\b/i.test(text)) return 'whatsapp';
  if (/\b(snapchat)\b/i.test(text)) return 'snapchat';
  if (/\b(twitch)\b/i.test(text)) return 'twitch';
  if (/\b(pinterest)\b/i.test(text)) return 'pinterest';
  if (/\b(soundcloud)\b/i.test(text)) return 'soundcloud';
  if (/\b(reddit|subreddit)\b/i.test(text)) return 'reddit';

  return null;
}

/**
 * Strictly classifies an SMM service by checking Category FIRST,
 * and only checking Service Name if Category does not identify a platform.
 * Prevents "Website Traffic from Instagram" or "Kwai / Likee / Quora" from
 * leaking into Instagram or Facebook.
 */
export function detectPlatform(category: string, name: string): PlatformKey {
  const fromCategory = matchPlatformInText(category || '');
  if (fromCategory) return fromCategory;

  const fromName = matchPlatformInText(name || '');
  if (fromName) return fromName;

  return 'other';
}

export function resolveServicePlatform(svc: {
  category: string;
  name: string;
  platform?: PlatformKey;
}): PlatformKey {
  return detectPlatform(svc.category, svc.name);
}

/**
 * Ranks SMM categories so the most popular, high-demand categories
 * (Followers, Page Likes, Post Likes, Views/Reels, Subscribers/Members)
 * always appear at the TOP instead of upside-down alphabetical order.
 */
export function getCategoryPopularityRank(category: string): number {
  const c = (category || '').toLowerCase();
  if (/\b(best|recommended|popular|top\s+selling|hot|exclusive|cheapest|featured)\b/.test(c)) {
    if (/\b(follower|like|view|subscriber|member)\b/.test(c)) return 1;
    return 2;
  }
  if (/\b(follower|followers)\b/.test(c) && !/\b(bot|drop|country|arab|indian|brazil|usa|uk|turkish|russian|targeted|male|female)\b/.test(c)) {
    return 3;
  }
  if (/\b(page\s+like|page\s+likes|profile\s+follower)\b/.test(c)) return 4;
  if (/\b(follower|followers)\b/.test(c)) return 5;
  if (/\b(post\s+like|post\s+likes|likes|like|reaction|reactions)\b/.test(c) && !/\b(comment\s+like)\b/.test(c)) {
    return 6;
  }
  if (/\b(reel|reels|short|shorts|video\s+view|views|view)\b/.test(c) && !/\b(story|live)\b/.test(c)) {
    return 7;
  }
  if (/\b(subscriber|subscribers|member|members|channel\s+member|group\s+member)\b/.test(c)) {
    return 8;
  }
  if (/\b(watch\s*time|monetiz|live\s+stream|live\s+view)\b/.test(c)) return 9;
  if (/\b(story|stories|plays|streams|listener|listeners)\b/.test(c)) return 10;
  if (/\b(comment|comments)\b/.test(c)) return 11;
  if (/\b(share|shares|save|saves|retweet|retweets|repost|impression|reach|bookmark)\b/.test(c)) {
    return 12;
  }
  if (/\b(review|reviews|rating|poll|vote|mention|event|auto)\b/.test(c)) return 14;
  return 15;
}

export function sortServicesPopularFirst<
  T extends {
    category: string;
    name: string;
    providerRate: number;
    providerIndex?: number;
    providerServiceId: string;
  },
>(list: T[]): T[] {
  const platformOrder = PLATFORMS.map((p) => p.key);
  return [...list].sort((a, b) => {
    const pA = platformOrder.indexOf(resolveServicePlatform(a));
    const pB = platformOrder.indexOf(resolveServicePlatform(b));
    if (pA !== pB) return pA - pB;

    const rA = getCategoryPopularityRank(a.category);
    const rB = getCategoryPopularityRank(b.category);
    if (rA !== rB) return rA - rB;

    if (a.category !== b.category) {
      // Preserve provider order if both have providerIndex, else clean alphabetical
      if (a.providerIndex !== undefined && b.providerIndex !== undefined) {
        return a.providerIndex - b.providerIndex;
      }
      return a.category.localeCompare(b.category);
    }

    // Within the exact same category: cheapest/standard popular services at the TOP!
    if (a.providerRate !== b.providerRate) {
      return a.providerRate - b.providerRate;
    }
    if (a.providerIndex !== undefined && b.providerIndex !== undefined) {
      return a.providerIndex - b.providerIndex;
    }
    return Number(a.providerServiceId) - Number(b.providerServiceId);
  });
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
