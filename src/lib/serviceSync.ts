import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { smmApiClient } from './apiClient';
import { loadCatalogServices, saveCatalogChunks } from './catalogStore';
import {
  detectPlatform,
  emptyPlatformCounts,
  sanitizeFirestoreId,
  sortServicesPopularFirst,
} from './platforms';
import type {
  PlatformKey,
  RawProviderService,
  SmmService,
  SyncLog,
  SyncProgress,
} from '../types/smm';

function toBool(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    return lower === 'true' || lower === '1' || lower === 'yes';
  }
  return false;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseBrandFilterTerms(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[,\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);
}

/**
 * Strips or replaces upstream SMM provider brand names (e.g., SMMGen, smmgen.com)
 * from imported service names and category headers cleanly.
 */
export function cleanProviderBrandText(
  text: string,
  blockedWordsRaw?: string,
  replaceWith = ''
): string {
  const terms = parseBrandFilterTerms(blockedWordsRaw);
  if (terms.length === 0) return text.trim();

  let cleaned = text;
  const replacement = replaceWith.trim();
  for (const term of terms) {
    const regex = new RegExp(escapeRegExp(term), 'gi');
    cleaned = cleaned.replace(regex, replacement);
  }

  cleaned = cleaned
    .replace(/\[\s*\]/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\{\s*\}/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[-|~•:]+\s*/, '')
    .replace(/\s*[-|~•:]+\s*$/, '')
    .replace(/\s+([-|~:])\s+([-|~:])\s+/g, ' $1 ')
    .trim();

  return cleaned || text.trim();
}

export async function cleanExistingCatalogBrands(
  services: SmmService[],
  blockedWordsRaw: string,
  replaceWith = ''
): Promise<{ changedCount: number; updatedServices: SmmService[] }> {
  const terms = parseBrandFilterTerms(blockedWordsRaw);
  if (terms.length === 0) {
    return { changedCount: 0, updatedServices: services };
  }

  let changedCount = 0;
  const now = Date.now();

  const updatedServices = services.map((svc) => {
    const nextName = cleanProviderBrandText(svc.name, blockedWordsRaw, replaceWith).slice(0, 290);
    const nextCategory = cleanProviderBrandText(svc.category, blockedWordsRaw, replaceWith).slice(
      0,
      190
    );
    if (nextName !== svc.name || nextCategory !== svc.category) {
      changedCount += 1;
      return {
        ...svc,
        name: nextName,
        category: nextCategory,
        updatedAt: now,
      };
    }
    return svc;
  });

  if (changedCount > 0) {
    await saveCatalogChunks(updatedServices, now);
    await setDoc(
      doc(db, 'settings', 'pricing'),
      {
        lastSyncedAt: now,
        updatedAt: new Date(now).toISOString(),
      },
      { merge: true }
    );
  }

  return { changedCount, updatedServices };
}

export async function toggleCatalogServiceEnabled(
  services: SmmService[],
  serviceId: string
): Promise<SmmService[]> {
  const now = Date.now();
  const updated = services.map((svc) =>
    svc.serviceId === serviceId ? { ...svc, enabled: !svc.enabled, updatedAt: now } : svc
  );
  await saveCatalogChunks(updated, now);
  await setDoc(
    doc(db, 'settings', 'pricing'),
    {
      lastSyncedAt: now,
      updatedAt: new Date(now).toISOString(),
    },
    { merge: true }
  );
  return updated;
}

export interface SyncOptions {
  apiUrl?: string;
  apiKey?: string;
  brandFilterWords?: string;
  brandReplaceWith?: string;
  triggeredBy: string;
  triggerType: 'manual' | 'auto';
  removeDiscontinued?: boolean;
  onProgress?: (progress: SyncProgress) => void;
  signal?: AbortSignal;
}

export interface SyncResult {
  added: number;
  updated: number;
  removed: number;
  total: number;
  services: SmmService[];
  platformCounts: Record<PlatformKey, number>;
}

/**
 * Fetches all services from the configured PerfectPanel v2 provider API,
 * categorizes them cleanly by social platform, sorts popular-first,
 * and packs them into ~10-15 compact Firestore chunks (`catalogChunks`)—
 * reducing Firestore reads/writes by 99.8% so Spark free tier never runs out of quota!
 */
export async function syncProviderServices(options: SyncOptions): Promise<SyncResult> {
  const {
    apiUrl,
    apiKey,
    brandFilterWords,
    brandReplaceWith = '',
    triggeredBy,
    triggerType,
    removeDiscontinued = true,
    onProgress,
    signal,
  } = options;

  const platformCounts = emptyPlatformCounts();
  onProgress?.({
    active: true,
    phase: 'fetching',
    processed: 0,
    total: 0,
    added: 0,
    updated: 0,
    removed: 0,
    platformCounts: { ...platformCounts },
    currentServiceName: 'Connecting to SMM Provider API...',
  });

  // 1. Fetch live services list from provider via /api/smm-proxy
  const rawList = await smmApiClient.fetchServices(apiUrl, apiKey);
  if (!Array.isArray(rawList)) {
    throw new Error('Provider returned an unexpected format. Expected a JSON array of services.');
  }

  if (signal?.aborted) {
    throw new Error('Service sync was cancelled by administrator.');
  }

  // 2. Load previous chunked catalog (~14 reads max) to preserve enabled toggles & compute diffs
  const existingMap = new Map<string, SmmService>();
  try {
    const prevList = await loadCatalogServices();
    for (const item of prevList) {
      existingMap.set(item.serviceId, item);
    }
  } catch {
    // Safe fallback if catalogChunks doesn't exist yet
  }

  // 3. Normalize, strictly classify by platform, and sort popular-first
  const now = Date.now();
  const rawNormalized: SmmService[] = [];

  for (let idx = 0; idx < (rawList as RawProviderService[]).length; idx++) {
    const raw = (rawList as RawProviderService[])[idx];
    const providerServiceId = String(raw.service ?? '').trim();
    if (!providerServiceId) continue;

    const rawName = String(raw.name ?? `Service #${providerServiceId}`).trim();
    const rawCategory = String(raw.category ?? 'General').trim();
    const name = cleanProviderBrandText(rawName, brandFilterWords, brandReplaceWith).slice(0, 290);
    const category = cleanProviderBrandText(rawCategory, brandFilterWords, brandReplaceWith).slice(
      0,
      190
    );
    const platform = detectPlatform(category, name);
    const providerRate = Math.max(0, Number(raw.rate) || 0);
    const min = Math.max(1, Math.floor(Number(raw.min) || 1));
    const max = Math.max(min, Math.floor(Number(raw.max) || min));
    const docId = sanitizeFirestoreId(`svc_${providerServiceId}`);
    const prev = existingMap.get(docId);

    rawNormalized.push({
      serviceId: docId,
      providerServiceId,
      name,
      category,
      platform,
      type: String(raw.type ?? 'Default').trim().slice(0, 75),
      providerRate,
      min,
      max,
      refill: toBool(raw.refill),
      cancel: toBool(raw.cancel),
      dripfeed: toBool(raw.dripfeed),
      enabled: prev ? prev.enabled : true,
      sortOrder: 0,
      providerIndex: idx + 1,
      updatedAt: now,
    });
  }

  const incomingIds = new Set(rawNormalized.map((s) => s.serviceId));

  // If keep-discontinued was selected, keep old services not in provider response
  if (!removeDiscontinued) {
    existingMap.forEach((oldSvc, docId) => {
      if (!incomingIds.has(docId)) {
        rawNormalized.push(oldSvc);
      }
    });
  }

  const normalized = sortServicesPopularFirst(rawNormalized);
  let added = 0;
  let updated = 0;

  normalized.forEach((svc, idx) => {
    svc.sortOrder = idx + 1;
    platformCounts[svc.platform] += 1;
    const prev = existingMap.get(svc.serviceId);
    if (!prev) {
      added += 1;
    } else if (
      prev.providerRate !== svc.providerRate ||
      prev.min !== svc.min ||
      prev.max !== svc.max ||
      prev.name !== svc.name ||
      prev.category !== svc.category ||
      prev.platform !== svc.platform
    ) {
      updated += 1;
    }
  });

  let removed = 0;
  if (removeDiscontinued) {
    existingMap.forEach((_svc, docId) => {
      if (!incomingIds.has(docId)) removed += 1;
    });
  }

  onProgress?.({
    active: true,
    phase: 'writing',
    processed: Math.floor(normalized.length / 2),
    total: normalized.length,
    added,
    updated,
    removed,
    platformCounts: { ...platformCounts },
    currentServiceName: `Packing ${normalized.length.toLocaleString()} services into compact Firestore chunks...`,
  });

  // 4. Write all services into ~14 compact Firestore documents (saves 99.8% quota!)
  const completedAt = Date.now();
  await saveCatalogChunks(normalized, completedAt);

  // 5. Persist sync timestamp & audit log
  try {
    await setDoc(
      doc(db, 'settings', 'pricing'),
      {
        lastSyncedAt: completedAt,
        lastSyncSummary: {
          added,
          updated,
          removed,
          total: normalized.length,
        },
        updatedAt: new Date(completedAt).toISOString(),
      },
      { merge: true }
    );

    const logId = `sync_${completedAt}`;
    const logEntry: SyncLog = {
      logId,
      triggeredBy,
      triggerType,
      addedCount: added,
      updatedCount: updated,
      removedCount: removed,
      totalCount: normalized.length,
      status: 'success',
      message: `Synced ${normalized.length} services (+${added} added, ${updated} updated, -${removed} removed).`,
      createdAt: completedAt,
    };
    await setDoc(doc(db, 'syncLogs', logId), logEntry);
  } catch (err) {
    console.error('Failed to record sync metadata:', err);
  }

  onProgress?.({
    active: false,
    phase: 'done',
    processed: normalized.length,
    total: normalized.length,
    added,
    updated,
    removed,
    platformCounts: { ...platformCounts },
    currentServiceName: 'Sync complete',
  });

  return {
    added,
    updated,
    removed,
    total: normalized.length,
    services: normalized,
    platformCounts,
  };
}
