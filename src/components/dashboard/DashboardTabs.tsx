import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import {
  DashboardRecord,
  PlantCode,
  ProjectStatus,
  RequestType,
} from '../../types/bei';
import {
  MONTHLY_CAPACITY_CCT,
  WEEKLY_CAPACITY_CCT,
} from '../../data/beiDashboardReference';
import {
  formatNumber,
  formatPercent,
  medianOf,
  projectToDashboardRecord,
} from '../../utils/bei';
import {
  SERVER_PAGE_SIZE,
  ServerProjectSort,
} from '../../services/beiFirestoreService';
import { useServerPaginatedProjects } from '../../hooks/useServerPaginatedProjects';
import { ServerPaginationBar } from '../ServerPaginationBar';

interface SharedTabProps {
  records: DashboardRecord[];
  basis: 'assy' | 'cct';
  metricOf: (r: DashboardRecord) => number;
  metricLabel: string;
}

const CHART_COLORS = ['#1d6bff', '#059669', '#d97706', '#dc2626', '#6366f1', '#0284c7'];

/* ============================================================================
   TAB 2: PORTFOLIO MAP
   ============================================================================ */
export function PortfolioMapTab({ records, basis, metricOf, metricLabel }: SharedTabProps) {
  const customerStats = useMemo(() => {
    const map = new Map<
      string,
      { customer: string; assy: number; cct: number; metric: number; open: number; late: number; leads: number[] }
    >();
    records.forEach((r) => {
      const entry = map.get(r.customer) || {
        customer: r.customer,
        assy: 0,
        cct: 0,
        metric: 0,
        open: 0,
        late: 0,
        leads: [],
      };
      entry.assy += 1;
      entry.cct += r.cct ?? 0;
      entry.metric += metricOf(r);
      if (r.status !== 'CLOSE' && r.status !== 'CANCEL') entry.open += 1;
      if (r.ontime_breakdown === false) entry.late += 1;
      if (r.lead_time_days != null && r.lead_time_days >= 0) entry.leads.push(r.lead_time_days);
      map.set(r.customer, entry);
    });
    return Array.from(map.values())
      .map((c) => ({
        ...c,
        avgCct: c.assy ? c.cct / c.assy : 0,
        medLead: medianOf(c.leads),
      }))
      .sort((a, b) => b.metric - a.metric);
  }, [records, metricOf]);

  const scatterData = useMemo(
    () =>
      customerStats.slice(0, 20).map((c) => ({
        name: c.customer,
        x: Math.round(c.metric),
        y: Math.round(c.avgCct * 10) / 10,
        z: c.assy,
      })),
    [customerStats]
  );

  const months = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.order_month) set.add(r.order_month);
    });
    return Array.from(set).sort();
  }, [records]);

  const topCustomers = customerStats.slice(0, 12).map((c) => c.customer);

  const heatmapMax = useMemo(() => {
    let max = 1;
    topCustomers.forEach((cust) => {
      months.forEach((mo) => {
        const val = records
          .filter((r) => r.customer === cust && r.order_month === mo)
          .reduce((s, r) => s + metricOf(r), 0);
        if (val > max) max = val;
      });
    });
    return max;
  }, [records, topCustomers, months, metricOf]);

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-xl p-4 space-y-2">
        <div>
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Customer Portfolio Bubble Map (Top 20)
          </h3>
          <p className="text-[0.7rem] text-[#64748B]">
            Sumbu X = Total {metricLabel} • Sumbu Y = Rata-rata CCT / Assy • Ukuran Bubble = Jumlah Project (Assy)
          </p>
        </div>
        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 20, bottom: 10, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" dataKey="x" name={metricLabel} tick={{ fontSize: 11 }} />
              <YAxis type="number" dataKey="y" name="Avg CCT/Assy" tick={{ fontSize: 11 }} />
              <ZAxis type="number" dataKey="z" range={[60, 520]} name="Assy" />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                formatter={(val, name) => [formatNumber(Number(val)), String(name)]}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as { name: string; x: number; y: number; z: number };
                  return (
                    <div className="bg-white border border-[#D8E2F0] rounded-lg shadow-lg p-2.5 text-xs">
                      <div className="font-extrabold text-[#0B162C]">{p.name}</div>
                      <div className="text-[#3B4B68] mt-1">
                        {basis === 'cct' ? 'CCT' : 'Assy'}: <strong>{formatNumber(p.x)}</strong>
                      </div>
                      <div className="text-[#3B4B68]">
                        Avg CCT/Assy: <strong>{formatNumber(p.y)}</strong>
                      </div>
                      <div className="text-[#3B4B68]">
                        Project Count: <strong>{p.z}</strong>
                      </div>
                    </div>
                  );
                }}
              />
              <Scatter data={scatterData} fill="#1d6bff" fillOpacity={0.72} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Customer × Month Heatmap */}
      <div className="glass-card rounded-xl p-4 space-y-2 overflow-hidden">
        <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
          Customer × Order Month Heatmap (Top 12 Customer)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-[0.7rem] border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[#D8E2F0] text-[#64748B]">
                <th className="text-left py-2 pr-3 font-extrabold">Customer</th>
                {months.map((m) => (
                  <th key={m} className="px-2 py-2 text-center font-extrabold font-mono-tabular">
                    {m.slice(2)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topCustomers.map((cust) => (
                <tr key={cust} className="border-b border-[#E6EDF7]">
                  <td className="py-1.5 pr-3 font-bold text-[#0B162C] whitespace-nowrap">{cust}</td>
                  {months.map((mo) => {
                    const val = records
                      .filter((r) => r.customer === cust && r.order_month === mo)
                      .reduce((s, r) => s + metricOf(r), 0);
                    const intensity = val > 0 ? Math.min(0.85, 0.14 + (val / heatmapMax) * 0.72) : 0;
                    return (
                      <td
                        key={mo}
                        className="px-1.5 py-1.5 text-center font-mono-tabular font-semibold"
                        style={{
                          backgroundColor: val > 0 ? `rgba(29, 107, 255, ${intensity})` : undefined,
                          color: intensity > 0.45 ? '#ffffff' : undefined,
                        }}
                      >
                        {val > 0 ? formatNumber(val, 0) : '·'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Stats Table */}
      <div className="glass-card rounded-xl p-4 space-y-2 overflow-hidden">
        <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
          Customer Portfolio Statistics
        </h3>
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] uppercase text-[#64748B]">
              <tr>
                <th className="text-left px-3 py-2 font-extrabold">Customer</th>
                <th className="text-right px-3 py-2 font-extrabold">Assy</th>
                <th className="text-right px-3 py-2 font-extrabold">Total CCT</th>
                <th className="text-right px-3 py-2 font-extrabold">Avg CCT/Assy</th>
                <th className="text-right px-3 py-2 font-extrabold">Open</th>
                <th className="text-right px-3 py-2 font-extrabold">Late BD</th>
                <th className="text-right px-3 py-2 font-extrabold">Median LT (d)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EDF7] font-mono-tabular">
              {customerStats.map((c) => (
                <tr key={c.customer} className="hover:bg-[#F4F8FF]">
                  <td className="px-3 py-2 font-sans font-bold text-[#0B162C]">{c.customer}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(c.assy, 0)}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(c.cct, 0)}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(c.avgCct, 1)}</td>
                  <td className="px-3 py-2 text-right text-orange-600 font-bold">{c.open}</td>
                  <td className="px-3 py-2 text-right text-red-600 font-bold">{c.late}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(c.medLead, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   TAB 3: PERFORMANCE
   ============================================================================ */
export function PerformanceTab({ records, metricOf }: SharedTabProps) {
  const monthlyPerf = useMemo(() => {
    const map = new Map<string, { month: string; plan: number; actual: number; ontime: number; totalEval: number; leads: number[] }>();
    records.forEach((r) => {
      if (!r.order_month) return;
      const e = map.get(r.order_month) || {
        month: r.order_month,
        plan: 0,
        actual: 0,
        ontime: 0,
        totalEval: 0,
        leads: [],
      };
      const m = metricOf(r);
      if (r.finish_plan) e.plan += m;
      if (r.finish_act) e.actual += m;
      if (r.ontime_breakdown !== null) {
        e.totalEval += 1;
        if (r.ontime_breakdown) e.ontime += 1;
      }
      if (r.lead_time_days != null && r.lead_time_days >= 0) e.leads.push(r.lead_time_days);
      map.set(r.order_month, e);
    });
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((e) => ({
        month: e.month.slice(2),
        plan: Math.round(e.plan),
        actual: Math.round(e.actual),
        ontimePct: e.totalEval ? Math.round((e.ontime / e.totalEval) * 1000) / 10 : 0,
        medLead: medianOf(e.leads) ?? 0,
      }));
  }, [records, metricOf]);

  const leadDist = useMemo(() => {
    const buckets = [
      { label: '≤3d', count: 0 },
      { label: '4–7d', count: 0 },
      { label: '8–14d', count: 0 },
      { label: '15–30d', count: 0 },
      { label: '>30d', count: 0 },
    ];
    records.forEach((r) => {
      const lt = r.lead_time_days;
      if (lt == null || lt < 0) return;
      if (lt <= 3) buckets[0].count += 1;
      else if (lt <= 7) buckets[1].count += 1;
      else if (lt <= 14) buckets[2].count += 1;
      else if (lt <= 30) buckets[3].count += 1;
      else buckets[4].count += 1;
    });
    return buckets;
  }, [records]);

  const latePareto = useMemo(() => {
    const map = new Map<string, number>();
    records.forEach((r) => {
      if (r.ontime_breakdown === false) {
        map.set(r.customer, (map.get(r.customer) || 0) + 1);
      }
    });
    return Array.from(map.entries())
      .map(([customer, late]) => ({ customer, late }))
      .sort((a, b) => b.late - a.late)
      .slice(0, 10);
  }, [records]);

  const picTable = useMemo(() => {
    const map = new Map<string, { pic: string; assy: number; cct: number; closed: number; late: number; ontimeEval: number; leads: number[] }>();
    records.forEach((r) => {
      const key = r.pic || '(Kosong)';
      const e = map.get(key) || { pic: key, assy: 0, cct: 0, closed: 0, late: 0, ontimeEval: 0, leads: [] };
      e.assy += 1;
      e.cct += r.cct ?? 0;
      if (r.status === 'CLOSE') e.closed += 1;
      if (r.ontime_breakdown !== null) {
        e.ontimeEval += 1;
        if (!r.ontime_breakdown) e.late += 1;
      }
      if (r.lead_time_days != null && r.lead_time_days >= 0) e.leads.push(r.lead_time_days);
      map.set(key, e);
    });
    return Array.from(map.values())
      .map((e) => ({
        ...e,
        closePct: e.assy ? (e.closed / e.assy) * 100 : 0,
        ontimePct: e.ontimeEval ? ((e.ontimeEval - e.late) / e.ontimeEval) * 100 : null,
        medLead: medianOf(e.leads),
      }))
      .sort((a, b) => b.assy - a.assy);
  }, [records]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Breakdown Performance: Plan vs Actual & On-Time %
          </h3>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyPerf}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" unit="%" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="left" dataKey="plan" name="Plan Finish" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="actual" name="Actual Finish" fill="#1d6bff" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="ontimePct" name="On-Time %" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Median Lead Time Trend (Hari)
          </h3>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyPerf}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="medLead" name="Median LT (hari)" stroke="#6366f1" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Lead Time Distribution (Assy)
          </h3>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leadDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Jumlah Project" radius={[6, 6, 0, 0]}>
                  {leadDist.map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Late Project Pareto by Customer (Top 10)
          </h3>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={latePareto} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="customer" width={110} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="late" name="Late Finish" fill="#dc2626" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* PIC Workload & Performance */}
      <div className="glass-card rounded-xl p-4 space-y-2 overflow-hidden">
        <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
          PIC Workload & Performance
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] uppercase text-[#64748B]">
              <tr>
                <th className="text-left px-3 py-2 font-extrabold">PIC</th>
                <th className="text-right px-3 py-2 font-extrabold">Assy</th>
                <th className="text-right px-3 py-2 font-extrabold">Total CCT</th>
                <th className="text-right px-3 py-2 font-extrabold">Close %</th>
                <th className="text-right px-3 py-2 font-extrabold">On-Time %</th>
                <th className="text-right px-3 py-2 font-extrabold">Late Count</th>
                <th className="text-right px-3 py-2 font-extrabold">Median LT (d)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EDF7] font-mono-tabular">
              {picTable.map((p) => (
                <tr key={p.pic} className="hover:bg-[#F4F8FF]">
                  <td className="px-3 py-2 font-sans font-bold text-[#0B162C]">{p.pic}</td>
                  <td className="px-3 py-2 text-right">{p.assy}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(p.cct, 0)}</td>
                  <td className="px-3 py-2 text-right text-emerald-700 font-bold">
                    {formatPercent(p.closePct)}
                  </td>
                  <td className="px-3 py-2 text-right">{formatPercent(p.ontimePct)}</td>
                  <td className="px-3 py-2 text-right text-red-600">{p.late}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(p.medLead, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   TAB 4: WORKLOAD & CAPACITY
   ============================================================================ */
const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function WorkloadTab({ records }: Pick<SharedTabProps, 'records'>) {
  const activeYear = useMemo(() => {
    const years = records
      .map((r) => (r.order_month && /^\d{4}-\d{2}$/.test(r.order_month) ? r.order_month.slice(0, 4) : null))
      .filter((y): y is string => Boolean(y))
      .sort();
    return years.length ? years[years.length - 1] : String(new Date().getFullYear());
  }, [records]);

  const monthlyChartData = useMemo(() => {
    return INDONESIAN_MONTHS.map((fullMonth, idx) => {
      const ym = `${activeYear}-${String(idx + 1).padStart(2, '0')}`;
      const monthRecords = records.filter((r) => r.order_month === ym);
      const assy = monthRecords.length;
      const loading = Math.round(monthRecords.reduce((s, r) => s + (r.cct ?? 0), 0));
      const closedCct = Math.round(
        monthRecords
          .filter((r) => r.status === 'CLOSE' || r.status === 'CLOSE BREAKDOWN')
          .reduce((s, r) => s + (r.cct ?? 0), 0)
      );
      const capacity = MONTHLY_CAPACITY_CCT;
      const utilPct =
        assy > 0 && capacity > 0 ? Math.round((loading / capacity) * 1000) / 10 : null;
      return {
        month: fullMonth.slice(0, 3),
        fullMonth,
        assy,
        loading,
        closedCct,
        capacity,
        utilPct,
      };
    });
  }, [records, activeYear]);

  const weeklyChartData = useMemo(() => {
    const map = new Map<string, { key: string; label: string; loading: number; assy: number }>();
    records.forEach((r) => {
      const dateStr = r.order_date || r.dwg_received;
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      const ym = dateStr.slice(0, 7);
      const day = Number(dateStr.slice(8, 10));
      if (!Number.isFinite(day) || day < 1) return;
      const weekNum = Math.min(5, Math.max(1, Math.ceil(day / 7)));
      const key = `${ym}-W${weekNum}`;
      const existing = map.get(key) || {
        key,
        label: `${ym.slice(2)} W${weekNum}`,
        loading: 0,
        assy: 0,
      };
      existing.loading += r.cct ?? 0;
      existing.assy += 1;
      map.set(key, existing);
    });

    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((w) => ({
        label: w.label,
        loading: Math.round(w.loading),
        assy: w.assy,
        capacity: WEEKLY_CAPACITY_CCT,
      }));
  }, [records]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Monthly Engineering Loading vs Capacity ({activeYear} • {formatNumber(MONTHLY_CAPACITY_CCT, 0)} CCT/bln)
          </h3>
          <div className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="loading" name="Total Loading CCT" fill="#1d6bff" radius={[4, 4, 0, 0]} />
                <Bar dataKey="closedCct" name="Selesai BD/Close CCT" fill="#059669" radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="capacity" name={`Capacity (${formatNumber(MONTHLY_CAPACITY_CCT, 0)})`} stroke="#dc2626" strokeWidth={2} dot={false} strokeDasharray="5 5" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Capacity Utilization % per Bulan ({activeYear})
          </h3>
          <div className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis unit="%" tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="utilPct" name="Utilization %" radius={[4, 4, 0, 0]}>
                  {monthlyChartData.map((d, i) => (
                    <Cell
                      key={i}
                      fill={d.utilPct != null && d.utilPct > 100 ? '#dc2626' : '#059669'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="glass-card rounded-xl p-4 space-y-2">
        <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
          Weekly Loading vs Capacity ({formatNumber(WEEKLY_CAPACITY_CCT, 0)} CCT/minggu)
        </h3>
        {weeklyChartData.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-xs text-[#64748B]">
            Belum ada data tanggal order pada scope filter saat ini.
          </div>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={weeklyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 9 }} interval={0} angle={-25} textAnchor="end" height={46} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="loading" name="Weekly Loading (CCT)" fill="#0284c7" radius={[3, 3, 0, 0]} />
                <Line type="monotone" dataKey="capacity" name={`Capacity (${formatNumber(WEEKLY_CAPACITY_CCT, 0)})`} stroke="#dc2626" strokeWidth={2} dot={false} strokeDasharray="4 4" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="glass-card rounded-xl p-4 space-y-2 overflow-hidden">
        <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
          Monthly Loading &amp; Capacity Status Table ({activeYear})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] uppercase text-[#64748B]">
              <tr>
                <th className="text-left px-3 py-2 font-extrabold">Bulan</th>
                <th className="text-right px-3 py-2 font-extrabold">Assy</th>
                <th className="text-right px-3 py-2 font-extrabold">Total Loading CCT</th>
                <th className="text-right px-3 py-2 font-extrabold">Selesai BD/Close CCT</th>
                <th className="text-right px-3 py-2 font-extrabold">Capacity</th>
                <th className="text-right px-3 py-2 font-extrabold">Util %</th>
                <th className="text-center px-3 py-2 font-extrabold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EDF7] font-mono-tabular">
              {monthlyChartData.map((m) => {
                const isOver = m.utilPct != null && m.utilPct > 100;
                return (
                  <tr key={m.fullMonth} className="hover:bg-[#F4F8FF]">
                    <td className="px-3 py-2 font-sans font-bold text-[#0B162C]">{m.fullMonth}</td>
                    <td className="px-3 py-2 text-right">{formatNumber(m.assy, 0)}</td>
                    <td className="px-3 py-2 text-right">{formatNumber(m.loading, 0)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700 font-semibold">{formatNumber(m.closedCct, 0)}</td>
                    <td className="px-3 py-2 text-right">{formatNumber(m.capacity, 0)}</td>
                    <td className="px-3 py-2 text-right font-bold">{formatPercent(m.utilPct)}</td>
                    <td className="px-3 py-2 text-center font-sans">
                      {m.utilPct == null ? (
                        <span className="text-[#94A3B8] text-[0.66rem] font-bold">BELUM ADA DATA</span>
                      ) : isOver ? (
                        <span className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 text-[0.65rem] font-extrabold">
                          OVER CAPACITY
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[0.65rem] font-extrabold">
                          WITHIN CAPACITY
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   TAB 5: BACKLOG
   ============================================================================ */
export function BacklogTab({ records, metricOf, metricLabel }: SharedTabProps) {
  const openItems = useMemo(
    () => records.filter((r) => r.status !== 'CLOSE' && r.status !== 'CANCEL'),
    [records]
  );

  const agingBuckets = useMemo(() => {
    const b = [
      { label: '0–3d', count: 0 },
      { label: '4–7d', count: 0 },
      { label: '8–14d', count: 0 },
      { label: '15–30d', count: 0 },
      { label: '>30d', count: 0 },
    ];
    openItems.forEach((r) => {
      const a = r.aging_days ?? 0;
      if (a <= 3) b[0].count += 1;
      else if (a <= 7) b[1].count += 1;
      else if (a <= 14) b[2].count += 1;
      else if (a <= 30) b[3].count += 1;
      else b[4].count += 1;
    });
    return b;
  }, [openItems]);

  const byCustomer = useMemo(() => {
    const map = new Map<string, number>();
    openItems.forEach((r) => {
      map.set(r.customer, (map.get(r.customer) || 0) + metricOf(r));
    });
    return Array.from(map.entries())
      .map(([customer, val]) => ({ customer, val: Math.round(val) }))
      .sort((a, b) => b.val - a.val)
      .slice(0, 12);
  }, [openItems, metricOf]);

  const totalOpenMetric = openItems.reduce((s, r) => s + metricOf(r), 0);
  const openOver14 = openItems.filter((r) => (r.aging_days ?? 0) > 14).length;
  const openOver30 = openItems.filter((r) => (r.aging_days ?? 0) > 30).length;
  const medAging = medianOf(openItems.map((r) => r.aging_days));
  const missingPic = openItems.filter((r) => !r.pic).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Open Assy', value: formatNumber(openItems.length, 0), cls: 'text-orange-600' },
          { label: `Open ${metricLabel}`, value: formatNumber(totalOpenMetric, 0), cls: 'text-[#0B162C]' },
          { label: 'Aging > 14d', value: formatNumber(openOver14, 0), cls: 'text-amber-600' },
          { label: 'Aging > 30d', value: formatNumber(openOver30, 0), cls: 'text-red-600' },
          { label: 'Median Aging (d)', value: formatNumber(medAging, 1), cls: 'text-indigo-600' },
          { label: 'Tanpa PIC', value: formatNumber(missingPic, 0), cls: 'text-slate-600' },
        ].map((k) => (
          <div key={k.label} className="glass-card rounded-xl p-3">
            <div className="text-[0.62rem] font-extrabold uppercase text-[#64748B]">{k.label}</div>
            <div className={`font-display font-extrabold text-xl font-mono-tabular mt-1 ${k.cls}`}>
              {k.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Open Backlog Aging Distribution
          </h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agingBuckets}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Open Projects" radius={[5, 5, 0, 0]}>
                  {agingBuckets.map((_, i) => (
                    <Cell key={i} fill={i >= 3 ? '#dc2626' : i === 2 ? '#d97706' : '#1d6bff'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Open Backlog by Customer (Top 12)
          </h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byCustomer} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="customer" width={115} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="val" name={metricLabel} fill="#ea580c" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="glass-card rounded-xl p-4 space-y-2 overflow-hidden">
        <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
          Open / On Progress Backlog Detail ({openItems.length} item)
        </h3>
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-xs border-collapse min-w-[820px]">
            <thead className="sticky top-0 bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] uppercase text-[#64748B]">
              <tr>
                <th className="text-left px-3 py-2 font-extrabold">No</th>
                <th className="text-left px-3 py-2 font-extrabold">Assy / Customer</th>
                <th className="text-left px-3 py-2 font-extrabold">Tipe</th>
                <th className="text-right px-3 py-2 font-extrabold">CCT</th>
                <th className="text-left px-3 py-2 font-extrabold">PIC</th>
                <th className="text-left px-3 py-2 font-extrabold">Order Date</th>
                <th className="text-right px-3 py-2 font-extrabold">Aging (d)</th>
                <th className="text-left px-3 py-2 font-extrabold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EDF7]">
              {openItems
                .slice()
                .sort((a, b) => (b.aging_days ?? 0) - (a.aging_days ?? 0))
                .slice(0, 150)
                .map((r, i) => (
                  <tr key={`${r.source}-${r.no}-${i}`} className="hover:bg-[#F4F8FF]">
                    <td className="px-3 py-2 font-mono-tabular font-bold text-[#1D6BFF]">{r.no}</td>
                    <td className="px-3 py-2">
                      <div className="font-mono-tabular font-bold text-[#0B162C]">{r.new_assy}</div>
                      <div className="text-[0.66rem] text-[#64748B]">{r.customer} • {r.model}</div>
                    </td>
                    <td className="px-3 py-2 font-bold">{r.request_type}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular">{r.cct ?? '—'}</td>
                    <td className="px-3 py-2">{r.pic || '—'}</td>
                    <td className="px-3 py-2 font-mono-tabular">{r.order_date || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-bold text-red-600">
                      {r.aging_days ?? '—'}
                    </td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-700 text-[0.64rem] font-extrabold">
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   TAB 6: DATA QUALITY
   ============================================================================ */
export function DataQualityTab({ records }: Pick<SharedTabProps, 'records'>) {
  const checks = useMemo(() => {
    const total = records.length || 1;
    const missingOrder = records.filter((r) => !r.order_date);
    const invalidDwg = records.filter((r) => r.dwg_received_invalid);
    const missingCct = records.filter((r) => r.cct == null || r.cct <= 0);
    const missingPic = records.filter((r) => !r.pic);
    const missingPlan = records.filter((r) => !r.finish_plan);
    const missingAct = records.filter((r) => r.status === 'CLOSE' && !r.finish_act);
    const actBeforeOrder = records.filter(
      (r) => r.order_date && r.finish_act && r.finish_act < r.order_date
    );
    const missingMkt = records.filter((r) => r.status === 'CLOSE' && !r.sent_to_mkt);

    const completeness = [
      { field: 'Order Date', pct: Math.round(((total - missingOrder.length) / total) * 1000) / 10 },
      { field: 'CCT Value', pct: Math.round(((total - missingCct.length) / total) * 1000) / 10 },
      { field: 'PIC Assigned', pct: Math.round(((total - missingPic.length) / total) * 1000) / 10 },
      { field: 'Finish Plan', pct: Math.round(((total - missingPlan.length) / total) * 1000) / 10 },
      { field: 'Dwg Received Valid', pct: Math.round(((total - invalidDwg.length) / total) * 1000) / 10 },
    ];

    const flagged = records.filter(
      (r) =>
        !r.order_date ||
        r.dwg_received_invalid ||
        r.cct == null ||
        !r.pic ||
        (r.order_date && r.finish_act && r.finish_act < r.order_date)
    );

    return {
      cards: [
        { label: 'Missing Order Date', val: missingOrder.length },
        { label: 'Invalid Dwg Received', val: invalidDwg.length },
        { label: 'Missing / Zero CCT', val: missingCct.length },
        { label: 'Missing PIC', val: missingPic.length },
        { label: 'Missing Plan Finish', val: missingPlan.length },
        { label: 'Close w/o Actual Fin', val: missingAct.length },
        { label: 'Actual < Order Date', val: actBeforeOrder.length },
        { label: 'Close w/o Sent MKT', val: missingMkt.length },
      ],
      completeness,
      flagged: flagged.slice(0, 120),
    };
  }, [records]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {checks.cards.map((c) => (
          <div key={c.label} className="glass-card rounded-xl p-3">
            <div className="text-[0.64rem] font-extrabold uppercase text-[#64748B] flex items-center justify-between gap-1">
              <span>{c.label}</span>
              {c.val > 0 ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              )}
            </div>
            <div className={`font-display font-extrabold text-xl font-mono-tabular mt-1 ${c.val > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
              {c.val}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 glass-card rounded-xl p-4 space-y-2">
          <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
            Data Completeness (%)
          </h3>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={checks.completeness} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="field" width={125} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => [`${v}%`, 'Completeness']} />
                <Bar dataKey="pct" fill="#059669" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-xl p-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-display font-extrabold text-sm text-[#0B162C]">
            <Info className="w-4 h-4 text-[#1D6BFF]" />
            Quality Rules Applied
          </div>
          <ul className="space-y-1.5 text-[#3B4B68] list-disc pl-4 leading-relaxed">
            <li>Format tanggal Bahasa Indonesia (Mei, Agu, Okt, Des) otomatis dinormalisasi ke ISO YYYY-MM-DD.</li>
            <li>Record dengan <code>Actual Finish &lt; Order Date</code> ditandai sebagai anomali kronologi.</li>
            <li>Seluruh metrik dihitung langsung dari data project aktual pada antrian aplikasi (Firestore real-time).</li>
            <li>Record <code>CLOSE</code> tanpa tanggal Sent to BEI MKT dideteksi otomatis.</li>
          </ul>
        </div>
      </div>

      <div className="glass-card rounded-xl p-4 space-y-2 overflow-hidden">
        <h3 className="font-display font-extrabold text-sm text-[#0B162C]">
          Flagged Records Preview ({checks.flagged.length} baris pertama)
        </h3>
        <div className="overflow-x-auto max-h-[340px]">
          <table className="w-full text-xs border-collapse min-w-[760px]">
            <thead className="sticky top-0 bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] uppercase text-[#64748B]">
              <tr>
                <th className="text-left px-3 py-2 font-extrabold">No</th>
                <th className="text-left px-3 py-2 font-extrabold">Assy / Customer</th>
                <th className="text-left px-3 py-2 font-extrabold">Order Date</th>
                <th className="text-right px-3 py-2 font-extrabold">CCT</th>
                <th className="text-left px-3 py-2 font-extrabold">PIC</th>
                <th className="text-left px-3 py-2 font-extrabold">Issues</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EDF7]">
              {checks.flagged.map((r, idx) => {
                const issues: string[] = [];
                if (!r.order_date) issues.push('Missing Order');
                if (r.dwg_received_invalid) issues.push('Invalid Dwg');
                if (r.cct == null || r.cct <= 0) issues.push('Missing CCT');
                if (!r.pic) issues.push('No PIC');
                if (r.order_date && r.finish_act && r.finish_act < r.order_date) issues.push('Act<Order');
                return (
                  <tr key={idx} className="hover:bg-[#F4F8FF]">
                    <td className="px-3 py-2 font-mono-tabular font-bold text-[#1D6BFF]">{r.no}</td>
                    <td className="px-3 py-2">
                      <span className="font-mono-tabular font-bold">{r.new_assy}</span> — {r.customer}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular">{r.order_date || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular">{r.cct ?? '—'}</td>
                    <td className="px-3 py-2">{r.pic || '—'}</td>
                    <td className="px-3 py-2 flex flex-wrap gap-1">
                      {issues.map((iss) => (
                        <span
                          key={iss}
                          className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[0.62rem] font-bold"
                        >
                          {iss}
                        </span>
                      ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   TAB 7: PROJECT DETAIL (Strict 33-row Client / Server Pagination by Request)
   ============================================================================ */
interface ProjectDetailTabProps {
  records: DashboardRecord[];
  workspaceId: string;
  fullCatalogLoaded: boolean;
  mutationVersion?: number;
  hasClientOnlyFilters: boolean;
  plant: string;
  requestType: string;
  statusFilter: string;
  search: string;
}

function mapDashboardStatusToServer(status: string): 'ALL' | ProjectStatus {
  if (status === 'CLOSE') return 'close';
  if (status === 'CLOSE BREAKDOWN') return 'close_breakdown';
  if (status === 'ON PROGRESS') return 'in_progress';
  if (status === 'OPEN') return 'open';
  return 'ALL';
}

export function ProjectDetailTab({
  records,
  workspaceId,
  fullCatalogLoaded,
  mutationVersion = 0,
  hasClientOnlyFilters,
  plant,
  requestType,
  statusFilter,
  search,
}: ProjectDetailTabProps) {
  const [sortKey, setSortKey] = useState<'no' | 'order_date' | 'cct' | 'customer'>('no');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [clientPage, setClientPage] = useState(1);

  const useServerDirect = !fullCatalogLoaded && !hasClientOnlyFilters && sortKey === 'no';
  const serverSortBy: ServerProjectSort = sortDir === 'asc' ? 'no_asc' : 'no_desc';

  const serverPaginated = useServerPaginatedProjects({
    workspaceId,
    enabled: useServerDirect,
    pageSize: SERVER_PAGE_SIZE,
    plant: plant === 'HE-EXP' || plant === 'HE-DOM' ? (plant as PlantCode) : 'ALL',
    requestType:
      requestType === 'RFP' || requestType === 'RFQ' ? (requestType as RequestType) : 'ALL',
    status: mapDashboardStatusToServer(statusFilter),
    sortBy: serverSortBy,
    searchQuery: search,
    refreshKey: mutationVersion,
  });

  const sorted = useMemo(() => {
    const arr = records.slice();
    arr.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'cct') return ((a.cct ?? 0) - (b.cct ?? 0)) * mul;
      if (sortKey === 'no') return (Number(a.no) - Number(b.no)) * mul;
      if (sortKey === 'order_date') return (a.order_date || '').localeCompare(b.order_date || '') * mul;
      return a.customer.localeCompare(b.customer) * mul;
    });
    return arr;
  }, [records, sortKey, sortDir]);

  const clientTotalPages = Math.max(1, Math.ceil(sorted.length / SERVER_PAGE_SIZE));
  const safeClientPage = Math.min(clientPage, clientTotalPages);
  const clientSlice = useMemo(() => {
    const start = (safeClientPage - 1) * SERVER_PAGE_SIZE;
    return sorted.slice(start, start + SERVER_PAGE_SIZE);
  }, [sorted, safeClientPage]);

  const serverDashboardRows = useMemo(
    () => serverPaginated.items.map(projectToDashboardRecord),
    [serverPaginated.items]
  );

  const rowsToRender = useServerDirect ? serverDashboardRows : clientSlice;

  const toggleSort = (k: typeof sortKey) => {
    setClientPage(1);
    if (sortKey === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(k);
      setSortDir('desc');
    }
  };

  return (
    <div className="glass-card rounded-xl overflow-hidden">
      <div className="overflow-x-auto max-h-[600px]">
        <table className="w-full text-xs border-collapse min-w-[1200px]">
          <thead className="sticky top-0 bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.65rem] uppercase text-[#64748B]">
            <tr>
              <th onClick={() => toggleSort('no')} className="px-3 py-2 text-left font-extrabold cursor-pointer hover:text-[#0B162C]">
                No {sortKey === 'no' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="px-3 py-2 text-left font-extrabold">Plant</th>
              <th className="px-3 py-2 text-left font-extrabold">New Assy</th>
              <th onClick={() => toggleSort('customer')} className="px-3 py-2 text-left font-extrabold cursor-pointer hover:text-[#0B162C]">
                Customer {sortKey === 'customer' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="px-3 py-2 text-left font-extrabold">Model</th>
              <th onClick={() => toggleSort('cct')} className="px-3 py-2 text-right font-extrabold cursor-pointer hover:text-[#0B162C]">
                CCT {sortKey === 'cct' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="px-3 py-2 text-left font-extrabold">PIC</th>
              <th className="px-3 py-2 text-left font-extrabold">Req</th>
              <th onClick={() => toggleSort('order_date')} className="px-3 py-2 text-left font-extrabold cursor-pointer hover:text-[#0B162C]">
                Order Date {sortKey === 'order_date' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="px-3 py-2 text-left font-extrabold">Plan Fin</th>
              <th className="px-3 py-2 text-left font-extrabold">Act Fin</th>
              <th className="px-3 py-2 text-left font-extrabold">Sent MKT</th>
              <th className="px-3 py-2 text-left font-extrabold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6EDF7]">
            {rowsToRender.length === 0 ? (
              <tr>
                <td colSpan={13} className="px-4 py-10 text-center text-[#64748B]">
                  {useServerDirect && serverPaginated.loading
                    ? 'Memuat 33 record dari server…'
                    : 'Tidak ada record yang cocok dengan filter saat ini.'}
                </td>
              </tr>
            ) : (
              rowsToRender.map((r, i) => (
                <tr key={`${r.source}-${r.no}-${i}`} className="hover:bg-[#F4F8FF]">
                  <td className="px-3 py-2 font-mono-tabular font-bold text-[#1D6BFF]">{r.no}</td>
                  <td className="px-3 py-2">{r.plant}</td>
                  <td className="px-3 py-2 font-mono-tabular font-semibold text-[#0B162C]">{r.new_assy}</td>
                  <td className="px-3 py-2 font-semibold">{r.customer}</td>
                  <td className="px-3 py-2 text-[#64748B]">{r.model}</td>
                  <td className="px-3 py-2 text-right font-mono-tabular">{r.cct ?? '—'}</td>
                  <td className="px-3 py-2">{r.pic || '—'}</td>
                  <td className="px-3 py-2 font-bold">{r.request_type}</td>
                  <td className="px-3 py-2 font-mono-tabular whitespace-nowrap">{r.order_date || '—'}</td>
                  <td className="px-3 py-2 font-mono-tabular whitespace-nowrap">{r.finish_plan || '—'}</td>
                  <td className="px-3 py-2 font-mono-tabular whitespace-nowrap">{r.finish_act || '—'}</td>
                  <td className="px-3 py-2 font-mono-tabular whitespace-nowrap">{r.sent_to_mkt || '—'}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-2 py-0.5 rounded border text-[0.62rem] font-extrabold whitespace-nowrap ${
                        r.status === 'CLOSE'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : r.status === 'CLOSE BREAKDOWN'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                            : 'bg-orange-50 border-orange-200 text-orange-700'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {useServerDirect ? (
        <ServerPaginationBar
          page={serverPaginated.page}
          pageSize={SERVER_PAGE_SIZE}
          itemCountOnPage={rowsToRender.length}
          totalCount={serverPaginated.totalCount}
          totalPages={serverPaginated.totalPages}
          hasPrev={serverPaginated.hasPrev}
          hasMore={serverPaginated.hasMore}
          loading={serverPaginated.loading}
          isSearchMode={serverPaginated.isSearchMode}
          label="record"
          onFirst={serverPaginated.goFirst}
          onPrev={serverPaginated.goPrev}
          onNext={serverPaginated.goNext}
          onRefresh={serverPaginated.refresh}
        />
      ) : (
        <ServerPaginationBar
          page={safeClientPage}
          pageSize={SERVER_PAGE_SIZE}
          itemCountOnPage={rowsToRender.length}
          totalCount={sorted.length}
          totalPages={clientTotalPages}
          hasPrev={safeClientPage > 1}
          hasMore={safeClientPage < clientTotalPages}
          isSearchMode={Boolean(search.trim()) || hasClientOnlyFilters}
          label="record dimuat"
          onFirst={() => setClientPage(1)}
          onPrev={() => setClientPage((p) => Math.max(1, p - 1))}
          onNext={() => setClientPage((p) => Math.min(clientTotalPages, p + 1))}
        />
      )}
    </div>
  );
}
