import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalGate } from './components/PortalGate';
import { ActiveAppView, BeiHeader } from './components/BeiHeader';
import { Lightbox } from './components/Lightbox';
import { ToastContainer } from './components/ToastContainer';
import { NpdPortal } from './pages/NpdPortal';
import { EngProductionPortal } from './pages/EngProductionPortal';
import { EngBreakdownPortal } from './pages/EngBreakdownPortal';
import { EngMarketingPortal } from './pages/EngMarketingPortal';
import { AdminPortal } from './pages/AdminPortal';
import { BeiDashboard } from './pages/BeiDashboard';
import { BeiMonitoringView } from './pages/BeiMonitoringView';
import {
  BeiSession,
  BeiWorkspace,
  EngProdSectionId,
  LightboxState,
  ProjectRecord,
  ToastItem,
} from './types/bei';
import {
  authenticateBeiCode,
  fetchActiveQueueProjects,
  getCachedActiveQueueProjects,
  subscribeActiveQueueProjects,
  subscribeBeiCredential,
  subscribeBeiWorkspace,
  verifyBeiCredentialCached,
} from './services/beiFirestoreService';
import {
  acquireRealtimeLeaderLease,
  CACHE_TTL,
  onCrossTabEvent,
} from './services/firestoreQuotaCache';
import {
  allEngProdSectionsClosed,
  DEFAULT_WORKSPACE_ID,
} from './utils/bei';
import {
  AppTheme,
  applyAppTheme,
  loadStoredTheme,
  saveStoredTheme,
} from './utils/theme';

const SESSION_STORAGE_KEY = 'bei_drawing_session_v1';
const HIDDEN_TAB_PAUSE_MS = 10 * 60 * 1000;

function loadStoredSession(): BeiSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BeiSession;
    if (
      parsed &&
      typeof parsed.code === 'string' &&
      /^[0-9]{6}$/.test(parsed.code) &&
      parsed.workspaceId &&
      parsed.role
    ) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveStoredSession(next: BeiSession | null) {
  try {
    if (!next) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  const [theme, setTheme] = useState<AppTheme>(() => loadStoredTheme());
  const [session, setSession] = useState<BeiSession | null>(() => loadStoredSession());
  const [workspace, setWorkspace] = useState<BeiWorkspace | null>(null);
  const [previewDashboard, setPreviewDashboard] = useState(false);
  const [activeView, setActiveView] = useState<ActiveAppView>(() => {
    const stored = loadStoredSession();
    return stored?.role === 'manager' ? 'monitoring' : 'portal';
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeQueueProjects, setActiveQueueProjects] = useState<ProjectRecord[]>(() => {
    const stored = loadStoredSession();
    if (stored?.workspaceId && stored.role !== 'admin') {
      return getCachedActiveQueueProjects(stored.workspaceId)?.items ?? [];
    }
    return [];
  });
  const [mutationVersion, setMutationVersion] = useState(0);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const mutationVersionRef = useRef(0);
  const bumpMutationVersion = useCallback(() => {
    mutationVersionRef.current += 1;
    setMutationVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    applyAppTheme(theme);
  }, [theme]);

  const handleChangeTheme = useCallback((nextTheme: AppTheme) => {
    setTheme(nextTheme);
    saveStoredTheme(nextTheme);
    applyAppTheme(nextTheme);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, type: 'success' | 'warning' | 'error' = 'success') => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-4), { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Subscribe ONLY to lightweight active queue (open / in_progress / close_breakdown) when logged in (not Admin).
  // Protected against F5 refresh storms (45s persistent cache cooldown), multi-tab duplication (single leader tab),
  // and background tab waste (pauses listener if tab stays hidden > 60s).
  const workspaceId = session?.workspaceId || (previewDashboard ? DEFAULT_WORKSPACE_ID : '');
  const shouldSubscribeActiveQueue = Boolean(session?.workspaceId && session.role !== 'admin');

  // Cross-tab synchronization: receive active queue pushes & invalidations from sibling tabs (0 Firestore reads)
  useEffect(() => {
    if (!workspaceId) return undefined;
    return onCrossTabEvent((event) => {
      if (event.workspaceId !== workspaceId) return;
      if (event.type === 'active_queue_update') {
        setActiveQueueProjects(event.items as ProjectRecord[]);
      } else if (event.type === 'invalidate_projects') {
        mutationVersionRef.current += 1;
        setMutationVersion((v) => v + 1);
      }
    });
  }, [workspaceId]);

  const activeQueueForceAttachRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (shouldSubscribeActiveQueue && session?.workspaceId) {
      const wsId = session.workspaceId;
      const initialCached = getCachedActiveQueueProjects(wsId);
      if (initialCached) {
        setActiveQueueProjects(initialCached.items);
      }

      let disposed = false;
      let isLeader = false;
      let unsubSnapshot: (() => void) | null = null;
      let cooldownTimer: number | null = null;
      let hiddenPauseTimer: number | null = null;

      const clearTimers = () => {
        if (cooldownTimer !== null) {
          window.clearTimeout(cooldownTimer);
          cooldownTimer = null;
        }
        if (hiddenPauseTimer !== null) {
          window.clearTimeout(hiddenPauseTimer);
          hiddenPauseTimer = null;
        }
      };

      const detachSnapshot = () => {
        if (cooldownTimer !== null) {
          window.clearTimeout(cooldownTimer);
          cooldownTimer = null;
        }
        if (unsubSnapshot) {
          unsubSnapshot();
          unsubSnapshot = null;
        }
      };

      const attachNow = () => {
        if (disposed || !isLeader || unsubSnapshot) return;
        unsubSnapshot = subscribeActiveQueueProjects(
          wsId,
          (activeItems) => {
            if (!disposed) {
              setActiveQueueProjects(activeItems);
            }
          },
          () => {
            if (!disposed) {
              pushToast('Koneksi real-time Firestore mengalami kendala.', 'warning');
            }
          }
        );
      };

      const scheduleAttach = (bypassCooldown = false) => {
        if (disposed || !isLeader || unsubSnapshot) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        if (cooldownTimer !== null) {
          window.clearTimeout(cooldownTimer);
          cooldownTimer = null;
        }

        const cached = getCachedActiveQueueProjects(wsId);
        if (!bypassCooldown && cached && cached.withinCooldown && mutationVersionRef.current === 0) {
          const delayMs = Math.max(150, CACHE_TTL.ACTIVE_QUEUE_COOLDOWN_MS - cached.ageMs);
          cooldownTimer = window.setTimeout(() => {
            cooldownTimer = null;
            attachNow();
          }, delayMs);
          return;
        }
        attachNow();
      };

      activeQueueForceAttachRef.current = () => {
        if (!disposed && isLeader && !unsubSnapshot) {
          scheduleAttach(true);
        }
      };

      const releaseLeader = acquireRealtimeLeaderLease(`active_queue:${wsId}`, (leader) => {
        isLeader = leader;
        if (leader) {
          scheduleAttach(false);
        } else {
          clearTimers();
          detachSnapshot();
          // Hydrate from latest shared cache written by leader tab
          const latest = getCachedActiveQueueProjects(wsId);
          if (latest && !disposed) {
            setActiveQueueProjects(latest.items);
          }
        }
      });

      const handleVisibilityChange = () => {
        if (disposed) return;
        if (document.visibilityState === 'hidden') {
          if (hiddenPauseTimer !== null) window.clearTimeout(hiddenPauseTimer);
          hiddenPauseTimer = window.setTimeout(() => {
            hiddenPauseTimer = null;
            if (document.visibilityState === 'hidden') {
              detachSnapshot();
            }
          }, HIDDEN_TAB_PAUSE_MS);
        } else {
          if (hiddenPauseTimer !== null) {
            window.clearTimeout(hiddenPauseTimer);
            hiddenPauseTimer = null;
          }
          if (isLeader && !unsubSnapshot) {
            scheduleAttach(false);
          } else {
            const latest = getCachedActiveQueueProjects(wsId);
            if (latest) setActiveQueueProjects(latest.items);
          }
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);

      return () => {
        disposed = true;
        activeQueueForceAttachRef.current = null;
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        clearTimers();
        detachSnapshot();
        releaseLeader();
      };
    }

    if (previewDashboard) {
      let cancelled = false;
      const cached = getCachedActiveQueueProjects(DEFAULT_WORKSPACE_ID);
      if (cached) {
        setActiveQueueProjects(cached.items);
      }
      void fetchActiveQueueProjects(DEFAULT_WORKSPACE_ID)
        .then((items) => {
          if (!cancelled) setActiveQueueProjects(items);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }

    setActiveQueueProjects([]);
    return undefined;
  }, [shouldSubscribeActiveQueue, previewDashboard, session?.workspaceId, pushToast]);

  // If a local mutation occurs while the F5 cooldown timer is still delaying realtime attachment, attach immediately
  useEffect(() => {
    if (mutationVersion > 0) {
      activeQueueForceAttachRef.current?.();
    }
  }, [mutationVersion]);

  const selfPinRotationLockRef = useRef(false);

  // Subscribe to workspace configuration ONLY for Admin view (non-admin portals never use workspace doc)
  useEffect(() => {
    if (!session?.workspaceId || session.role !== 'admin') {
      setWorkspace(null);
      return undefined;
    }
    const unsub = subscribeBeiWorkspace(session.workspaceId, (ws) => {
      setWorkspace(ws);
    });
    return () => unsub();
  }, [session?.workspaceId, session?.role]);

  // Credential validation:
  // - Admin keeps realtime listener so self-PIN rotation & live edits stay synchronized.
  // - Non-admin roles use 5-minute persistent cache (0 Firestore reads on repeated F5 refreshes)
  //   and re-verify automatically when returning to the tab after TTL expires.
  useEffect(() => {
    if (!session?.code) return undefined;
    const activeCode = session.code;

    const applyCredentialState = (
      cred: Awaited<ReturnType<typeof verifyBeiCredentialCached>>
    ) => {
      if (selfPinRotationLockRef.current) return;
      if (!cred || cred.active === false) {
        setSession(null);
        setWorkspace(null);
        setPreviewDashboard(false);
        setActiveView('portal');
        saveStoredSession(null);
        pushToast(
          'Sesi berakhir karena lisensi dinonaktifkan atau PIN diganti oleh Admin.',
          'warning'
        );
        return;
      }

      setSession((prev) => {
        if (!prev || prev.code !== activeCode) return prev;
        if (
          prev.displayName === cred.displayName &&
          prev.role === cred.role &&
          prev.sectionId === cred.sectionId &&
          (prev.slotKey || '') === (cred.slotKey || '') &&
          (prev.licenseId || '') === (cred.licenseId || '')
        ) {
          return prev;
        }
        const updated: BeiSession = {
          ...prev,
          displayName: cred.displayName,
          role: cred.role,
          sectionId: cred.sectionId,
          slotKey: cred.slotKey || '',
          licenseId: cred.licenseId,
        };
        saveStoredSession(updated);
        return updated;
      });
    };

    if (session.role === 'admin') {
      const unsub = subscribeBeiCredential(activeCode, (cred) => {
        applyCredentialState(cred);
      });
      return () => unsub();
    }

    let cancelled = false;
    const runCachedVerify = () => {
      void verifyBeiCredentialCached(activeCode)
        .then((cred) => {
          if (!cancelled) applyCredentialState(cred);
        })
        .catch(() => undefined);
    };

    runCachedVerify();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runCachedVerify();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [session?.code, session?.role, pushToast]);

  // Enforce Manager view constraint (cannot enter writable portal tab)
  const handleChangeView = useCallback(
    (next: ActiveAppView) => {
      if (session?.role === 'manager' && next === 'portal') {
        setActiveView('monitoring');
        return;
      }
      setActiveView(next);
    },
    [session?.role]
  );

  const handleAuthenticate = useCallback(
    async (code: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const cred = await authenticateBeiCode(code);
        if (!cred) {
          setAuthError('Kode lisensi 6 digit tidak ditemukan. Hubungi Admin Lisensi.');
          return;
        }
        if (cred.active === false) {
          setAuthError('Lisensi dengan PIN tersebut sedang dinonaktifkan oleh Admin.');
          return;
        }
        const nextSession: BeiSession = {
          code: cred.code,
          workspaceId: cred.workspaceId,
          workspaceName: cred.workspaceName,
          role: cred.role,
          sectionId: cred.sectionId,
          slotKey: cred.slotKey || '',
          displayName: cred.displayName,
          licenseId: cred.licenseId,
        };
        setSession(nextSession);
        setPreviewDashboard(false);
        setActiveView(cred.role === 'manager' ? 'monitoring' : 'portal');
        saveStoredSession(nextSession);
        pushToast(`Berhasil masuk sebagai ${nextSession.displayName}.`, 'success');
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? 'Gagal terhubung ke Firestore. Silakan coba lagi.'
            : 'Terjadi kesalahan saat verifikasi kode.'
        );
      } finally {
        setAuthLoading(false);
      }
    },
    [pushToast]
  );

  const handleSelfPinRotationLock = useCallback((locked: boolean) => {
    selfPinRotationLockRef.current = locked;
  }, []);

  const handleAdminSessionSync = useCallback((nextCode: string, nextDisplayName: string) => {
    setSession((prev) => {
      if (!prev) return prev;
      const updated: BeiSession = {
        ...prev,
        code: nextCode,
        displayName: nextDisplayName || prev.displayName,
      };
      saveStoredSession(updated);
      return updated;
    });
  }, []);

  const handleLogout = useCallback(() => {
    setSession(null);
    setWorkspace(null);
    setPreviewDashboard(false);
    setActiveView('portal');
    setAuthError(null);
    saveStoredSession(null);
  }, []);

  const badgeCount = useMemo(() => {
    if (!session || session.role === 'manager' || session.role === 'admin') return 0;
    if (session.role === 'eng_production' && session.sectionId) {
      const sec = session.sectionId as EngProdSectionId;
      return activeQueueProjects.filter(
        (p) => p.requestType === 'RFP' && p.engProdSections[sec]?.status !== 'close'
      ).length;
    }
    if (session.role === 'eng_breakdown') {
      return activeQueueProjects.filter(
        (p) =>
          p.status !== 'close_breakdown' &&
          p.status !== 'close' &&
          (p.requestType === 'RFQ' || allEngProdSectionsClosed(p.engProdSections))
      ).length;
    }
    if (session.role === 'eng_marketing') {
      return activeQueueProjects.filter((p) => p.status === 'close_breakdown').length;
    }
    return activeQueueProjects.filter((p) => p.status === 'open').length;
  }, [session, activeQueueProjects]);

  if (!session && !previewDashboard) {
    return (
      <ErrorBoundary>
        <PortalGate
          onAuthenticate={handleAuthenticate}
          onOpenDashboardPreview={() => {
            setPreviewDashboard(true);
            setActiveView('dashboard');
          }}
          theme={theme}
          onChangeTheme={handleChangeTheme}
          loading={authLoading}
          error={authError}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </ErrorBoundary>
    );
  }

  const effectiveView: ActiveAppView = !session
    ? activeView === 'monitoring'
      ? 'monitoring'
      : 'dashboard'
    : session.role === 'manager' && activeView === 'portal'
      ? 'monitoring'
      : activeView;

  const isReadOnlyView = !session || session.role === 'manager';

  return (
    <ErrorBoundary>
      <div className="min-h-screen app-canvas flex flex-col">
        <BeiHeader
          session={session}
          activeView={effectiveView}
          onChangeView={handleChangeView}
          onLogout={handleLogout}
          theme={theme}
          onChangeTheme={handleChangeTheme}
          badgeCount={badgeCount}
        />

        <main className="flex-1 pb-10">
          {effectiveView === 'monitoring' ? (
            <BeiMonitoringView
              workspaceId={workspaceId || DEFAULT_WORKSPACE_ID}
              activeQueueProjects={activeQueueProjects}
              mutationVersion={mutationVersion}
              onOpenLightbox={setLightbox}
              readOnly={isReadOnlyView}
            />
          ) : !session || effectiveView === 'dashboard' ? (
            <BeiDashboard
              workspaceId={workspaceId || DEFAULT_WORKSPACE_ID}
              mutationVersion={mutationVersion}
              onToast={pushToast}
              readOnly={isReadOnlyView}
            />
          ) : session.role === 'admin' ? (
            <AdminPortal
              session={session}
              workspace={workspace}
              onToast={pushToast}
              onAdminSessionSync={handleAdminSessionSync}
              onSelfPinRotationLock={handleSelfPinRotationLock}
            />
          ) : session.role === 'npd' ? (
            <NpdPortal
              session={session}
              activeQueueProjects={activeQueueProjects}
              mutationVersion={mutationVersion}
              onDataMutated={bumpMutationVersion}
              onToast={pushToast}
              onOpenLightbox={setLightbox}
            />
          ) : session.role === 'eng_production' ? (
            <EngProductionPortal
              session={session}
              activeQueueProjects={activeQueueProjects}
              mutationVersion={mutationVersion}
              onDataMutated={bumpMutationVersion}
              onToast={pushToast}
              onOpenLightbox={setLightbox}
            />
          ) : session.role === 'eng_breakdown' ? (
            <EngBreakdownPortal
              session={session}
              activeQueueProjects={activeQueueProjects}
              mutationVersion={mutationVersion}
              onDataMutated={bumpMutationVersion}
              onToast={pushToast}
              onOpenLightbox={setLightbox}
            />
          ) : (
            <EngMarketingPortal
              session={session}
              activeQueueProjects={activeQueueProjects}
              mutationVersion={mutationVersion}
              onDataMutated={bumpMutationVersion}
              onToast={pushToast}
              onOpenLightbox={setLightbox}
            />
          )}
        </main>

        <Lightbox lightbox={lightbox} onClose={() => setLightbox(null)} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </ErrorBoundary>
  );
}
