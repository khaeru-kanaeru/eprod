import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Database,
  Download,
  Eye,
  Loader2,
  RotateCcw,
  Search,
} from 'lucide-react';
import { DashboardRecord, ProjectRecord } from '../types/bei';
import {
  exportDashboardCsv,
  formatNumber,
  formatPercent,
  medianOf,
  projectToDashboardRecord,
} from '../utils/bei';
import {
  fetchAllProjectsOnRequest,
  fetchProjectsServerPage,
  fetchWorkspaceStatusCounts,
  ProjectPageCursor,
  SERVER_PAGE_SIZE,
  WorkspaceStatusCounts,
} from '../services/beiFirestoreService';
import {
  BacklogTab,
  DataQualityTab,
  PerformanceTab,
  PortfolioMapTab,
  ProjectDetailTab,
  WorkloadTab,
} from '../components/dashboard/DashboardTabs';

type DashboardTabId =
  | 'overview'
  | 'portfolio'
  | 'performance'
  | 'workload'
  | 'backlog'
  | 'quality'
  | 'detail';

const TABS: Array<{ id: DashboardTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'portfolio', label: 'Portfolio Map' },
  { id: 'performance', label: 'Performance' },
  { id: 'workload', label: 'Workload & Capacity' },
  { id: 'backlog', label: 'Backlog' },
  { id: 'quality', label: 'Data Quality' },
  { id: 'detail', label: 'Project Detail' },
];

const PIE_COLORS = ['#059669', '#4f46e5', '#ea580c', '#1d6bff', '#94a3b8', '#d97706'];

interface BeiDashboardProps {
  workspaceId: string;
  mutationVersion?: number;
  onToast?: (message: string, type?: 'success' | 'warning' | 'error') => void;
  readOnly?: boolean;
}

export function BeiDashboard({
  workspaceId,
  mutationVersion = 0,
  onToast,
  readOnly = false,
}: BeiDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTabId>('overview');

  // Server-side 33-item initial slice + by-request full analytics loader
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [statusCounts, setStatusCounts] = useState<WorkspaceStatusCounts | null>(null);
  const [lastCursor, setLastCursor] = useState<ProjectPageCursor | null>(null);
  const [hasMorePages, setHasMorePages] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingNextBatch, setLoadingNextBatch] = useState(false);
  const [fullCatalogLoaded, setFullCatalogLoaded] = useState(false);
  const [loadingFullCatalog, setLoadingFullCatalog] = useState(false);
  const [loadingFullCount, setLoadingFullCount] = useState(0);

  // Filters
  const [orderMonth, setOrderMonth] = useState('ALL');
  const [plant, setPlant] = useState('ALL');
  const [customer, setCustomer] = useState('ALL');
  const [pic, setPic] = useState('ALL');
  const [requestType, setRequestType] = useState('ALL');
  const [changeType, setChangeType] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [basis, setBasis] = useState<'assy' | 'cct'>('assy');

  // Initial mount: fetch ONLY exact server counts + latest 33 projects
  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    setInitialLoading(true);
    setFullCatalogLoaded(false);

    void Promise.all([
      fetchWorkspaceStatusCounts(workspaceId),
      fetchProjectsServerPage(workspaceId, {
        pageSize: SERVER_PAGE_SIZE,
        sortBy: 'newest',
      }),
    ])
      .then(([counts, pageRes]) => {
        if (cancelled) return;
        setStatusCounts(counts);
        setProjects(pageRes.items);
        setLastCursor(pageRes.lastDoc ?? pageRes.lastCursorValues);
        setHasMorePages(
          pageRes.hasMore && pageRes.items.length < counts.total
        );
      })
      .catch((err) => {
        if (!cancelled) {
          onToast?.(
            err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard.',
            'error'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setInitialLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [workspaceId, mutationVersion, onToast]);

  const handleLoadNext33 = async () => {
    if (!workspaceId || !lastCursor || loadingNextBatch || fullCatalogLoaded) return;
    setLoadingNextBatch(true);
    try {
      const pageRes = await fetchProjectsServerPage(workspaceId, {
        pageSize: SERVER_PAGE_SIZE,
        sortBy: 'newest',
        cursor: lastCursor,
      });
      setProjects((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const merged = [...prev];
        pageRes.items.forEach((item) => {
          if (!seen.has(item.id)) merged.push(item);
        });
        if (statusCounts && merged.length >= statusCounts.total) {
          setFullCatalogLoaded(true);
        }
        return merged;
      });
      setLastCursor(pageRes.lastDoc ?? pageRes.lastCursorValues);
      setHasMorePages(pageRes.hasMore);
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Gagal memuat 33 data berikutnya.',
        'error'
      );
    } finally {
      setLoadingNextBatch(false);
    }
  };

  const handleLoadAllOnRequest = async () => {
    if (!workspaceId || loadingFullCatalog) return;
    setLoadingFullCatalog(true);
    setLoadingFullCount(0);
    try {
      const all = await fetchAllProjectsOnRequest(workspaceId, (loaded) => {
        setLoadingFullCount(loaded);
      });
      setProjects(all);
      setFullCatalogLoaded(true);
      setHasMorePages(false);
      onToast?.(
        `Seluruh ${all.length.toLocaleString('id-ID')} project berhasil dimuat untuk analitik penuh.`,
        'success'
      );
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Gagal memuat seluruh dataset.',
        'error'
      );
    } finally {
      setLoadingFullCatalog(false);
    }
  };

  const baseRecords = useMemo(
    () => projects.map(projectToDashboardRecord),
    [projects]
  );

  // Dynamic filter dropdown options
  const filterOptions = useMemo(() => {
    const uniq = (arr: Array<string | null | undefined>) =>
      Array.from(new Set(arr.filter((v): v is string => Boolean(v && v.trim())))).sort();
    return {
      months: uniq(baseRecords.map((r) => r.order_month)),
      plants: uniq(baseRecords.map((r) => r.plant)),
      customers: uniq(baseRecords.map((r) => r.customer)),
      pics: uniq(baseRecords.map((r) => r.pic)),
      reqs: uniq(baseRecords.map((r) => r.request_type)),
      changes: uniq(baseRecords.map((r) => r.change_type)),
      statuses: uniq(baseRecords.map((r) => r.status)),
    };
  }, [baseRecords]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseRecords.filter((r) => {
      if (orderMonth !== 'ALL' && r.order_month !== orderMonth) return false;
      if (plant !== 'ALL' && r.plant !== plant) return false;
      if (customer !== 'ALL' && r.customer !== customer) return false;
      if (pic !== 'ALL' && r.pic !== pic) return false;
      if (requestType !== 'ALL' && r.request_type !== requestType) return false;
      if (changeType !== 'ALL' && r.change_type !== changeType) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(r.no).includes(q) ||
        r.new_assy.toLowerCase().includes(q) ||
        r.old_assy.toLowerCase().includes(q) ||
        r.customer.toLowerCase().includes(q) ||
        r.model.toLowerCase().includes(q) ||
        r.pic.toLowerCase().includes(q) ||
        r.rfq_no.toLowerCase().includes(q)
      );
    });
  }, [baseRecords, orderMonth, plant, customer, pic, requestType, changeType, statusFilter, search]);

  const metricOf = useCallback(
    (r: DashboardRecord) => (basis === 'cct' ? r.cct ?? 0 : 1),
    [basis]
  );
  const metricLabel = basis === 'cct' ? 'Circuit (CCT)' : 'Project (Assy)';

  const resetFilters = () => {
    setOrderMonth('ALL');
    setPlant('ALL');
    setCustomer('ALL');
    setPic('ALL');
    setRequestType('ALL');
    setChangeType('ALL');
    setStatusFilter('ALL');
    setSearch('');
  };

  // Overview KPIs & Charts
  const overviewData = useMemo(() => {
    const totalAssy = filtered.length;
    const totalMetric = filtered.reduce((s, r) => s + metricOf(r), 0);
    const closedItems = filtered.filter((r) => r.status === 'CLOSE');
    const closedMetric = closedItems.reduce((s, r) => s + metricOf(r), 0);
    const closePct = totalMetric ? (closedMetric / totalMetric) * 100 : null;

    const evalBd = filtered.filter((r) => r.ontime_breakdown !== null);
    const ontimeBd = evalBd.filter((r) => r.ontime_breakdown === true).length;
    const ontimePct = evalBd.length ? (ontimeBd / evalBd.length) * 100 : null;

    const medLead = medianOf(
      filtered.map((r) => (r.lead_time_days != null && r.lead_time_days >= 0 ? r.lead_time_days : null))
    );

    const openItems = filtered.filter((r) => r.status !== 'CLOSE' && r.status !== 'CANCEL');
    const openMetric = openItems.reduce((s, r) => s + metricOf(r), 0);
    const overdueItems = openItems.filter((r) => (r.aging_days ?? 0) > 14);
    const overdueMetric = overdueItems.reduce((s, r) => s + metricOf(r), 0);

    const monthMap = new Map<string, { month: string; metric: number; assy: number }>();
    filtered.forEach((r) => {
      if (!r.order_month) return;
      const e = monthMap.get(r.order_month) || { month: r.order_month, metric: 0, assy: 0 };
      e.metric += metricOf(r);
      e.assy += 1;
      monthMap.set(r.order_month, e);
    });
    const monthlySeries = Array.from(monthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((e) => ({ ...e, label: e.month.slice(2), metric: Math.round(e.metric) }));

    const custMap = new Map<string, number>();
    filtered.forEach((r) => {
      custMap.set(r.customer, (custMap.get(r.customer) || 0) + metricOf(r));
    });
    const topCustomers = Array.from(custMap.entries())
      .map(([name, val]) => ({ name, val: Math.round(val) }))
      .sort((a, b) => b.val - a.val)
      .slice(0, 12);

    const statusMap = new Map<string, number>();
    filtered.forEach((r) => {
      statusMap.set(r.status, (statusMap.get(r.status) || 0) + metricOf(r));
    });
    const statusMix = Array.from(statusMap.entries()).map(([name, value]) => ({
      name,
      value: Math.round(value),
    }));

    const reqMap = new Map<string, number>();
    filtered.forEach((r) => {
      reqMap.set(r.request_type, (reqMap.get(r.request_type) || 0) + metricOf(r));
    });
    const reqMix = Array.from(reqMap.entries()).map(([name, value]) => ({
      name,
      value: Math.round(value),
    }));

    const peakMonth = monthlySeries.slice().sort((a, b) => b.metric - a.metric)[0];
    const topCustomer = topCustomers[0];

    return {
      totalAssy,
      totalMetric,
      closePct,
      ontimePct,
      medLead,
      openMetric,
      overdueMetric,
      monthlySeries,
      topCustomers,
      statusMix,
      reqMix,
      peakMonth,
      topCustomer,
    };
  }, [filtered, metricOf]);

  const totalServer = statusCounts?.total ?? baseRecords.length;
  const hasClientOnlyFilters =
    orderMonth !== 'ALL' || customer !== 'ALL' || pic !== 'ALL' || changeType !== 'ALL';

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-4">
      {/* Banner Header */}
      <div className="rounded-2xl endoc-gradient text-white p-5 shadow-md flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1.5 text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-white/90">
              <BarChart3 className="w-3.5 h-3.5" />
              EPROD · Analytics Dashboard
            </div>
            {readOnly && (
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white/15 border border-white/25 text-[0.66rem] font-extrabold uppercase tracking-wider text-white">
                <Eye className="w-3 h-3" />
                Mode Read-Only
              </div>
            )}
          </div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight">
            Executive Monitoring &amp; Capacity Intelligence
          </h1>
          <p className="text-xs text-white/85">
            Total database aktual: <strong>{formatNumber(totalServer, 0)}</strong> project
            {statusCounts
              ? ` (${formatNumber(statusCounts.close, 0)} Close · ${formatNumber(statusCounts.open + statusCounts.inProgress + statusCounts.closeBreakdown, 0)} Aktif)`
              : ''}
            {' · '}Scope dimuat: <strong>{formatNumber(filtered.length, 0)}</strong> dari{' '}
            <strong>{formatNumber(baseRecords.length, 0)}</strong> baris.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-white/85 shrink-0">
          <div className="text-right">
            <div className="text-[0.62rem] font-extrabold uppercase tracking-wider text-white/70">
              Strategi Pemuatan
            </div>
            <div className="font-bold text-white">
              {fullCatalogLoaded ? 'Dataset Penuh Aktif' : 'Limit 33 · By Request'}
            </div>
          </div>
        </div>
      </div>

      {/* Server-Side Pagination / On-Demand Full Analytics Control Bar */}
      <div className="glass-card rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border border-[#BFDBFE] bg-[#F8FBFF]">
        <div className="flex items-center gap-2.5 text-xs text-[#3B4B68]">
          <Database className="w-4 h-4 text-[#1D6BFF] shrink-0" />
          {fullCatalogLoaded ? (
            <span>
              Analitik lengkap aktif untuk seluruh{' '}
              <strong className="font-mono-tabular text-[#0B162C]">
                {formatNumber(baseRecords.length, 0)}
              </strong>{' '}
              project dari server.
            </span>
          ) : (
            <span>
              <strong>Mode Hemat Kuota (33/permintaan):</strong> Menampilkan{' '}
              <strong className="font-mono-tabular text-[#0B162C]">
                {formatNumber(baseRecords.length, 0)}
              </strong>{' '}
              project terbaru dari{' '}
              <strong className="font-mono-tabular text-[#0B162C]">
                {formatNumber(totalServer, 0)}
              </strong>{' '}
              total project aktual.
            </span>
          )}
        </div>

        {!fullCatalogLoaded && (
          <div className="flex flex-wrap items-center gap-2">
            {hasMorePages && (
              <button
                type="button"
                disabled={loadingNextBatch || loadingFullCatalog}
                onClick={() => void handleLoadNext33()}
                className="h-8 px-3 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {loadingNextBatch ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D6BFF]" />
                ) : null}
                <span>Muat +{SERVER_PAGE_SIZE} Berikutnya</span>
              </button>
            )}
            <button
              type="button"
              disabled={loadingFullCatalog}
              onClick={() => void handleLoadAllOnRequest()}
              className="h-8 px-3.5 rounded-lg bg-[#1D6BFF] hover:bg-[#1557D6] text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
            >
              {loadingFullCatalog ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memuat ({loadingFullCount}/{totalServer})…</span>
                </>
              ) : (
                <span>
                  Muat Seluruh Data ({formatNumber(totalServer, 0)}) untuk Analitik Lengkap
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Sticky Filter Bar */}
      <div className="glass-panel rounded-xl p-3 sticky top-[62px] z-20 space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          <select value={orderMonth} onChange={(e) => setOrderMonth(e.target.value)} className="h-8 px-2 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-semibold text-[#0B162C]">
            <option value="ALL">Order Month: All</option>
            {filterOptions.months.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <select value={plant} onChange={(e) => setPlant(e.target.value)} className="h-8 px-2 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-semibold text-[#0B162C]">
            <option value="ALL">Plant: All</option>
            {filterOptions.plants.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select value={customer} onChange={(e) => setCustomer(e.target.value)} className="h-8 px-2 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-semibold text-[#0B162C]">
            <option value="ALL">Customer: All</option>
            {filterOptions.customers.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select value={pic} onChange={(e) => setPic(e.target.value)} className="h-8 px-2 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-semibold text-[#0B162C]">
            <option value="ALL">PIC: All</option>
            {filterOptions.pics.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select value={requestType} onChange={(e) => setRequestType(e.target.value)} className="h-8 px-2 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-semibold text-[#0B162C]">
            <option value="ALL">Request: RFP+RFQ</option>
            {filterOptions.reqs.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <select value={changeType} onChange={(e) => setChangeType(e.target.value)} className="h-8 px-2 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-semibold text-[#0B162C]">
            <option value="ALL">New/Modif: All</option>
            {filterOptions.changes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 px-2 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-semibold text-[#0B162C]">
            <option value="ALL">Status: All</option>
            {filterOptions.statuses.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={basis} onChange={(e) => setBasis(e.target.value as 'assy' | 'cct')} className="h-8 px-2 rounded-lg border border-blue-200 bg-blue-50 text-xs font-extrabold text-blue-800">
            <option value="assy">Basis: Item (Assy)</option>
            <option value="cct">Basis: Circuit (CCT)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Assy No, Customer, Model, PIC, Rocket/RFQ No…"
              className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] focus:bg-white focus:border-[#1D6BFF] outline-none text-xs text-[#0B162C]"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="h-8 px-3 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
            <button
              type="button"
              onClick={() => exportDashboardCsv(filtered)}
              className="h-8 px-3 rounded-lg bg-[#0B162C] hover:bg-[#152544] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Filtered CSV
            </button>
          </div>
        </div>
      </div>

      {/* 7-Tab Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`h-9 px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer transition-all border ${
              activeTab === t.id
                ? 'endoc-gradient text-white border-transparent shadow-sm'
                : 'bg-white text-[#3B4B68] border-[#D8E2F0] hover:bg-[#EEF3FA]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {initialLoading && baseRecords.length === 0 ? (
        <div className="glass-card rounded-xl p-12 text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-[#1D6BFF] mx-auto" />
          <p className="text-xs font-semibold text-[#64748B]">
            Memuat 33 project terbaru &amp; ringkasan server…
          </p>
        </div>
      ) : baseRecords.length === 0 ? (
        <div className="glass-card rounded-xl p-10 text-center space-y-2">
          <div className="w-10 h-10 mx-auto rounded-xl bg-[#EFF6FF] border border-blue-200 flex items-center justify-center text-[#1D6BFF]">
            <BarChart3 className="w-5 h-5" />
          </div>
          <h2 className="font-display font-extrabold text-sm text-[#0B162C]">
            Belum Ada Data Project Aktual
          </h2>
          <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
            Dashboard ini menghitung seluruh KPI, performa, backlog, dan kapasitas secara langsung dari input antrian project aktual pada portal NPD.
          </p>
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* 7 KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {[
                  { label: 'Project (Assy)', value: formatNumber(overviewData.totalAssy, 0), cls: 'text-[#0B162C]' },
                  { label: `Total ${basis === 'cct' ? 'CCT' : 'Metric'}`, value: formatNumber(overviewData.totalMetric, 0), cls: 'text-[#1D6BFF]' },
                  { label: 'Close Achievement', value: formatPercent(overviewData.closePct), cls: 'text-emerald-600' },
                  { label: 'On-time Breakdown', value: formatPercent(overviewData.ontimePct), cls: 'text-indigo-600' },
                  { label: 'Median Lead Time', value: overviewData.medLead != null ? `${formatNumber(overviewData.medLead, 1)}d` : '–', cls: 'text-sky-600' },
                  { label: `Open ${basis === 'cct' ? 'CCT' : 'Assy'}`, value: formatNumber(overviewData.openMetric, 0), cls: 'text-orange-600' },
                  { label: `Overdue >14d`, value: formatNumber(overviewData.overdueMetric, 0), cls: 'text-red-600' },
                ].map((k) => (
                  <div key={k.label} className="glass-card rounded-xl p-3.5">
                    <div className="text-[0.64rem] font-extrabold uppercase tracking-wide text-[#64748B]">
                      {k.label}
                    </div>
                    <div className={`font-display font-extrabold text-xl font-mono-tabular mt-1 ${k.cls}`}>
                      {k.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* 4 Management Signal Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  {
                    title: 'Peak Order Month',
                    value: overviewData.peakMonth
                      ? `20${overviewData.peakMonth.label} (${formatNumber(overviewData.peakMonth.metric, 0)})`
                      : '–',
                    note: `Beban tertinggi berdasarkan ${metricLabel}.`,
                  },
                  {
                    title: 'Top Customer Concentration',
                    value: overviewData.topCustomer
                      ? `${overviewData.topCustomer.name}`
                      : '–',
                    note: overviewData.topCustomer
                      ? `${formatNumber(overviewData.topCustomer.val, 0)} ${basis === 'cct' ? 'CCT' : 'Assy'} (${formatPercent(overviewData.totalMetric ? (overviewData.topCustomer.val / overviewData.totalMetric) * 100 : 0)})`
                      : 'Belum ada data',
                  },
                  {
                    title: 'Backlog Alert (>14 Hari)',
                    value: `${formatNumber(overviewData.overdueMetric, 0)} ${basis === 'cct' ? 'CCT' : 'Assy'}`,
                    note: 'Perlu eskalasi ENG Production / Breakdown.',
                  },
                  {
                    title: 'Breakdown Discipline',
                    value: formatPercent(overviewData.ontimePct),
                    note: 'Persentase Finish Act ≤ Finish Plan.',
                  },
                ].map((s) => (
                  <div key={s.title} className="glass-card rounded-xl p-3.5">
                    <div className="text-[0.64rem] font-extrabold uppercase tracking-wide text-[#1D6BFF]">{s.title}</div>
                    <div className="font-display font-extrabold text-sm text-[#0B162C] mt-1 truncate">
                      {s.value}
                    </div>
                    <div className="text-[0.68rem] text-[#64748B] mt-0.5">{s.note}</div>
                  </div>
                ))}
              </div>

              {/* Charts Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="glass-card rounded-xl p-4 space-y-2">
                  <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
                    Monthly Project Start ({metricLabel})
                  </h3>
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overviewData.monthlySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="metric" name={metricLabel} fill="#1d6bff" radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="glass-card rounded-xl p-4 space-y-2">
                  <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
                    Monthly Project Count (Assy)
                  </h3>
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overviewData.monthlySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="assy" name="Assy Count" fill="#0284c7" radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 glass-card rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
                      Top 12 Customers ({metricLabel})
                    </h3>
                    <span className="text-[0.65rem] text-[#64748B]">Klik bar untuk filter</span>
                  </div>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overviewData.topCustomers} layout="vertical" margin={{ left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Bar
                          dataKey="val"
                          name={metricLabel}
                          fill="#4338ca"
                          radius={[0, 4, 4, 0]}
                          cursor="pointer"
                          onClick={(data) => {
                            if (data?.name) setCustomer(String(data.name));
                          }}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-3 glass-card rounded-xl p-4 space-y-2">
                  <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
                    Status Mix
                  </h3>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={overviewData.statusMix}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={52}
                          outerRadius={84}
                          paddingAngle={2}
                        >
                          {overviewData.statusMix.map((_, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-3 glass-card rounded-xl p-4 space-y-2">
                  <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
                    Project Type (RFP / RFQ)
                  </h3>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={overviewData.reqMix}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={52}
                          outerRadius={84}
                          paddingAngle={3}
                        >
                          {overviewData.reqMix.map((entry, idx) => (
                            <Cell
                              key={idx}
                              fill={
                                entry.name === 'RFP'
                                  ? '#ea580c'
                                  : entry.name === 'RFQ'
                                    ? '#1d6bff'
                                    : '#94a3b8'
                              }
                            />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'portfolio' && (
            <PortfolioMapTab
              records={filtered}
              basis={basis}
              metricOf={metricOf}
              metricLabel={metricLabel}
            />
          )}

          {activeTab === 'performance' && (
            <PerformanceTab
              records={filtered}
              basis={basis}
              metricOf={metricOf}
              metricLabel={metricLabel}
            />
          )}

          {activeTab === 'workload' && <WorkloadTab records={filtered} />}

          {activeTab === 'backlog' && (
            <BacklogTab
              records={filtered}
              basis={basis}
              metricOf={metricOf}
              metricLabel={metricLabel}
            />
          )}

          {activeTab === 'quality' && <DataQualityTab records={filtered} />}

          {activeTab === 'detail' && (
            <ProjectDetailTab
              records={filtered}
              workspaceId={workspaceId}
              fullCatalogLoaded={fullCatalogLoaded}
              mutationVersion={mutationVersion}
              hasClientOnlyFilters={hasClientOnlyFilters}
              plant={plant}
              requestType={requestType}
              statusFilter={statusFilter}
              search={search}
            />
          )}
        </>
      )}
    </div>
  );
}
