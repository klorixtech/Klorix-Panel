import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import { getAuth, GoogleAuthProvider, type User } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  runTransaction,
  updateDoc,
} from 'firebase/firestore';
import type { PricingSettings, UserProfile } from '../types/smm';

// Direct Firebase Web Config for Klorix Panel (klorix-panel) — Zero environment variables required.
const firebaseConfig = {
  apiKey: 'AIzaSyDvPdB2zzJdqFpepO6KslEQorrkX1Oz_V8',
  authDomain: 'klorix-panel.firebaseapp.com',
  projectId: 'klorix-panel',
  storageBucket: 'klorix-panel.firebasestorage.app',
  messagingSenderId: '534871303811',
  appId: '1:534871303811:web:3617167b41c72687119db6',
  measurementId: 'G-PPC64THQB1',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const analyticsPromise =
  typeof window !== 'undefined'
    ? isAnalyticsSupported()
        .then((ok) => (ok ? getAnalytics(app) : null))
        .catch(() => null)
    : Promise.resolve(null);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  usdToBdtRate: 135,
  profitMarginPercent: 5,
  bkashNumber: '01700-000000',
  bkashType: 'Send Money (Personal)',
  nagadNumber: '01800-000000',
  nagadType: 'Send Money (Personal)',
  minDepositUsd: 1,
  autoSyncEnabled: true,
  autoSyncIntervalDays: 3,
  lastSyncedAt: 0,
  updatedAt: new Date().toISOString(),
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isPermissionDeniedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

/**
 * Startup connectivity verification against Firestore server.
 */
export async function testFirestoreConnection(): Promise<{ ok: boolean; offline: boolean }> {
  try {
    await getDocFromServer(doc(db, 'settings', 'system'));
    return { ok: true, offline: false };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore client is offline. Verify Firebase project configuration.');
      return { ok: false, offline: true };
    }
    return { ok: true, offline: false };
  }
}

/**
 * Ensures the signed-in user has a Firestore profile.
 * Atomically promotes the VERY FIRST registered user in the system to 'admin'
 * and automatically syncs Gmail/Google profile photoURL.
 */
export async function ensureUserProfile(
  firebaseUser: User,
  customDisplayName?: string
): Promise<{ profile: UserProfile; isFirstAdminClaim: boolean }> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const systemRef = doc(db, 'settings', 'system');
  const pricingRef = doc(db, 'settings', 'pricing');
  const adminRef = doc(db, 'admins', firebaseUser.uid);

  const existingSnap = await getDoc(userRef);
  if (existingSnap.exists()) {
    const existing = existingSnap.data() as UserProfile;
    const authPhoto = (firebaseUser.photoURL || '').trim().slice(0, 580);
    if (authPhoto && authPhoto.startsWith('https://') && existing.photoURL !== authPhoto) {
      const updatedAt = new Date().toISOString();
      updateDoc(userRef, { photoURL: authPhoto, updatedAt }).catch(() => {
        // Non-blocking profile photo sync
      });
      return {
        profile: { ...existing, photoURL: authPhoto, updatedAt },
        isFirstAdminClaim: false,
      };
    }
    return { profile: existing, isFirstAdminClaim: false };
  }

  let isFirstAdminClaim = false;

  const createdProfile = await runTransaction(db, async (tx) => {
    const [uSnap, sysSnap, pricingSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(systemRef),
      tx.get(pricingRef),
    ]);

    if (uSnap.exists()) {
      return uSnap.data() as UserProfile;
    }

    const nowIso = new Date().toISOString();
    const email = (firebaseUser.email || '').trim().toLowerCase();
    const fallbackName = email ? email.split('@')[0] : 'Klorix User';
    const displayName = (customDisplayName || firebaseUser.displayName || fallbackName)
      .trim()
      .slice(0, 120);

    let role: 'admin' | 'user' = 'user';

    if (!sysSnap.exists()) {
      role = 'admin';
      isFirstAdminClaim = true;

      tx.set(systemRef, {
        adminUid: firebaseUser.uid,
        adminEmail: email,
        bootstrappedAt: nowIso,
      });

      tx.set(adminRef, {
        uid: firebaseUser.uid,
        email,
        createdAt: nowIso,
      });

      if (!pricingSnap.exists()) {
        tx.set(pricingRef, {
          ...DEFAULT_PRICING_SETTINGS,
          updatedAt: nowIso,
        });
      }
    } else if (sysSnap.data()?.adminUid === firebaseUser.uid) {
      role = 'admin';
    }

    const photoURL =
      firebaseUser.photoURL && firebaseUser.photoURL.startsWith('https://')
        ? firebaseUser.photoURL.trim().slice(0, 580)
        : '';

    const newProfile: UserProfile = {
      uid: firebaseUser.uid,
      email,
      displayName,
      photoURL,
      role,
      balanceUsd: 0,
      totalSpentUsd: 0,
      totalOrders: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    tx.set(userRef, newProfile);
    return newProfile;
  });

  return { profile: createdProfile, isFirstAdminClaim };
}
