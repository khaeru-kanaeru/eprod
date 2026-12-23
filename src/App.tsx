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
  subscribeActiveQueueProjects,
  subscribeBeiCredential,
  subscribeBeiWorkspace,
} from './services/beiFirestoreService';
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
  const [activeQueueProjects, setActiveQueueProjects] = useState<ProjectRecord[]>([]);
  const [mutationVersion, setMutationVersion] = useState(0);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const bumpMutationVersion = useCallback(() => {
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
  // Historical & full-database views paginate strictly at 33 items per page via server-side cursor queries.
  const workspaceId = session?.workspaceId || (previewDashboard ? DEFAULT_WORKSPACE_ID : '');
  const shouldSubscribeActiveQueue = Boolean(session?.workspaceId && session.role !== 'admin');
  useEffect(() => {
    if (shouldSubscribeActiveQueue && session?.workspaceId) {
      const unsub = subscribeActiveQueueProjects(
        session.workspaceId,
        (activeItems) => {
          setActiveQueueProjects(activeItems);
        },
        () => {
          pushToast('Koneksi real-time Firestore mengalami kendala.', 'warning');
        }
      );
      return () => unsub();
    }

    if (previewDashboard) {
      let cancelled = false;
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

  const selfPinRotationLockRef = useRef(false);

  // Subscribe to workspace configuration for Admin view & project numbering context
  useEffect(() => {
    if (!session?.workspaceId) {
      setWorkspace(null);
      return;
    }
    const unsub = subscribeBeiWorkspace(session.workspaceId, (ws) => {
      setWorkspace(ws);
    });
    return () => unsub();
  }, [session?.workspaceId]);

  // Subscribe directly to active session's credential so renames, role edits, or deactivation apply live
  useEffect(() => {
    if (!session?.code) return;
    const activeCode = session.code;
    const unsub = subscribeBeiCredential(activeCode, (cred) => {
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
    });
    return () => unsub();
  }, [session?.code, pushToast]);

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
