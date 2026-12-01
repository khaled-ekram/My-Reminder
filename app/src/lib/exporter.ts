import type { EventRow } from './types';
import { fmtDate, fmtRange, type FmtPrefs } from './time';
import { translate, type Key } from './i18n';

export interface ExportCtx { fmt: FmtPrefs; uniName: (id: string | null) => string; title: string }

function rows(events: EventRow[], c: ExportCtx) {
  const L = (k: Key) => translate(c.fmt.lang, k);
  return events.map((e) => ({
    [L('f_date')]: fmtDate(e.start_at, c.fmt),
    [L('f_start')]: fmtRange(e.start_at, e.end_at, c.fmt),
    [L('f_title')]: e.title,
    [L('f_category')]: L(`cat_${e.category}` as Key),
    [L('f_university')]: c.uniName(e.university_id) || e.organization || '',
    [L('f_location')]: e.mode === 'online' ? L('mode_online') : [e.location, e.room].filter(Boolean).join(' - '),
    [L('f_status')]: L(`st_${e.status}` as Key),
    [L('f_priority')]: L(`pr_${e.priority}` as Key),
  }));
}

export async function exportExcel(events: EventRow[], c: ExportCtx, filename: string) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows(events, c));
  ws['!cols'] = [{ wch: 14 }, { wch: 20 }, { wch: 36 }, { wch: 18 }, { wch: 28 }, { wch: 28 }, { wch: 12 }, { wch: 10 }];
  const wb = XLSX.utils.book_new();
  if (c.fmt.lang === 'ar') wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'Schedule');
  XLSX.writeFile(wb, filename);
}

/** Renders an HTML table off-screen and paginates it into an A4 PDF (keeps Arabic shaping intact). */
export async function exportPdf(events: EventRow[], c: ExportCtx, filename: string, subtitle: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const data = rows(events, c);
  const headers = Object.keys(data[0] ?? { '-': '' });
  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight();
  const perPage = 22;
  const pages = Math.max(1, Math.ceil(data.length / perPage));
  for (let p = 0; p < pages; p++) {
    const host = document.createElement('div');
    host.className = 'pdf-sheet';
    host.dir = c.fmt.lang === 'ar' ? 'rtl' : 'ltr';
    host.style.cssText = 'position:fixed;left:-10000px;top:0;';
    const slice = data.slice(p * perPage, (p + 1) * perPage);
    host.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #c9a24a;padding-bottom:10px;margin-bottom:14px">
        <div><div style="font-size:18px;font-weight:700">${esc(c.title)}</div><div style="font-size:11px;color:#5b74a0">${esc(subtitle)}</div></div>
        <div style="font-size:10px;color:#5b74a0">${p + 1} / ${pages}</div>
      </div>
      <table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${slice.map((r) => `<tr>${headers.map((h) => `<td>${esc(String(r[h] ?? ''))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${headers.length}">—</td></tr>`}</tbody></table>`;
    document.body.appendChild(host);
    try {
      const canvas = await html2canvas(host, { scale: 2, backgroundColor: '#ffffff' });
      const img = canvas.toDataURL('image/png');
      const w = pageW - 40, h = Math.min(pageH - 40, (canvas.height * w) / canvas.width);
      if (p > 0) pdf.addPage();
      pdf.addImage(img, 'PNG', 20, 20, w, h);
    } finally { host.remove(); }
  }
  pdf.save(filename);
}
