import { collection, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { smmApiClient } from './apiClient';
import { detectPlatform, emptyPlatformCounts, PLATFORMS, sanitizeFirestoreId } from './platforms';
import type {
  PlatformKey,
  RawProviderService,
  SmmService,
  SyncLog,
  SyncProgress,
} from '../types/smm';

const PLATFORM_ORDER: PlatformKey[] = PLATFORMS.map((p) => p.key);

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
    .sort((a, b) => b.length - a.length); // longer phrases first (e.g. my.smmgen.com before smmgen)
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

  // Tidy leftover empty brackets, repeated separators, or stray dashes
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
): Promise<number> {
  const terms = parseBrandFilterTerms(blockedWordsRaw);
  if (terms.length === 0) return 0;

  const changed: SmmService[] = [];
  const now = Date.now();

  for (const svc of services) {
    const nextName = cleanProviderBrandText(svc.name, blockedWordsRaw, replaceWith).slice(0, 290);
    const nextCategory = cleanProviderBrandText(svc.category, blockedWordsRaw, replaceWith).slice(
      0,
      190
    );
    if (nextName !== svc.name || nextCategory !== svc.category) {
      changed.push({
        ...svc,
        name: nextName,
        category: nextCategory,
        updatedAt: now,
      });
    }
  }

  const BATCH_SIZE = 50;
  for (let i = 0; i < changed.length; i += BATCH_SIZE) {
    const chunk = changed.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((svc) => batch.set(doc(db, 'services', svc.serviceId), svc, { merge: true }));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'services');
    }
  }

  return changed.length;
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
  platformCounts: Record<PlatformKey, number>;
}

/**
 * Fetches all services from the configured PerfectPanel v2 provider API,
 * categorizes them cleanly by social platform (Facebook, Instagram, TikTok, etc.),
 * imports/updates them gradually in sequential Firestore batches with real-time progress,
 * and removes any discontinued services dropped by the provider.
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

  // 1. Fetch live services list from provider via secure server proxy
  const rawList = await smmApiClient.fetchServices(apiUrl, apiKey);
  if (!Array.isArray(rawList)) {
    throw new Error('Provider returned an unexpected format. Expected a JSON array of services.');
  }

  // 2. Load existing catalog from Firestore to detect updates & discontinued services
  let existingMap = new Map<string, SmmService>();
  try {
    const existingSnap = await getDocs(collection(db, 'services'));
    existingSnap.forEach((docSnap) => {
      const item = docSnap.data() as SmmService;
      existingMap.set(docSnap.id, item);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'services');
  }

  // 3. Normalize, classify by platform, and sort cleanly in serial platform order
  const now = Date.now();
  const normalized: SmmService[] = [];

  for (const raw of rawList as RawProviderService[]) {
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

    normalized.push({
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
      updatedAt: now,
    });
  }

  // Sort serially: Platform section -> Category -> Numeric Provider Service ID
  normalized.sort((a, b) => {
    const pDiff = PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform);
    if (pDiff !== 0) return pDiff;
    const cDiff = a.category.localeCompare(b.category);
    if (cDiff !== 0) return cDiff;
    return Number(a.providerServiceId) - Number(b.providerServiceId);
  });

  normalized.forEach((svc, idx) => {
    svc.sortOrder = idx + 1;
  });

  // 4. Write services sequentially in gradual batches so UI progresses smoothly
  const BATCH_SIZE = 30;
  let added = 0;
  let updated = 0;
  let processed = 0;
  const incomingIds = new Set<string>();

  for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
    if (signal?.aborted) {
      throw new Error('Service sync was cancelled by administrator.');
    }

    const chunk = normalized.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);

    for (const svc of chunk) {
      incomingIds.add(svc.serviceId);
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

      platformCounts[svc.platform] += 1;
      batch.set(doc(db, 'services', svc.serviceId), svc, { merge: true });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'services');
    }

    processed += chunk.length;
    onProgress?.({
      active: true,
      phase: 'writing',
      processed,
      total: normalized.length,
      added,
      updated,
      removed: 0,
      platformCounts: { ...platformCounts },
      currentServiceName: chunk[chunk.length - 1]?.name || '',
    });

    // Brief yield for smooth progressive UI rendering
    await new Promise((resolve) => setTimeout(resolve, 60));
  }

  // 5. Remove discontinued services no longer returned by the provider API
  let removed = 0;
  if (removeDiscontinued) {
    const staleIds: string[] = [];
    existingMap.forEach((_svc, docId) => {
      if (!incomingIds.has(docId)) {
        staleIds.push(docId);
      }
    });

    if (staleIds.length > 0) {
      onProgress?.({
        active: true,
        phase: 'cleaning',
        processed: normalized.length,
        total: normalized.length,
        added,
        updated,
        removed: 0,
        platformCounts: { ...platformCounts },
        currentServiceName: `Removing ${staleIds.length} discontinued services...`,
      });

      for (let i = 0; i < staleIds.length; i += BATCH_SIZE) {
        const chunk = staleIds.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((docId) => batch.delete(doc(db, 'services', docId)));
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, 'services');
        }
        removed += chunk.length;
      }
    }
  }

  // 6. Persist sync timestamp & audit log
  const completedAt = Date.now();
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
    platformCounts,
  };
}
