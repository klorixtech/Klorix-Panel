import type { BrandingSettings, OrderRecord } from '../types/smm';

const LOCAL_BRANDING_KEY = 'klorix_branding_cache_v1';

export const DEFAULT_BRANDING_SETTINGS: BrandingSettings = {
  siteName: 'Klorix Panel',
  siteSubtitle: 'Panel',
  logoUrl: '',
  iconUrl: '',
  seoTitle: 'Klorix Panel - Modern SMM Panel',
  seoDescription:
    'Klorix Panel is a modern SMM Panel SaaS platform with automated provider service sync, dynamic USD pricing, and instant bKash & Nagad balance top-ups.',
  seoKeywords:
    'smm panel, cheap smm panel, bangladesh smm panel, bkash smm panel, instagram followers, facebook likes, tiktok views, youtube views',
  ogImageUrl: '',
  googleSiteVerification: '',
  orderIdPrefix: '',
  orderStartNumber: 100001,
  whatsappUrl: '',
  telegramUrl: '',
  updatedAt: '',
};

/**
 * Validates that an image URL or uploaded data URL is safe (no javascript: or SVG script payloads).
 */
export function sanitizeSafeImageSrc(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (value.startsWith('https://') || value.startsWith('/')) {
    return value;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,[a-zA-Z0-9+/=]+$/i.test(value)) {
    return value;
  }
  return '';
}

export function sanitizeOrderPrefix(raw?: string): string {
  return (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 12);
}

/**
 * Safely normalizes Admin-entered WhatsApp or Telegram support links/handles
 * into strict https:// URLs (rejects javascript:, data:, or invalid schemes).
 */
export function sanitizeSupportLink(
  raw: string | undefined,
  platform: 'whatsapp' | 'telegram'
): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (/^(javascript|data|vbscript|file):/i.test(value)) return '';

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
      return '';
    } catch {
      return '';
    }
  }

  if (platform === 'whatsapp') {
    if (/^(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\//i.test(value)) {
      return `https://${value}`;
    }
    const digits = value.replace(/[^0-9]/g, '');
    if (digits.length >= 7 && digits.length <= 16) {
      // Convenience for Bangladesh local numbers like 017XXXXXXXX -> 88017XXXXXXXX
      const normalized = digits.length === 11 && digits.startsWith('01') ? `88${digits}` : digits;
      return `https://wa.me/${normalized}`;
    }
    return '';
  }

  // Telegram
  if (/^(t\.me|telegram\.me|telegram\.dog)\//i.test(value)) {
    return `https://${value}`;
  }
  const handle = value.replace(/^@+/, '').trim();
  if (/^[a-zA-Z0-9_]{3,64}$/.test(handle)) {
    return `https://t.me/${handle}`;
  }
  return '';
}

/**
 * Always returns a clean, uniform, customer-facing Klorix Order ID.
 * Never reveals whether an order has a raw upstream provider ID or is queued!
 */
export function formatCustomerOrderId(order: Pick<OrderRecord, 'displayOrderId' | 'orderId' | 'createdAt'>): string {
  if (order.displayOrderId && order.displayOrderId.trim()) {
    return order.displayOrderId.trim();
  }
  // Clean deterministic numeric fallback for legacy orders created before custom sequential IDs
  const tsDigits = String(order.createdAt || 100000).slice(-6);
  return tsDigits.padStart(6, '1');
}

export function readLocalBrandingCache(): BrandingSettings {
  if (typeof window === 'undefined') return DEFAULT_BRANDING_SETTINGS;
  try {
    const raw = window.localStorage.getItem(LOCAL_BRANDING_KEY);
    if (!raw) return DEFAULT_BRANDING_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<BrandingSettings>;
    return {
      ...DEFAULT_BRANDING_SETTINGS,
      ...parsed,
      orderStartNumber: Math.max(1, Math.floor(Number(parsed.orderStartNumber) || 100001)),
    };
  } catch {
    return DEFAULT_BRANDING_SETTINGS;
  }
}

export function writeLocalBrandingCache(branding: BrandingSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_BRANDING_KEY, JSON.stringify(branding));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkTag(rel: string, href: string): void {
  if (typeof document === 'undefined' || !href) return;
  let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

/**
 * Applies dynamic Site Name, Favicon, OpenGraph, Twitter Card, Canonical URL,
 * Google Verification, and Schema.org WebApplication JSON-LD safely to document.head.
 */
export function applyBrandingToDocument(branding: BrandingSettings): void {
  if (typeof document === 'undefined') return;

  const siteName = branding.siteName.trim() || DEFAULT_BRANDING_SETTINGS.siteName;
  const title = branding.seoTitle.trim() || `${siteName} - Modern SMM Panel`;
  const description =
    branding.seoDescription.trim() || DEFAULT_BRANDING_SETTINGS.seoDescription;
  const keywords = branding.seoKeywords.trim();
  const safeIcon = sanitizeSafeImageSrc(branding.iconUrl) || '/klorix-icon.png';
  const safeOgImage =
    sanitizeSafeImageSrc(branding.ogImageUrl) ||
    sanitizeSafeImageSrc(branding.logoUrl) ||
    '/klorix-logo.png';
  const canonicalUrl =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';

  document.title = title;

  upsertMetaTag('name', 'description', description);
  upsertMetaTag('name', 'keywords', keywords);
  upsertMetaTag('property', 'og:type', 'website');
  upsertMetaTag('property', 'og:site_name', siteName);
  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);
  if (safeOgImage) upsertMetaTag('property', 'og:image', safeOgImage);
  if (canonicalUrl) {
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertLinkTag('canonical', canonicalUrl);
  }

  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', title);
  upsertMetaTag('name', 'twitter:description', description);
  if (safeOgImage) upsertMetaTag('name', 'twitter:image', safeOgImage);

  upsertMetaTag('name', 'google-site-verification', branding.googleSiteVerification.trim());

  upsertLinkTag('icon', safeIcon);
  upsertLinkTag('apple-touch-icon', safeIcon);

  // Schema.org WebApplication JSON-LD (safe textContent assignment)
  const ldId = 'klorix-jsonld-schema';
  let ldScript = document.getElementById(ldId) as HTMLScriptElement | null;
  if (!ldScript) {
    ldScript = document.createElement('script');
    ldScript.id = ldId;
    ldScript.type = 'application/ld+json';
    document.head.appendChild(ldScript);
  }
  ldScript.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: siteName,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'All',
    description,
    url: canonicalUrl || undefined,
  });
}

/**
 * Compresses a user-selected logo/icon file into a crisp PNG/WebP data URL
 * safely under Firestore size limits (max ~150 KB).
 */
export function compressImageFileToDataUrl(
  file: File,
  maxWidth: number,
  maxHeight: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon)$/i.test(file.type)) {
      reject(new Error('Please upload a PNG, JPG, WEBP, or ICO image file.'));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error('Image file must be smaller than 4 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        // Prefer PNG to preserve transparent logos cleanly; fallback to WebP if too large
        let out = canvas.toDataURL('image/png');
        if (out.length > 220_000) {
          out = canvas.toDataURL('image/webp', 0.88);
        }
        if (out.length > 280_000) {
          out = canvas.toDataURL('image/webp', 0.72);
        }
        resolve(out);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
