import { jsPDF } from 'jspdf';
import {
  ENG_SECTION_IDS,
  PicEngUser,
  SectionTaskState,
  ThreadMessage,
  Ticket,
} from '../types/ngflow';
import {
  ENG_SECTION_META,
  formatDateTime,
  formatPhaseDateTime,
  formatPicUserSectionsLabel,
  getTicketSectionState,
  groupMessagesIntoRounds,
  normalizeMpNameKey,
  PRIORITY_META,
  PROD_DEPT_META,
} from './ngflow';

function sanitizePdfText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/[^\x09\x0A\x20-\x7E\xA0-\xFF]/g, ' ');
}

function formatStampDate(epochMs: number | null | undefined): string {
  if (!epochMs || !Number.isFinite(epochMs)) return '-';
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return '-';
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day}.${m}.${y} ${hh}:${mm}`;
}

export function resolvePicUserMatch(
  state: Pick<SectionTaskState, 'picName' | 'picUserId'>,
  picUsers: PicEngUser[]
): PicEngUser | null {
  if (state.picUserId) {
    const byId = picUsers.find((u) => u.id === state.picUserId);
    if (byId) return byId;
  }
  const key = normalizeMpNameKey(state.picName);
  if (!key) return null;
  return picUsers.find((u) => (u.nameKey || normalizeMpNameKey(u.name)) === key) || null;
}

export interface EnderStampColumn {
  id: string;
  roleTitle: string;
  sectionLabel: string;
  personName: string;
  userCodeLabel: string;
  loginCodeLabel: string;
  isOk: boolean;
  statusText: 'OK' | 'PENDING' | 'OPEN';
  stampDateText: string;
}

export function buildEnderStampColumns(params: {
  ticket: Ticket;
  picUsers: PicEngUser[];
  workspaceEngCode?: string;
}): EnderStampColumn[] {
  const { ticket, picUsers, workspaceEngCode } = params;
  const cols: EnderStampColumn[] = [];

  const adminName =
    ticket.engPic || ticket.affectedSectionsBy || ticket.revisionRequestedBy || 'Belum Ditugaskan';
  const adminValidated = ticket.status === 'solved' && Boolean(ticket.engPic);
  const adminFilteredOnly = !adminValidated && ticket.affectedSections.length > 0 && Boolean(ticket.affectedSectionsBy);

  cols.push({
    id: 'admin-eng',
    roleTitle: 'ADMIN ENG',
    sectionLabel: 'Validator & Penetapan Section',
    personName: adminName,
    userCodeLabel: workspaceEngCode ? `Kode: ${workspaceEngCode}` : 'Kode: ADMIN ENG',
    loginCodeLabel: workspaceEngCode || 'ADMIN',
    isOk: adminValidated,
    statusText: adminValidated ? 'OK' : adminFilteredOnly ? 'PENDING' : 'OPEN',
    stampDateText: adminValidated
      ? formatStampDate(ticket.validatedAtMs)
      : adminFilteredOnly
        ? formatStampDate(ticket.affectedSectionsUpdatedAtMs)
        : '-',
  });

  const sections = ticket.affectedSections || [];
  sections.forEach((secId) => {
    const state = getTicketSectionState(ticket, secId);
    const matchedUser = resolvePicUserMatch(state, picUsers);
    const displayName = state.picName || matchedUser?.name || 'Belum Diambil PIC';
    const codeText = matchedUser?.userCode
      ? `Kode: ${matchedUser.userCode} (00${matchedUser.userCode})`
      : 'Kode: -';
    const isOk = state.status === 'close';
    const statusText: 'OK' | 'PENDING' | 'OPEN' =
      state.status === 'close' ? 'OK' : state.status === 'pending' ? 'PENDING' : 'OPEN';

    cols.push({
      id: `sec-${secId}`,
      roleTitle: 'PIC ENG',
      sectionLabel: ENG_SECTION_META[secId].label,
      personName: displayName,
      userCodeLabel: codeText,
      loginCodeLabel: matchedUser?.userCode ? `00${matchedUser.userCode}` : '-',
      isOk,
      statusText,
      stampDateText:
        state.status === 'close'
          ? formatStampDate(state.closedAtMs || state.updatedAtMs)
          : state.picName
            ? formatStampDate(state.updatedAtMs)
            : '-',
    });
  });

  return cols;
}

interface NormalizedPdfImage {
  dataUrl: string;
  width: number;
  height: number;
}

async function normalizeImageForPdf(src: string | null | undefined): Promise<NormalizedPdfImage | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 640;
        const h = img.naturalHeight || img.height || 480;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve({ dataUrl: jpegUrl, width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// -----------------------------------------------------------------------------
// 1. RESUME TABEL PDF: NAMA USER PIC ENG & KODE LOGIN
// -----------------------------------------------------------------------------

export interface PicUserPdfRow {
  user: PicEngUser;
  closedTasks: number;
  totalTasks: number;
}

export async function downloadPicUsersSummaryPdf(params: {
  workspaceName: string;
  rows: PicUserPdfRow[];
  filterLabel: string;
  printedAtMs?: number;
}): Promise<void> {
  const { workspaceName, rows, filterLabel, printedAtMs = Date.now() } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 186mm
  const bottomLimit = pageHeight - 16;

  const activeCount = rows.filter((r) => r.user.active).length;
  const inactiveCount = rows.length - activeCount;

  const drawTopHeader = (isContinuation: boolean) => {
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.rect(marginX, 12, contentWidth, isContinuation ? 12 : 24);

    // Dark ink bar top accent
    doc.setFillColor(11, 22, 44);
    doc.rect(marginX, 12, contentWidth, 2, 'F');

    doc.setTextColor(11, 22, 44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isContinuation ? 10 : 12.5);
    doc.text('RESUME DAFTAR USER PIC ENG & KODE LOGIN', marginX + 3, 19);

    if (!isContinuation) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        sanitizePdfText(`Workspace: ${workspaceName}  |  Filter: ${filterLabel}`),
        marginX + 3,
        24.5
      );
      doc.text(
        sanitizePdfText(
          `Dicetak: ${formatDateTime(printedAtMs)}  |  Aktif: ${activeCount}  |  Nonaktif: ${inactiveCount}  |  Total: ${rows.length} User`
        ),
        marginX + 3,
        29.8
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(29, 107, 255);
      doc.text('ENDOC SYSTEM', pageWidth - marginX - 3, 19, { align: 'right' });
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(sanitizePdfText(`${workspaceName} (Lanjutan)`), pageWidth - marginX - 3, 19, {
        align: 'right',
      });
    }
  };

  // Column definitions summing to 186mm
  const colWidths = [10, 52, 34, 30, 22, 20, 18]; // = 186
  const colHeaders = [
    'NO',
    'NAMA USER PIC ENG',
    'SECTION UTAMA',
    'KODE LOGIN',
    'VALIDASI',
    'TUGAS',
    'STATUS',
  ];

  const drawTableHeader = (y: number): number => {
    doc.setFillColor(11, 22, 44);
    doc.setDrawColor(11, 22, 44);
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, contentWidth, 8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);

    let x = marginX;
    colHeaders.forEach((title, idx) => {
      const align = idx === 0 || idx >= 3 ? 'center' : 'left';
      const textX = align === 'center' ? x + colWidths[idx] / 2 : x + 2.5;
      doc.text(title, textX, y + 5.2, { align });
      x += colWidths[idx];
    });
    return y + 8;
  };

  drawTopHeader(false);
  let cursorY = 40;
  cursorY = drawTableHeader(cursorY);

  rows.forEach((item, index) => {
    const { user, closedTasks, totalTasks } = item;
    const sectionText = formatPicUserSectionsLabel(user);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    const nameLines = doc.splitTextToSize(sanitizePdfText(user.name), colWidths[1] - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const sectionLines = doc.splitTextToSize(sanitizePdfText(sectionText), colWidths[2] - 4);
    const rowHeight = Math.max(8.5, Math.max(nameLines.length, sectionLines.length) * 4.2 + 4);

    if (cursorY + rowHeight > bottomLimit) {
      doc.addPage();
      drawTopHeader(true);
      cursorY = 28;
      cursorY = drawTableHeader(cursorY);
    }

    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 253);
      doc.rect(marginX, cursorY, contentWidth, rowHeight, 'F');
    }

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.rect(marginX, cursorY, contentWidth, rowHeight);

    let colX = marginX;
    for (let i = 0; i < colWidths.length - 1; i++) {
      colX += colWidths[i];
      doc.line(colX, cursorY, colX, cursorY + rowHeight);
    }

    let x = marginX;
    // 0: No
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(String(index + 1), x + colWidths[0] / 2, cursorY + 5.2, { align: 'center' });
    x += colWidths[0];

    // 1: Name
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(11, 22, 44);
    doc.text(nameLines, x + 2.5, cursorY + 5);
    x += colWidths[1];

    // 2: Section
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(sectionLines, x + 2.5, cursorY + 5);
    x += colWidths[2];

    // 3: Kode Login (00XXXX)
    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(29, 107, 255);
    doc.text(`00${user.userCode}`, x + colWidths[3] / 2, cursorY + 5.3, { align: 'center' });
    x += colWidths[3];

    // 4: Kode Validasi (XXXX)
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(11, 22, 44);
    doc.text(user.userCode || '-', x + colWidths[4] / 2, cursorY + 5.2, { align: 'center' });
    x += colWidths[4];

    // 5: Tugas
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(11, 22, 44);
    doc.text(`${closedTasks} / ${totalTasks}`, x + colWidths[5] / 2, cursorY + 5.2, {
      align: 'center',
    });
    x += colWidths[5];

    // 6: Status
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    if (user.active) {
      doc.setTextColor(5, 150, 105);
      doc.text('AKTIF', x + colWidths[6] / 2, cursorY + 5.2, { align: 'center' });
    } else {
      doc.setTextColor(100, 116, 139);
      doc.text('NONAKTIF', x + colWidths[6] / 2, cursorY + 5.2, { align: 'center' });
    }

    cursorY += rowHeight;
  });

  // Footer page numbering
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(`ENDOC - Resume User PIC ENG (${workspaceName})  |  Kode bersifat permanen`),
      marginX,
      pageHeight - 8
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  const safeWs = workspaceName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'ENDOC';
  const dateStamp = new Date(printedAtMs).toISOString().slice(0, 10);
  doc.save(`Resume-User-PIC-${safeWs}-${dateStamp}.pdf`);
}

// -----------------------------------------------------------------------------
// 2. ENGINEERING NG DOCUMENT REPORT (ENDER) PDF — ADMIN ENG ONLY
// -----------------------------------------------------------------------------

export async function downloadEnderReportPdf(params: {
  workspaceName: string;
  workspaceEngCode?: string;
  ticket: Ticket;
  messages: ThreadMessage[];
  picUsers: PicEngUser[];
  photoCache: Record<string, string>;
  printedAtMs?: number;
}): Promise<void> {
  const {
    workspaceName,
    workspaceEngCode,
    ticket,
    messages,
    picUsers,
    photoCache,
    printedAtMs = Date.now(),
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 11;
  const contentWidth = pageWidth - marginX * 2; // 188mm
  const bottomLimit = pageHeight - 16;

  const docNo = `ENDER-${ticket.prodDept}-${ticket.assyNo.replace(/[^a-zA-Z0-9_-]/g, '')}-${ticket.id.slice(-6).toUpperCase()}`;
  const rounds = groupMessagesIntoRounds(ticket, messages);
  const statusLabel =
    ticket.status === 'solved'
      ? 'SOLVED'
      : ticket.status === 'need_info'
        ? 'PERLU INFO'
        : 'MENUNGGU VALIDASI';

  // Pre-normalize all referenced images concurrently
  const photoIdsToNormalize = new Set<string>();
  if (ticket.prodPhotoId) photoIdsToNormalize.add(ticket.prodPhotoId);
  if (ticket.engPhotoId) photoIdsToNormalize.add(ticket.engPhotoId);
  rounds.forEach((r) => {
    [...r.prodMessages, ...r.engMessages].forEach((m) => {
      if (m.hasPhoto && m.photoId) photoIdsToNormalize.add(m.photoId);
    });
  });
  (ticket.affectedSections || []).forEach((secId) => {
    const st = getTicketSectionState(ticket, secId);
    if (st.hasEvidence && st.evidencePhotoId) photoIdsToNormalize.add(st.evidencePhotoId);
  });

  const normalizedImageMap = new Map<string, NormalizedPdfImage>();
  await Promise.all(
    Array.from(photoIdsToNormalize).map(async (pid) => {
      const raw = photoCache[pid];
      if (!raw) return;
      const norm = await normalizeImageForPdf(raw);
      if (norm) normalizedImageMap.set(pid, norm);
    })
  );

  const drawContinuationHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, 10, contentWidth, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(255, 255, 255);
    doc.text('ENGINEERING NG DOCUMENT REPORT (ENDER) - LANJUTAN', marginX + 3, 15.8);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.6);
    const rightTxt = sanitizePdfText(`${docNo}  |  ASSY: ${ticket.assyNo}`);
    const rightClip = doc.splitTextToSize(rightTxt, 88)[0] || rightTxt;
    doc.text(rightClip, pageWidth - marginX - 3, 15.8, { align: 'right' });
    return 22;
  };

  let y = 10;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = drawContinuationHeader();
    }
  };

  // --- PAGE 1 JAPANESE QUALITY DOCUMENT HEADER BLOCK ---
  const titleBoxW = 124;
  const metaBoxX = marginX + titleBoxW;
  const metaBoxW = contentWidth - titleBoxW; // 64mm
  const metaLabelW = 20;
  const metaValW = metaBoxW - metaLabelW;

  const metaRows: Array<{ k: string; v: string; color?: [number, number, number] }> = [
    { k: 'DOC NO.', v: docNo },
    { k: 'DEPT / ASSY', v: `${ticket.prodDept} / ${ticket.assyNo}` },
    {
      k: 'STATUS',
      v: statusLabel,
      color:
        ticket.status === 'solved'
          ? [5, 150, 105]
          : ticket.status === 'need_info'
            ? [217, 119, 6]
            : [234, 88, 12],
    },
    { k: 'TGL CETAK', v: formatDateTime(printedAtMs) },
  ];

  // Pre-measure left subtitle so multi-line workspace names never clip at header bottom
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const subtitleLines = doc.splitTextToSize(
    sanitizePdfText(
      `Laporan Analisis Ketidaksesuaian Produksi, Validasi Engineering & Verifikasi Lintas Section  |  ${workspaceName}`
    ),
    titleBoxW - 7
  );
  const leftTitleNeededH = Math.max(25, 19 + subtitleLines.length * 3.8 + 2.2);

  // Calculate dynamic heights for each right metadata row so DOC NO never truncates
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  const metaRowMetrics = metaRows.map((row) => {
    const lines = doc.splitTextToSize(sanitizePdfText(row.v), metaValW - 3);
    const h = Math.max(6.2, lines.length * 3.4 + 2.8);
    return { ...row, lines, h };
  });
  const headerTotalH = Math.max(
    leftTitleNeededH,
    metaRowMetrics.reduce((acc, r) => acc + r.h, 0)
  );

  // Fill top bar & metadata label shading BEFORE stroking borders
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, y, titleBoxW, 2.2, 'F');

  let shadeY = y;
  metaRowMetrics.forEach((r) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(metaBoxX, shadeY, metaLabelW, r.h, 'F');
    shadeY += r.h;
  });

  // Left Title Box Text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(29, 107, 255);
  doc.text('QUALITY ASSURANCE & ENGINEERING CONTROLLED DOCUMENT', marginX + 3.5, y + 7.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.2);
  doc.setTextColor(11, 22, 44);
  doc.text('ENGINEERING NG DOCUMENT REPORT (ENDER)', marginX + 3.5, y + 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitleLines, marginX + 3.5, y + 18.8);

  // Right Metadata Text & Row Dividers
  let metaY = y;
  metaRowMetrics.forEach((r, idx) => {
    if (idx > 0) {
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.25);
      doc.line(metaBoxX, metaY, metaBoxX + metaBoxW, metaY);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    doc.text(r.k, metaBoxX + 1.8, metaY + 4.1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    if (r.color) doc.setTextColor(r.color[0], r.color[1], r.color[2]);
    else doc.setTextColor(11, 22, 44);
    doc.text(r.lines, metaBoxX + metaLabelW + 1.8, metaY + 4.1);
    metaY += r.h;
  });

  // Outer Header Borders & Vertical Splitters
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.55);
  doc.rect(marginX, y, contentWidth, headerTotalH);
  doc.setLineWidth(0.35);
  doc.line(metaBoxX, y, metaBoxX, y + headerTotalH);
  doc.setLineWidth(0.25);
  doc.line(metaBoxX + metaLabelW, y, metaBoxX + metaLabelW, y + headerTotalH);

  y += headerTotalH + 3.5;

  // --- PART & TIMELINE METADATA TABLE (MATCHING PREVIEW LABELS & PROPORTIONS) ---
  const infoGridRows: Array<{
    k1: string;
    v1: string;
    k2: string;
    v2: string;
    v1Color?: [number, number, number];
  }> = [
    {
      k1: 'DEPT. PELAPOR',
      v1: sanitizePdfText(`${PROD_DEPT_META[ticket.prodDept]?.fullName || ticket.prodDept}`),
      k2: 'ASSY / CCT / WP',
      v2: sanitizePdfText(
        `${ticket.assyNo} / ${ticket.cctNo}${ticket.wpNo ? ` / WP ${ticket.wpNo}` : ''}`
      ),
    },
    {
      k1: 'PELAPOR (PROD)',
      v1: sanitizePdfText(ticket.prodPic || '-'),
      k2: 'TGL. PENGAJUAN',
      v2: sanitizePdfText(formatDateTime(ticket.reportedAtMs)),
    },
    {
      k1: 'ADMIN ENG',
      v1: sanitizePdfText(
        ticket.engPic || ticket.revisionRequestedBy || ticket.affectedSectionsBy || '-'
      ),
      k2: 'TGL. VALIDASI',
      v2: sanitizePdfText(
        ticket.validatedAtMs
          ? formatDateTime(ticket.validatedAtMs)
          : ticket.revisionRequestedAtMs
            ? `${formatDateTime(ticket.revisionRequestedAtMs)} (Permintaan Klarifikasi)`
            : 'Belum Divalidasi'
      ),
    },
    {
      k1: 'TINGKAT PRIORITAS',
      v1: PRIORITY_META[ticket.priority].fullLabel,
      k2: 'KATEGORI MASALAH',
      v2: sanitizePdfText(ticket.tags.join(', ') || '-'),
      v1Color:
        ticket.priority === 'critical'
          ? [220, 38, 38]
          : ticket.priority === 'high'
            ? [217, 119, 6]
            : [11, 22, 44],
    },
  ];

  const halfW = contentWidth / 2; // 94mm
  const labelW = 31; // ensures TINGKAT PRIORITAS & KATEGORI MASALAH never crowd divider

  const computedInfoRows = infoGridRows.map((row) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    const l1 = doc.splitTextToSize(row.v1, halfW - labelW - 3.5);
    const l2 = doc.splitTextToSize(row.v2, halfW - labelW - 3.5);
    const rowH = Math.max(6.8, Math.max(l1.length, l2.length) * 3.6 + 3);
    return { ...row, l1, l2, rowH };
  });
  const infoGridTotalH = computedInfoRows.reduce((acc, r) => acc + r.rowH, 0);
  ensureSpace(infoGridTotalH + 2);
  const infoGridStartY = y;

  computedInfoRows.forEach((row) => {
    // 1) Fill label cells first
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, y, labelW, row.rowH, 'F');
    doc.rect(marginX + halfW, y, labelW, row.rowH, 'F');

    // 2) Draw text
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(row.k1, marginX + 1.8, y + 4.3);
    doc.text(row.k2, marginX + halfW + 1.8, y + 4.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    if (row.v1Color) doc.setTextColor(row.v1Color[0], row.v1Color[1], row.v1Color[2]);
    else doc.setTextColor(11, 22, 44);
    doc.text(row.l1, marginX + labelW + 2, y + 4.3);

    doc.setTextColor(11, 22, 44);
    doc.text(row.l2, marginX + halfW + labelW + 2, y + 4.3);

    // 3) Stroke borders ON TOP so all lines remain crisp
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, contentWidth, row.rowH);
    doc.line(marginX + labelW, y, marginX + labelW, y + row.rowH);
    doc.line(marginX + halfW, y, marginX + halfW, y + row.rowH);
    doc.line(marginX + halfW + labelW, y, marginX + halfW + labelW, y + row.rowH);

    y += row.rowH;
  });

  // Outer crisp dark border around entire metadata grid (matching preview border-[#0F172A])
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.rect(marginX, infoGridStartY, contentWidth, infoGridTotalH);

  y += 4.5;

  // Helper to draw a boxed Section Banner without title/rightNote collision
  const drawSectionBanner = (numeral: string, title: string, rightNote?: string) => {
    const fullTitle = sanitizePdfText(`${numeral}. ${title}`);
    const safeRight = rightNote ? sanitizePdfText(rightNote) : '';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    const titleW = doc.getTextWidth(fullTitle);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    const rightW = safeRight ? doc.getTextWidth(safeRight) : 0;

    const fitsOneLine = !safeRight || titleW + rightW + 10 <= contentWidth;
    const titleLines = fitsOneLine
      ? [fullTitle]
      : doc.splitTextToSize(fullTitle, contentWidth - 5);
    const bannerH = fitsOneLine
      ? 7.4
      : titleLines.length * 3.8 + (safeRight ? 4.4 : 0) + 3;

    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.rect(marginX, y, contentWidth, bannerH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(11, 22, 44);
    doc.text(titleLines, marginX + 2.5, y + 4.9);

    if (safeRight) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(71, 85, 105);
      if (fitsOneLine) {
        doc.text(safeRight, pageWidth - marginX - 2.5, y + 4.9, { align: 'right' });
      } else {
        doc.text(safeRight, marginX + 2.5, y + 4.9 + titleLines.length * 3.8);
      }
    }
    y += bannerH + 2.8;
  };

  // Helper to render one photo with frame and caption
  const renderPhotoCentered = (
    photoId: string,
    caption: string,
    x: number,
    startY: number,
    maxW: number,
    maxH: number
  ): number => {
    const imgObj = normalizedImageMap.get(photoId);
    if (!imgObj) return startY;
    const ratio = imgObj.width / Math.max(1, imgObj.height);
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.rect(x, startY, drawW + 2, drawH + 2);
    doc.addImage(imgObj.dataUrl, 'JPEG', x + 1, startY + 1, drawW, drawH);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    const capClip = doc.splitTextToSize(sanitizePdfText(caption), maxW + 2)[0] || '';
    doc.text(capClip, x, startY + drawH + 5.2);
    return startY + drawH + 7.5;
  };

  // --- BAB I: 2-COLUMN SIDE-BY-SIDE (CUSTOMER LEFT vs ADMIN ENG VALIDATION RIGHT) ---
  const affectedList = ticket.affectedSections || [];
  ensureSpace(32);
  drawSectionBanner(
    'I',
    'KRONOLOGI KELUHAN PRODUKSI VS VALIDASI TEKNIS ENGINEERING',
    `${rounds.length} Putaran Verifikasi`
  );

  const colW = contentWidth / 2; // 94mm each
  const leftX = marginX;
  const rightX = marginX + colW;
  const innerPad = 3;
  const colTextW = colW - innerPad * 2; // 88mm

  const drawTwoColHeaders = (topY: number): number => {
    doc.setLineWidth(0.35);
    doc.setDrawColor(15, 23, 42);

    // Left Customer Header
    doc.setFillColor(255, 247, 237);
    doc.rect(leftX, topY, colW, 7.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(194, 65, 12);
    doc.text(
      sanitizePdfText(`A. URAIAN KETIDAKSESUAIAN & LAMPIRAN (DEPT ${ticket.prodDept})`),
      leftX + 2.2,
      topY + 4.7
    );

    // Right Engineering Header
    doc.setFillColor(239, 246, 255);
    doc.rect(rightX, topY, colW, 7.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(29, 78, 216);
    doc.text(
      'B. HASIL ANALISIS, VALIDASI & TINDAKAN KOREKTIF (ADMIN ENG)',
      rightX + 2.2,
      topY + 4.7
    );

    return topY + 7.2;
  };

  const secStartPage = doc.getNumberOfPages();
  const pageColBounds = new Map<number, { bodyTopY: number; maxBottomY: number }>();

  const initBodyTop = drawTwoColHeaders(y);
  pageColBounds.set(secStartPage, { bodyTopY: initBodyTop, maxBottomY: initBodyTop });

  // PASS 1: LEFT COLUMN (CUSTOMER COMPLAINTS)
  let leftPage = secStartPage;
  let leftY = initBodyTop + 3;

  const ensureLeftSpace = (neededMm: number) => {
    if (leftY + neededMm > bottomLimit) {
      const prevBound = pageColBounds.get(leftPage)!;
      prevBound.maxBottomY = Math.max(prevBound.maxBottomY, bottomLimit);

      doc.addPage();
      const contTop = drawContinuationHeader();
      const nextBodyTop = drawTwoColHeaders(contTop);
      leftPage = doc.getNumberOfPages();
      pageColBounds.set(leftPage, { bodyTopY: nextBodyTop, maxBottomY: nextBodyTop });
      leftY = nextBodyTop + 3;
    }
  };

  for (const round of rounds) {
    if (rounds.length > 1) {
      ensureLeftSpace(8);
      doc.setFillColor(248, 250, 253);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.rect(leftX + innerPad, leftY, colTextW, 5.6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(11, 22, 44);
      doc.text(`PUTARAN #${round.roundNumber}`, leftX + innerPad + 2, leftY + 3.9);
      doc.setTextColor(round.isSolved ? 5 : 234, round.isSolved ? 150 : 88, round.isSolved ? 105 : 12);
      doc.text(
        round.isSolved ? 'SOLVED' : 'DALAM PROSES',
        leftX + colW - innerPad - 2,
        leftY + 3.9,
        { align: 'right' }
      );
      leftY += 7.6;
    }

    if (round.prodMessages.length === 0) {
      ensureLeftSpace(8);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Tidak ada catatan keluhan tercatat.', leftX + innerPad, leftY + 3.5);
      leftY += 7;
    } else {
      for (let mIdx = 0; mIdx < round.prodMessages.length; mIdx++) {
        const msg = round.prodMessages[mIdx];
        const tag = msg.isRevision
          ? 'Revisi Keluhan'
          : mIdx === 0 && round.roundNumber === 1
            ? 'Keluhan Awal'
            : 'Klarifikasi Lanjutan';

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        const bodyLines = doc.splitTextToSize(sanitizePdfText(msg.body || '-'), colTextW);
        const hasPhoto = Boolean(msg.hasPhoto && msg.photoId && normalizedImageMap.has(msg.photoId));

        ensureLeftSpace(11);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        const dateStr = sanitizePdfText(formatDateTime(msg.sentAtMs));
        const dateWidth = doc.getTextWidth(dateStr);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(194, 65, 12);
        const headerClip =
          doc.splitTextToSize(
            sanitizePdfText(`[${tag}] · ${msg.senderName}`),
            Math.max(24, colTextW - dateWidth - 3.5)
          )[0] || '';
        doc.text(headerClip, leftX + innerPad, leftY + 3.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(dateStr, leftX + colW - innerPad, leftY + 3.2, {
          align: 'right',
        });
        leftY += 6.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(15, 23, 42);
        for (const line of bodyLines) {
          ensureLeftSpace(4.2);
          doc.text(line, leftX + innerPad, leftY + 2.8);
          leftY += 3.6;
        }
        leftY += 1.6;

        if (hasPhoto && msg.photoId) {
          const imgObj = normalizedImageMap.get(msg.photoId)!;
          const ratio = imgObj.width / Math.max(1, imgObj.height);
          let dw = Math.min(colTextW - 4, 72);
          let dh = dw / ratio;
          if (dh > 42) {
            dh = 42;
            dw = dh * ratio;
          }
          ensureLeftSpace(dh + 9);
          leftY = renderPhotoCentered(
            msg.photoId,
            `Lampiran Produksi #${round.roundNumber} (${formatDateTime(msg.sentAtMs)})`,
            leftX + innerPad,
            leftY,
            dw,
            dh
          );
        }

        if (mIdx < round.prodMessages.length - 1) {
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.2);
          doc.line(leftX + innerPad, leftY, leftX + colW - innerPad, leftY);
          leftY += 2.8;
        }
      }
    }
    leftY += 2.5;
  }
  const leftBound = pageColBounds.get(leftPage)!;
  leftBound.maxBottomY = Math.max(leftBound.maxBottomY, leftY + 2);

  // PASS 2: RIGHT COLUMN (ENGINEERING VALIDATION MESSAGES ONLY)
  let rightPage = secStartPage;
  doc.setPage(rightPage);
  let rightY = pageColBounds.get(rightPage)!.bodyTopY + 3;

  const ensureRightSpace = (neededMm: number) => {
    if (rightY + neededMm > bottomLimit) {
      const curBound = pageColBounds.get(rightPage)!;
      curBound.maxBottomY = Math.max(curBound.maxBottomY, bottomLimit);

      const nextP = rightPage + 1;
      if (nextP <= doc.getNumberOfPages()) {
        doc.setPage(nextP);
        rightPage = nextP;
        const nextBound = pageColBounds.get(rightPage)!;
        rightY = nextBound.bodyTopY + 3;
      } else {
        doc.addPage();
        const contTop = drawContinuationHeader();
        const nextBodyTop = drawTwoColHeaders(contTop);
        rightPage = doc.getNumberOfPages();
        pageColBounds.set(rightPage, { bodyTopY: nextBodyTop, maxBottomY: nextBodyTop });
        rightY = nextBodyTop + 3;
      }
    }
  };

  for (const round of rounds) {
    if (rounds.length > 1) {
      ensureRightSpace(8);
      doc.setFillColor(248, 250, 253);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.rect(rightX + innerPad, rightY, colTextW, 5.6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(11, 22, 44);
      doc.text(`PUTARAN #${round.roundNumber}`, rightX + innerPad + 2, rightY + 3.9);
      doc.setTextColor(round.isSolved ? 5 : 234, round.isSolved ? 150 : 88, round.isSolved ? 105 : 12);
      doc.text(
        round.isSolved ? 'SOLVED' : 'DALAM PROSES',
        rightX + colW - innerPad - 2,
        rightY + 3.9,
        { align: 'right' }
      );
      rightY += 7.6;
    }

    if (round.engMessages.length === 0) {
      ensureRightSpace(8);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Belum ada tanggapan validasi dari Admin ENG pada putaran ini.',
        rightX + innerPad,
        rightY + 3.5
      );
      rightY += 7;
    } else {
      for (let eIdx = 0; eIdx < round.engMessages.length; eIdx++) {
        const msg = round.engMessages[eIdx];
        const kindLabel =
          msg.kind === 'solution'
            ? msg.isRevision
              ? 'Solusi Final (Revisi)'
              : 'Solusi Validasi'
            : msg.isRevision
              ? 'Permintaan Klarifikasi (Revisi)'
              : 'Permintaan Klarifikasi';

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        const bodyLines = doc.splitTextToSize(sanitizePdfText(msg.body || '-'), colTextW);
        const hasPhoto = Boolean(msg.hasPhoto && msg.photoId && normalizedImageMap.has(msg.photoId));

        ensureRightSpace(11);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        const dateStr = sanitizePdfText(formatDateTime(msg.sentAtMs));
        const dateWidth = doc.getTextWidth(dateStr);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(
          msg.kind === 'solution' ? 5 : 180,
          msg.kind === 'solution' ? 150 : 83,
          msg.kind === 'solution' ? 105 : 9
        );
        const headerClip =
          doc.splitTextToSize(
            sanitizePdfText(`[${kindLabel}] · ${msg.senderName}`),
            Math.max(24, colTextW - dateWidth - 3.5)
          )[0] || '';
        doc.text(headerClip, rightX + innerPad, rightY + 3.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(dateStr, rightX + colW - innerPad, rightY + 3.2, {
          align: 'right',
        });
        rightY += 6.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(15, 23, 42);
        for (const line of bodyLines) {
          ensureRightSpace(4.2);
          doc.text(line, rightX + innerPad, rightY + 2.8);
          rightY += 3.6;
        }
        rightY += 1.6;

        if (hasPhoto && msg.photoId) {
          const imgObj = normalizedImageMap.get(msg.photoId)!;
          const ratio = imgObj.width / Math.max(1, imgObj.height);
          let dw = Math.min(colTextW - 4, 72);
          let dh = dw / ratio;
          if (dh > 42) {
            dh = 42;
            dw = dh * ratio;
          }
          ensureRightSpace(dh + 9);
          rightY = renderPhotoCentered(
            msg.photoId,
            `Lampiran Engineering #${round.roundNumber} (${formatDateTime(msg.sentAtMs)})`,
            rightX + innerPad,
            rightY,
            dw,
            dh
          );
        }

        if (eIdx < round.engMessages.length - 1) {
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.2);
          doc.line(rightX + innerPad, rightY, rightX + colW - innerPad, rightY);
          rightY += 2.8;
        }
      }
    }
    rightY += 2.5;
  }

  const rightBound = pageColBounds.get(rightPage)!;
  rightBound.maxBottomY = Math.max(rightBound.maxBottomY, rightY + 2);

  // PASS 3: DRAW EQUAL-HEIGHT LEFT & RIGHT OUTER BORDERS PER PAGE FOR SECTION I
  const secEndPage = doc.getNumberOfPages();
  let finalSectionBottomY = initBodyTop + 10;

  for (let p = secStartPage; p <= secEndPage; p++) {
    doc.setPage(p);
    const bounds = pageColBounds.get(p);
    if (!bounds) continue;
    const boxBottom =
      p < secEndPage
        ? Math.max(bounds.maxBottomY, bottomLimit)
        : Math.max(bounds.maxBottomY, bounds.bodyTopY + 10);
    const boxH = boxBottom - bounds.bodyTopY;

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.rect(leftX, bounds.bodyTopY, colW, boxH);
    doc.rect(rightX, bounds.bodyTopY, colW, boxH);

    if (p === secEndPage) {
      finalSectionBottomY = boxBottom;
    }
  }

  doc.setPage(secEndPage);
  y = finalSectionBottomY + 5;

  // --- BAB II: PENETAPAN SECTION TERDAMPAK & STATUS PENYELESAIAN TINDAKAN (PIC ENG) ---
  ensureSpace(32);
  drawSectionBanner(
    'II',
    'PENETAPAN SECTION TERDAMPAK & STATUS PENYELESAIAN TINDAKAN (PIC ENG)',
    `${affectedList.length} Section Terdampak`
  );

  const filterMetaNote =
    affectedList.length > 0
      ? `Ditetapkan oleh: ${ticket.affectedSectionsBy || '-'} (${formatPhaseDateTime(ticket.affectedSectionsUpdatedAtMs)})`
      : 'Belum ada section yang ditetapkan Admin ENG';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(71, 85, 105);
  const filterMetaLines = doc.splitTextToSize(sanitizePdfText(filterMetaNote), contentWidth - 1);
  // Draw cleanly BELOW the banner border with positive baseline offset (cap top starts at y, 2.8mm below banner bottom)
  doc.text(filterMetaLines, marginX + 0.5, y + 2.2);
  y += filterMetaLines.length * 3.5 + 2.2;

  if (ticket.adminSectionMonitoringPending) {
    const pendText = sanitizePdfText(
      `Status Pending Admin ENG: ${ticket.adminSectionPendingNote || 'Ditandai Pending oleh Admin ENG'}`
    );
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    const pLines = doc.splitTextToSize(pendText, contentWidth - 6);
    const pBoxH = pLines.length * 3.8 + 4.5;
    ensureSpace(pBoxH + 2.5);
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, contentWidth, pBoxH, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.text(pLines, marginX + 3, y + 4.5);
    y += pBoxH + 2.5;
  }

  if (affectedList.length === 0) {
    ensureSpace(12);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.setLineDashPattern([1.2, 1], 0);
    doc.rect(marginX, y, contentWidth, 10);
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Belum ada section Engineering yang ditetapkan terdampak pada dokumen ini.',
      marginX + 3.5,
      y + 6.2
    );
    y += 14;
  } else {
    // Formal 6-column table matching Preview widths: [6%, 20%, 11%, 19%, 16%, 28%] = 188mm
    const secColWidths = [11, 38, 20, 36, 30, 53]; // = 188mm
    const secColHeaders = [
      'NO',
      'SECTION TERDAMPAK',
      'STATUS',
      'PIC PENANGGUNG JAWAB',
      'WAKTU PENYELESAIAN',
      'TINDAKAN PERBAIKAN & BUKTI',
    ];

    const drawSecTableHeader = () => {
      doc.setFillColor(15, 23, 42);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.35);
      doc.rect(marginX, y, contentWidth, 7.6, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(255, 255, 255);

      let tx = marginX;
      secColHeaders.forEach((h, cIdx) => {
        if (cIdx > 0) {
          doc.setDrawColor(51, 65, 85);
          doc.setLineWidth(0.2);
          doc.line(tx, y, tx, y + 7.6);
        }
        const isCenter = cIdx === 0 || cIdx === 2;
        doc.text(h, isCenter ? tx + secColWidths[cIdx] / 2 : tx + 2, y + 4.9, {
          align: isCenter ? 'center' : 'left',
        });
        tx += secColWidths[cIdx];
      });
      y += 7.6;
    };

    let needSecTableHeader = true;

    for (let idx = 0; idx < affectedList.length; idx++) {
      const secId = affectedList[idx];
      const st = getTicketSectionState(ticket, secId);
      const matchedUser = resolvePicUserMatch(st, picUsers);

      const secLabel = ENG_SECTION_META[secId].label;
      const shortTag = ENG_SECTION_META[secId].shortTag || '';
      const statusTxt =
        st.status === 'close' ? 'CLOSED' : st.status === 'pending' ? 'PENDING' : 'OPEN';
      const picLabel = st.picName || matchedUser?.name || 'Belum Diambil PIC';
      const codeLabel = matchedUser?.userCode
        ? `Kode: ${matchedUser.userCode} (00${matchedUser.userCode})`
        : '';
      const timeHeaderLabel = st.status === 'close' ? 'Closed:' : 'Update:';
      const timeValTxt =
        st.status === 'close'
          ? formatDateTime(st.closedAtMs || st.updatedAtMs)
          : st.picName
            ? formatPhaseDateTime(st.updatedAtMs)
            : '-';
      const noteTxt =
        st.status === 'pending' && st.pendingReason
          ? `Pending: ${st.pendingReason}${st.note ? ` - ${st.note}` : ''}`
          : st.note || (st.status === 'open' ? 'Menunggu tindakan PIC section' : '-');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const secLabelLines = doc.splitTextToSize(sanitizePdfText(secLabel), secColWidths[1] - 4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      const shortTagLines = shortTag
        ? doc.splitTextToSize(sanitizePdfText(shortTag), secColWidths[1] - 4)
        : [];

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      const picLines = doc.splitTextToSize(sanitizePdfText(picLabel), secColWidths[3] - 4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      const timeLines = doc.splitTextToSize(sanitizePdfText(timeValTxt), secColWidths[4] - 4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      const noteLines = doc.splitTextToSize(sanitizePdfText(noteTxt), secColWidths[5] - 4);

      const hasEvPhoto = Boolean(
        st.hasEvidence && st.evidencePhotoId && normalizedImageMap.has(st.evidencePhotoId)
      );
      let evW = 0;
      let evH = 0;
      if (hasEvPhoto && st.evidencePhotoId) {
        const imgObj = normalizedImageMap.get(st.evidencePhotoId)!;
        const ratio = imgObj.width / Math.max(1, imgObj.height);
        evW = Math.min(secColWidths[5] - 6, 44);
        evH = evW / ratio;
        if (evH > 26) {
          evH = 26;
          evW = evH * ratio;
        }
      }

      const col1H = secLabelLines.length * 3.5 + shortTagLines.length * 3 + 5;
      const col3H = picLines.length * 3.4 + (codeLabel ? 3.5 : 0) + 5;
      const col4H = 7.7 + (timeLines.length - 1) * 3.1 + 3.2;
      const col5H = 4.8 + noteLines.length * 3.3 + (hasEvPhoto ? evH + 10.5 : 2.5);
      const rowH = Math.max(10.5, col1H, col3H, col4H, col5H);

      if (y + (needSecTableHeader ? 7.6 : 0) + rowH > bottomLimit) {
        doc.addPage();
        y = drawContinuationHeader();
        needSecTableHeader = true;
      }

      if (needSecTableHeader) {
        drawSecTableHeader();
        needSecTableHeader = false;
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 253);
        doc.rect(marginX, y, contentWidth, rowH, 'F');
      }

      let cx = marginX;

      // 0: NO
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text(String(idx + 1).padStart(2, '0'), cx + secColWidths[0] / 2, y + 5, {
        align: 'center',
      });
      cx += secColWidths[0];

      // 1: SECTION TERDAMPAK
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(11, 22, 44);
      doc.text(secLabelLines, cx + 2, y + 4.8);
      if (shortTagLines.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.3);
        doc.setTextColor(100, 116, 139);
        doc.text(shortTagLines, cx + 2, y + 4.8 + secLabelLines.length * 3.5);
      }
      cx += secColWidths[1];

      // 2: STATUS
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      if (st.status === 'close') doc.setTextColor(5, 150, 105);
      else if (st.status === 'pending') doc.setTextColor(217, 119, 6);
      else doc.setTextColor(234, 88, 12);
      doc.text(statusTxt, cx + secColWidths[2] / 2, y + 5, { align: 'center' });
      cx += secColWidths[2];

      // 3: PIC PENANGGUNG JAWAB
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(11, 22, 44);
      doc.text(picLines, cx + 2, y + 4.8);
      if (codeLabel) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(29, 107, 255);
        doc.text(sanitizePdfText(codeLabel), cx + 2, y + 4.8 + picLines.length * 3.4);
      }
      cx += secColWidths[3];

      // 4: WAKTU PENYELESAIAN
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(timeHeaderLabel, cx + 2, y + 4.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(15, 23, 42);
      doc.text(timeLines, cx + 2, y + 7.7);
      cx += secColWidths[4];

      // 5: TINDAKAN PERBAIKAN & BUKTI
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(noteLines, cx + 2, y + 4.8);
      if (hasEvPhoto && st.evidencePhotoId) {
        renderPhotoCentered(
          st.evidencePhotoId,
          `Bukti ${secLabel}`,
          cx + 2,
          y + 4.8 + noteLines.length * 3.4 + 0.5,
          evW,
          evH
        );
      }

      // Draw crisp row + column borders ON TOP
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      let vx = marginX;
      for (let cIdx = 0; cIdx < secColWidths.length - 1; cIdx++) {
        vx += secColWidths[cIdx];
        doc.line(vx, y, vx, y + rowH);
      }
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.35);
      doc.rect(marginX, y, contentWidth, rowH);

      y += rowH;
    }

    y += 5;
  }
  const stampColumns = buildEnderStampColumns({
    ticket,
    picUsers,
    workspaceEngCode,
  });

  const drawOkHankoStamp = (
    centerX: number,
    centerY: number,
    col: EnderStampColumn
  ) => {
    if (col.isOk) {
      // Classic Red Japanese QC Hanko Date Stamp
      doc.setDrawColor(198, 40, 40);
      doc.setLineWidth(0.65);
      doc.circle(centerX, centerY, 9.2);
      doc.setLineWidth(0.25);
      doc.circle(centerX, centerY, 8);

      doc.line(centerX - 7.5, centerY - 2.8, centerX + 7.5, centerY - 2.8);
      doc.line(centerX - 7.5, centerY + 2.8, centerX + 7.5, centerY + 2.8);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(198, 40, 40);
      doc.setFontSize(5.2);
      doc.text(col.roleTitle === 'ADMIN ENG' ? 'ADMIN ENG' : 'PIC ENG', centerX, centerY - 4.1, {
        align: 'center',
      });

      doc.setFontSize(10.2);
      doc.text('OK', centerX, centerY + 1.5, { align: 'center' });

      doc.setFontSize(4.6);
      const shortDate = col.stampDateText.split(' ')[0] || '-';
      doc.text(shortDate, centerX, centerY + 5.5, { align: 'center' });
    } else if (col.statusText === 'PENDING') {
      doc.setDrawColor(217, 119, 6);
      doc.setLineWidth(0.45);
      doc.setLineDashPattern([1.2, 1], 0);
      doc.roundedRect(centerX - 10, centerY - 4.6, 20, 9.2, 1.4, 1.4);
      doc.setLineDashPattern([], 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(180, 83, 9);
      doc.text('PENDING', centerX, centerY + 1.1, { align: 'center' });
    } else {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([1.2, 1], 0);
      doc.roundedRect(centerX - 9.5, centerY - 4.4, 19, 8.8, 1.2, 1.2);
      doc.setLineDashPattern([], 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text('OPEN', centerX, centerY + 1.1, { align: 'center' });
    }
  };

  // Fixed 4-column grid slot width (47mm per card) matching Preview's md:grid-cols-4 layout
  const maxColsPerRow = 4;
  const stampSlotW = contentWidth / maxColsPerRow; // 47mm
  const rowsOfStamps: EnderStampColumn[][] = [];
  for (let i = 0; i < stampColumns.length; i += maxColsPerRow) {
    rowsOfStamps.push(stampColumns.slice(i, i + maxColsPerRow));
  }

  // --- BAB III: LEMBAR PENGESAHAN & STEMPEL VALIDASI (OK HANKO STAMP) ---
  const stampBlockH = 44;
  ensureSpace(12 + stampBlockH);
  drawSectionBanner(
    'III',
    'LEMBAR PENGESAHAN & STEMPEL VALIDASI (OK HANKO STAMP)',
    'Otorisasi Admin ENG & Seluruh PIC Section Terkait'
  );

  rowsOfStamps.forEach((rowCols, rIdx) => {
    if (rIdx > 0) {
      ensureSpace(stampBlockH + 1);
    }

    const rowDrawW = rowCols.length * stampSlotW;

    // 1) Fill header & footer bands first so borders are never overwritten
    rowCols.forEach((_, cIdx) => {
      const cx = marginX + cIdx * stampSlotW;
      doc.setFillColor(241, 245, 249);
      doc.rect(cx, y, stampSlotW, 9.5, 'F');
      doc.setFillColor(250, 252, 255);
      doc.rect(cx, y + 31.5, stampSlotW, stampBlockH - 31.5, 'F');
    });

    // 2) Draw content inside each stamp card
    rowCols.forEach((col, cIdx) => {
      const cx = marginX + cIdx * stampSlotW;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(col.roleTitle), cx + stampSlotW / 2, y + 4.1, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      doc.setTextColor(71, 85, 105);
      const secClip = doc.splitTextToSize(sanitizePdfText(col.sectionLabel), stampSlotW - 4)[0] || '';
      doc.text(secClip, cx + stampSlotW / 2, y + 7.8, { align: 'center' });

      drawOkHankoStamp(cx + stampSlotW / 2, y + 20.5, col);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(11, 22, 44);
      const nameClip = doc.splitTextToSize(sanitizePdfText(col.personName), stampSlotW - 4)[0] || '-';
      doc.text(nameClip, cx + stampSlotW / 2, y + 35.6, { align: 'center' });

      doc.setFont('courier', 'bold');
      doc.setFontSize(6.3);
      doc.setTextColor(29, 107, 255);
      const codeClip =
        doc.splitTextToSize(sanitizePdfText(col.userCodeLabel), stampSlotW - 3)[0] || '';
      doc.text(codeClip, cx + stampSlotW / 2, y + 39.4, { align: 'center' });

      if (col.stampDateText && col.stampDateText !== '-') {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.7);
        doc.setTextColor(100, 116, 139);
        doc.text(sanitizePdfText(col.stampDateText), cx + stampSlotW / 2, y + 42.3, {
          align: 'center',
        });
      }
    });

    // 3) Draw crisp borders ON TOP
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.rect(marginX, y, rowDrawW, stampBlockH);
    doc.setLineWidth(0.25);
    doc.line(marginX, y + 9.5, marginX + rowDrawW, y + 9.5);

    doc.setDrawColor(203, 213, 225);
    doc.line(marginX, y + 31.5, marginX + rowDrawW, y + 31.5);

    doc.setDrawColor(15, 23, 42);
    for (let cIdx = 1; cIdx < rowCols.length; cIdx++) {
      const cx = marginX + cIdx * stampSlotW;
      doc.line(cx, y, cx, y + stampBlockH);
    }

    y += stampBlockH;
  });

  // Page numbering footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(`ENDOC - Engineering NG Document Report (ENDER)  |  ${docNo}  |  ${workspaceName}`),
      marginX,
      pageHeight - 8
    );
    doc.setFont('helvetica', 'bold');
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  doc.save(`${docNo}.pdf`);
}

export function getPicUsersOrderedForPdf(
  picUsers: PicEngUser[],
  tickets: Ticket[],
  onlyActive: boolean
): PicUserPdfRow[] {
  const stats = new Map<string, { total: number; closed: number }>();
  const idByNameKey = new Map<string, string>();
  for (const u of picUsers) {
    stats.set(u.id, { total: 0, closed: 0 });
    idByNameKey.set(u.nameKey || normalizeMpNameKey(u.name), u.id);
  }

  for (const t of tickets) {
    const affected = t.affectedSections || [];
    for (const sec of affected) {
      if (!(ENG_SECTION_IDS as readonly string[]).includes(sec)) continue;
      const st = getTicketSectionState(t, sec);
      const matchedId =
        (st.picUserId && stats.has(st.picUserId) ? st.picUserId : null) ||
        idByNameKey.get(normalizeMpNameKey(st.picName)) ||
        null;
      if (!matchedId) continue;
      const cur = stats.get(matchedId)!;
      cur.total += 1;
      if (st.status === 'close') cur.closed += 1;
    }
  }

  return picUsers
    .filter((u) => (!onlyActive ? true : u.active))
    .map((user) => {
      const s = stats.get(user.id) || { total: 0, closed: 0 };
      return {
        user,
        closedTasks: s.closed,
        totalTasks: s.total,
      };
    });
}
