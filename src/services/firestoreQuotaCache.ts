/**
 * Multi-layer client quota-saving cache for Firestore:
 * - In-flight promise deduplication (prevents parallel duplicate reads on mount / rapid clicks)
 * - Persistent localStorage cache (survives F5 page refreshes for counts, 33-item pages, active queue & credentials)
 * - Persistent IndexedDB cache (survives F5 refreshes for large payloads: full 1,442 catalog & immutable section photos)
 * - Cross-tab BroadcastChannel sync & leader election (multiple open tabs share ONE Firestore realtime stream)
 */

const LS_PREFIX = 'eprod_qc_v1:';
const LS_PAGE_INDEX_KEY = `${LS_PREFIX}page_keys`;
const MAX_CACHED_PAGES = 28;
const IDB_NAME = 'eprod_firestore_quota_cache_v1';
const IDB_STORE = 'kv';
const CHANNEL_NAME = 'eprod_firestore_sync_v1';

export const CACHE_TTL = {
  STATUS_COUNTS_MS: 30 * 60 * 1000, // 30 min across F5 reloads & view switches (invalidated immediately on writes)
  FILTERED_COUNT_MS: 30 * 60 * 1000, // 30 min
  ACTIVE_PAGE_MS: 10 * 60 * 1000, // 10 min for mixed/open paginated pages
  CLOSED_ARCHIVE_PAGE_MS: 60 * 60 * 1000, // 60 min for immutable closed history pages
  ACTIVE_QUEUE_COOLDOWN_MS: 5 * 60 * 1000, // 5 min F5 & tab-return storm shield before re-attaching onSnapshot
  ACTIVE_QUEUE_STALE_MS: 30 * 60 * 1000, // 30 min fallback display freshness
  CREDENTIAL_MS: 30 * 60 * 1000, // 30 min credential check cache (evicted on Admin license edits)
  FULL_CATALOG_MS: 60 * 60 * 1000, // 60 min IndexedDB cache for full 1,442 dataset
  PHOTO_MS: 7 * 24 * 60 * 60 * 1000, // 7 days for strictly immutable photos
  MANUAL_REFRESH_COOLDOWN_MS: 4 * 1000, // 4s anti-spam guard on Refresh clicks
} as const;

interface StoredEnvelope<T> {
  value: T;
  savedAt: number;
  expiresAt: number;
  workspaceId?: string;
}

export type CrossTabEvent =
  | { type: 'invalidate_projects'; workspaceId: string; senderId: string; at: number }
  | { type: 'active_queue_update'; workspaceId: string; items: unknown[]; syncedAt: number; senderId: string }
  | { type: 'counts_update'; workspaceId: string; counts: unknown; senderId: string; at: number };

const TAB_ID = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// L1 fast in-memory cache + in-flight dedup registry
const memoryStore = new Map<string, StoredEnvelope<unknown>>();
const inFlightMap = new Map<string, Promise<unknown>>();
const crossTabListeners = new Set<(event: CrossTabEvent) => void>();

let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    broadcastChannel.onmessage = (ev: MessageEvent<CrossTabEvent>) => {
      const msg = ev.data;
      if (!msg || msg.senderId === TAB_ID) return;
      if (msg.type === 'invalidate_projects') {
        clearLocalProjectCachesOnly(msg.workspaceId);
      }
      crossTabListeners.forEach((fn) => {
        try {
          fn(msg);
        } catch {
          // ignore listener errors
        }
      });
    };
  } catch {
    broadcastChannel = null;
  }
}

export function getTabId(): string {
  return TAB_ID;
}

export function onCrossTabEvent(listener: (event: CrossTabEvent) => void): () => void {
  crossTabListeners.add(listener);
  return () => {
    crossTabListeners.delete(listener);
  };
}

export function broadcastCrossTab(
  payload:
    | { type: 'invalidate_projects'; workspaceId: string }
    | { type: 'active_queue_update'; workspaceId: string; items: unknown[]; syncedAt: number }
    | { type: 'counts_update'; workspaceId: string; counts: unknown }
): void {
  if (!broadcastChannel) return;
  try {
    const msg: CrossTabEvent =
      payload.type === 'active_queue_update'
        ? { ...payload, senderId: TAB_ID }
        : { ...payload, senderId: TAB_ID, at: Date.now() };
    broadcastChannel.postMessage(msg);
  } catch {
    // ignore closed channel errors
  }
}

/** Returns an existing in-flight promise by key if one is currently running. */
export function getInFlightPromise<T>(key: string): Promise<T> | undefined {
  return inFlightMap.get(key) as Promise<T> | undefined;
}

/** Deduplicates identical concurrent async requests so parallel mounts only hit Firestore once. */
export function dedupeInFlight<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightMap.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher().finally(() => {
    if (inFlightMap.get(key) === promise) {
      inFlightMap.delete(key);
    }
  });
  inFlightMap.set(key, promise);
  return promise;
}

function safeLsGet(fullKey: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(fullKey);
  } catch {
    return null;
  }
}

function safeLsSet(fullKey: string, raw: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(fullKey, raw);
    return true;
  } catch {
    // Quota exceeded: evict oldest page cache entries and retry once
    evictOldestPageCaches(8);
    try {
      localStorage.setItem(fullKey, raw);
      return true;
    } catch {
      return false;
    }
  }
}

function safeLsRemove(fullKey: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(fullKey);
  } catch {
    // ignore
  }
}

function trackPageCacheKey(cacheKey: string): void {
  try {
    const raw = safeLsGet(LS_PAGE_INDEX_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    const filtered = list.filter((k) => k !== cacheKey);
    filtered.push(cacheKey);
    while (filtered.length > MAX_CACHED_PAGES) {
      const oldest = filtered.shift();
      if (oldest) {
        memoryStore.delete(oldest);
        safeLsRemove(`${LS_PREFIX}${oldest}`);
      }
    }
    safeLsSet(LS_PAGE_INDEX_KEY, JSON.stringify(filtered));
  } catch {
    // ignore index errors
  }
}

function evictOldestPageCaches(count: number): void {
  try {
    const raw = safeLsGet(LS_PAGE_INDEX_KEY);
    if (!raw) return;
    const list = JSON.parse(raw) as string[];
    for (let i = 0; i < count && list.length > 0; i += 1) {
      const oldest = list.shift();
      if (oldest) {
        memoryStore.delete(oldest);
        safeLsRemove(`${LS_PREFIX}${oldest}`);
      }
    }
    safeLsSet(LS_PAGE_INDEX_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function readCachedValue<T>(
  key: string,
  options: { allowExpired?: boolean } = {}
): { value: T; savedAt: number; expired: boolean } | null {
  const now = Date.now();
  const mem = memoryStore.get(key) as StoredEnvelope<T> | undefined;
  if (mem) {
    const expired = now > mem.expiresAt;
    if (!expired || options.allowExpired) {
      return { value: mem.value, savedAt: mem.savedAt, expired };
    }
    memoryStore.delete(key);
  }

  const raw = safeLsGet(`${LS_PREFIX}${key}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredEnvelope<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number') return null;
    const expired = now > parsed.expiresAt;
    if (!expired) {
      memoryStore.set(key, parsed as StoredEnvelope<unknown>);
      return { value: parsed.value, savedAt: parsed.savedAt, expired: false };
    }
    if (options.allowExpired) {
      return { value: parsed.value, savedAt: parsed.savedAt, expired: true };
    }
    safeLsRemove(`${LS_PREFIX}${key}`);
    return null;
  } catch {
    safeLsRemove(`${LS_PREFIX}${key}`);
    return null;
  }
}

export function writeCachedValue<T>(
  key: string,
  value: T,
  ttlMs: number,
  options: { workspaceId?: string; isPageCache?: boolean } = {}
): void {
  const now = Date.now();
  const env: StoredEnvelope<T> = {
    value,
    savedAt: now,
    expiresAt: now + ttlMs,
    workspaceId: options.workspaceId,
  };
  memoryStore.set(key, env as StoredEnvelope<unknown>);
  safeLsSet(`${LS_PREFIX}${key}`, JSON.stringify(env));
  if (options.isPageCache) {
    trackPageCacheKey(key);
  }
}

export function removeCachedValue(key: string): void {
  memoryStore.delete(key);
  safeLsRemove(`${LS_PREFIX}${key}`);
}

/* ============================================================================
   IndexedDB store for large payloads (Full 1,442 Catalog & Immutable Photos)
   ============================================================================ */
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openQuotaIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

export async function readIdbCache<T>(key: string): Promise<{ value: T; savedAt: number } | null> {
  const now = Date.now();
  const mem = memoryStore.get(`idb:${key}`) as StoredEnvelope<T> | undefined;
  if (mem) {
    if (now <= mem.expiresAt) return { value: mem.value, savedAt: mem.savedAt };
    memoryStore.delete(`idb:${key}`);
  }

  const idb = await openQuotaIdb();
  if (!idb) return null;

  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as StoredEnvelope<T> | undefined;
        if (!rec || typeof rec.expiresAt !== 'number' || now > rec.expiresAt) {
          resolve(null);
          return;
        }
        memoryStore.set(`idb:${key}`, rec as StoredEnvelope<unknown>);
        resolve({ value: rec.value, savedAt: rec.savedAt });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeIdbCache<T>(
  key: string,
  value: T,
  ttlMs: number,
  workspaceId?: string
): Promise<void> {
  const now = Date.now();
  const env: StoredEnvelope<T> = {
    value,
    savedAt: now,
    expiresAt: now + ttlMs,
    workspaceId,
  };
  memoryStore.set(`idb:${key}`, env as StoredEnvelope<unknown>);

  const idb = await openQuotaIdb();
  if (!idb) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(env, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteIdbCache(key: string): Promise<void> {
  memoryStore.delete(`idb:${key}`);
  const idb = await openQuotaIdb();
  if (!idb) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Clears project-related cached entries (counts, paginated pages, active queue, full catalog) locally. */
export function clearLocalProjectCachesOnly(workspaceId?: string): void {
  const prefixes = workspaceId
    ? [
        `counts:${workspaceId}`,
        `fcount:${workspaceId}:`,
        `page:${workspaceId}:`,
        `activeQueue:${workspaceId}`,
        `idb:fullCatalog:${workspaceId}`,
      ]
    : ['counts:', 'fcount:', 'page:', 'activeQueue:', 'idb:fullCatalog:'];

  for (const k of Array.from(memoryStore.keys())) {
    if (prefixes.some((p) => k.startsWith(p))) {
      memoryStore.delete(k);
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const fullKey = localStorage.key(i);
        if (!fullKey || !fullKey.startsWith(LS_PREFIX)) continue;
        const inner = fullKey.slice(LS_PREFIX.length);
        if (
          inner === 'page_keys' ||
          prefixes.some((p) => inner.startsWith(p))
        ) {
          keysToRemove.push(fullKey);
        }
      }
      keysToRemove.forEach((fk) => localStorage.removeItem(fk));
    }
  } catch {
    // ignore storage errors
  }

  if (workspaceId) {
    void deleteIdbCache(`fullCatalog:${workspaceId}`);
  }
}

export function invalidateWorkspaceProjectCaches(workspaceId?: string): void {
  clearLocalProjectCachesOnly(workspaceId);
  if (workspaceId) {
    broadcastCrossTab({ type: 'invalidate_projects', workspaceId });
  }
}

/* ============================================================================
   Multi-tab Leader Election for Firestore onSnapshot streams
   Ensures N open browser tabs share ONE realtime listener instead of N.
   ============================================================================ */
const LEADER_LEASE_MS = 12000;
const LEADER_HEARTBEAT_MS = 4500;

interface LeaderLease {
  tabId: string;
  expiresAt: number;
}

export function acquireRealtimeLeaderLease(
  streamKey: string,
  onRoleChange: (isLeader: boolean) => void
): () => void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    onRoleChange(true);
    return () => undefined;
  }

  const leaseKey = `${LS_PREFIX}leader:${streamKey}`;
  let currentLeader = false;
  let stopped = false;

  const readLease = (): LeaderLease | null => {
    try {
      const raw = localStorage.getItem(leaseKey);
      if (!raw) return null;
      return JSON.parse(raw) as LeaderLease;
    } catch {
      return null;
    }
  };

  const tryClaimOrRenew = () => {
    if (stopped) return;
    const now = Date.now();
    const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const lease = readLease();

    // Hidden tabs yield leadership if they don't already own it, or let visible tabs take over
    if (!lease || lease.expiresAt <= now || lease.tabId === TAB_ID) {
      if (!isHidden || (lease && lease.tabId === TAB_ID)) {
        const next: LeaderLease = { tabId: TAB_ID, expiresAt: now + LEADER_LEASE_MS };
        try {
          localStorage.setItem(leaseKey, JSON.stringify(next));
        } catch {
          // ignore
        }
        if (!currentLeader) {
          currentLeader = true;
          onRoleChange(true);
        }
        return;
      }
    }

    if (currentLeader) {
      currentLeader = false;
      onRoleChange(false);
    }
  };

  const releaseIfOwned = () => {
    const lease = readLease();
    if (lease && lease.tabId === TAB_ID) {
      try {
        localStorage.removeItem(leaseKey);
      } catch {
        // ignore
      }
    }
    if (currentLeader) {
      currentLeader = false;
      onRoleChange(false);
    }
  };

  tryClaimOrRenew();
  const timer = window.setInterval(tryClaimOrRenew, LEADER_HEARTBEAT_MS);

  const onStorage = (ev: StorageEvent) => {
    if (ev.key === leaseKey) {
      tryClaimOrRenew();
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      tryClaimOrRenew();
    }
  };
  const onBeforeUnload = () => {
    releaseIfOwned();
  };

  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('beforeunload', onBeforeUnload);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('beforeunload', onBeforeUnload);
    releaseIfOwned();
  };
}
