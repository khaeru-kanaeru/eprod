import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Columns3,
  Database,
  EyeOff,
  Keyboard,
  List,
  Lock,
  LogOut,
  Paperclip,
  PauseCircle,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import endocWordmarkImg from '../assets/endoc-wordmark.png';
import { DesktopNotificationPermission } from '../utils/desktopNotifications';
import { AppTheme } from '../utils/theme';
import { GeneralSearchBar } from '../components/GeneralSearchBar';
import { KebabMenu, KebabMenuGroup } from '../components/KebabMenu';
import { PicSectionTaskModal } from '../components/PicSectionTaskModal';
import { StatusFilterBar } from '../components/StatusFilterBar';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import {
  ENG_SECTION_IDS,
  EngSectionId,
  PicEngUser,
  SectionTaskStatus,
  Ticket,
  TicketPriority,
  ToastType,
} from '../types/ngflow';
import {
  ENG_SECTION_META,
  evaluateSectionPicAssignment,
  extractCanonicalPicEngNames,
  formatDateTime,
  formatPhaseDateTime,
  getPicUserSections,
  getTicketSectionState,
  matchesSmartQuery,
  PRIORITY_META,
  PRIORITY_ORDER,
  summarizeComplaintTitle,
} from '../utils/ngflow';

interface PicEngPortalProps {
  defaultPicName: string;
  defaultPicUserId?: string;
  loggedInPicUser: PicEngUser | null;
  picUsers: PicEngUser[];
  selectedSection: EngSectionId | null;
  onSelectSection: (section: EngSectionId | null) => void;
  activeTaskTicketId: string | null;
  onSelectTaskTicketId: (ticketId: string | null) => void;
  loading: boolean;
  syncError: string | null;
  allActiveTickets: Ticket[];
  photoCache: Record<string, string>;
  submitting: boolean;
  notificationPermission: DesktopNotificationPermission;
  desktopNotifEnabled: boolean;
  onToggleDesktopNotification: () => void;
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  onEnsurePhoto: (photoId: string) => void;
  onZoomImage: (src: string, caption: string) => void;
  onSaveSectionTask: (
    ticket: Ticket,
    sectionId: EngSectionId,
    payload: {
      status: SectionTaskStatus;
      picName: string;
      picUserId?: string;
      note: string;
      pendingReason: string;
      evidencePhotoDataUrl: string | null;
      keepExistingEvidence: boolean;
    }
  ) => Promise<void>;
  onOpenShortcutsModal: () => void;
  onLoadSampleData: () => void;
  onClearSampleData: () => void;
  onSignOut: () => void;
  onShowToast: (message: string, type: ToastType) => void;
}

const SECTION_BLADE_TITLE: Record<EngSectionId, string> = {
  'Part List': 'PART LIST',
  WOS: 'WOS',
  JointDrawing: 'JOINT DRAWING',
  HousingDrawing: 'HOUSING DRAWING',
  JigDrawing: 'JIG DRAWING',
  DrawingVisual: 'DRAWING VISUAL',
  JobStationACC: 'JOB STATION ACC',
  JobStationFin: 'JOB STATION FIN',
  JigBoard: 'JIG BOARD',
};

export function PicEngPortal({
  defaultPicName,
  defaultPicUserId = '',
  loggedInPicUser,
  picUsers,
  selectedSection: selectedSectionProp,
  onSelectSection,
  activeTaskTicketId,
  onSelectTaskTicketId,
  loading,
  syncError,
  allActiveTickets,
  photoCache,
  submitting,
  notificationPermission,
  desktopNotifEnabled,
  onToggleDesktopNotification,
  theme,
  onChangeTheme,
  onEnsurePhoto,
  onZoomImage,
  onSaveSectionTask,
  onOpenShortcutsModal,
  onLoadSampleData,
  onClearSampleData,
  onSignOut,
  onShowToast,
}: PicEngPortalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all');
  const assignedPicSections = useMemo(
    () => getPicUserSections(loggedInPicUser),
    [loggedInPicUser]
  );
  const isRestrictedPicUser = Boolean(loggedInPicUser && assignedPicSections.length > 0);
  const availableSectionIds = useMemo<EngSectionId[]>(
    () => (isRestrictedPicUser ? assignedPicSections : [...ENG_SECTION_IDS]),
    [isRestrictedPicUser, assignedPicSections]
  );
  const canSwitchSections = availableSectionIds.length > 1;
  const isCompactBladeDeck = availableSectionIds.length < ENG_SECTION_IDS.length;
  const selectedSection: EngSectionId | null =
    selectedSectionProp && availableSectionIds.includes(selectedSectionProp)
      ? selectedSectionProp
      : availableSectionIds.length === 1
        ? availableSectionIds[0]
        : null;
  const watchedNotifSections = selectedSection
    ? [selectedSection]
    : assignedPicSections;
  const hasWatchedNotifSection = watchedNotifSections.length > 0;
  const watchedNotifLabel = watchedNotifSections
    .map((sec) => ENG_SECTION_META[sec].label)
    .join(', ');
  const watchedNotifShortLabel = watchedNotifSections
    .map((sec) => ENG_SECTION_META[sec].shortTag)
    .join(' + ');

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
      title: 'Data Contoh',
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

  // Live module counts across the 9 sections strictly filtered by Admin ENG's affectedSections
  const moduleStats = useMemo(() => {
    const map = new Map<
      EngSectionId,
      { open: number; pending: number; close: number; ignored: number; total: number; criticalOpen: number }
    >();
    ENG_SECTION_IDS.forEach((sec) =>
      map.set(sec, { open: 0, pending: 0, close: 0, ignored: 0, total: 0, criticalOpen: 0 })
    );

    for (const t of allActiveTickets) {
      if (!t.affectedSections || t.affectedSections.length === 0) continue;
      for (const sec of t.affectedSections) {
        const entry = map.get(sec);
        if (!entry) continue;
        const st = getTicketSectionState(t, sec);
        const assign = evaluateSectionPicAssignment(st, loggedInPicUser);
        entry.total += 1;
        if (assign.isIgnoredForCurrentPic) {
          entry.ignored += 1;
          continue;
        }
        if (st.status === 'close') entry.close += 1;
        else if (st.status === 'pending') entry.pending += 1;
        else {
          entry.open += 1;
          if (t.priority === 'critical') entry.criticalOpen += 1;
        }
      }
    }
    return map;
  }, [allActiveTickets, loggedInPicUser]);

  const sectionBuckets = useMemo(() => {
    if (!selectedSection) {
      return { open: [], pending: [], close: [], ignored: [], total: 0 };
    }

    const assignedTickets = allActiveTickets.filter(
      (t) => t.affectedSections && t.affectedSections.includes(selectedSection)
    );

    const openList: Ticket[] = [];
    const pendingList: Ticket[] = [];
    const closeList: Ticket[] = [];
    const ignoredList: Ticket[] = [];

    for (const t of assignedTickets) {
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) continue;
      if (!matchesSmartQuery(t, searchQuery)) continue;
      const st = getTicketSectionState(t, selectedSection);
      const assign = evaluateSectionPicAssignment(st, loggedInPicUser);
      if (assign.isIgnoredForCurrentPic) {
        ignoredList.push(t);
        continue;
      }
      if (st.status === 'close') closeList.push(t);
      else if (st.status === 'pending') pendingList.push(t);
      else openList.push(t);
    }

    const sortQueue = (arr: Ticket[]) =>
      [...arr].sort((a, b) => {
        const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (pDiff !== 0) return pDiff;
        return (
          (b.affectedSectionsUpdatedAtMs || b.reportedAtMs) -
          (a.affectedSectionsUpdatedAtMs || a.reportedAtMs)
        );
      });

    return {
      open: sortQueue(openList),
      pending: sortQueue(pendingList),
      close: sortQueue(closeList),
      ignored: sortQueue(ignoredList),
      total: assignedTickets.length,
    };
  }, [allActiveTickets, selectedSection, priorityFilter, searchQuery, loggedInPicUser]);

  const activeTaskTicket = useMemo(() => {
    if (!activeTaskTicketId || !selectedSection) return null;
    const found = allActiveTickets.find((t) => t.id === activeTaskTicketId);
    if (!found || !found.affectedSections.includes(selectedSection)) return null;
    return found;
  }, [allActiveTickets, activeTaskTicketId, selectedSection]);

  const knownPicNames = useMemo(
    () => extractCanonicalPicEngNames(allActiveTickets),
    [allActiveTickets]
  );

  const [statusTab, setStatusTab] = useState<'all' | SectionTaskStatus | 'ignored'>('all');
  const [boardLayout, setBoardLayout] = useState<'list' | 'kanban'>('list');

  const filteredListTickets = useMemo(() => {
    if (statusTab === 'open') return sectionBuckets.open;
    if (statusTab === 'pending') return sectionBuckets.pending;
    if (statusTab === 'close') return sectionBuckets.close;
    if (statusTab === 'ignored') return sectionBuckets.ignored;
    return [
      ...sectionBuckets.open,
      ...sectionBuckets.pending,
      ...sectionBuckets.close,
      ...sectionBuckets.ignored,
    ];
  }, [sectionBuckets, statusTab]);

  const renderQueueCard = (ticket: Ticket) => {
    if (!selectedSection) return null;
    const st = getTicketSectionState(ticket, selectedSection);
    const pMeta = PRIORITY_META[ticket.priority];
    const title = summarizeComplaintTitle(ticket.rawText, ticket.tags[0]);
    const assign = evaluateSectionPicAssignment(st, loggedInPicUser);
    const isIgnored = assign.isIgnoredForCurrentPic;
    const isAssignedToMe = assign.isAssignedToMe;

    return (
      <article
        key={ticket.id}
        onClick={() => onSelectTaskTicketId(ticket.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectTaskTicketId(ticket.id);
          }
        }}
        className={`rounded-lg border p-3.5 space-y-2 cursor-pointer transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6BFF] ${
          isIgnored
            ? 'border-[#CBD5E1] bg-[#F8FAFD] opacity-80 hover:opacity-100 hover:border-[#94A3B8]'
            : 'border-[#D8E2F0] bg-white hover:border-[#1D6BFF]/60 hover:shadow-xs'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-mono-tabular text-[0.62rem] font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded leading-none shrink-0">
              {ticket.prodDept}
            </span>
            <span className="font-mono-tabular font-bold text-[#0B162C] truncate">
              {ticket.assyNo} · {ticket.cctNo}
            </span>
            {ticket.wpNo && (
              <span className="font-mono-tabular text-[#64748B] shrink-0">
                · {ticket.wpNo.toUpperCase().startsWith('WP') ? ticket.wpNo : `WP ${ticket.wpNo}`}
              </span>
            )}
          </div>
          <span
            title={formatDateTime(st.closedAtMs || st.updatedAtMs || ticket.reportedAtMs)}
            className="font-mono-tabular text-[0.7rem] text-[#64748B] shrink-0"
          >
            {formatPhaseDateTime(st.closedAtMs || st.updatedAtMs || ticket.reportedAtMs)}
          </span>
        </div>

        <p className="text-[0.8125rem] font-semibold text-[#0B162C] leading-snug line-clamp-2 break-words">
          {title}
        </p>

        {assign.hasSpecificPic && (
          <div className="flex items-center gap-1.5 text-[0.7rem] font-bold flex-wrap">
            {isAssignedToMe ? (
              <span className="inline-flex items-center gap-1 text-[#059669]">
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Tugas Khusus Anda ({assign.assignedPicName})</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#64748B]">
                <Lock className="w-3 h-3 shrink-0" />
                <span>Ignored · Khusus {assign.assignedPicName}</span>
                {st.status === 'close' && (
                  <span className="text-[#059669]">· Sudah Close</span>
                )}
              </span>
            )}
          </div>
        )}

        {st.status === 'pending' && st.pendingReason && (
          <p className="text-xs text-[#D97706] font-medium line-clamp-1">
            Pending: {st.pendingReason}
          </p>
        )}

        <div className="pt-2 border-t border-[#E6EDF7] flex items-center justify-between gap-2 text-[0.72rem] text-[#64748B]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`font-bold ${pMeta.textClass}`}>{pMeta.shortLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {st.picName || assign.assignedPicName || ticket.affectedSectionsBy || 'Admin ENG'}
            </span>
          </div>
          {st.hasEvidence && (
            <span className="inline-flex items-center gap-1 text-[#059669] font-semibold shrink-0">
              <Paperclip className="w-3 h-3" />
              Evidence
            </span>
          )}
        </div>
      </article>
    );
  };

  return (
    <div
      className={`${
        selectedSection && boardLayout === 'kanban' ? 'lg:h-screen lg:overflow-hidden ' : ''
      }min-h-screen app-canvas flex flex-col`}
    >
      {/* ENDOC HEADER */}
      <header className="sticky top-0 z-40 glass-header-eng text-[#0B162C] shrink-0">
        <div className="h-[2.5px] w-full endoc-gradient-bar" aria-hidden="true" />
        <div className="w-full px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0" title="ENDOC — Engineering NG Document">
              <img
                src={endocWordmarkImg}
                alt="ENDOC"
                className="h-[18px] sm:h-5 w-auto object-contain shrink-0 select-none"
              />
              <span className="h-4 w-px bg-[#D8E2F0] shrink-0" aria-hidden="true" />
              <span className="font-display text-sm sm:text-[0.95rem] font-bold text-[#0B162C] whitespace-nowrap">
                PIC ENG
              </span>
              {selectedSection && (
                <>
                  <span className="text-[#CBD5E1] select-none" aria-hidden="true">/</span>
                  <span className="text-xs sm:text-sm font-bold text-[#1D6BFF] truncate">
                    {ENG_SECTION_META[selectedSection].label}
                  </span>
                </>
              )}
            </div>

            {selectedSection && canSwitchSections && (
              <button
                type="button"
                onClick={() => {
                  onSelectSection(null);
                  onSelectTaskTicketId(null);
                  setSearchQuery('');
                  setPriorityFilter('all');
                  setStatusTab('all');
                }}
                className="h-9 px-3.5 text-xs font-bold text-white bg-[#0B162C] hover:bg-[#1D6BFF] rounded-lg cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors shadow-xs"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Ganti Section</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {loggedInPicUser && (
              <div
                title={`Masuk dengan kode pribadi 00${loggedInPicUser.userCode}`}
                className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-bold text-[#0B162C] whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#1D6BFF] shrink-0" />
                <span className="truncate max-w-[160px]">{loggedInPicUser.name}</span>
                <span className="font-mono-tabular text-[0.68rem] text-[#1D6BFF]">
                  00{loggedInPicUser.userCode}
                </span>
              </div>
            )}

            <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} compact />

            {notificationPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={onToggleDesktopNotification}
                title={
                  hasWatchedNotifSection
                    ? notificationPermission === 'granted' && desktopNotifEnabled
                      ? `Notifikasi Job Baru Aktif untuk Section ${watchedNotifLabel} (klik untuk nonaktifkan)`
                      : `Aktifkan Notifikasi Job Baru untuk Section ${watchedNotifLabel}`
                    : 'Pilih Section terlebih dahulu untuk menerima notifikasi job masuk'
                }
                aria-label="Notifikasi Job Baru Section"
                className={`h-8 px-2.5 rounded-lg border cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 text-xs font-semibold ${
                  notificationPermission === 'granted' && desktopNotifEnabled && hasWatchedNotifSection
                    ? 'bg-[#059669] border-[#059669] text-white hover:bg-[#047857]'
                    : 'bg-white border-[#D8E2F0] text-[#3B4B68] hover:bg-[#EEF3FA] hover:text-[#0B162C]'
                }`}
              >
                {notificationPermission === 'granted' && desktopNotifEnabled ? (
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                ) : notificationPermission === 'default' ? (
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 shrink-0" />
                )}
                {hasWatchedNotifSection && (
                  <span className="hidden lg:inline whitespace-nowrap">
                    {watchedNotifShortLabel}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              title="Keluar Portal PIC ENG"
              className="h-8 px-2.5 text-xs font-semibold text-[#3B4B68] hover:text-[#DC2626] bg-white hover:bg-red-50 border border-[#D8E2F0] hover:border-red-200 rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Keluar</span>
            </button>

            <KebabMenu
              variant="light"
              groups={headerUtilityGroups}
              ariaLabel="Menu Utilitas PIC ENG"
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

      {/* MAIN CONTENT */}
      <main
        className={`w-full px-4 sm:px-6 py-4 flex-1 min-h-0 flex flex-col ${
          selectedSection && boardLayout === 'kanban' ? 'lg:overflow-hidden' : ''
        }`}
      >
        {loading ? (
          <div className="flex-1 w-full flex items-center justify-center py-6">
            <div
              className={`w-full flex items-center justify-center px-4 sm:px-8 lg:px-12 ${
                isCompactBladeDeck ? 'gap-4 sm:gap-5 flex-wrap sm:flex-nowrap' : 'gap-2 sm:gap-2.5 lg:gap-3'
              }`}
            >
              {availableSectionIds.map((secId) => (
                <div
                  key={secId}
                  className={
                    isCompactBladeDeck
                      ? 'relative w-[170px] sm:w-[210px] lg:w-[230px] max-w-[240px] flex-none h-[420px] sm:h-[490px] lg:h-[540px]'
                      : 'relative flex-1 min-w-[96px] sm:min-w-[116px] max-w-[190px] h-[460px] sm:h-[520px] lg:h-[580px]'
                  }
                >
                  <div className="section-blade-bg opacity-60 animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        ) : !selectedSection ? (
          /* SECTION UPRIGHT ELONGATED HEXAGON SELECTOR (SCOPED FOR ASSIGNED PIC USERS, ALL 9 FOR LINTAS SECTION) */
          <div className="flex-1 w-full flex flex-col items-center justify-center pt-6 sm:pt-8 pb-4">
            <div className="w-full flex flex-col items-center">
              <div className="text-center space-y-1.5 mb-8 sm:mb-10 lg:mb-12">
                <p className="font-mono-tabular text-[0.72rem] font-semibold tracking-widest text-[#1D6BFF]">
                  {loggedInPicUser
                    ? `MODUL SECTION ENGINEERING · ${loggedInPicUser.name.toUpperCase()}`
                    : 'MODUL SECTION ENGINEERING'}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-[#0B162C]">
                  Pilih <span className="endoc-gradient-text">Section</span>
                </h1>
                {loggedInPicUser && (
                  <p className="text-xs sm:text-sm font-medium text-[#5A6E8C]">
                    {isRestrictedPicUser
                      ? `Menampilkan ${availableSectionIds.length} section tugas Anda`
                      : `Akses Lintas Section · Semua ${availableSectionIds.length} section tersedia`}
                  </p>
                )}
              </div>

              <div className="w-full overflow-x-auto overflow-y-visible">
                <div
                  className={
                    isCompactBladeDeck
                      ? 'section-blade-deck w-full flex items-center justify-center flex-wrap sm:flex-nowrap gap-4 sm:gap-5 px-4 sm:px-8 pt-8 pb-16'
                      : 'section-blade-deck w-full min-w-[960px] flex items-center justify-center gap-2 sm:gap-2.5 lg:gap-2.5 px-4 sm:px-8 lg:px-10 pt-8 pb-16'
                  }
                >
                  {availableSectionIds.map((secId, idx) => {
                    const orderNum = String(idx + 1).padStart(2, '0');
                    const verticalTitle = SECTION_BLADE_TITLE[secId];

                    return (
                      <div
                        key={secId}
                        className={
                          isCompactBladeDeck
                            ? 'section-blade-slot relative w-[180px] sm:w-[215px] lg:w-[235px] max-w-[240px] flex-none h-[440px] sm:h-[500px] lg:h-[560px] z-1 hover:z-30 focus-within:z-30'
                            : 'section-blade-slot relative flex-1 min-w-[96px] sm:min-w-[110px] max-w-[180px] h-[500px] sm:h-[570px] lg:h-[630px] xl:h-[670px] z-1 hover:z-30 focus-within:z-30'
                        }
                      >
                        <button
                          type="button"
                          onClick={() => onSelectSection(secId)}
                          aria-label={`${orderNum} ${ENG_SECTION_META[secId].label}`}
                          className="section-blade-trigger group relative w-full h-full focus:outline-none cursor-pointer"
                        >
                          <div className="section-blade-bg" aria-hidden="true" />
                          <div className="section-blade-content pointer-events-none relative z-10 w-full h-full flex flex-col items-center justify-between py-11 sm:py-12 lg:py-14 overflow-hidden select-none">
                            <span className="text-[2rem] sm:text-[2.45rem] lg:text-[2.95rem] font-black leading-none tracking-tight text-white tabular-nums transition-transform duration-300 ease-out group-hover:scale-105 shrink-0">
                              {orderNum}
                            </span>

                            <div className="flex-1 min-h-0 flex items-end justify-center w-full pt-3 overflow-hidden">
                              <span className="section-blade-vertical-title font-display text-[1.95rem] sm:text-[2.3rem] lg:text-[2.6rem] xl:text-[2.95rem] font-black tracking-[-0.01em] whitespace-nowrap leading-[0.86] text-left">
                                {verticalTitle}
                              </span>
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* SECTION WORKSPACE: CLEAN LIST (DEFAULT) OR 3-COLUMN KANBAN */
          <div className="flex-1 min-h-0 flex flex-col gap-3.5 w-full">
            {/* Section Header & Prominent Action Controls */}
            <div className="flex items-end justify-between gap-4 flex-wrap pb-3 border-b border-[#D8E2F0] shrink-0">
              <div className="flex items-center gap-3 flex-wrap">
                <div>
                  <p className="font-mono-tabular text-[0.7rem] font-semibold text-[#1D6BFF]">
                    ANTREAN SECTION PIC ENG
                  </p>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B162C] leading-tight">
                    {ENG_SECTION_META[selectedSection].label}
                  </h1>
                </div>

                {canSwitchSections && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSection(null);
                      setSearchQuery('');
                      setPriorityFilter('all');
                      setStatusTab('all');
                    }}
                    className="h-9 px-3.5 text-xs font-bold text-[#0B162C] bg-white hover:bg-[#0B162C] hover:text-white border-2 border-[#0B162C]/20 hover:border-[#0B162C] rounded-xl cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shadow-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>Ganti Section</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {canSwitchSections && (
                  <select
                    aria-label="Pindah Section"
                    value={selectedSection}
                    onChange={(e) => onSelectSection(e.target.value as EngSectionId)}
                    className="h-9 px-3 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                  >
                    {availableSectionIds.map((secId) => {
                      const count = moduleStats.get(secId)?.total || 0;
                      return (
                        <option key={secId} value={secId}>
                          {ENG_SECTION_META[secId].label} ({count})
                        </option>
                      );
                    })}
                  </select>
                )}

                <select
                  aria-label="Filter Prioritas"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as 'all' | TicketPriority)}
                  className="h-9 px-3 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                >
                  <option value="all">Semua Prioritas</option>
                  <option value="critical">Kritis / Stop Line</option>
                  <option value="high">Prioritas Tinggi</option>
                  <option value="normal">Normal</option>
                </select>

                {/* Prominent Daftar / Kolom View Switcher */}
                <div
                  className="flex items-center bg-white border-2 border-[#0B162C]/20 rounded-xl p-1 gap-1 shrink-0 shadow-xs"
                  role="group"
                  aria-label="Mode Tampilan Section PIC ENG"
                >
                  <button
                    type="button"
                    onClick={() => setBoardLayout('list')}
                    className={`h-8 px-3.5 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                      boardLayout === 'list'
                        ? 'bg-[#0B162C] text-white shadow-xs'
                        : 'text-[#3B4B68] hover:bg-[#EEF3FA] hover:text-[#0B162C]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5 shrink-0" />
                    <span>Daftar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardLayout('kanban')}
                    className={`h-8 px-3.5 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                      boardLayout === 'kanban'
                        ? 'bg-[#0B162C] text-white shadow-xs'
                        : 'text-[#3B4B68] hover:bg-[#EEF3FA] hover:text-[#0B162C]'
                    }`}
                  >
                    <Columns3 className="w-3.5 h-3.5 shrink-0" />
                    <span>Kolom</span>
                  </button>
                </div>
              </div>
            </div>

            {/* FULL-WIDTH GOOGLE-STYLE GENERAL SEARCH BAR */}
            <div className="shrink-0">
              <GeneralSearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder={`Cari umum di ${ENG_SECTION_META[selectedSection].label}: No Assy, CCT, WP, Dept (PP/HA/VCFP/Proto/HE-DOM), PIC, atau isi masalah...`}
                ariaLabel={`Pencarian umum ${ENG_SECTION_META[selectedSection].label}`}
                accent="blue"
                resultHint={
                  searchQuery.trim()
                    ? `${
                        sectionBuckets.open.length +
                        sectionBuckets.pending.length +
                        sectionBuckets.close.length +
                        sectionBuckets.ignored.length
                      } tugas`
                    : undefined
                }
              />
            </div>

            {boardLayout === 'list' ? (
              <div className="glass-panel rounded-xl overflow-hidden flex flex-col">
                {/* Status Filter Tabs */}
                <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap">
                  <StatusFilterBar
                    ariaLabel="Filter Status Tugas Section"
                    value={statusTab}
                    onChange={setStatusTab}
                    options={[
                      {
                        value: 'all',
                        label: 'Semua',
                        count:
                          sectionBuckets.open.length +
                          sectionBuckets.pending.length +
                          sectionBuckets.close.length +
                          sectionBuckets.ignored.length,
                        tone: 'all',
                      },
                      {
                        value: 'open',
                        label: 'Open',
                        count: sectionBuckets.open.length,
                        tone: 'open',
                      },
                      {
                        value: 'pending',
                        label: 'Pending',
                        count: sectionBuckets.pending.length,
                        tone: 'pending',
                      },
                      {
                        value: 'close',
                        label: 'Close',
                        count: sectionBuckets.close.length,
                        tone: 'close',
                      },
                      {
                        value: 'ignored',
                        label: 'Ignored',
                        count: sectionBuckets.ignored.length,
                        tone: 'neutral',
                        icon: <EyeOff className="w-3.5 h-3.5 shrink-0" />,
                      },
                    ]}
                  />
                  <span className="text-xs font-semibold text-[#64748B] font-mono-tabular">
                    {filteredListTickets.length} tugas
                  </span>
                </div>

                {filteredListTickets.length === 0 ? (
                  <div className="py-16 px-6 text-center space-y-1.5 bg-white">
                    <p className="font-display text-lg font-bold text-[#0B162C]">
                      Belum ada tugas di tampilan ini
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Report NG yang diarahkan Admin ENG ke section{' '}
                      {ENG_SECTION_META[selectedSection].label} akan muncul di sini.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E6EDF7] bg-white">
                    {filteredListTickets.map((ticket) => {
                      const st = getTicketSectionState(ticket, selectedSection);
                      const pMeta = PRIORITY_META[ticket.priority];
                      const title = summarizeComplaintTitle(ticket.rawText, ticket.tags[0]);
                      const assign = evaluateSectionPicAssignment(st, loggedInPicUser);
                      const isIgnored = assign.isIgnoredForCurrentPic;
                      const isAssignedToMe = assign.isAssignedToMe;

                      const realStatusLabel =
                        st.status === 'close' ? 'Close' : st.status === 'pending' ? 'Pending' : 'Open';
                      const statusLabel = isIgnored ? 'Ignored' : realStatusLabel;
                      const statusTone = isIgnored
                        ? 'text-[#64748B]'
                        : st.status === 'close'
                          ? 'text-[#059669]'
                          : st.status === 'pending'
                            ? 'text-[#D97706]'
                            : 'text-[#EA580C]';

                      return (
                        <button
                          key={ticket.id}
                          type="button"
                          onClick={() => onSelectTaskTicketId(ticket.id)}
                          className={`w-full text-left px-4 sm:px-5 py-4 transition-colors cursor-pointer grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-center ${
                            isIgnored
                              ? 'bg-[#F8FAFD]/80 opacity-80 hover:opacity-100 hover:bg-[#EEF3FA]/70'
                              : 'hover:bg-[#F4F8FF]'
                          }`}
                        >
                          <div className="md:col-span-3 min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono-tabular text-[0.62rem] font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded leading-none shrink-0">
                                {ticket.prodDept}
                              </span>
                              <span className="font-mono-tabular text-xs font-bold text-[#0B162C] truncate">
                                {ticket.assyNo}
                              </span>
                            </div>
                            <div className="font-mono-tabular text-[0.7rem] text-[#64748B] truncate mt-0.5">
                              {ticket.cctNo}
                              {ticket.wpNo ? ` · ${ticket.wpNo}` : ''}
                            </div>
                          </div>

                          <div className="md:col-span-5 min-w-0 space-y-0.5">
                            <p className="text-[0.84rem] font-semibold text-[#0B162C] truncate">
                              {title}
                            </p>
                            <div className="flex items-center gap-1.5 text-xs text-[#64748B] flex-wrap">
                              <span className={`font-semibold ${pMeta.textClass}`}>
                                {pMeta.shortLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {st.picName || ticket.affectedSectionsBy || 'Admin ENG'}
                              </span>
                              {assign.hasSpecificPic && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  {isAssignedToMe ? (
                                    <span className="inline-flex items-center gap-1 font-bold text-[#059669]">
                                      <UserCheck className="w-3 h-3 shrink-0" />
                                      <span>Khusus Anda</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 font-semibold text-[#64748B]">
                                      <Lock className="w-3 h-3 shrink-0" />
                                      <span>Khusus: {assign.assignedPicName}</span>
                                    </span>
                                  )}
                                </>
                              )}
                              {st.hasEvidence && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#059669] font-semibold inline-flex items-center gap-0.5">
                                    <Paperclip className="w-3 h-3" />
                                    Evidence
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="md:col-span-2 flex flex-col items-start md:items-end justify-center">
                            <span
                              title={
                                isIgnored
                                  ? `Status aktual di ${assign.assignedPicName}: ${realStatusLabel}`
                                  : undefined
                              }
                              className={`text-xs font-bold inline-flex items-center gap-1 ${statusTone}`}
                            >
                              {isIgnored && <EyeOff className="w-3.5 h-3.5 shrink-0" />}
                              <span>{statusLabel}</span>
                            </span>
                            {isIgnored && (
                              <span className="text-[0.66rem] text-[#64748B] font-medium">
                                PIC: {assign.assignedPicName} ({realStatusLabel})
                              </span>
                            )}
                          </div>

                          <div className="md:col-span-2 text-left md:text-right font-mono-tabular text-xs text-[#64748B]">
                            {formatPhaseDateTime(st.closedAtMs || st.updatedAtMs || ticket.reportedAtMs)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* CLEAN ENDOC COLUMNS: OPEN / PENDING / CLOSE (+ IGNORED WHEN PRESENT) */
              <div
                className={`flex-1 min-h-0 grid grid-cols-1 gap-4 items-stretch ${
                  sectionBuckets.ignored.length > 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
                }`}
              >
                {(
                  [
                    {
                      key: 'open',
                      index: '01',
                      title: 'Open',
                      topBarClass: 'bg-[#EA580C]',
                      countClass: 'text-[#EA580C]',
                      icon: <Clock className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />,
                      items: sectionBuckets.open,
                    },
                    {
                      key: 'pending',
                      index: '02',
                      title: 'Pending',
                      topBarClass: 'bg-[#D97706]',
                      countClass: 'text-[#D97706]',
                      icon: <PauseCircle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />,
                      items: sectionBuckets.pending,
                    },
                    {
                      key: 'close',
                      index: '03',
                      title: 'Close',
                      topBarClass: 'bg-[#059669]',
                      countClass: 'text-[#059669]',
                      icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />,
                      items: sectionBuckets.close,
                    },
                    ...(sectionBuckets.ignored.length > 0
                      ? [
                          {
                            key: 'ignored' as const,
                            index: '04',
                            title: 'Ignored',
                            topBarClass: 'bg-[#64748B]',
                            countClass: 'text-[#64748B]',
                            icon: <EyeOff className="w-3.5 h-3.5 text-[#64748B] shrink-0" />,
                            items: sectionBuckets.ignored,
                          },
                        ]
                      : []),
                  ] as const
                ).map((col) => (
                  <section
                    key={col.key}
                    aria-label={col.title}
                    className="glass-panel rounded-xl overflow-hidden flex flex-col min-h-0 h-[440px] lg:h-full"
                  >
                    <div className={`h-[3px] w-full shrink-0 ${col.topBarClass}`} aria-hidden="true" />
                    <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2 min-w-0">
                        {col.icon}
                        <h2 className="font-display text-xs font-bold tracking-wide text-[#0B162C] truncate">
                          {col.title}
                        </h2>
                      </div>
                      <span className={`font-mono-tabular text-xs font-bold shrink-0 ${col.countClass}`}>
                        {col.items.length}
                      </span>
                    </div>

                    <div className="p-3 space-y-2.5 flex-1 min-h-0 overflow-y-auto bg-[#F4F7FC]/60">
                      {col.items.length === 0 ? (
                        <div className="h-full min-h-[160px] flex items-center justify-center p-4 text-center">
                          <p className="text-xs text-[#64748B]">Belum ada item</p>
                        </div>
                      ) : (
                        col.items.map(renderQueueCard)
                      )}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* PIC SECTION RESOLUTION & EVIDENCE MODAL */}
      <PicSectionTaskModal
        open={Boolean(activeTaskTicket && selectedSection)}
        ticket={activeTaskTicket}
        sectionId={selectedSection}
        defaultPicName={defaultPicName}
        defaultPicUserId={defaultPicUserId}
        loggedInPicUser={loggedInPicUser}
        knownPicNames={knownPicNames}
        picUsers={picUsers}
        photoCache={photoCache}
        submitting={submitting}
        onClose={() => onSelectTaskTicketId(null)}
        onEnsurePhoto={onEnsurePhoto}
        onZoomImage={onZoomImage}
        onSaveTask={onSaveSectionTask}
        onShowToast={onShowToast}
      />
    </div>
  );
}
