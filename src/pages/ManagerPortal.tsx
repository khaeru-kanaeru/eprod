import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Eye,
  Keyboard,
  Layers,
  LogOut,
} from 'lucide-react';
import {
  computeAssyGroupMonitoringStatus,
  normalizeAssyKey,
} from '../utils/ngflow';
import { loadSlaConfig } from '../utils/slaAndExport';
import { AppTheme } from '../utils/theme';
import endocWordmarkImg from '../assets/endoc-wordmark.png';
import { AdminSectionMonitoringView } from '../components/AdminSectionMonitoringView';
import { EnderReportModal } from '../components/EnderReportModal';
import { EngineeringDashboardView } from '../components/EngineeringDashboardView';
import { KebabMenu, KebabMenuGroup } from '../components/KebabMenu';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import {
  ActiveView,
  DateRangeFilter,
  PicEngUser,
  ProdDept,
  Ticket,
  ToastType,
  Workspace,
} from '../types/ngflow';

interface ManagerPortalProps {
  workspace: Workspace | null;
  activeView: ActiveView;
  nowMs: number;
  loading: boolean;
  syncError: string | null;
  allActiveTickets: Ticket[];
  allDeptTickets: Ticket[];
  picUsers: PicEngUser[];
  prodDeptFilter: 'all' | ProdDept;
  deptCounts: Record<ProdDept, number>;
  dateRangeFilter: DateRangeFilter;
  photoCache: Record<string, string>;
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  onChangeView: (view: 'monitoring' | 'dashboard') => void;
  onProdDeptFilterChange: (dept: 'all' | ProdDept) => void;
  onDateRangeFilterChange: (d: DateRangeFilter) => void;
  onEnsurePhoto: (photoId: string) => void;
  onZoomImage: (src: string, caption: string) => void;
  onOpenShortcutsModal: () => void;
  onSignOut: () => void;
  onShowToast: (message: string, type: ToastType) => void;
}

export function ManagerPortal({
  workspace,
  activeView,
  nowMs,
  loading,
  syncError,
  allActiveTickets,
  allDeptTickets,
  picUsers,
  prodDeptFilter,
  deptCounts,
  dateRangeFilter,
  photoCache,
  theme,
  onChangeTheme,
  onChangeView,
  onProdDeptFilterChange,
  onDateRangeFilterChange,
  onEnsurePhoto,
  onZoomImage,
  onOpenShortcutsModal,
  onSignOut,
  onShowToast,
}: ManagerPortalProps) {
  const [enderTicket, setEnderTicket] = useState<Ticket | null>(null);

  const slaConfig = useMemo(() => loadSlaConfig(workspace?.id || ''), [workspace?.id]);

  const effectiveView: 'monitoring' | 'dashboard' =
    activeView === 'dashboard' ? 'dashboard' : 'monitoring';

  const monitoringPendingCount = useMemo(() => {
    const byAssy = new Map<string, Ticket[]>();
    for (const t of allActiveTickets) {
      if (!t.affectedSections || t.affectedSections.length === 0) continue;
      const key = normalizeAssyKey(t.assyNo) || t.id;
      const bucket = byAssy.get(key);
      if (bucket) bucket.push(t);
      else byAssy.set(key, [t]);
    }
    let count = 0;
    for (const groupTickets of byAssy.values()) {
      const mStatus = computeAssyGroupMonitoringStatus(groupTickets);
      if (mStatus === 'open' || mStatus === 'on_progress' || mStatus === 'pending') {
        count += 1;
      }
    }
    return count;
  }, [allActiveTickets]);

  const headerUtilityGroups: KebabMenuGroup[] = [
    {
      title: 'Bantuan',
      items: [
        {
          id: 'shortcuts',
          label: 'Pintasan Keyboard (?)',
          icon: <Keyboard className="w-3.5 h-3.5" />,
          onClick: onOpenShortcutsModal,
        },
      ],
    },
    {
      title: 'Sesi',
      items: [
        {
          id: 'sign-out',
          label: 'Keluar',
          icon: <LogOut className="w-3.5 h-3.5" />,
          danger: true,
          onClick: onSignOut,
        },
      ],
    },
  ];

  const isBoardViewportLocked = effectiveView === 'monitoring';

  return (
    <div
      className={`${
        isBoardViewportLocked ? 'xl:h-screen xl:overflow-hidden ' : ''
      }min-h-screen app-canvas flex flex-col`}
    >
      {/* ENDOC HEADER — Strictly Read-Only Manager Portal */}
      <header className="sticky top-0 z-40 glass-header-eng text-[#0B162C] shrink-0">
        <div className="h-[2.5px] w-full endoc-gradient-bar" aria-hidden="true" />
        <div className="w-full px-4 sm:px-6 min-h-[60px] py-1.5 flex items-center justify-between gap-4">
          {/* Zone 1: Brand + Manager Role */}
          <div className="flex items-center gap-2.5 shrink-0" title="ENDOC — Portal Manager (Read-Only)">
            <img
              src={endocWordmarkImg}
              alt="ENDOC"
              className="h-[18px] sm:h-5 w-auto object-contain shrink-0 select-none"
            />
            <span className="h-4 w-px bg-[#D8E2F0] shrink-0" aria-hidden="true" />
            <span className="font-display text-sm sm:text-[0.95rem] font-bold text-[#0D9488] whitespace-nowrap">
              Manager
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.62rem] font-extrabold uppercase tracking-wider bg-[#EEF3FA] text-[#3B4B68] border border-[#D8E2F0]">
              <Eye className="w-3 h-3 shrink-0" />
              <span>Read-Only</span>
            </span>
          </div>

          {/* Zone 2: ONLY Monitoring & Dashboard Admin ENG */}
          <nav
            className="flex items-center gap-2.5 overflow-x-auto py-0.5"
            aria-label="Navigasi Portal Manager"
          >
            <div
              className="flex items-center gap-1 p-1 rounded-xl bg-[#0F766E] border border-[#115E59] shadow-[0_3px_10px_rgba(15,118,110,0.28)] shrink-0"
              role="group"
              aria-label="Modul Manager Read-Only"
            >
              <button
                type="button"
                onClick={() => onChangeView('monitoring')}
                className={`h-8 px-3 sm:px-3.5 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  effectiveView === 'monitoring'
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-white/95 hover:text-white hover:bg-white/15'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Monitoring</span>
                {monitoringPendingCount > 0 && (
                  <span
                    className={`font-mono-tabular text-[0.68rem] font-extrabold px-1.5 py-0.2 rounded ${
                      effectiveView === 'monitoring'
                        ? 'bg-[#F0FDFA] text-[#0F766E]'
                        : 'bg-white/20 text-white'
                    }`}
                  >
                    {monitoringPendingCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onChangeView('dashboard')}
                className={`h-8 px-3 sm:px-3.5 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  effectiveView === 'dashboard'
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-white/95 hover:text-white hover:bg-white/15'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                <span>Dashboard</span>
              </button>
            </div>
          </nav>

          {/* Zone 3: Theme + Sign Out */}
          <div className="flex items-center gap-2 shrink-0">
            <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} compact />

            <button
              type="button"
              onClick={onSignOut}
              title="Keluar Portal Manager"
              className="h-8 px-2.5 text-xs font-semibold text-[#3B4B68] hover:text-[#DC2626] bg-white hover:bg-red-50 border border-[#D8E2F0] hover:border-red-200 rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Keluar</span>
            </button>

            <KebabMenu
              variant="light"
              groups={headerUtilityGroups}
              ariaLabel="Menu Utilitas Manager"
              buttonClassName="h-8 w-8 bg-white border-[#D8E2F0] hover:bg-[#EEF3FA] text-[#3B4B68] rounded-lg"
            />
          </div>
        </div>
      </header>

      {syncError && (
        <div className="bg-red-50 border-b border-red-200 px-4 sm:px-6 py-2 shrink-0">
          <div className="w-full text-xs font-semibold text-[#991B1B] flex items-center justify-between gap-4">
            <span>Kendala sinkronisasi cloud: {syncError}</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="underline font-bold cursor-pointer shrink-0"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <main
        className={`w-full px-4 sm:px-6 py-4 flex-1 min-h-0 flex flex-col ${
          isBoardViewportLocked ? 'xl:overflow-hidden' : ''
        }`}
      >
        {loading ? (
          <div className="flex flex-col flex-1">
            <div className="h-[calc(100vh-140px)] min-h-[420px] glass-panel rounded-xl animate-pulse" />
          </div>
        ) : effectiveView === 'monitoring' ? (
          <AdminSectionMonitoringView
            tickets={allActiveTickets}
            defaultAdminPic="Manager"
            picUsers={picUsers}
            photoCache={photoCache}
            submitting={false}
            readOnly
            nowMs={nowMs}
            slaConfig={slaConfig}
            workspaceName={workspace?.name || 'Ruang Kerja Engineering'}
            prodDeptFilter={prodDeptFilter}
            deptCounts={deptCounts}
            onProdDeptFilterChange={onProdDeptFilterChange}
            onShowToast={onShowToast}
            onEnsurePhoto={onEnsurePhoto}
            onZoomImage={onZoomImage}
            onOpenEnderModal={(t) => setEnderTicket(t)}
          />
        ) : (
          <EngineeringDashboardView
            workspaceName={workspace?.name || 'Ruang Kerja Engineering'}
            tickets={allActiveTickets}
            allDeptTickets={allDeptTickets}
            picUsers={picUsers}
            nowMs={nowMs}
            slaConfig={slaConfig}
            readOnly
            dateRangeFilter={dateRangeFilter}
            prodDeptFilter={prodDeptFilter}
            deptCounts={deptCounts}
            onProdDeptFilterChange={onProdDeptFilterChange}
            onDateRangeFilterChange={onDateRangeFilterChange}
            onShowToast={onShowToast}
            onOpenEnderModal={(t) => setEnderTicket(t)}
          />
        )}
      </main>

      {/* READ-ONLY ENDER PDF REPORT PREVIEW */}
      <EnderReportModal
        open={Boolean(enderTicket)}
        workspaceId={workspace?.id || enderTicket?.workspaceId || ''}
        workspaceName={workspace?.name || 'Ruang Kerja Engineering'}
        workspaceEngCode={workspace?.engCode}
        ticket={enderTicket}
        picUsers={picUsers}
        photoCache={photoCache}
        onClose={() => setEnderTicket(null)}
        onZoomImage={onZoomImage}
        onShowToast={onShowToast}
      />
    </div>
  );
}
