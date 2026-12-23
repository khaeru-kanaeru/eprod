import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpDown,
  BarChart3,
  Bell,
  BellOff,
  Database,
  Download,
  Inbox,
  Keyboard,
  Layers,
  LayoutGrid,
  LogOut,
  Mail,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  computeAssyGroupMonitoringStatus,
  FALLBACK_TAG,
  normalizeAssyKey,
} from '../utils/ngflow';
import {
  evaluateTicketSla,
  exportFilteredTicketsToCsv,
  loadSlaConfig,
  saveSlaConfig,
  sortTicketsByMode,
} from '../utils/slaAndExport';
import endocWordmarkImg from '../assets/endoc-wordmark.png';
import { DesktopNotificationPermission } from '../utils/desktopNotifications';
import { AppTheme } from '../utils/theme';
import { AdminPicUsersView } from '../components/AdminPicUsersView';
import { AdminSectionMonitoringView } from '../components/AdminSectionMonitoringView';
import { EnderReportModal } from '../components/EnderReportModal';
import { EngineeringDashboardView } from '../components/EngineeringDashboardView';
import { FilterDropdown } from '../components/FilterDropdown';
import { GeneralSearchBar } from '../components/GeneralSearchBar';
import { KebabMenu, KebabMenuGroup } from '../components/KebabMenu';
import { MailSidebarList } from '../components/MailSidebarList';
import { MailThreadView } from '../components/MailThreadView';
import { PhaseGridBoardView } from '../components/PhaseGridBoardView';
import { SlaConfigModal } from '../components/SlaConfigModal';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import {
  ActiveView,
  DateRangeFilter,
  EngSectionId,
  MailFolder,
  PicEngUser,
  PROD_DEPTS,
  ProdDept,
  QueueStatusFilter,
  SectionPicAssignmentMap,
  SlaConfig,
  ThreadMessage,
  Ticket,
  TicketPriority,
  TicketSortMode,
  ToastType,
  Workspace,
  WorkspaceMember,
} from '../types/ngflow';

interface EngineeringPortalProps {
  userDisplayName: string;
  activeCode: string;
  workspace: Workspace | null;
  members: WorkspaceMember[];
  activeView: ActiveView;
  activeFolder: MailFolder;
  nowMs: number;
  loading: boolean;
  syncError: string | null;
  allActiveTickets: Ticket[];
  allDeptTickets: Ticket[];
  inboxTotalCount: number;
  inboxUnreadCount: number;
  outboxTotalCount: number;
  trashTotalCount: number;
  criticalCount: number;
  filteredInboxTickets: Ticket[];
  filteredOutboxTickets: Ticket[];
  filteredTrashTickets: Ticket[];
  availableFolderTags: { tag: string; count: number }[];
  selectedTagFilter: string;
  activeThreadTicket: Ticket | null;
  activeThreadMessages: ThreadMessage[];
  defaultEngPic: string;
  submitting: boolean;
  globalWorkspaceQuery: string;
  prodDeptFilter: 'all' | ProdDept;
  deptCounts: Record<ProdDept, number>;
  priorityFilter: 'all' | TicketPriority;
  queueStatusFilter: QueueStatusFilter;
  dateRangeFilter: DateRangeFilter;
  hasActiveFilters: boolean;
  photoCache: Record<string, string>;
  globalSearchRef: React.RefObject<HTMLInputElement | null>;
  importFileRef: React.RefObject<HTMLInputElement | null>;
  onChangeView: (view: ActiveView) => void;
  onChangeFolder: (folder: MailFolder) => void;
  onSelectTagFilter: (tag: string) => void;
  onOpenTicket: (ticketId: string) => void;
  onCloseThread: () => void;
  onOpenEngValidationModal: () => void;
  onOpenEngValidationForTicket: (ticketId: string) => void;
  onSaveAffectedSections: (
    ticket: Ticket,
    selectedSections: EngSectionId[],
    adminPicName: string,
    sectionPicAssignments?: SectionPicAssignmentMap
  ) => Promise<void>;
  onToggleAdminSectionPending: (
    ticket: Ticket,
    pending: boolean,
    pendingNote: string
  ) => Promise<void>;
  onMoveToTrash: (ticket: Ticket) => void;
  onRestoreFromTrash: (ticket: Ticket) => void;
  onRequestDeleteTicket: (ticket: Ticket) => void;
  onEmptyTrash: () => void;
  onOpenGlobalSearch: (initialQuery?: string) => void;
  onOpenShortcutsModal: () => void;
  onLoadSampleData: () => void;
  onClearSampleData: () => void;
  onExportJson: () => void;
  onImportJson: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSignOut: () => void;
  onGlobalQueryChange: (q: string) => void;
  onProdDeptFilterChange: (dept: 'all' | ProdDept) => void;
  onPriorityFilterChange: (p: 'all' | TicketPriority) => void;
  onQueueStatusFilterChange: (s: QueueStatusFilter) => void;
  onDateRangeFilterChange: (d: DateRangeFilter) => void;
  onResetFilters: () => void;
  notificationPermission: DesktopNotificationPermission;
  desktopNotifEnabled: boolean;
  onToggleDesktopNotification: () => void;
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  onEnsurePhoto: (photoId: string) => void;
  onZoomImage: (src: string, caption: string) => void;
  onShowToast: (message: string, type: ToastType) => void;
  picUsers: PicEngUser[];
  onCreatePicUser: (payload: {
    name: string;
    defaultSection: EngSectionId | '';
    defaultSections?: EngSectionId[];
  }) => Promise<PicEngUser | null>;
  onUpdatePicUser: (
    userId: string,
    updates: {
      name?: string;
      defaultSection?: EngSectionId | '';
      defaultSections?: EngSectionId[];
      active?: boolean;
    }
  ) => Promise<void>;
  onDeletePicUser: (user: PicEngUser) => Promise<void>;
}

export function EngineeringPortal(props: EngineeringPortalProps) {
  const {
    workspace,
    activeView,
    activeFolder,
    nowMs,
    loading,
    syncError,
    allActiveTickets,
    allDeptTickets,
    inboxTotalCount,
    inboxUnreadCount,
    outboxTotalCount,
    trashTotalCount,
    criticalCount,
    filteredInboxTickets,
    filteredOutboxTickets,
    filteredTrashTickets,
    availableFolderTags,
    selectedTagFilter,
    activeThreadTicket,
    activeThreadMessages,
    defaultEngPic,
    submitting,
    globalWorkspaceQuery,
    prodDeptFilter,
    deptCounts,
    priorityFilter,
    queueStatusFilter,
    dateRangeFilter,
    hasActiveFilters,
    photoCache,
    globalSearchRef,
    importFileRef,
    onChangeView,
    onChangeFolder,
    onSelectTagFilter,
    onOpenTicket,
    onCloseThread,
    onOpenEngValidationModal,
    onOpenEngValidationForTicket,
    onSaveAffectedSections,
    onToggleAdminSectionPending,
    onMoveToTrash,
    onRestoreFromTrash,
    onRequestDeleteTicket,
    onEmptyTrash,
    onOpenGlobalSearch,
    onOpenShortcutsModal,
    onLoadSampleData,
    onClearSampleData,
    onExportJson,
    onImportJson,
    onSignOut,
    onGlobalQueryChange,
    onProdDeptFilterChange,
    onPriorityFilterChange,
    onQueueStatusFilterChange,
    onDateRangeFilterChange,
    onResetFilters,
    notificationPermission,
    desktopNotifEnabled,
    onToggleDesktopNotification,
    theme,
    onChangeTheme,
    onEnsurePhoto,
    onZoomImage,
    onShowToast,
    picUsers,
    onCreatePicUser,
    onUpdatePicUser,
    onDeletePicUser,
  } = props;

  const activePicUsersCount = useMemo(
    () => picUsers.filter((u) => u.active).length,
    [picUsers]
  );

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
      title: 'Data & Cadangan',
      items: [
        {
          id: 'sample-data',
          label: 'Muat Contoh Data',
          icon: <Database className="w-3.5 h-3.5" />,
          onClick: onLoadSampleData,
        },
        {
          id: 'clear-sample-data',
          label: 'Hapus Data Contoh (Alt+Delete)',
          icon: <Trash2 className="w-3.5 h-3.5" />,
          danger: true,
          onClick: onClearSampleData,
        },
        {
          id: 'backup-json',
          label: 'Backup Data (JSON)',
          icon: <Download className="w-3.5 h-3.5" />,
          onClick: onExportJson,
        },
        {
          id: 'restore-json',
          label: 'Restore Data (JSON)',
          icon: <Upload className="w-3.5 h-3.5" />,
          onClick: () => importFileRef.current?.click(),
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

  const [slaConfig, setSlaConfig] = useState<SlaConfig>(() => loadSlaConfig(workspace?.id || ''));
  const [slaModalOpen, setSlaModalOpen] = useState(false);
  const [mailSortMode, setMailSortMode] = useState<TicketSortMode>('default');
  const [onlyOverdueMail, setOnlyOverdueMail] = useState(false);

  useEffect(() => {
    setSlaConfig(loadSlaConfig(workspace?.id || ''));
  }, [workspace?.id]);

  const handleSaveSlaConfig = (next: SlaConfig) => {
    const saved = saveSlaConfig(workspace?.id || '', next);
    setSlaConfig(saved);
    onShowToast('Target SLA & eskalasi overdue berhasil diperbarui.', 'success');
  };

  const effectiveFolder: MailFolder =
    activeFolder === 'outbox' || activeFolder === 'trash' ? activeFolder : 'inbox';
  const rawFolderTickets =
    effectiveFolder === 'inbox'
      ? filteredInboxTickets
      : effectiveFolder === 'outbox'
        ? filteredOutboxTickets
        : filteredTrashTickets;
  const inboxOverdueCount = useMemo(
    () =>
      filteredInboxTickets.filter(
        (t) => t.status !== 'solved' && evaluateTicketSla(t, slaConfig, nowMs).isActiveOverdue
      ).length,
    [filteredInboxTickets, slaConfig, nowMs]
  );
  const folderTickets = useMemo(() => {
    const base =
      effectiveFolder === 'inbox' && onlyOverdueMail
        ? rawFolderTickets.filter(
            (t) => t.status !== 'solved' && evaluateTicketSla(t, slaConfig, nowMs).isActiveOverdue
          )
        : rawFolderTickets;
    if (mailSortMode === 'default') return base;
    return sortTicketsByMode(base, mailSortMode, slaConfig, nowMs, 'engineering');
  }, [effectiveFolder, onlyOverdueMail, rawFolderTickets, mailSortMode, slaConfig, nowMs]);

  const handleExportCurrentViewCsv = () => {
    const listToExport = activeView === 'mail' ? folderTickets : allActiveTickets;
    if (listToExport.length === 0) {
      onShowToast('Tidak ada data terfilter untuk diekspor ke CSV.', 'warning');
      return;
    }
    const scope = activeView === 'mail' ? `mail-${effectiveFolder}` : 'board-aktif';
    const { rowCount } = exportFilteredTicketsToCsv(listToExport, slaConfig, nowMs, {
      workspaceName: workspace?.name || 'endoc',
      scopeLabel: scope,
    });
    onShowToast(`Berhasil mengekspor ${rowCount} laporan NG ke CSV Excel.`, 'success');
  };

  const folderTotal =
    effectiveFolder === 'inbox'
      ? inboxTotalCount
      : effectiveFolder === 'outbox'
        ? outboxTotalCount
        : trashTotalCount;

  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [enderTicket, setEnderTicket] = useState<Ticket | null>(null);

  const availableGridTags = useMemo(() => {
    const counts = new Map<string, number>();
    allActiveTickets.forEach((t) => {
      const list = t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
      list.forEach((tag) => {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [allActiveTickets]);

  const effectiveGridTag = useMemo(() => {
    if (selectedTagFilter === 'ALL') return 'ALL';
    return availableGridTags.some((item) => item.tag === selectedTagFilter)
      ? selectedTagFilter
      : 'ALL';
  }, [selectedTagFilter, availableGridTags]);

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

  const hasOpenRightPane = Boolean(activeThreadTicket);

  const handleFolderTabClick = (folder: MailFolder) => {
    onChangeFolder(folder);
  };

  const handleSelectTicketFromList = (ticketId: string) => {
    onOpenTicket(ticketId);
  };

  const isBoardViewportLocked = activeView === 'grid' || activeView === 'monitoring';
  const totalDeptCount = PROD_DEPTS.reduce((sum, dept) => sum + (deptCounts[dept] || 0), 0);

  const renderDeptFilterTabs = () => (
    <div
      className="flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5 shrink-0"
      role="tablist"
      aria-label="Filter Departemen Customer"
    >
      <button
        type="button"
        role="tab"
        aria-selected={prodDeptFilter === 'all'}
        onClick={() => onProdDeptFilterChange('all')}
        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
          prodDeptFilter === 'all'
            ? 'bg-[#1D6BFF] text-white shadow-xs'
            : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
        }`}
      >
        <span>Semua Dept</span>
        <span className="font-mono-tabular text-[0.68rem] opacity-80">{totalDeptCount}</span>
      </button>
      {PROD_DEPTS.map((dept) => {
        const isActive = prodDeptFilter === dept;
        return (
          <button
            key={dept}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onProdDeptFilterChange(dept)}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-[#1D6BFF] text-white shadow-xs'
                : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
            }`}
          >
            <span>{dept}</span>
            <span className="font-mono-tabular text-[0.68rem] opacity-80">
              {deptCounts[dept] || 0}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className={`${
        isBoardViewportLocked ? 'xl:h-screen xl:overflow-hidden ' : ''
      }min-h-screen app-canvas flex flex-col`}
    >
      {/* ENDOC HEADER */}
      <header className="sticky top-0 z-40 glass-header-eng text-[#0B162C] shrink-0">
        <div className="h-[2.5px] w-full endoc-gradient-bar" aria-hidden="true" />
        <div className="w-full px-4 sm:px-6 min-h-[60px] py-1.5 flex items-center justify-between gap-4">
          {/* Zone 1: Brand + Role */}
          <div className="flex items-center gap-2.5 shrink-0" title="ENDOC — Engineering NG Document">
            <img
              src={endocWordmarkImg}
              alt="ENDOC"
              className="h-[18px] sm:h-5 w-auto object-contain shrink-0 select-none"
            />
            <span className="h-4 w-px bg-[#D8E2F0] shrink-0" aria-hidden="true" />
            <span className="font-display text-sm sm:text-[0.95rem] font-bold text-[#1D6BFF] whitespace-nowrap">
              Admin ENG
            </span>
          </div>

          {/* Zone 2: Grouped Navigation Inside Bold Solid-Colored Container Cards */}
          <nav
            className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto py-0.5"
            aria-label="Navigasi Portal Admin Engineering"
          >
            {/* Card Group 1: Admin ENG <-> Customer (Bold Industrial Orange Card) */}
            <div
              className="flex items-center gap-1 p-1 rounded-xl bg-[#EA580C] border border-[#C2410C] shadow-[0_3px_10px_rgba(234,88,12,0.28)] shrink-0"
              role="group"
              aria-label="Admin ENG ke Customer"
            >
              <button
                type="button"
                onClick={() => onChangeView('mail')}
                className={`h-8 px-2.5 sm:px-3 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'mail'
                    ? 'bg-white text-[#C2410C] shadow-xs'
                    : 'text-white/95 hover:text-white hover:bg-white/15'
                }`}
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>Mail</span>
                {inboxUnreadCount > 0 ? (
                  <span
                    className={`font-mono-tabular text-[0.68rem] font-extrabold px-1.5 py-0.2 rounded ${
                      activeView === 'mail'
                        ? 'bg-[#FFF7ED] text-[#EA580C]'
                        : 'bg-white/20 text-white'
                    }`}
                  >
                    {inboxUnreadCount}
                  </span>
                ) : inboxTotalCount > 0 ? (
                  <span
                    className={`font-mono-tabular text-[0.68rem] font-bold ${
                      activeView === 'mail' ? 'text-[#EA580C]/80' : 'text-white/80'
                    }`}
                  >
                    {inboxTotalCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => onChangeView('grid')}
                className={`h-8 px-2.5 sm:px-3 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'grid'
                    ? 'bg-white text-[#C2410C] shadow-xs'
                    : 'text-white/95 hover:text-white hover:bg-white/15'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>Board</span>
                <span
                  className={`hidden sm:inline font-mono-tabular text-[0.68rem] font-bold ${
                    activeView === 'grid' ? 'text-[#EA580C]/80' : 'text-white/80'
                  }`}
                >
                  {allActiveTickets.length}
                </span>
              </button>
            </div>

            {/* Card Group 2: Admin ENG -> PIC ENG (Bold Cobalt Blue Card) */}
            <div
              className="flex items-center gap-1 p-1 rounded-xl bg-[#1D6BFF] border border-[#1557D6] shadow-[0_3px_10px_rgba(29,107,255,0.28)] shrink-0"
              role="group"
              aria-label="Admin ENG ke PIC ENG"
            >
              <button
                type="button"
                onClick={() => onChangeView('monitoring')}
                className={`h-8 px-2.5 sm:px-3 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'monitoring'
                    ? 'bg-white text-[#1D6BFF] shadow-xs'
                    : 'text-white/95 hover:text-white hover:bg-white/15'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Monitoring</span>
                {monitoringPendingCount > 0 && (
                  <span
                    className={`font-mono-tabular text-[0.68rem] font-extrabold px-1.5 py-0.2 rounded ${
                      activeView === 'monitoring'
                        ? 'bg-[#EFF6FF] text-[#1D6BFF]'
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
                className={`h-8 px-2.5 sm:px-3 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'dashboard'
                    ? 'bg-white text-[#1D6BFF] shadow-xs'
                    : 'text-white/95 hover:text-white hover:bg-white/15'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeView('pic_users')}
                className={`h-8 px-2.5 sm:px-3 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'pic_users'
                    ? 'bg-white text-[#1D6BFF] shadow-xs'
                    : 'text-white/95 hover:text-white hover:bg-white/15'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>User PIC</span>
                {activePicUsersCount > 0 && (
                  <span
                    className={`font-mono-tabular text-[0.68rem] font-bold ${
                      activeView === 'pic_users' ? 'text-[#1D6BFF]/80' : 'text-white/80'
                    }`}
                  >
                    {activePicUsersCount}
                  </span>
                )}
              </button>
            </div>
          </nav>

          {/* Zone 3: Utilities */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenGlobalSearch('')}
              title="Cari global Assy, terminal, solusi lama (Ctrl+K)"
              className="h-8 px-2.5 sm:px-3 rounded-lg bg-[#F8FAFD] hover:bg-[#EEF3FA] border border-[#D8E2F0] text-[#0B162C] transition-colors cursor-pointer inline-flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              <span className="hidden md:inline">Cari</span>
              <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[0.62rem] font-mono-tabular font-semibold text-[#64748B] bg-white border border-[#D8E2F0] rounded">
                Ctrl K
              </kbd>
            </button>

            <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} compact />

            {notificationPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={onToggleDesktopNotification}
                title={
                  notificationPermission === 'granted'
                    ? desktopNotifEnabled
                      ? 'Notifikasi Desktop Aktif (klik untuk nonaktifkan)'
                      : 'Notifikasi Desktop Nonaktif (klik untuk aktifkan)'
                    : notificationPermission === 'denied'
                      ? 'Izin Notifikasi Desktop diblokir browser'
                      : 'Aktifkan Notifikasi Desktop'
                }
                aria-label="Notifikasi Desktop"
                className={`h-8 w-8 rounded-lg border cursor-pointer inline-flex items-center justify-center transition-colors shrink-0 ${
                  notificationPermission === 'granted' && desktopNotifEnabled
                    ? 'bg-[#059669] border-[#059669] text-white hover:bg-[#047857]'
                    : 'bg-white border-[#D8E2F0] text-[#3B4B68] hover:bg-[#EEF3FA] hover:text-[#0B162C]'
                }`}
              >
                {notificationPermission === 'granted' && desktopNotifEnabled ? (
                  <Bell className="w-3.5 h-3.5" />
                ) : notificationPermission === 'default' ? (
                  <Bell className="w-3.5 h-3.5" />
                ) : (
                  <BellOff className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              title="Keluar Portal Engineering"
              className="h-8 px-2.5 text-xs font-semibold text-[#3B4B68] hover:text-[#DC2626] bg-white hover:bg-red-50 border border-[#D8E2F0] hover:border-red-200 rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Keluar</span>
            </button>

            <KebabMenu
              variant="light"
              groups={headerUtilityGroups}
              ariaLabel="Menu Utilitas Engineering"
              buttonClassName="h-8 w-8 bg-white border-[#D8E2F0] hover:bg-[#EEF3FA] text-[#3B4B68] rounded-lg"
            />
          </div>
        </div>
      </header>

      <input
        ref={importFileRef}
        type="file"
        accept=".json,application/json"
        onChange={onImportJson}
        className="hidden"
      />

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

      {/* WORKSPACE TOOLBAR (MODE MAIL & MODE BOARD) */}
      {activeView !== 'dashboard' && activeView !== 'monitoring' && activeView !== 'pic_users' && (
        <div className="glass-subbar shrink-0">
          <div className="w-full px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 flex-wrap">
            {activeView === 'mail' ? (
              <div className="flex items-center gap-3 flex-wrap flex-1 min-w-0">
                {/* Midnight Navy Segmented Folder Switch */}
                <div
                  className="flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5 overflow-x-auto shrink-0"
                  role="tablist"
                  aria-label="Folder Pesan Engineering"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveFolder === 'inbox'}
                    onClick={() => handleFolderTabClick('inbox')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      effectiveFolder === 'inbox'
                        ? 'bg-[#0B162C] text-white shadow-xs'
                        : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                    }`}
                  >
                    <Inbox className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span>Masuk</span>
                    <span
                      className={`font-mono-tabular text-[0.7rem] ${
                        inboxUnreadCount > 0
                          ? effectiveFolder === 'inbox'
                            ? 'font-bold text-[#7DD3FC]'
                            : 'font-bold text-[#1D6BFF]'
                          : 'opacity-70'
                      }`}
                    >
                      {inboxUnreadCount > 0 ? `${inboxUnreadCount} baru` : inboxTotalCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveFolder === 'outbox'}
                    onClick={() => handleFolderTabClick('outbox')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      effectiveFolder === 'outbox'
                        ? 'bg-[#0B162C] text-white shadow-xs'
                        : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span>Keluar</span>
                    <span className="font-mono-tabular text-[0.7rem] opacity-70">
                      {outboxTotalCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveFolder === 'trash'}
                    onClick={() => handleFolderTabClick('trash')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      effectiveFolder === 'trash'
                        ? 'bg-[#0B162C] text-white shadow-xs'
                        : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span>Sampah</span>
                    <span className="font-mono-tabular text-[0.7rem] opacity-70">
                      {trashTotalCount}
                    </span>
                  </button>
                </div>

                {/* Production Dept Filter */}
                {renderDeptFilterTabs()}

                {availableFolderTags.length > 0 && (
                  <select
                    id="engFolderTagFilter"
                    aria-label="Filter Kategori"
                    value={selectedTagFilter}
                    onChange={(e) => onSelectTagFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer max-w-[210px] truncate"
                  >
                    <option value="ALL">Semua Kategori ({folderTotal})</option>
                    {availableFolderTags.map(({ tag, count }) => (
                      <option key={tag} value={tag}>
                        {tag} ({count})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              /* Mode Board: Dept Filter & Category */
              <div className="flex items-center gap-2.5 flex-wrap flex-1 min-w-0">
                {renderDeptFilterTabs()}

                {availableGridTags.length > 0 && (
                  <select
                    aria-label="Filter Kategori Mode Board"
                    value={effectiveGridTag}
                    onChange={(e) => onSelectTagFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer max-w-[220px] truncate"
                  >
                    <option value="ALL">Semua Kategori ({allActiveTickets.length})</option>
                    {availableGridTags.map(({ tag, count }) => (
                      <option key={tag} value={tag}>
                        {tag} ({count})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Shared Utility Filters */}
            <div className="flex items-center gap-2 justify-end flex-wrap">
              {activeView === 'mail' && effectiveFolder === 'inbox' && (
                <button
                  type="button"
                  onClick={() => setOnlyOverdueMail((prev) => !prev)}
                  className={`px-2.5 py-1.5 text-xs font-mono-tabular font-bold rounded-lg border cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                    onlyOverdueMail
                      ? 'bg-[#DC2626] text-white border-[#DC2626]'
                      : inboxOverdueCount > 0
                        ? 'bg-red-50 text-[#DC2626] border-red-200 hover:bg-[#DC2626] hover:text-white'
                        : 'bg-white text-[#64748B] border-[#D8E2F0] hover:text-[#0B162C]'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Overdue ({inboxOverdueCount})</span>
                </button>
              )}

              {activeView === 'mail' && effectiveFolder !== 'trash' && (
                <div className="inline-flex items-center gap-1">
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <select
                    aria-label="Urutkan Antrean Pesan"
                    value={mailSortMode}
                    onChange={(e) => setMailSortMode(e.target.value as TicketSortMode)}
                    className="px-2 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                  >
                    <option value="default">Urut: Default</option>
                    <option value="sla_overdue">Urut: SLA Overdue</option>
                    <option value="priority">Urut: Prioritas</option>
                    <option value="newest">Urut: Terbaru</option>
                  </select>
                </div>
              )}

              {(activeView === 'grid' || effectiveFolder === 'inbox') && criticalCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onPriorityFilterChange(priorityFilter === 'critical' ? 'all' : 'critical')
                  }
                  className={`px-2.5 py-1.5 text-xs font-mono-tabular font-bold rounded-lg border cursor-pointer transition-colors whitespace-nowrap ${
                    priorityFilter === 'critical'
                      ? 'bg-[#DC2626] text-white border-[#DC2626]'
                      : 'bg-red-50 text-[#DC2626] border-red-200 hover:bg-[#DC2626] hover:text-white'
                  }`}
                >
                  {criticalCount} Kritis
                </button>
              )}

              <FilterDropdown
                priorityFilter={priorityFilter}
                queueStatusFilter={queueStatusFilter}
                dateRangeFilter={dateRangeFilter}
                accentColor="blue"
                onPriorityChange={onPriorityFilterChange}
                onQueueStatusChange={onQueueStatusFilterChange}
                onDateRangeChange={onDateRangeFilterChange}
                onReset={onResetFilters}
              />

              <button
                type="button"
                onClick={() => setSlaModalOpen(true)}
                title="Atur target SLA respon & penyelesaian"
                className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#1D6BFF]" />
                <span>Atur SLA</span>
              </button>

              <button
                type="button"
                onClick={handleExportCurrentViewCsv}
                title="Ekspor daftar terfilter ke file CSV Excel"
                className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#059669]" />
                <span>Export CSV</span>
              </button>

              {(hasActiveFilters || selectedTagFilter !== 'ALL' || onlyOverdueMail || mailSortMode !== 'default') && (
                <button
                  type="button"
                  onClick={() => {
                    onResetFilters();
                    onSelectTagFilter('ALL');
                    setOnlyOverdueMail(false);
                    setMailSortMode('default');
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold text-[#1D6BFF] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Reset
                </button>
              )}

              {activeView === 'grid' && (
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(true)}
                  className="px-3 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Archive className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>History</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <main
        className={`w-full px-4 sm:px-6 py-4 flex-1 min-h-0 flex flex-col ${
          isBoardViewportLocked ? 'xl:overflow-hidden' : ''
        }`}
      >
        {(activeView === 'mail' || activeView === 'grid') && (
          <div className="mb-3 shrink-0">
            <GeneralSearchBar
              ref={globalSearchRef}
              value={globalWorkspaceQuery}
              onChange={onGlobalQueryChange}
              placeholder={
                prodDeptFilter === 'all'
                  ? 'Cari umum di semua departemen: No Assy, CCT, WP, PIC, kategori NG, atau isi pesan...'
                  : `Cari umum di Dept ${prodDeptFilter}: No Assy, CCT, WP, PIC, kategori NG, atau isi pesan...`
              }
              ariaLabel="Pencarian umum Admin Engineering"
              shortcutHint="/"
              accent="blue"
              resultHint={
                globalWorkspaceQuery.trim()
                  ? activeView === 'mail'
                    ? `${folderTickets.length} pesan`
                    : `${allActiveTickets.length} aktif`
                  : undefined
              }
            />
          </div>
        )}

        {loading ? (
          <div className="flex flex-col flex-1">
            <div className="h-[calc(100vh-196px)] min-h-[420px] glass-panel rounded-xl animate-pulse" />
          </div>
        ) : activeView === 'mail' ? (
          <div
            className={`relative flex flex-col lg:flex-row lg:items-stretch flex-1 ${
              hasOpenRightPane ? 'gap-4' : 'gap-0'
            }`}
          >
            {/* LEFT PANE: FULL-WIDTH LIST WHEN IDLE, SLIM SIDEBAR WHEN THREAD OPENED */}
            <aside
              className={`glass-panel rounded-xl overflow-hidden flex-col min-w-0 ${
                hasOpenRightPane
                  ? 'hidden lg:flex w-full lg:w-[290px] xl:w-[320px] lg:shrink-0 lg:h-[calc(100vh-196px)] min-h-[420px]'
                  : 'flex w-full h-[calc(100vh-196px)] min-h-[420px]'
              }`}
            >
              <MailSidebarList
                folder={effectiveFolder}
                role="engineering"
                nowMs={nowMs}
                slaConfig={slaConfig}
                tickets={folderTickets}
                drafts={[]}
                totalFolderCount={folderTotal}
                selectedTicketId={activeThreadTicket?.id || null}
                selectedDraftId={null}
                expanded={!hasOpenRightPane}
                submitting={submitting}
                onSelectTicket={handleSelectTicketFromList}
                onSelectDraft={() => {}}
                onDeleteDraft={() => {}}
                onMoveToTrash={onMoveToTrash}
                onRestoreFromTrash={onRestoreFromTrash}
                onPermanentDelete={onRequestDeleteTicket}
                onEmptyTrash={onEmptyTrash}
              />
            </aside>

            {/* RIGHT PANE: REVEALED MESSAGE DISPLAY */}
            {hasOpenRightPane && activeThreadTicket && (
              <section className="glass-panel rounded-xl overflow-hidden flex flex-col min-w-0 w-full lg:flex-1 min-h-[600px] lg:h-[calc(100vh-196px)] animate-modal-enter">
                <MailThreadView
                  ticket={activeThreadTicket}
                  messages={activeThreadMessages}
                  role="engineering"
                  defaultSenderName={defaultEngPic}
                  photoCache={photoCache}
                  submitting={submitting}
                  slaConfig={slaConfig}
                  nowMs={nowMs}
                  picUsers={picUsers}
                  onCloseThread={onCloseThread}
                  onEnsurePhoto={onEnsurePhoto}
                  onZoomImage={onZoomImage}
                  onOpenEngValidationModal={onOpenEngValidationModal}
                  onOpenEnderModal={(t) => setEnderTicket(t)}
                  onSaveAffectedSections={onSaveAffectedSections}
                  onMoveToTrash={onMoveToTrash}
                  onRestoreFromTrash={onRestoreFromTrash}
                  onRequestDeleteTicket={onRequestDeleteTicket}
                  onShowToast={onShowToast}
                />
              </section>
            )}
          </div>
        ) : activeView === 'grid' ? (
          <PhaseGridBoardView
            workspaceId={workspace?.id || allActiveTickets[0]?.workspaceId || ''}
            role="engineering"
            prodDept={prodDeptFilter}
            tickets={allActiveTickets}
            nowMs={nowMs}
            selectedTicketId={activeThreadTicket?.id || null}
            searchQuery={globalWorkspaceQuery}
            priorityFilter={priorityFilter}
            queueStatusFilter={queueStatusFilter}
            dateRangeFilter={dateRangeFilter}
            selectedTag={effectiveGridTag}
            historyModalOpen={historyModalOpen}
            onOpenHistoryModal={() => setHistoryModalOpen(true)}
            onCloseHistoryModal={() => setHistoryModalOpen(false)}
            onOpenTicket={onOpenTicket}
          />
        ) : activeView === 'monitoring' ? (
          <AdminSectionMonitoringView
            tickets={allActiveTickets}
            defaultAdminPic={defaultEngPic}
            picUsers={picUsers}
            photoCache={photoCache}
            submitting={submitting}
            nowMs={nowMs}
            slaConfig={slaConfig}
            workspaceName={workspace?.name || 'Ruang Kerja Engineering'}
            prodDeptFilter={prodDeptFilter}
            deptCounts={deptCounts}
            onProdDeptFilterChange={onProdDeptFilterChange}
            onOpenSlaConfig={() => setSlaModalOpen(true)}
            onShowToast={onShowToast}
            onEnsurePhoto={onEnsurePhoto}
            onZoomImage={onZoomImage}
            onSaveAffectedSections={onSaveAffectedSections}
            onToggleAdminSectionPending={onToggleAdminSectionPending}
            onOpenTicketThread={onOpenTicket}
            onOpenEngValidationForTicket={onOpenEngValidationForTicket}
            onOpenEnderModal={(t) => setEnderTicket(t)}
          />
        ) : activeView === 'pic_users' ? (
          <AdminPicUsersView
            workspaceName={workspace?.name || 'Ruang Kerja Engineering'}
            picUsers={picUsers}
            tickets={allDeptTickets}
            submitting={submitting}
            onCreatePicUser={onCreatePicUser}
            onUpdatePicUser={onUpdatePicUser}
            onDeletePicUser={onDeletePicUser}
            onShowToast={onShowToast}
          />
        ) : (
          <EngineeringDashboardView
            workspaceName={workspace?.name || 'Ruang Kerja Engineering'}
            tickets={allActiveTickets}
            allDeptTickets={allDeptTickets}
            picUsers={picUsers}
            nowMs={nowMs}
            slaConfig={slaConfig}
            dateRangeFilter={dateRangeFilter}
            prodDeptFilter={prodDeptFilter}
            deptCounts={deptCounts}
            onProdDeptFilterChange={onProdDeptFilterChange}
            onDateRangeFilterChange={onDateRangeFilterChange}
            onOpenSlaConfig={() => setSlaModalOpen(true)}
            onShowToast={onShowToast}
            onOpenTicket={onOpenTicket}
            onOpenEnderModal={(t) => setEnderTicket(t)}
            onOpenGlobalSearch={onOpenGlobalSearch}
            onBackToMail={() => onChangeView('mail')}
          />
        )}
      </main>

      {/* FLOATING THREAD DETAIL MODAL (WHEN OPENING A MESSAGE IN MODE GRID) */}
      {!loading && activeView === 'grid' && activeThreadTicket && (
        <div
          className="fixed inset-0 z-60 bg-[#0B162C]/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={`Detail Pesan ${activeThreadTicket.assyNo}`}
          onClick={onCloseThread}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl h-[90vh] max-h-[900px] min-h-[480px] endoc-modal-frame rounded-xl overflow-hidden flex flex-col animate-modal-enter"
          >
            <MailThreadView
              ticket={activeThreadTicket}
              messages={activeThreadMessages}
              role="engineering"
              defaultSenderName={defaultEngPic}
              photoCache={photoCache}
              submitting={submitting}
              floatingModal
              slaConfig={slaConfig}
              nowMs={nowMs}
              onCloseThread={onCloseThread}
              onEnsurePhoto={onEnsurePhoto}
              onZoomImage={onZoomImage}
              onOpenEngValidationModal={onOpenEngValidationModal}
              onOpenEnderModal={(t) => setEnderTicket(t)}
              onSaveAffectedSections={onSaveAffectedSections}
              onMoveToTrash={onMoveToTrash}
              onRestoreFromTrash={onRestoreFromTrash}
              onRequestDeleteTicket={onRequestDeleteTicket}
              onShowToast={onShowToast}
            />
          </div>
        </div>
      )}

      {/* ADMIN ENG ONLY: ENGINEERING NG DOCUMENT REPORT (ENDER) MODAL */}
      <EnderReportModal
        open={Boolean(enderTicket)}
        workspaceId={workspace?.id || enderTicket?.workspaceId || ''}
        workspaceName={workspace?.name || 'Ruang Kerja Engineering'}
        workspaceEngCode={workspace?.engCode}
        ticket={enderTicket}
        initialMessages={
          enderTicket && activeThreadTicket && enderTicket.id === activeThreadTicket.id
            ? activeThreadMessages
            : undefined
        }
        picUsers={picUsers}
        photoCache={photoCache}
        onClose={() => setEnderTicket(null)}
        onZoomImage={onZoomImage}
        onShowToast={onShowToast}
      />

      {/* ADMIN ENG: CONFIGURABLE SLA TARGETS MODAL */}
      <SlaConfigModal
        isOpen={slaModalOpen}
        config={slaConfig}
        onClose={() => setSlaModalOpen(false)}
        onSave={handleSaveSlaConfig}
      />
    </div>
  );
}
