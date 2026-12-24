import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Image as ImageIcon, Layers, Send, X } from 'lucide-react';
import {
  ENG_PROD_SECTIONS,
  LightboxState,
  ProjectPhoto,
  ProjectRecord,
} from '../types/bei';
import {
  countClosedSections,
  evaluateDueStatus,
  formatDateShort,
  formatDateTimeId,
  parseDateFlexible,
} from '../utils/bei';
import { fetchProjectPhoto } from '../services/beiFirestoreService';
import { ProjectStatusBadge } from './ProjectStatusBadge';

interface ProjectDetailDrawerProps {
  project: ProjectRecord | null;
  onClose: () => void;
  onOpenLightbox: (state: LightboxState) => void;
}

export function ProjectDetailDrawer({
  project,
  onClose,
  onOpenLightbox,
}: ProjectDetailDrawerProps) {
  const [photoMap, setPhotoMap] = useState<Record<string, ProjectPhoto>>({});

  useEffect(() => {
    if (!project) return;
    const allIds = ENG_PROD_SECTIONS.flatMap((sec) => project.engProdSections[sec]?.photoIds || []);
    if (!allIds.length) {
      setPhotoMap({});
      return;
    }

    let cancelled = false;
    void Promise.all(allIds.map((id) => fetchProjectPhoto(project.workspaceId, id))).then(
      (results) => {
        if (cancelled) return;
        const map: Record<string, ProjectPhoto> = {};
        results.forEach((p) => {
          if (p) map[p.id] = p;
        });
        setPhotoMap(map);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [project]);

  if (!project) return null;

  const closedCount = countClosedSections(project.engProdSections);

  return (
    <div
      className="fixed inset-0 z-90 bg-slate-950/50 backdrop-blur-[1px] flex justify-end"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-full bg-white border-l border-[#D8E2F0] shadow-2xl flex flex-col overflow-hidden animate-modal-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full endoc-gradient-bar" />
        <div className="px-5 py-4 border-b border-[#D8E2F0] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular text-xs font-extrabold text-[#1D6BFF]">
                #{project.no}
              </span>
              <ProjectStatusBadge status={project.status} />
              <span
                className={`px-2 py-0.5 rounded border text-[0.65rem] font-extrabold ${
                  project.requestType === 'RFP'
                    ? 'bg-orange-50 border-orange-200 text-orange-700'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                {project.requestType}
              </span>
              <span className="px-2 py-0.5 rounded border border-[#D8E2F0] bg-[#F8FAFD] text-[0.65rem] font-bold text-[#3B4B68]">
                {project.plant}
              </span>
            </div>
            <h2 className="font-display font-extrabold text-lg text-[#0B162C] break-words">
              {project.newAssy}
            </h2>
            <p className="text-xs text-[#64748B]">
              {project.customer} • Model: {project.model || '—'} • Old Assy: {project.oldAssy || '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0B162C] hover:bg-[#EEF3FA] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* NPD Details — Structured Specs + Timeline */}
          <section className="glass-card rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#1D6BFF]">
                Detail NPD &amp; Sample Request
              </span>
              <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-mono-tabular font-semibold text-[#64748B]">
                <Clock className="w-3 h-3 text-[#64748B]" />
                Input: <strong className="text-[#0B162C]">{formatDateTimeId(project.reportedAtMs)}</strong>
              </span>
            </div>

            <div className="p-4 space-y-3.5">
              {/* 3x2 Hairline Spec Matrix (6 balanced fields) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 rounded-lg border border-[#D8E2F0] bg-white divide-x divide-y divide-[#E6EDF7] overflow-hidden">
                {[
                  { label: 'CCT (Circuit)', val: project.cct ? `${project.cct}` : '—', mono: true },
                  { label: 'PIC', val: project.pic || '—', mono: false },
                  { label: 'Volume', val: project.volume || '—', mono: false },
                  { label: 'New / Modif', val: project.changeType, mono: false },
                  { label: 'Rocket / RFQ No.', val: project.rfqNo || '—', mono: true },
                  { label: 'Total PO (Sample)', val: project.totalPo ? `${project.totalPo}` : '—', mono: true },
                ].map((item) => (
                  <div key={item.label} className="px-3 py-2.5">
                    <div className="text-[0.62rem] font-bold uppercase tracking-wider text-[#64748B]">
                      {item.label}
                    </div>
                    <div
                      className={`text-[0.8125rem] font-bold text-[#0B162C] mt-0.5 break-words ${
                        item.mono ? 'font-mono-tabular' : ''
                      }`}
                    >
                      {item.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* 4-Column Target Dates Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: 'Dwg Received', val: formatDateShort(project.dwgReceived), dot: 'bg-sky-500', tint: 'border-sky-200/80 bg-sky-50/40' },
                  { label: 'Order Date', val: formatDateShort(project.orderDate), dot: 'bg-orange-500', tint: 'border-orange-200/80 bg-orange-50/40' },
                  { label: 'ETD BEI', val: formatDateShort(project.etdBei), dot: 'bg-indigo-500', tint: 'border-indigo-200/80 bg-indigo-50/40' },
                  { label: 'ETA BEE', val: formatDateShort(project.etaBee), dot: 'bg-emerald-500', tint: 'border-emerald-200/80 bg-emerald-50/40' },
                ].map((d) => (
                  <div key={d.label} className={`px-3 py-2 rounded-lg border ${d.tint}`}>
                    <div className="flex items-center gap-1.5 text-[0.62rem] font-extrabold uppercase tracking-wider text-[#3B4B68]">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${d.dot}`} />
                      <span className="truncate">{d.label}</span>
                    </div>
                    <div className="font-mono-tabular text-xs font-extrabold text-[#0B162C] mt-1">
                      {d.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Breakdown & Send PL to Marketing Timeline */}
          <section className="glass-card rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-600">
              <Calendar className="w-4 h-4" />
              Tahap 2 &amp; 3: ENG Breakdown &amp; Send PL to Marketing
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              {[
                ['Start Plan', formatDateShort(project.bdStartPlan)],
                ['Start Act', formatDateShort(project.bdStartAct)],
                ['Finish Plan', formatDateShort(project.bdFinishPlan)],
                ['Finish Act', formatDateShort(project.bdFinishAct)],
              ].map(([l, v]) => (
                <div key={l} className="p-2.5 rounded-lg bg-[#F8FAFD] border border-[#E6EDF7]">
                  <div className="text-[0.64rem] font-bold uppercase text-[#64748B]">{l}</div>
                  <div className="font-mono-tabular font-bold text-[#0B162C] mt-0.5">{v}</div>
                </div>
              ))}
            </div>
            {(project.engComment || project.beeComment) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {project.engComment && (
                  <div className="p-2.5 rounded-lg bg-indigo-50/50 border border-indigo-200">
                    <div className="text-[0.64rem] font-extrabold uppercase text-indigo-700">ENG Comment</div>
                    <div className="mt-1 text-[#0B162C] whitespace-pre-wrap">{project.engComment}</div>
                  </div>
                )}
                {project.beeComment && (
                  <div className="p-2.5 rounded-lg bg-indigo-50/50 border border-indigo-200">
                    <div className="text-[0.64rem] font-extrabold uppercase text-indigo-700">BEE Comment</div>
                    <div className="mt-1 text-[#0B162C] whitespace-pre-wrap">{project.beeComment}</div>
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
              <div className="p-3 rounded-lg bg-[#F8FAFD] border border-[#D8E2F0]">
                <div className="text-[0.64rem] font-extrabold uppercase text-indigo-700">
                  Close Breakdown
                </div>
                <div className="font-bold text-[#0B162C] mt-0.5">
                  {project.breakdownClosedAtMs
                    ? formatDateTimeId(project.breakdownClosedAtMs)
                    : 'Belum Close'}
                </div>
                {project.breakdownClosedBy && (
                  <div className="text-[0.66rem] text-[#64748B]">Oleh: {project.breakdownClosedBy}</div>
                )}
              </div>
              <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200">
                <div className="text-[0.64rem] font-extrabold uppercase text-emerald-700 flex items-center gap-1">
                  <Send className="w-3 h-3" /> Send PL to Marketing
                </div>
                <div className="font-bold text-[#0B162C] mt-0.5">
                  {project.sentToMktAtMs ? formatDateTimeId(project.sentToMktAtMs) : 'Belum Dikirim'}
                </div>
                {project.mktClosedBy && (
                  <div className="text-[0.66rem] text-[#64748B]">Oleh: {project.mktClosedBy}</div>
                )}
                {project.mktComment && (
                  <div className="mt-1 text-[0.7rem] text-[#0B162C]">{project.mktComment}</div>
                )}
              </div>
            </div>
          </section>

          {/* ENG Production 6 Sections */}
          <section className="glass-card rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange-600">
                <Layers className="w-4 h-4" />
                Tahap 4: Progress 6 Section ENG Production
              </div>
              <span className="text-xs font-bold font-mono-tabular text-[#3B4B68]">
                {project.requestType === 'RFP' ? `${closedCount}/6 CLOSE` : 'Lewati (RFQ)'}
              </span>
            </div>

            {project.requestType !== 'RFP' ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Item berstatus <strong>RFQ</strong> tidak masuk antrian ENG Production dan selesai (<strong>CLOSE TOTAL</strong>) setelah <strong>Send PL to Marketing</strong>.
              </div>
            ) : (
              <div className="space-y-2.5">
                {project.status !== 'sent_to_mkt' && project.status !== 'close' && (
                  <div className="p-2.5 rounded-lg bg-cyan-50/70 border border-cyan-200 text-[0.72rem] text-cyan-900">
                    Menunggu tahap <strong>ENG Breakdown</strong> &amp; <strong>Send PL to Marketing</strong> selesai sebelum masuk antrian kerja ENG Production.
                  </div>
                )}
                {ENG_PROD_SECTIONS.map((sec) => {
                  const entry = project.engProdSections[sec];
                  const isClosed = entry.status === 'close';
                  const planIso = parseDateFlexible(entry.startPlanDate) || '';
                  const due = evaluateDueStatus(planIso, isClosed || project.status !== 'sent_to_mkt');
                  return (
                    <div
                      key={sec}
                      className={`p-3 rounded-xl border ${
                        isClosed
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : due.status === 'overdue'
                            ? 'bg-rose-50/60 border-rose-300'
                            : 'bg-orange-50/30 border-orange-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold text-xs text-[#0B162C]">
                          {isClosed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Clock className="w-4 h-4 text-orange-500" />
                          )}
                          <span>{sec}</span>
                          {planIso && (
                            <span className={`font-mono-tabular text-[0.65rem] ${due.dateTextClass}`}>
                              · Start Plan: {formatDateShort(planIso)}
                            </span>
                          )}
                          {due.badgeText && (
                            <span className={`px-1.5 py-0.5 rounded border text-[0.58rem] font-extrabold ${due.badgeClass}`}>
                              {due.badgeText}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[0.64rem] font-extrabold ${
                            isClosed
                              ? 'bg-emerald-100 text-emerald-800'
                              : project.status === 'sent_to_mkt'
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isClosed ? 'CLOSE' : project.status === 'sent_to_mkt' ? 'OPEN' : 'MENUNGGU'}
                        </span>
                      </div>
                      {isClosed && (
                        <div className="mt-1.5 text-[0.68rem] text-[#3B4B68] flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>Oleh: <strong>{entry.closedBy || sec}</strong></span>
                          <span>Waktu: <strong>{formatDateTimeId(entry.closedAtMs)}</strong></span>
                        </div>
                      )}
                      {entry.remarks && (
                        <p className="mt-2 text-xs text-[#0B162C] bg-white/80 rounded-lg border border-[#E6EDF7] p-2 whitespace-pre-wrap">
                          {entry.remarks}
                        </p>
                      )}
                      {entry.photoIds.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {entry.photoIds.map((pid) => {
                            const photo = photoMap[pid];
                            return photo ? (
                              <img
                                key={pid}
                                src={photo.dataUrl}
                                alt={photo.caption || sec}
                                onClick={() =>
                                  onOpenLightbox({
                                    src: photo.dataUrl,
                                    caption: `${sec} — ${project.newAssy}`,
                                  })
                                }
                                className="w-20 h-14 object-cover rounded-lg border border-[#D8E2F0] cursor-zoom-in hover:opacity-90"
                              />
                            ) : (
                              <div
                                key={pid}
                                className="w-20 h-14 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA] flex items-center justify-center text-[#64748B]"
                              >
                                <ImageIcon className="w-4 h-4" />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
