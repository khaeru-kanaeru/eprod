import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PlantCode, ProjectRecord, ProjectStatus, RequestType } from '../types/bei';
import {
  fetchProjectsServerPage,
  ProjectPageCursor,
  searchProjectsByRequest,
  SERVER_PAGE_SIZE,
  ServerProjectSort,
} from '../services/beiFirestoreService';
import { CACHE_TTL } from '../services/firestoreQuotaCache';

export interface UseServerPaginatedProjectsOptions {
  workspaceId: string;
  enabled?: boolean;
  pageSize?: number;
  plant?: 'ALL' | PlantCode;
  requestType?: 'ALL' | RequestType;
  status?: 'ALL' | ProjectStatus;
  statusIn?: ProjectStatus[];
  isDeleted?: boolean;
  sortBy?: ServerProjectSort;
  searchQuery?: string;
  refreshKey?: number | string;
}

interface CachedPageEntry {
  items: ProjectRecord[];
  cursor: ProjectPageCursor | null;
  hasMore: boolean;
}

export function useServerPaginatedProjects(
  opts: UseServerPaginatedProjectsOptions
) {
  const {
    workspaceId,
    enabled = true,
    pageSize = SERVER_PAGE_SIZE,
    plant = 'ALL',
    requestType = 'ALL',
    status = 'ALL',
    statusIn,
    isDeleted = false,
    sortBy = 'newest',
    searchQuery = '',
    refreshKey = 0,
  } = opts;

  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery.trim());
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const statusInKey = statusIn ? statusIn.join(',') : '';
  const filterSignature = `${workspaceId}|${plant}|${requestType}|${status}|${statusInKey}|${isDeleted}|${sortBy}|${pageSize}|${refreshKey}`;

  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ProjectRecord[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Client cache for already-fetched server pages (supports both DocumentSnapshot & serializable field-value cursors)
  const pageCacheRef = useRef<Map<number, CachedPageEntry>>(new Map());
  const cacheSigRef = useRef<string>('');
  const searchResultsRef = useRef<ProjectRecord[] | null>(null);
  const searchSigRef = useRef<string>('');
  const [localRefreshTick, setLocalRefreshTick] = useState(0);
  const forceNextFetchRef = useRef(false);
  const lastManualRefreshAtRef = useRef(0);

  // Reset to page 1 when filters or search change
  useEffect(() => {
    setPage(1);
  }, [filterSignature, debouncedSearch]);

  const refresh = useCallback(() => {
    const now = Date.now();
    // Anti-spam cooldown guard against rapid repeated Refresh clicks
    if (now - lastManualRefreshAtRef.current < CACHE_TTL.MANUAL_REFRESH_COOLDOWN_MS) {
      return;
    }
    lastManualRefreshAtRef.current = now;
    forceNextFetchRef.current = true;
    pageCacheRef.current.clear();
    searchResultsRef.current = null;
    setLocalRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !workspaceId) {
      setItems([]);
      setTotalCount(0);
      setHasMore(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const isSearchMode = Boolean(debouncedSearch);
    const shouldForceRefresh = forceNextFetchRef.current;
    forceNextFetchRef.current = false;

    const load = async () => {
      setLoading(true);
      setError(null);

      try {
        if (isSearchMode) {
          const sSig = `${filterSignature}|q=${debouncedSearch}`;
          let matched: ProjectRecord[];
          if (!shouldForceRefresh && searchSigRef.current === sSig && searchResultsRef.current) {
            matched = searchResultsRef.current;
          } else {
            matched = await searchProjectsByRequest(workspaceId, debouncedSearch, {
              plant,
              requestType,
              status,
              statusIn,
            });
            if (cancelled) return;
            searchSigRef.current = sSig;
            searchResultsRef.current = matched;
          }

          const startIdx = (page - 1) * pageSize;
          const slice = matched.slice(startIdx, startIdx + pageSize);
          setItems(slice);
          setTotalCount(matched.length);
          setHasMore(startIdx + slice.length < matched.length);
          return;
        }

        // Pure server-side cursor pagination (33 items/page) backed by persistent cache
        const fullSig = `${filterSignature}|r=${localRefreshTick}`;
        if (cacheSigRef.current !== fullSig) {
          pageCacheRef.current.clear();
          cacheSigRef.current = fullSig;
        }

        const cached = pageCacheRef.current.get(page);
        if (cached && !shouldForceRefresh) {
          setItems(cached.items);
          setHasMore(cached.hasMore);
          return;
        }

        // Determine cursor from page - 1 (supports serializable field-value cursors from persistent cache!)
        let cursor: ProjectPageCursor | null = null;
        if (page > 1) {
          const prev = pageCacheRef.current.get(page - 1);
          if (prev?.cursor) {
            cursor = prev.cursor;
          } else {
            let walkPage = 1;
            let walkCursor: ProjectPageCursor | null = null;
            for (let p = page - 1; p >= 1; p -= 1) {
              const entry = pageCacheRef.current.get(p);
              if (entry?.cursor) {
                walkPage = p + 1;
                walkCursor = entry.cursor;
                break;
              }
            }
            for (let p = walkPage; p < page; p += 1) {
              const stepRes = await fetchProjectsServerPage(workspaceId, {
                plant,
                requestType,
                status,
                statusIn,
                isDeleted,
                sortBy,
                pageSize,
                cursor: walkCursor,
                includeCount: p === 1 && totalCount === null,
                forceRefresh: shouldForceRefresh,
              });
              if (cancelled) return;
              const stepCursor = stepRes.lastDoc ?? stepRes.lastCursorValues;
              pageCacheRef.current.set(p, {
                items: stepRes.items,
                cursor: stepCursor,
                hasMore: stepRes.hasMore,
              });
              if (typeof stepRes.totalMatching === 'number') {
                setTotalCount(stepRes.totalMatching);
              }
              walkCursor = stepCursor;
              if (!stepCursor) break;
            }
            cursor = walkCursor;
          }
        }

        const res = await fetchProjectsServerPage(workspaceId, {
          plant,
          requestType,
          status,
          statusIn,
          isDeleted,
          sortBy,
          pageSize,
          cursor,
          includeCount: page === 1,
          forceRefresh: shouldForceRefresh,
        });
        if (cancelled) return;

        const nextCursor = res.lastDoc ?? res.lastCursorValues;
        pageCacheRef.current.set(page, {
          items: res.items,
          cursor: nextCursor,
          hasMore: res.hasMore,
        });
        setItems(res.items);
        if (typeof res.totalMatching === 'number') {
          setTotalCount(res.totalMatching);
          setHasMore(page * pageSize < res.totalMatching);
        } else if (totalCount !== null) {
          setHasMore(page * pageSize < totalCount && res.hasMore);
        } else {
          setHasMore(res.hasMore);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Gagal memuat data dari server.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, workspaceId, filterSignature, debouncedSearch, page, localRefreshTick]);

  const totalPages = useMemo(() => {
    if (totalCount === null) return hasMore ? page + 1 : page;
    return Math.max(1, Math.ceil(totalCount / pageSize));
  }, [totalCount, pageSize, hasMore, page]);

  const goFirst = useCallback(() => setPage(1), []);
  const goPrev = useCallback(() => setPage((p) => Math.max(1, p - 1)), []);
  const goNext = useCallback(() => {
    if (hasMore || (totalCount !== null && page < Math.ceil(totalCount / pageSize))) {
      setPage((p) => p + 1);
    }
  }, [hasMore, totalCount, page, pageSize]);

  return {
    items,
    page,
    pageSize,
    totalCount,
    totalPages,
    hasMore: totalCount !== null ? page < totalPages : hasMore,
    hasPrev: page > 1,
    loading,
    error,
    isSearchMode: Boolean(debouncedSearch),
    setPage,
    goFirst,
    goPrev,
    goNext,
    refresh,
  };
}
