/**
 * Dosti Ledger – Hisab Barabar
 * exports.js — Offline-first Report, WhatsApp, CSV & PDF Export Engine
 *
 * Works in browser (window.DostiExports) and Node.js (module.exports) for testing.
 * Zero external libraries or CDNs required.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DostiExports = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function getMemberName(members, id) {
    const found = (members || []).find((m) => m.id === id);
    return found ? found.name : 'Unknown';
  }

  function formatDateShort(isoDate) {
    if (!isoDate || isoDate.length < 10) return isoDate || '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (isNaN(dt.getTime())) return isoDate;
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatNowDateTime(now) {
    const dt = now instanceof Date ? now : new Date();
    const dateStr = dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const timeStr = dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    return `${dateStr}, ${timeStr}`;
  }

  /**
   * 1. Build clean emoji-formatted WhatsApp Hisab report text
   */
  function buildWhatsAppReport(state, ledger, calc, now) {
    const reportDate = formatNowDateTime(now);
    const memberNames = state.members.map((m) => m.name).join(', ');
    const pendingTotalPaise = ledger.settlements.reduce((s, t) => s + calc.toPaise(t.amount), 0);
    const pendingTotal = calc.fromPaise(pendingTotalPaise);

    const lines = [
      `🤝 *Dosti Ledger – Hisab Barabar*`,
      `📅 Report Date: ${reportDate}`,
      `👥 Members (${state.members.length}): ${memberNames}`,
      ``,
      `💰 *Expense Summary*`,
      `• Total Expenses: ${calc.formatINR(ledger.totalExpense)} (${ledger.expenseCount} expense${ledger.expenseCount === 1 ? '' : 's'})`,
      `• Total Settled: ${calc.formatINR(ledger.totalSettlement)} (${ledger.settlementCount} repayment${ledger.settlementCount === 1 ? '' : 's'})`,
      `• Pending to Settle: ${calc.formatINR(pendingTotal)}`,
      ``,
      `📊 *Individual Contributions*`
    ];

    ledger.memberSummaries.forEach((m) => {
      let status = 'Settled ✅';
      if (m.netPaise > 0) status = `Gets back ${calc.formatINR(m.net)} 🟢`;
      else if (m.netPaise < 0) status = `Needs to pay ${calc.formatINR(Math.abs(m.net))} 🔴`;
      lines.push(`• ${m.name}: Paid ${calc.formatINR(m.paid)} | Share ${calc.formatINR(m.share)} → ${status}`);
    });

    lines.push(``, `🔄 *Who Pays Whom? (Pending)*`);
    if (ledger.settlements.length === 0) {
      lines.push(`• All settled up! Hisab barabar 🎉`);
    } else {
      ledger.settlements.forEach((t) => {
        lines.push(`• ${t.fromName} ➡️ ${t.toName}: *${calc.formatINR(t.amount)}* (Pending)`);
      });
    }

    const settledTxs = (state.transactions || [])
      .filter((tx) => tx.type === 'settlement')
      .slice()
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    lines.push(``, `✅ *Settled Transactions*`);
    if (settledTxs.length === 0) {
      lines.push(`• No repayments recorded yet.`);
    } else {
      settledTxs.slice(0, 10).forEach((tx) => {
        const from = getMemberName(state.members, tx.payerId);
        const to = getMemberName(state.members, tx.toId);
        lines.push(`• ${from} paid ${to}: ${calc.formatINR(tx.amount)} (${formatDateShort(tx.date)})`);
      });
      if (settledTxs.length > 10) {
        lines.push(`• ...and ${settledTxs.length - 10} more settlement(s)`);
      }
    }

    lines.push(``, `Generated with Dosti Ledger – Hisab Barabar`);
    return lines.join('\n');
  }

  function buildWhatsAppURL(text) {
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  /**
   * 2. Build RFC-4180 compliant CSV export of all expenses & settlements
   */
  function csvCell(value) {
    const str = String(value == null ? '' : value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function buildCSV(state) {
    const headers = [
      'Date',
      'Type',
      'Title',
      'Category',
      'Payer',
      'Receiver',
      'Amount (INR)',
      'Split Mode',
      'Participants',
      'Shares Breakdown',
      'Notes',
      'Status'
    ];

    const sorted = (state.transactions || []).slice().sort((a, b) => {
      const cmp = (b.date || '').localeCompare(a.date || '');
      if (cmp !== 0) return cmp;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

    const rows = [headers.map(csvCell).join(',')];
    sorted.forEach((tx) => {
      const payer = getMemberName(state.members, tx.payerId);
      const isSettle = tx.type === 'settlement';
      const receiver = isSettle ? getMemberName(state.members, tx.toId) : '';
      const participants = (tx.participants || []).map((id) => getMemberName(state.members, id)).join('; ');
      const shares = isSettle
        ? `${receiver}: ${Number(tx.amount).toFixed(2)}`
        : Object.entries(tx.splits || {})
            .map(([id, amt]) => `${getMemberName(state.members, id)}: ${Number(amt).toFixed(2)}`)
            .join('; ');

      const row = [
        tx.date || '',
        isSettle ? 'Settlement' : 'Expense',
        tx.title || '',
        isSettle ? 'Settlement' : (tx.category || 'Other'),
        payer,
        receiver,
        Number(tx.amount).toFixed(2),
        isSettle ? 'settlement' : (tx.splitMode || 'equal'),
        participants,
        shares,
        tx.notes || '',
        isSettle ? 'Settled' : 'Recorded'
      ];
      rows.push(row.map(csvCell).join(','));
    });

    // UTF-8 BOM ensures Excel / Sheets open cleanly
    return '\uFEFF' + rows.join('\r\n');
  }

  /**
   * 3. Pure-JS PDF 1.4 Generator (Multi-page, Type1 Helvetica, exact xref table)
   */
  function pdfTextSafe(str) {
    // Replace ₹ with Rs. and strip unsupported non-Latin-1 glyphs for standard PDF Type1 Helvetica
    return String(str == null ? '' : str)
      .replace(/₹/g, 'Rs. ')
      .replace(/→/g, '->')
      .replace(/•/g, '-')
      .replace(/–|—/g, '-')
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function truncate(str, maxLen) {
    const s = String(str == null ? '' : str);
    return s.length > maxLen ? s.slice(0, maxLen - 2) + '..' : s;
  }

  function formatRsPlain(amount) {
    const n = Number(amount);
    const safe = Number.isFinite(n) ? n : 0;
    const abs = Math.abs(safe);
    const num = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(abs);
    return (safe < -0.004 ? '-Rs. ' : 'Rs. ') + num;
  }

  function buildPDFBytes(state, ledger, calc, now) {
    const pageW = 595.28; // A4 pt
    const pageH = 841.89;
    const margin = 40;
    const contentW = pageW - margin * 2;
    const generatedAt = formatNowDateTime(now);
    const pendingTotal = calc.fromPaise(ledger.settlements.reduce((s, t) => s + calc.toPaise(t.amount), 0));

    const pages = [];
    let ops = [];
    let y = pageH - margin;

    function startNewPage() {
      if (ops.length > 0) pages.push(ops.join('\n'));
      ops = [];
      y = pageH - margin;
    }

    function ensureSpace(needed) {
      if (y - needed < margin + 28) {
        startNewPage();
        // Continuation header
        drawText(margin, y, 10, true, [0.05, 0.58, 0.53], 'Dosti Ledger - Hisab Barabar (Continued)');
        y -= 10;
        drawLine(margin, y, pageW - margin, y, [0.88, 0.91, 0.94], 0.8);
        y -= 18;
      }
    }

    function drawRect(x, yy, w, h, rgbFill, rgbStroke) {
      if (rgbFill) {
        ops.push(`${rgbFill[0].toFixed(3)} ${rgbFill[1].toFixed(3)} ${rgbFill[2].toFixed(3)} rg`);
        ops.push(`${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
      }
      if (rgbStroke) {
        ops.push(`${rgbStroke[0].toFixed(3)} ${rgbStroke[1].toFixed(3)} ${rgbStroke[2].toFixed(3)} RG`);
        ops.push(`0.6 w ${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
      }
    }

    function drawLine(x1, y1, x2, y2, rgb, width) {
      ops.push(`${(width || 0.6).toFixed(2)} w`);
      ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`);
      ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    }

    function drawText(x, yy, size, bold, rgb, text) {
      const font = bold ? '/F2' : '/F1';
      ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
      ops.push(`BT ${font} ${size} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td (${pdfTextSafe(text)}) Tj ET`);
    }

    // --- Header Banner ---
    drawRect(margin, y - 62, contentW, 62, [0.05, 0.58, 0.53], null);
    drawText(margin + 16, y - 28, 19, true, [1, 1, 1], 'Dosti Ledger - Hisab Barabar');
    drawText(margin + 16, y - 47, 9.5, false, [0.85, 0.98, 0.96], `Expense & Settlement Report  |  Generated: ${generatedAt}`);
    y -= 80;

    // Members line
    const memberNames = state.members.map((m) => m.name).join(', ');
    drawText(margin, y, 10, true, [0.06, 0.09, 0.16], `Members (${state.members.length}):`);
    drawText(margin + 78, y, 10, false, [0.28, 0.33, 0.41], truncate(memberNames, 72));
    y -= 22;

    // --- KPI Summary Strip ---
    const boxW = (contentW - 18) / 4;
    const kpis = [
      { label: 'TOTAL EXPENSES', val: formatRsPlain(ledger.totalExpense), color: [0.06, 0.09, 0.16] },
      { label: 'EXPENSE COUNT', val: String(ledger.expenseCount), color: [0.06, 0.09, 0.16] },
      { label: 'SETTLED AMOUNT', val: formatRsPlain(ledger.totalSettlement), color: [0.02, 0.59, 0.41] },
      { label: 'PENDING AMOUNT', val: formatRsPlain(pendingTotal), color: pendingTotal > 0 ? [0.86, 0.15, 0.15] : [0.02, 0.59, 0.41] }
    ];
    kpis.forEach((k, idx) => {
      const bx = margin + idx * (boxW + 6);
      drawRect(bx, y - 44, boxW, 44, [0.96, 0.97, 0.98], [0.88, 0.91, 0.94]);
      drawText(bx + 8, y - 16, 7.2, true, [0.39, 0.45, 0.55], k.label);
      drawText(bx + 8, y - 33, 10.5, true, k.color, k.val);
    });
    y -= 66;

    // --- Section: Member Balances ---
    drawText(margin, y, 11.5, true, [0.05, 0.58, 0.53], '1. INDIVIDUAL CONTRIBUTIONS & NET BALANCES');
    y -= 8;
    drawLine(margin, y, pageW - margin, y, [0.05, 0.58, 0.53], 1.0);
    y -= 16;

    drawRect(margin, y - 16, contentW, 18, [0.93, 0.95, 0.97], null);
    drawText(margin + 6, y - 10, 8.2, true, [0.2, 0.25, 0.33], 'MEMBER');
    drawText(margin + 170, y - 10, 8.2, true, [0.2, 0.25, 0.33], 'PAID');
    drawText(margin + 265, y - 10, 8.2, true, [0.2, 0.25, 0.33], 'FAIR SHARE');
    drawText(margin + 365, y - 10, 8.2, true, [0.2, 0.25, 0.33], 'NET BALANCE / STATUS');
    y -= 20;

    ledger.memberSummaries.forEach((m) => {
      ensureSpace(20);
      let statusStr = 'Settled (Rs. 0.00)';
      let color = [0.39, 0.45, 0.55];
      if (m.netPaise > 0) {
        statusStr = `Receive ${formatRsPlain(m.net)}`;
        color = [0.02, 0.59, 0.41];
      } else if (m.netPaise < 0) {
        statusStr = `Pay ${formatRsPlain(Math.abs(m.net))}`;
        color = [0.86, 0.15, 0.15];
      }
      drawText(margin + 6, y - 10, 8.8, true, [0.06, 0.09, 0.16], truncate(m.name, 26));
      drawText(margin + 170, y - 10, 8.8, false, [0.2, 0.25, 0.33], formatRsPlain(m.paid));
      drawText(margin + 265, y - 10, 8.8, false, [0.2, 0.25, 0.33], formatRsPlain(m.share));
      drawText(margin + 365, y - 10, 8.8, true, color, statusStr);
      drawLine(margin, y - 15, pageW - margin, y - 15, [0.91, 0.93, 0.95], 0.4);
      y -= 18;
    });
    y -= 16;

    // --- Section: Who Pays Whom ---
    ensureSpace(50);
    drawText(margin, y, 11.5, true, [0.05, 0.58, 0.53], '2. WHO PAYS WHOM? (PAYMENT STATUS)');
    y -= 8;
    drawLine(margin, y, pageW - margin, y, [0.05, 0.58, 0.53], 1.0);
    y -= 16;

    if (ledger.settlements.length === 0) {
      drawText(margin + 6, y - 10, 9.5, true, [0.02, 0.59, 0.41], 'All settled up! No pending payments remaining.');
      y -= 24;
    } else {
      ledger.settlements.forEach((t) => {
        ensureSpace(22);
        drawRect(margin, y - 17, contentW, 19, [0.99, 0.95, 0.95], [0.96, 0.80, 0.80]);
        drawText(margin + 8, y - 11, 9, true, [0.86, 0.15, 0.15], truncate(t.fromName, 22));
        drawText(margin + 145, y - 11, 9, true, [0.39, 0.45, 0.55], 'pays ->');
        drawText(margin + 190, y - 11, 9, true, [0.02, 0.59, 0.41], truncate(t.toName, 22));
        drawText(margin + 340, y - 11, 9.5, true, [0.06, 0.09, 0.16], formatRsPlain(t.amount));
        drawText(margin + 455, y - 11, 8, true, [0.86, 0.15, 0.15], 'PENDING');
        y -= 23;
      });
    }
    y -= 14;

    // --- Section: Complete Transaction History ---
    ensureSpace(60);
    drawText(margin, y, 11.5, true, [0.05, 0.58, 0.53], '3. COMPLETE TRANSACTION HISTORY');
    y -= 8;
    drawLine(margin, y, pageW - margin, y, [0.05, 0.58, 0.53], 1.0);
    y -= 16;

    drawRect(margin, y - 16, contentW, 18, [0.93, 0.95, 0.97], null);
    drawText(margin + 4, y - 10, 7.6, true, [0.2, 0.25, 0.33], 'DATE');
    drawText(margin + 66, y - 10, 7.6, true, [0.2, 0.25, 0.33], 'TITLE / DESCRIPTION');
    drawText(margin + 225, y - 10, 7.6, true, [0.2, 0.25, 0.33], 'CATEGORY');
    drawText(margin + 305, y - 10, 7.6, true, [0.2, 0.25, 0.33], 'PAYER');
    drawText(margin + 382, y - 10, 7.6, true, [0.2, 0.25, 0.33], 'AMOUNT');
    drawText(margin + 462, y - 10, 7.6, true, [0.2, 0.25, 0.33], 'STATUS');
    y -= 20;

    const sortedTx = (state.transactions || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (sortedTx.length === 0) {
      drawText(margin + 6, y - 10, 9, false, [0.39, 0.45, 0.55], 'No transactions recorded yet.');
      y -= 18;
    } else {
      sortedTx.forEach((tx) => {
        ensureSpace(20);
        const isSettle = tx.type === 'settlement';
        const payer = getMemberName(state.members, tx.payerId);
        const label = isSettle
          ? `${payer} -> ${getMemberName(state.members, tx.toId)}`
          : (tx.title || 'Expense');

        drawText(margin + 4, y - 10, 8, false, [0.28, 0.33, 0.41], tx.date || '');
        drawText(margin + 66, y - 10, 8.2, isSettle, [0.06, 0.09, 0.16], truncate(label, 30));
        drawText(margin + 225, y - 10, 8, false, [0.39, 0.45, 0.55], truncate(isSettle ? 'Repayment' : (tx.category || 'Other'), 14));
        drawText(margin + 305, y - 10, 8, false, [0.28, 0.33, 0.41], truncate(payer, 14));
        drawText(margin + 382, y - 10, 8.2, true, isSettle ? [0.02, 0.59, 0.41] : [0.06, 0.09, 0.16], formatRsPlain(tx.amount));
        drawText(margin + 462, y - 10, 7.6, true, isSettle ? [0.02, 0.59, 0.41] : [0.28, 0.33, 0.41], isSettle ? 'SETTLED' : 'EXPENSE');
        drawLine(margin, y - 15, pageW - margin, y - 15, [0.92, 0.94, 0.96], 0.4);
        y -= 18;
      });
    }

    // Push final page
    pages.push(ops.join('\n'));

    // Add footers with page numbers
    const totalPages = pages.length;
    const finalPages = pages.map((stream, i) => {
      const footer = [
        `0.4 w 0.880 0.910 0.940 RG ${margin} 32 m ${(pageW - margin).toFixed(2)} 32 l S`,
        `0.450 0.500 0.580 rg BT /F1 7.5 Tf ${margin} 20 Td (Generated by Dosti Ledger - Hisab Barabar | Local Device Report) Tj ET`,
        `0.450 0.500 0.580 rg BT /F1 7.5 Tf ${(pageW - margin - 52).toFixed(2)} 20 Td (Page ${i + 1} of ${totalPages}) Tj ET`
      ].join('\n');
      return stream + '\n' + footer;
    });

    // Assemble PDF 1.4 objects
    const objects = [];
    function addObj(body) {
      objects.push(body);
      return objects.length;
    }

    const catalogId = addObj(''); // 1
    const pagesId = addObj('');   // 2
    const fontRegId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); // 3
    const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'); // 4

    const pageIds = [];
    finalPages.forEach((content) => {
      const contentLen = byteLength(content);
      const streamId = addObj(`<< /Length ${contentLen} >>\nstream\n${content}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${fontRegId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${streamId} 0 R >>`
      );
      pageIds.push(pageId);
    });

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((obj, idx) => {
      offsets.push(byteLength(pdf));
      pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
    });

    const xrefPos = byteLength(pdf);
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    return pdf;
  }

  function byteLength(str) {
    if (typeof Buffer !== 'undefined') return Buffer.byteLength(str, 'ascii');
    return str.length;
  }

  return {
    buildWhatsAppReport,
    buildWhatsAppURL,
    buildCSV,
    buildPDFBytes,
    formatRsPlain
  };
});
