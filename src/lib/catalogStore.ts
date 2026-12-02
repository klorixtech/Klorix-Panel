import { collection, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { sanitizeFirestoreId } from './platforms';
import type { PlatformKey, SmmService } from '../types/smm';

const CATALOG_COLLECTION = 'catalogChunks';
const LOCAL_CACHE_KEY = 'klorix_catalog_cache_v2';
const MAX_SERVICES_PER_CHUNK = 600;
const MAX_CHUNK_JSON_BYTES = 380_000; // Well under Firestore's 1,048,576 byte doc limit

// Compact tuple format:
// [providerServiceId, name, category, platform, type, providerRate, min, max, flags, sortOrder]
type CompactServiceTuple = [
  string,
  string,
  string,
  PlatformKey,
  string,
  number,
  number,
  number,
  number,
  number,
];

interface CatalogChunkDoc {
  chunkIndex: number;
  count: number;
  catalogVersion: number;
  itemsJson: string;
  updatedAt: number;
}

interface LocalCatalogCache {
  version: number;
  services: SmmService[];
}

function encodeTuple(svc: SmmService): CompactServiceTuple {
  const flags =
    (svc.enabled ? 1 : 0) |
    (svc.refill ? 2 : 0) |
    (svc.cancel ? 4 : 0) |
    (svc.dripfeed ? 8 : 0);

  return [
    svc.providerServiceId,
    svc.name,
    svc.category,
    svc.platform,
    svc.type || 'Default',
    svc.providerRate,
    svc.min,
    svc.max,
    flags,
    svc.sortOrder,
  ];
}

function decodeTuple(tuple: CompactServiceTuple, updatedAt: number): SmmService {
  const [providerServiceId, name, category, platform, type, providerRate, min, max, flags, sortOrder] =
    tuple;
  return {
    serviceId: sanitizeFirestoreId(`svc_${providerServiceId}`),
    providerServiceId: String(providerServiceId),
    name: String(name || ''),
    category: String(category || 'General'),
    platform: (platform || 'other') as PlatformKey,
    type: String(type || 'Default'),
    providerRate: Number(providerRate) || 0,
    min: Math.max(1, Number(min) || 1),
    max: Math.max(1, Number(max) || 1),
    enabled: (Number(flags) & 1) !== 0,
    refill: (Number(flags) & 2) !== 0,
    cancel: (Number(flags) & 4) !== 0,
    dripfeed: (Number(flags) & 8) !== 0,
    sortOrder: Number(sortOrder) || 0,
    updatedAt,
  };
}

export function readLocalCatalogCache(expectedVersion?: number): SmmService[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalCatalogCache;
    if (!parsed || !Array.isArray(parsed.services) || parsed.services.length === 0) return null;
    if (expectedVersion && expectedVersion > 0 && parsed.version !== expectedVersion) {
      return null;
    }
    return parsed.services;
  } catch {
    return null;
  }
}

export function writeLocalCatalogCache(version: number, services: SmmService[]): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: LocalCatalogCache = { version, services };
    window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors (e.g. private browsing)
  }
}

export function clearLocalCatalogCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCAL_CACHE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Loads the full SMM catalog from compact `catalogChunks` (~14 Firestore reads max)
 * or instantly with 0 Firestore reads from localStorage if catalogVersion matches.
 */
export async function loadCatalogServices(expectedVersion?: number): Promise<SmmService[]> {
  const cached = readLocalCatalogCache(expectedVersion);
  if (cached) {
    return cached;
  }

  const snap = await getDocs(collection(db, CATALOG_COLLECTION));
  const chunks: CatalogChunkDoc[] = [];
  snap.forEach((docSnap) => {
    chunks.push(docSnap.data() as CatalogChunkDoc);
  });

  if (chunks.length === 0) {
    return [];
  }

  chunks.sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));

  const services: SmmService[] = [];
  let latestVersion = expectedVersion || 0;

  for (const chunk of chunks) {
    if (chunk.catalogVersion && chunk.catalogVersion > latestVersion) {
      latestVersion = chunk.catalogVersion;
    }
    try {
      const tuples = JSON.parse(chunk.itemsJson) as CompactServiceTuple[];
      if (Array.isArray(tuples)) {
        const ts = Number(chunk.updatedAt) || Date.now();
        for (const t of tuples) {
          services.push(decodeTuple(t, ts));
        }
      }
    } catch {
      // Skip malformed chunk
    }
  }

  services.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));

  if (services.length > 0) {
    writeLocalCatalogCache(latestVersion || Date.now(), services);
  }

  return services;
}

/**
 * Packs thousands of services into ~10-15 compact Firestore documents in `catalogChunks`.
 * Reduces Firestore writes from 8,000+ down to ~14 (saving 99.8% of Spark free tier quota!).
 */
export async function saveCatalogChunks(
  services: SmmService[],
  catalogVersion: number
): Promise<number> {
  const chunks: CompactServiceTuple[][] = [];
  let current: CompactServiceTuple[] = [];
  let approxBytes = 2;

  for (const svc of services) {
    const tuple = encodeTuple(svc);
    const tupleBytes = JSON.stringify(tuple).length + 1;
    if (
      current.length > 0 &&
      (current.length >= MAX_SERVICES_PER_CHUNK || approxBytes + tupleBytes > MAX_CHUNK_JSON_BYTES)
    ) {
      chunks.push(current);
      current = [];
      approxBytes = 2;
    }
    current.push(tuple);
    approxBytes += tupleBytes;
  }
  if (current.length > 0) {
    chunks.push(current);
  }

  // Inspect existing chunk IDs so stale tail chunks get removed cleanly
  const existingSnap = await getDocs(collection(db, CATALOG_COLLECTION));
  const existingIds = new Set<string>();
  existingSnap.forEach((d) => existingIds.add(d.id));

  const newIds = new Set<string>();
  const batch = writeBatch(db);

  chunks.forEach((chunkTuples, index) => {
    const chunkId = `chunk_${String(index).padStart(3, '0')}`;
    newIds.add(chunkId);
    const payload: CatalogChunkDoc = {
      chunkIndex: index,
      count: chunkTuples.length,
      catalogVersion,
      itemsJson: JSON.stringify(chunkTuples),
      updatedAt: catalogVersion,
    };
    batch.set(doc(db, CATALOG_COLLECTION, chunkId), payload);
  });

  existingIds.forEach((oldId) => {
    if (!newIds.has(oldId)) {
      batch.delete(doc(db, CATALOG_COLLECTION, oldId));
    }
  });

  await batch.commit();
  writeLocalCatalogCache(catalogVersion, services);
  return chunks.length;
}

/**
 * Clears all catalog chunks (~14 deletes) and resets catalog timestamp.
 */
export async function clearCatalogChunks(): Promise<void> {
  const snap = await getDocs(collection(db, CATALOG_COLLECTION));
  if (!snap.empty) {
    const batch = writeBatch(db);
    snap.forEach((d) => batch.delete(doc(db, CATALOG_COLLECTION, d.id)));
    await batch.commit();
  }
  clearLocalCatalogCache();
  const now = Date.now();
  await setDoc(
    doc(db, 'settings', 'pricing'),
    {
      lastSyncedAt: now,
      lastSyncSummary: { added: 0, updated: 0, removed: 0, total: 0 },
      updatedAt: new Date(now).toISOString(),
    },
    { merge: true }
  );
}
