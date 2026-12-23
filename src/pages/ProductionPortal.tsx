import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  BellOff,
  Database,
  Download,
  FileEdit,
  Inbox,
  Keyboard,
  Layers,
  LayoutGrid,
  LogOut,
  Mail,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { FALLBACK_TAG, normalizeAssyKey, PROD_DEPT_META } from '../utils/ngflow';
import { loadSlaConfig } from '../utils/slaAndExport';
import endocWordmarkImg from '../assets/endoc-wordmark.png';
import { DesktopNotificationPermission } from '../utils/desktopNotifications';
import { AppTheme } from '../utils/theme';
import { AdminSectionMonitoringView } from '../components/AdminSectionMonitoringView';
import { FilterDropdown } from '../components/FilterDropdown';
import { GeneralSearchBar } from '../components/GeneralSearchBar';
import { InlineComposePanel, InlineComposePanelHandle } from '../components/InlineComposePanel';
import { KebabMenu, KebabMenuGroup } from '../components/KebabMenu';
import { MailSidebarList } from '../components/MailSidebarList';
import { MailThreadView } from '../components/MailThreadView';
import { PhaseGridBoardView } from '../components/PhaseGridBoardView';
import { ReportNgEdgeDock } from '../components/ReportNgEdgeDock';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import {
  ActiveView,
  DateRangeFilter,
  DraftItem,
  MailFolder,
  ProdDept,
  QueueStatusFilter,
  SlaConfig,
  ThreadMessage,
  Ticket,
  TicketPriority,
  ToastType,
  Workspace,
  WorkspaceMember,
} from '../types/ngflow';

interface ProductionPortalProps {
  userDisplayName: string;
  activeCode: string;
  activeProdDept: ProdDept;
  workspace: Workspace | null;
  members: WorkspaceMember[];
  activeView: ActiveView;
  activeFolder: MailFolder;
  nowMs: number;
  slaConfig?: SlaConfig;
  loading: boolean;
  syncError: string | null;
  inboxTotalCount: number;
  inboxUnreadCount: number;
  outboxTotalCount: number;
  trashTotalCount: number;
  drafts: DraftItem[];
  existingTickets: Ticket[];
  filteredInboxTickets: Ticket[];
  filteredOutboxTickets: Ticket[];
  filteredTrashTickets: Ticket[];
  availableFolderTags: { tag: string; count: number }[];
  selectedTagFilter: string;
  activeThreadTicket: Ticket | null;
  activeThreadMessages: ThreadMessage[];
  composeOpen: boolean;
  activeDraft: DraftItem | null;
  assyHistory: string[];
  cctHistory: string[];
  wpHistory: string[];
  prodPicHistory: string[];
  defaultProdPic: string;
  submitting: boolean;
  globalWorkspaceQuery: string;
  priorityFilter: 'all' | TicketPriority;
  queueStatusFilter: QueueStatusFilter;
  dateRangeFilter: DateRangeFilter;
  hasActiveFilters: boolean;
  photoCache: Record<string, string>;
  globalSearchRef: React.RefObject<HTMLInputElement | null>;
  importFileRef: React.RefObject<HTMLInputElement | null>;
  composePanelRef: React.RefObject<InlineComposePanelHandle | null>;
  onChangeView: (view: ActiveView) => void;
  onChangeFolder: (folder: MailFolder) => void;
  onSelectTagFilter: (tag: string) => void;
  onStartCompose: (draft?: DraftItem | null) => void;
  onCancelCompose: () => void;
  onSaveDraft: (
    draftPayload: {
      id?: string;
      assyNo: string;
      cctNo: string;
      wpNo: string;
      priority: TicketPriority;
      prodPic: string;
      rawText: string;
      tags: string[];
      prodPhotoDataUrl: string | null;
    },
    options?: { openDraftsFolder?: boolean }
  ) => void;
  onDeleteDraft: (draftId: string) => void;
  onCreateTicket: (
    payload: {
      assyNo: string;
      cctNo: string;
      wpNo: string;
      priority: TicketPriority;
      prodPic: string;
      rawText: string;
      tags: string[];
      prodPhotoDataUrl: string | null;
    },
    sourceDraftId?: string
  ) => Promise<void>;
  onOpenTicket: (ticketId: string) => void;
  onCloseThread: () => void;
  onSendProdReply: (payload: {
    ticketId: string;
    senderName: string;
    rawText: string;
    revisionReply: string;
    priority: TicketPriority;
    tags: string[];
    newProdPhotoDataUrl: string | null;
    removeProdPhoto: boolean;
    keepPhotoId?: string;
    isRevision?: boolean;
  }) => Promise<void>;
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
  onShowToast: (message: string, type?: ToastType) => void;
}

export function ProductionPortal(props: ProductionPortalProps) {
  const {
    activeProdDept,
    workspace,
    activeView,
    activeFolder,
    nowMs,
    slaConfig,
    loading,
    syncError,
    inboxTotalCount,
    inboxUnreadCount,
    outboxTotalCount,
    trashTotalCount,
    drafts,
    existingTickets,
    filteredInboxTickets,
    filteredOutboxTickets,
    filteredTrashTickets,
    availableFolderTags,
    selectedTagFilter,
    activeThreadTicket,
    activeThreadMessages,
    composeOpen,
    activeDraft,
    assyHistory,
    cctHistory,
    wpHistory,
    prodPicHistory,
    defaultProdPic,
    submitting,
    globalWorkspaceQuery,
    priorityFilter,
    queueStatusFilter,
    dateRangeFilter,
    hasActiveFilters,
    photoCache,
    globalSearchRef,
    importFileRef,
    composePanelRef,
    onChangeView,
    onChangeFolder,
    onSelectTagFilter,
    onStartCompose,
    onCancelCompose,
    onSaveDraft,
    onDeleteDraft,
    onCreateTicket,
    onOpenTicket,
    onCloseThread,
    onSendProdReply,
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
  } = props;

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

  const folderTickets =
    activeFolder === 'inbox'
      ? filteredInboxTickets
      : activeFolder === 'outbox'
        ? filteredOutboxTickets
        : activeFolder === 'trash'
          ? filteredTrashTickets
          : [];
  const folderTotal =
    activeFolder === 'inbox'
      ? inboxTotalCount
      : activeFolder === 'outbox'
        ? outboxTotalCount
        : activeFolder === 'trash'
          ? trashTotalCount
          : drafts.length;

  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  const availableGridTags = useMemo(() => {
    const counts = new Map<string, number>();
    existingTickets.forEach((t) => {
      const list = t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
      list.forEach((tag) => {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [existingTickets]);

  const effectiveGridTag = useMemo(() => {
    if (selectedTagFilter === 'ALL') return 'ALL';
    return availableGridTags.some((item) => item.tag === selectedTagFilter)
      ? selectedTagFilter
      : 'ALL';
  }, [selectedTagFilter, availableGridTags]);

  const customerMonitoredAssyCount = useMemo(() => {
    const keys = new Set<string>();
    existingTickets.forEach((t) => {
      if (!t.isDeleted && t.prodDept === activeProdDept) {
        keys.add(normalizeAssyKey(t.assyNo) || t.id);
      }
    });
    return keys.size;
  }, [existingTickets, activeProdDept]);

  const effectiveSlaConfig = useMemo(
    () => slaConfig || loadSlaConfig(workspace?.id || ''),
    [slaConfig, workspace?.id]
  );

  const [composeDrawerMounted, setComposeDrawerMounted] = useState(composeOpen);
  const [composeDrawerVisible, setComposeDrawerVisible] = useState(composeOpen);
  const drawerCloseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (drawerCloseTimerRef.current !== null) {
      window.clearTimeout(drawerCloseTimerRef.current);
      drawerCloseTimerRef.current = null;
    }

    if (composeOpen) {
      setComposeDrawerMounted(true);
      const raf = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setComposeDrawerVisible(true);
        });
      });
      return () => window.cancelAnimationFrame(raf);
    }

    setComposeDrawerVisible(false);
    drawerCloseTimerRef.current = window.setTimeout(() => {
      setComposeDrawerMounted(false);
      drawerCloseTimerRef.current = null;
    }, 320);

    return () => {
      if (drawerCloseTimerRef.current !== null) {
        window.clearTimeout(drawerCloseTimerRef.current);
        drawerCloseTimerRef.current = null;
      }
    };
  }, [composeOpen]);

  const hasOpenRightPane = Boolean(activeThreadTicket);

  const guardComposeThen = (action: () => void) => {
    if (composeOpen && composePanelRef.current) {
      composePanelRef.current.requestClose(action);
      return;
    }
    action();
  };

  const handleFolderTabClick = (folder: MailFolder) => {
    guardComposeThen(() => {
      onChangeFolder(folder);
    });
  };

  const handleSelectTicketFromList = (ticketId: string) => {
    guardComposeThen(() => {
      onOpenTicket(ticketId);
    });
  };

  const activeDeptMeta = PROD_DEPT_META[activeProdDept];

  return (
    <div
      className={`${
        activeView === 'grid' || activeView === 'monitoring' ? 'lg:h-screen lg:overflow-hidden ' : ''
      }min-h-screen app-canvas flex flex-col`}
    >
      {/* ENDOC HEADER */}
      <header className="sticky top-0 z-40 glass-header-prod text-[#0B162C] shrink-0">
        <div className="h-[2.5px] w-full endoc-gradient-bar" aria-hidden="true" />
        <div className="w-full px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Zone 1: Brand + Role + Active Dept */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0" title="ENDOC — Engineering NG Document">
              <img
                src={endocWordmarkImg}
                alt="ENDOC"
                className="h-[18px] sm:h-5 w-auto object-contain shrink-0 select-none"
              />
              <span className="h-4 w-px bg-[#D8E2F0] shrink-0" aria-hidden="true" />
              <span className="font-display text-sm sm:text-[0.95rem] font-bold text-[#EA580C] whitespace-nowrap">
                Customer
              </span>
              <span className="text-[#CBD5E1] select-none" aria-hidden="true">/</span>
              <span className={`font-mono-tabular text-xs sm:text-sm font-extrabold whitespace-nowrap ${activeDeptMeta.accentClass}`}>
                Dept {activeDeptMeta.code}
              </span>
            </div>
          </div>

          {/* Zone 2: Clean Navigation */}
          <nav
            className="flex items-center gap-2 sm:gap-6 h-full"
            aria-label="Navigasi Portal Customer"
          >
            <button
              type="button"
              onClick={() =>
                guardComposeThen(() => {
                  onChangeView('mail');
                  if (activeView === 'mail') {
                    onCancelCompose();
                    onCloseThread();
                  }
                })
              }
              className={`relative h-full px-2 sm:px-1 text-xs sm:text-[0.8125rem] font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeView === 'mail'
                  ? 'border-[#EA580C] text-[#0B162C]'
                  : 'border-transparent text-[#64748B] hover:text-[#0B162C]'
              }`}
            >
              <Mail className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>Mail</span>
              {inboxUnreadCount > 0 ? (
                <span className="font-mono-tabular text-[0.7rem] font-bold text-[#EA580C]">
                  {inboxUnreadCount}
                </span>
              ) : inboxTotalCount > 0 ? (
                <span className="font-mono-tabular text-[0.7rem] text-[#64748B]">
                  {inboxTotalCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() =>
                guardComposeThen(() => {
                  onChangeView('grid');
                })
              }
              className={`relative h-full px-2 sm:px-1 text-xs sm:text-[0.8125rem] font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeView === 'grid'
                  ? 'border-[#EA580C] text-[#0B162C]'
                  : 'border-transparent text-[#64748B] hover:text-[#0B162C]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>Board</span>
              <span className="hidden sm:inline font-mono-tabular text-[0.7rem] text-[#64748B]">
                {existingTickets.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                guardComposeThen(() => {
                  onChangeView('monitoring');
                })
              }
              className={`relative h-full px-2 sm:px-1 text-xs sm:text-[0.8125rem] font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeView === 'monitoring'
                  ? 'border-[#EA580C] text-[#0B162C]'
                  : 'border-transparent text-[#64748B] hover:text-[#0B162C]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>Monitoring</span>
              <span className="hidden sm:inline font-mono-tabular text-[0.7rem] text-[#64748B]">
                {customerMonitoredAssyCount}
              </span>
            </button>
          </nav>

          {/* Zone 3: Search Modal + Report NG CTA + Utilities */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenGlobalSearch('')}
              title="Cari global Assy, terminal, solusi lama (Ctrl+K)"
              className="h-8 px-2.5 sm:px-3 rounded-lg bg-[#F8FAFD] hover:bg-[#EEF3FA] border border-[#D8E2F0] text-[#0B162C] transition-colors cursor-pointer inline-flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              <span className="hidden md:inline">Cari Cepat</span>
              <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[0.62rem] font-mono-tabular font-semibold text-[#64748B] bg-white border border-[#D8E2F0] rounded">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => onStartCompose(null)}
              title="Buat Report NG Document Baru (Alt+Q)"
              className="h-8 px-3 text-xs font-bold text-white bg-[#EA580C] hover:bg-[#C2410C] rounded-lg shadow-[0_2px_8px_rgba(234,88,12,0.28)] cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Report NG</span>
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
              title="Keluar Portal Customer"
              className="h-8 px-2.5 text-xs font-semibold text-[#3B4B68] hover:text-[#DC2626] bg-white hover:bg-red-50 border border-[#D8E2F0] hover:border-red-200 rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Keluar</span>
            </button>

            <KebabMenu
              variant="light"
              groups={headerUtilityGroups}
              ariaLabel="Menu Utilitas Customer"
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

      {/* WORKSPACE TOOLBAR (Folder Tabs + Compact Filters) */}
      {activeView !== 'monitoring' && (
      <div className="glass-subbar shrink-0">
        <div className="w-full px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          {activeView === 'mail' ? (
            <div className="flex items-center gap-3 flex-wrap flex-1 min-w-0">
              {/* Midnight Navy Segmented Folder Switch */}
              <div
                className="flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5 overflow-x-auto shrink-0"
                role="tablist"
                aria-label="Folder Pesan Customer"
              >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFolder === 'inbox'}
                      onClick={() => handleFolderTabClick('inbox')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        activeFolder === 'inbox'
                          ? 'bg-[#0B162C] text-white shadow-xs'
                          : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                      }`}
                    >
                      <Inbox className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      <span>Masuk</span>
                      <span
                        className={`font-mono-tabular text-[0.7rem] ${
                          inboxUnreadCount > 0
                            ? activeFolder === 'inbox'
                              ? 'font-bold text-[#FDBA74]'
                              : 'font-bold text-[#EA580C]'
                            : 'opacity-70'
                        }`}
                      >
                        {inboxUnreadCount > 0 ? `${inboxUnreadCount} baru` : inboxTotalCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFolder === 'outbox'}
                      onClick={() => handleFolderTabClick('outbox')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        activeFolder === 'outbox'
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
                      aria-selected={activeFolder === 'drafts'}
                      onClick={() => handleFolderTabClick('drafts')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        activeFolder === 'drafts'
                          ? 'bg-[#0B162C] text-white shadow-xs'
                          : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                      }`}
                    >
                      <FileEdit className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      <span>Draf</span>
                      <span className="font-mono-tabular text-[0.7rem] opacity-70">
                        {drafts.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFolder === 'trash'}
                      onClick={() => handleFolderTabClick('trash')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        activeFolder === 'trash'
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

                  {activeFolder !== 'drafts' && availableFolderTags.length > 0 && (
                    <select
                      id="prodFolderTagFilter"
                      aria-label="Filter Kategori"
                      value={selectedTagFilter}
                      onChange={(e) => onSelectTagFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#EA580C] cursor-pointer max-w-[240px] truncate"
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
                <div className="flex items-center gap-2.5 flex-wrap flex-1 min-w-0">
                  <span className="text-xs font-bold text-[#0B162C]">
                    Board Fase · Dept {activeProdDept}
                  </span>
                  {availableGridTags.length > 0 && (
                    <select
                      aria-label="Filter Kategori Mode Board"
                      value={effectiveGridTag}
                      onChange={(e) => onSelectTagFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#EA580C] cursor-pointer max-w-[240px] truncate"
                    >
                      <option value="ALL">Semua Kategori ({existingTickets.length})</option>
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
                {(activeView === 'grid' || activeFolder !== 'drafts') && (
                  <>
                    <FilterDropdown
                      priorityFilter={priorityFilter}
                      queueStatusFilter={queueStatusFilter}
                      dateRangeFilter={dateRangeFilter}
                      accentColor="orange"
                      onPriorityChange={onPriorityFilterChange}
                      onQueueStatusChange={onQueueStatusFilterChange}
                      onDateRangeChange={onDateRangeFilterChange}
                      onReset={onResetFilters}
                    />

                    {(hasActiveFilters || selectedTagFilter !== 'ALL') && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetFilters();
                          onSelectTagFilter('ALL');
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#EA580C] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Reset
                      </button>
                    )}
                  </>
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
            className={`w-full pl-4 sm:pl-6 py-4 flex-1 min-h-0 flex flex-col gap-3 ${
              activeView === 'grid' || activeView === 'monitoring' ? 'lg:overflow-hidden ' : ''
            }${
              !loading && !composeOpen && !activeThreadTicket
                ? 'pr-16 sm:pr-[78px]'
                : 'pr-4 sm:pr-6'
            }`}
          >
            {/* FULL-WIDTH GOOGLE-STYLE GENERAL SEARCH BAR DIRECTLY ABOVE CARD CONTAINER */}
            {activeView !== 'monitoring' && (activeView === 'grid' || activeFolder !== 'drafts') && (
              <GeneralSearchBar
                ref={globalSearchRef}
                value={globalWorkspaceQuery}
                onChange={onGlobalQueryChange}
                accent="orange"
                placeholder={`Cari pesan NG di Dept ${activeProdDept} — No. Assy, CCT, WP, keluhan, kategori, atau PIC...`}
                ariaLabel={`Pencarian umum Dept ${activeProdDept}`}
                shortcutHint="/"
                resultHint={
                  activeView === 'mail'
                    ? `${folderTickets.length}/${folderTotal} pesan`
                    : `${existingTickets.length} aktif`
                }
                onClear={() => globalSearchRef.current?.focus()}
              />
            )}

            {loading ? (
              <div className="flex flex-col flex-1">
                <div className="h-[calc(100vh-204px)] min-h-[420px] glass-panel rounded-xl animate-pulse" />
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
                      ? 'hidden lg:flex w-full lg:w-[290px] xl:w-[320px] lg:shrink-0 lg:h-[calc(100vh-204px)] min-h-[400px]'
                      : 'flex w-full h-[calc(100vh-204px)] min-h-[400px]'
                  }`}
                >
                  <MailSidebarList
                    folder={activeFolder}
                    role="produksi"
                    nowMs={nowMs}
                    tickets={folderTickets}
                    drafts={drafts}
                    totalFolderCount={folderTotal}
                    selectedTicketId={composeOpen ? null : activeThreadTicket?.id || null}
                    selectedDraftId={composeOpen ? activeDraft?.id || null : null}
                    expanded={!hasOpenRightPane}
                    submitting={submitting}
                    onSelectTicket={handleSelectTicketFromList}
                    onSelectDraft={(draft) => {
                      guardComposeThen(() => {
                        onStartCompose(draft);
                      });
                    }}
                    onDeleteDraft={onDeleteDraft}
                    onStartCompose={() => {
                      guardComposeThen(() => {
                        onStartCompose(null);
                      });
                    }}
                    onMoveToTrash={onMoveToTrash}
                    onRestoreFromTrash={onRestoreFromTrash}
                    onPermanentDelete={onRequestDeleteTicket}
                    onEmptyTrash={onEmptyTrash}
                  />
                </aside>

                {/* RIGHT PANE: REVEALED MESSAGE DISPLAY */}
                {hasOpenRightPane && activeThreadTicket && (
                  <section className="glass-panel rounded-xl overflow-hidden flex flex-col min-w-0 w-full lg:flex-1 min-h-[560px] lg:h-[calc(100vh-204px)] animate-modal-enter">
                    <MailThreadView
                      ticket={activeThreadTicket}
                      messages={activeThreadMessages}
                      role="produksi"
                      defaultSenderName={defaultProdPic}
                      photoCache={photoCache}
                      submitting={submitting}
                      onCloseThread={onCloseThread}
                      onEnsurePhoto={onEnsurePhoto}
                      onZoomImage={onZoomImage}
                      onSendProdReply={onSendProdReply}
                      onMoveToTrash={onMoveToTrash}
                      onRestoreFromTrash={onRestoreFromTrash}
                      onRequestDeleteTicket={onRequestDeleteTicket}
                      onShowToast={onShowToast}
                    />
                  </section>
                )}
              </div>
            ) : activeView === 'monitoring' ? (
              <AdminSectionMonitoringView
                readOnly
                customerDept={activeProdDept}
                tickets={existingTickets}
                defaultAdminPic={defaultProdPic}
                photoCache={photoCache}
                submitting={submitting}
                nowMs={nowMs}
                slaConfig={effectiveSlaConfig}
                workspaceName={workspace?.name}
                onShowToast={onShowToast}
                onEnsurePhoto={onEnsurePhoto}
                onZoomImage={onZoomImage}
                onOpenTicketThread={(ticketId) => guardComposeThen(() => onOpenTicket(ticketId))}
              />
            ) : (
              <PhaseGridBoardView
                workspaceId={workspace?.id || existingTickets[0]?.workspaceId || ''}
                role="produksi"
                prodDept={activeProdDept}
                tickets={existingTickets}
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
                onOpenTicket={(ticketId) => guardComposeThen(() => onOpenTicket(ticketId))}
              />
            )}
          </main>

          {/* FLOATING THREAD DETAIL MODAL (WHEN OPENING A MESSAGE IN MODE GRID OR MONITORING) */}
          {!loading &&
            (activeView === 'grid' || activeView === 'monitoring') &&
            activeThreadTicket &&
            !composeOpen && (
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
                  role="produksi"
                  defaultSenderName={defaultProdPic}
                  photoCache={photoCache}
                  submitting={submitting}
                  floatingModal
                  onCloseThread={onCloseThread}
                  onEnsurePhoto={onEnsurePhoto}
                  onZoomImage={onZoomImage}
                  onSendProdReply={onSendProdReply}
                  onMoveToTrash={onMoveToTrash}
                  onRestoreFromTrash={onRestoreFromTrash}
                  onRequestDeleteTicket={onRequestDeleteTicket}
                  onShowToast={onShowToast}
                />
              </div>
            </div>
          )}

          {/* FLOATING RIGHT-EDGE DOCKED REPORT NG DOCUMENT CARD */}
          {!loading && !composeOpen && !activeThreadTicket && (
            <ReportNgEdgeDock onOpen={() => guardComposeThen(() => onStartCompose(null))} />
          )}

          {/* SMOOTH SLIDE-IN / SLIDE-OUT REPORT NG DOCUMENT MODAL DRAWER */}
          {composeDrawerMounted && (
            <div
              className={`fixed inset-0 z-50 flex justify-end transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                composeDrawerVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
              role="dialog"
              aria-modal="true"
              aria-label="Buat Report NG Document Baru"
            >
              <div
                onClick={() => guardComposeThen(onCancelCompose)}
                className="absolute inset-0 bg-[#0B162C]/45 backdrop-blur-[2px]"
              />

              <div
                className={`relative w-full max-w-[920px] h-full p-2 sm:p-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                  composeDrawerVisible ? 'translate-x-0' : 'translate-x-full'
                }`}
              >
                <div className="endoc-modal-frame rounded-xl h-full overflow-hidden bg-white">
                  <InlineComposePanel
                    ref={composePanelRef}
                    prodDept={activeProdDept}
                    activeDraft={activeDraft}
                    draftsCount={drafts.length}
                    existingTickets={existingTickets}
                    assyHistory={assyHistory}
                    cctHistory={cctHistory}
                    wpHistory={wpHistory}
                    prodPicHistory={prodPicHistory}
                    defaultProdPic={defaultProdPic}
                    submitting={submitting}
                    onCancel={onCancelCompose}
                    onOpenDraftsFolder={() => {
                      onCancelCompose();
                      onChangeFolder('drafts');
                    }}
                    onSaveDraft={onSaveDraft}
                    onDeleteDraft={onDeleteDraft}
                    onInspectDuplicate={(ticketId) => onOpenTicket(ticketId)}
                    onSubmitTicket={onCreateTicket}
                    onShowToast={onShowToast}
                  />
                </div>
              </div>
            </div>
          )}
    </div>
  );
}
