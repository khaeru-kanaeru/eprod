import { FirebaseApp, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID || 'default';

const hasRequiredFirebaseConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

if (!hasRequiredFirebaseConfig) {
  console.warn(
    'Firebase environment variables (VITE_FIREBASE_*) belum lengkap. Pastikan .env.local atau environment build sudah terisi.'
  );
}

export const app = initializeApp(firebaseConfig);

function createFirestoreInstance(appInstance: FirebaseApp, dbId: string): Firestore {
  if (typeof window !== 'undefined' && typeof indexedDB !== 'undefined') {
    try {
      return initializeFirestore(
        appInstance,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        dbId
      );
    } catch {
      // Fallback to default memory cache when IndexedDB is restricted (e.g. private browsing)
    }
  }
  return getFirestore(appInstance, dbId);
}

export const db = createFirestoreInstance(app, databaseId);
export const auth = getAuth(app);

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
  if (error instanceof Error) {
    try {
      const existing = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
      if (
        existing &&
        typeof existing.error === 'string' &&
        existing.operationType &&
        'authInfo' in existing
      ) {
        throw error;
      }
    } catch (parseErr) {
      if (parseErr === error) throw error;
    }
  }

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
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const CONN_CHECK_SESSION_KEY = `eprod_fb_conn_ok_${firebaseConfig.projectId || 'local'}_${databaseId}`;

async function testConnection() {
  if (!hasRequiredFirebaseConfig) {
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  // Avoid redundant server round-trips on repeated F5 refreshes within the same session
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(CONN_CHECK_SESSION_KEY) === '1') {
      return;
    }
  } catch {
    // ignore storage errors
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(CONN_CHECK_SESSION_KEY, '1');
      }
    } catch {
      // ignore storage errors
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      // Server responded normally (test/connection is denied by default-deny rules)
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(CONN_CHECK_SESSION_KEY, '1');
        }
      } catch {
        // ignore storage errors
      }
      return;
    }
    if (msg.includes('does not exist')) {
      console.warn(
        `Firestore database "${databaseId}" belum dibuat di project "${firebaseConfig.projectId}".`
      );
    } else if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => undefined);
  });
}

void testConnection();
