/**
 * Dosti Ledger – Hisab Barabar
 * app.js — Mobile-first UI controller & state manager (Vanilla JS, Zero Dependencies)
 */
(function () {
  'use strict';

  const Storage = window.DostiStorage.adapter;
  const MEMBER_COLORS = window.DostiStorage.MEMBER_COLORS;
  const Calc = window.DostiCalc;
  const Exports = window.DostiExports;

  const CATEGORIES = [
    { id: 'Food', label: 'Food & Dining', icon: '🍽️', color: '#F97316' },
    { id: 'Groceries', label: 'Groceries', icon: '🛒', color: '#10B981' },
    { id: 'Transport', label: 'Transport', icon: '🚕', color: '#3B82F6' },
    { id: 'Bills', label: 'Bills & Rent', icon: '💡', color: '#8B5CF6' },
    { id: 'Entertainment', label: 'Entertainment', icon: '🎬', color: '#EC4899' },
    { id: 'Shopping', label: 'Shopping', icon: '🛍️', color: '#EAB308' },
    { id: 'Travel', label: 'Travel', icon: '✈️', color: '#06B6D4' },
    { id: 'Other', label: 'Other', icon: '🧾', color: '#64748B' }
  ];

  const CATEGORY_MAP = CATEGORIES.reduce((acc, c) => {
    acc[c.id] = c;
    return acc;
  }, {
    Settlement: { id: 'Settlement', label: 'Repayment', icon: '🤝', color: '#059669' }
  });

  let state = Storage.load();
  let currentView = 'dashboard';
  let modalTxType = 'expense';
  let modalSplitMode = 'equal';
  let modalParticipants = new Set();
  let modalPercentages = {};
  let modalCustomAmounts = {};
  let confirmCallback = null;
  let toastTimer = null;
  let deferredInstallPrompt = null;
  let waitingServiceWorker = null;

  // ---------- Helpers ----------
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getMember(id) {
    return state.members.find((m) => m.id === id) || { id, name: 'Unknown', color: '#64748B' };
  }

  function getInitial(name) {
    const clean = (name || '?').trim();
    return clean ? clean[0].toUpperCase() : '?';
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate || isoDate.length < 10) return isoDate || '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (isNaN(dt.getTime())) return isoDate;
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatMonthLabel(monthKey) {
    if (!monthKey || monthKey.length < 7) return monthKey || 'Unknown';
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(y, m - 1, 1);
    if (isNaN(dt.getTime())) return monthKey;
    return dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  }

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function openConfirm(title, message, confirmLabel, onConfirm, isDanger) {
    $('confirmTitle').textContent = title;
    $('confirmMessage').textContent = message;
    const acceptBtn = $('confirmAcceptBtn');
    acceptBtn.textContent = confirmLabel || 'Confirm';
    acceptBtn.className = isDanger === false ? 'btn btn-primary' : 'btn btn-danger';
    confirmCallback = onConfirm;
    $('confirmModal').classList.remove('hidden');
  }

  function closeConfirm() {
    $('confirmModal').classList.add('hidden');
    confirmCallback = null;
  }

  function saveState() {
    const ok = Storage.save(state);
    if (!ok) {
      showToast('Warning: Browser storage is unavailable.');
    }
  }

  function applyTheme() {
    const theme = state.settings.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    $('themeIcon').textContent = theme === 'dark' ? '☀️' : '🌙';
    $('settingsThemeBtn').textContent = theme === 'dark' ? 'Switch to Light' : 'Switch to Dark';
  }

  function toggleTheme() {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    saveState();
    applyTheme();
  }

  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.view').forEach((el) => {
      el.classList.toggle('active', el.id === `view-${viewName}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderAll();
  }

  function populateSelectOptions() {
    // Categories
    const txCat = $('txCategory');
    const filterCat = $('filterCategory');
    const prevFilterCat = filterCat.value;
    txCat.innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.label}</option>`).join('');
    filterCat.innerHTML = `<option value="all">All Categories</option>` +
      CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.label}</option>`).join('') +
      `<option value="Settlement">🤝 Repayments</option>`;
    if ([...filterCat.options].some((o) => o.value === prevFilterCat)) {
      filterCat.value = prevFilterCat;
    }

    // Months
    const months = Array.from(new Set(
      state.transactions
        .map((t) => (t.date && t.date.length >= 7 ? t.date.slice(0, 7) : null))
        .filter(Boolean)
    )).sort((a, b) => b.localeCompare(a));

    const filterMonth = $('filterMonth');
    const prevFilterMonth = filterMonth.value;
    filterMonth.innerHTML = `<option value="all">All Months</option>` +
      months.map((m) => `<option value="${m}">${formatMonthLabel(m)}</option>`).join('');
    if ([...filterMonth.options].some((o) => o.value === prevFilterMonth)) {
      filterMonth.value = prevFilterMonth;
    }

    const summaryMonth = $('summaryMonthSelect');
    const prevSumMonth = summaryMonth.value;
    summaryMonth.innerHTML = `<option value="all">All Months</option>` +
      months.map((m) => `<option value="${m}">${formatMonthLabel(m)}</option>`).join('');
    if ([...summaryMonth.options].some((o) => o.value === prevSumMonth)) {
      summaryMonth.value = prevSumMonth;
    }

    // Members in selects
    const memberOpts = state.members.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join('');
    $('txPayer').innerHTML = memberOpts;
    $('settleFrom').innerHTML = memberOpts;
    $('settleTo').innerHTML = memberOpts;
    $('settingsActiveUserSelect').innerHTML = memberOpts;
    $('settingsActiveUserSelect').value = state.settings.activeUserId;

    const filterPayer = $('filterPayer');
    const prevPayer = filterPayer.value;
    filterPayer.innerHTML = `<option value="all">All People</option>` + memberOpts;
    if ([...filterPayer.options].some((o) => o.value === prevPayer)) {
      filterPayer.value = prevPayer;
    }
  }

  // ---------- Renderers ----------
  function renderHeader() {
    const active = getMember(state.settings.activeUserId);
    $('activeUserLabel').textContent = active.name;
    $('activeUserDot').style.background = active.color;
    $('localNoticeBanner').classList.toggle('hidden', Boolean(state.settings.dismissedNotice));
  }

  function renderTransactionCard(tx, compact) {
    const cat = CATEGORY_MAP[tx.type === 'settlement' ? 'Settlement' : tx.category] || CATEGORY_MAP.Other;
    const payer = getMember(tx.payerId);
    const isSettlement = tx.type === 'settlement';

    let metaText = '';
    if (isSettlement) {
      const to = getMember(tx.toId);
      metaText = `${escapeHtml(payer.name)} paid ${escapeHtml(to.name)} • ${formatDisplayDate(tx.date)}`;
    } else {
      const count = (tx.participants || []).length;
      const modeLabel = tx.splitMode === 'percentage' ? '%' : (tx.splitMode === 'custom' ? 'Custom' : 'Equal');
      metaText = `Paid by ${escapeHtml(payer.name)} • ${count} people (${modeLabel}) • ${formatDisplayDate(tx.date)}`;
    }

    const tagsHtml = [];
    if (!isSettlement) tagsHtml.push(`<span class="tx-tag">${escapeHtml(cat.label)}</span>`);
    else tagsHtml.push(`<span class="tx-tag positive-text">Repayment</span>`);
    if (tx.notes) tagsHtml.push(`<span class="tx-tag">${escapeHtml(tx.notes)}</span>`);

    const actionsHtml = compact ? '' : `
      <div class="tx-actions">
        <button type="button" class="tx-action-btn" data-action="edit-tx" data-id="${escapeHtml(tx.id)}">Edit</button>
        <button type="button" class="tx-action-btn delete" data-action="delete-tx" data-id="${escapeHtml(tx.id)}">Delete</button>
      </div>
    `;

    return `
      <div class="tx-item">
        <div class="tx-icon ${isSettlement ? 'settlement' : ''}" aria-hidden="true">${cat.icon}</div>
        <div class="tx-main">
          <p class="tx-title">${escapeHtml(tx.title || (isSettlement ? 'Settlement' : 'Expense'))}</p>
          <p class="tx-meta">${metaText}</p>
          <div class="tx-tags">${tagsHtml.join('')}</div>
        </div>
        <div class="tx-right">
          <span class="tx-amount ${isSettlement ? 'positive-text' : ''}">${Calc.formatINR(tx.amount)}</span>
          ${actionsHtml}
        </div>
      </div>
    `;
  }

  function renderDashboard(ledger) {
    $('dashTotalSpend').textContent = Calc.formatINR(ledger.totalExpense);
    $('dashTxnCount').textContent = `${ledger.expenseCount} expense${ledger.expenseCount === 1 ? '' : 's'}`;

    const active = getMember(state.settings.activeUserId);
    const activeNet = ledger.balanceMap[active.id] || 0;
    $('dashNetLabel').textContent = `${active.name}'s net balance`;

    const netEl = $('dashNetAmount');
    if (Math.abs(activeNet) < 0.005) {
      netEl.textContent = 'All settled up ✓';
    } else if (activeNet > 0) {
      netEl.textContent = `Gets back ${Calc.formatINR(activeNet)}`;
    } else {
      netEl.textContent = `Owes ${Calc.formatINR(Math.abs(activeNet))}`;
    }

    // Red & Green Balance Summary System
    const balancesWrap = $('memberBalancesStrip');
    balancesWrap.innerHTML = ledger.memberSummaries.map((m) => {
      if (m.netPaise < 0) {
        return `
          <div class="balance-chip pay">
            <div class="balance-chip-left">
              <div class="avatar avatar-sm" style="background:${escapeHtml(m.color)}">${escapeHtml(getInitial(m.name))}</div>
              <span class="balance-chip-text"><strong class="negative-text">${escapeHtml(m.name)}</strong> needs to pay</span>
            </div>
            <span class="balance-chip-amt negative-text">${Calc.formatINR(Math.abs(m.net))}</span>
          </div>
        `;
      } else if (m.netPaise > 0) {
        return `
          <div class="balance-chip receive">
            <div class="balance-chip-left">
              <div class="avatar avatar-sm" style="background:${escapeHtml(m.color)}">${escapeHtml(getInitial(m.name))}</div>
              <span class="balance-chip-text"><strong class="positive-text">${escapeHtml(m.name)}</strong> should receive</span>
            </div>
            <span class="balance-chip-amt positive-text">${Calc.formatINR(m.net)}</span>
          </div>
        `;
      }
      return `
        <div class="balance-chip settled">
          <div class="balance-chip-left">
            <div class="avatar avatar-sm" style="background:${escapeHtml(m.color)}">${escapeHtml(getInitial(m.name))}</div>
            <span class="balance-chip-text"><strong>${escapeHtml(m.name)}</strong> is settled</span>
          </div>
          <span class="balance-chip-amt neutral-text">${Calc.formatINR(0)}</span>
        </div>
      `;
    }).join('');

    // WHO PAYS WHOM? Prominent Section
    $('settlementCount').textContent = `${ledger.settlements.length} pending`;
    const debtsWrap = $('debtsList');
    if (ledger.settlements.length === 0) {
      debtsWrap.innerHTML = `<div class="empty-state"><span class="empty-emoji">✅</span><strong>All Settled!</strong><br/>Hisab barabar — no pending payments.</div>`;
    } else {
      debtsWrap.innerHTML = ledger.settlements.map((t) => `
        <div class="wpw-card">
          <div class="wpw-top">
            <div class="wpw-direction">
              <span class="wpw-payer">${escapeHtml(t.fromName)}</span>
              <span class="wpw-arrow" aria-label="pays">→</span>
              <span class="wpw-receiver">${escapeHtml(t.toName)}</span>
            </div>
            <span class="status-badge pending">Pending</span>
          </div>
          <div class="wpw-amount-row">
            <span class="wpw-amount">${Calc.formatINR(t.amount)}</span>
            <div class="wpw-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-action="quick-settle"
                data-from="${escapeHtml(t.fromId)}" data-to="${escapeHtml(t.toId)}" data-amount="${t.amount}">
                Partial
              </button>
              <button type="button" class="btn btn-primary btn-sm" data-action="mark-paid"
                data-from="${escapeHtml(t.fromId)}" data-to="${escapeHtml(t.toId)}" data-amount="${t.amount}">
                Mark as Paid
              </button>
            </div>
          </div>
        </div>
      `).join('');
    }

    // Recently Settled Repayments
    const settledTx = getSortedTransactions().filter((tx) => tx.type === 'settlement').slice(0, 3);
    const settledSection = $('settledTransfersSection');
    const settledList = $('settledTransfersList');
    if (settledTx.length === 0) {
      settledSection.classList.add('hidden');
    } else {
      settledSection.classList.remove('hidden');
      settledList.innerHTML = settledTx.map((tx) => {
        const from = getMember(tx.payerId);
        const to = getMember(tx.toId);
        return `
          <div class="wpw-card is-settled">
            <div class="wpw-top">
              <div class="wpw-direction">
                <span class="neutral-text">${escapeHtml(from.name)}</span>
                <span class="wpw-arrow" aria-label="paid">→</span>
                <span class="neutral-text">${escapeHtml(to.name)}</span>
              </div>
              <span class="status-badge settled">Settled</span>
            </div>
            <div class="wpw-amount-row">
              <span class="wpw-amount positive-text">${Calc.formatINR(tx.amount)}</span>
              <span class="muted-text">${escapeHtml(formatDisplayDate(tx.date))}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    // Individual contributions
    const maxPaid = Math.max(1, ...ledger.memberSummaries.map((m) => m.paid));
    $('contributionsList').innerHTML = ledger.memberSummaries.map((m) => {
      const pct = Math.min(100, Math.round((m.paid / maxPaid) * 100));
      const netClass = m.net > 0.004 ? 'positive-text' : (m.net < -0.004 ? 'negative-text' : 'neutral-text');
      const netLabel = Math.abs(m.net) < 0.005
        ? 'Settled'
        : (m.net > 0 ? `+${Calc.formatINR(m.net)}` : Calc.formatINR(m.net));
      return `
        <div class="contrib-item">
          <div class="contrib-top">
            <div class="contrib-name-wrap">
              <div class="avatar avatar-sm" style="background:${escapeHtml(m.color)}">${escapeHtml(getInitial(m.name))}</div>
              <span class="contrib-name">${escapeHtml(m.name)}</span>
            </div>
            <span class="contrib-net ${netClass}">${netLabel}</span>
          </div>
          <div class="contrib-bar-bg">
            <div class="contrib-bar-fill" style="width:${pct}%; background:${escapeHtml(m.color)}"></div>
          </div>
          <div class="contrib-meta">
            <span>Paid: ${Calc.formatINR(m.paid)}</span>
            <span>Share: ${Calc.formatINR(m.share)}</span>
          </div>
        </div>
      `;
    }).join('');

    // Recent Activity (top 4)
    const sorted = getSortedTransactions();
    const recent = sorted.slice(0, 4);
    $('recentActivityList').innerHTML = recent.length
      ? recent.map((tx) => renderTransactionCard(tx, true)).join('')
      : `<div class="empty-state"><span class="empty-emoji">🧾</span>No transactions yet. Tap <strong>+</strong> to add your first expense.</div>`;
  }

  function getSortedTransactions() {
    return state.transactions.slice().sort((a, b) => {
      const dCmp = (b.date || '').localeCompare(a.date || '');
      if (dCmp !== 0) return dCmp;
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });
  }

  function renderActivity() {
    const query = ($('searchInput').value || '').trim().toLowerCase();
    const typeFilter = $('filterType').value;
    const catFilter = $('filterCategory').value;
    const monthFilter = $('filterMonth').value;
    const payerFilter = $('filterPayer').value;

    const hasFilters = Boolean(query) || typeFilter !== 'all' || catFilter !== 'all' || monthFilter !== 'all' || payerFilter !== 'all';
    $('clearFiltersBtn').classList.toggle('hidden', !hasFilters);

    const filtered = getSortedTransactions().filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (catFilter !== 'all') {
        const txCat = tx.type === 'settlement' ? 'Settlement' : tx.category;
        if (txCat !== catFilter) return false;
      }
      if (monthFilter !== 'all') {
        const mKey = tx.date && tx.date.length >= 7 ? tx.date.slice(0, 7) : '';
        if (mKey !== monthFilter) return false;
      }
      if (payerFilter !== 'all') {
        const matchPayer = tx.payerId === payerFilter;
        const matchTo = tx.toId === payerFilter;
        const matchPart = Array.isArray(tx.participants) && tx.participants.includes(payerFilter);
        if (!matchPayer && !matchTo && !matchPart) return false;
      }
      if (query) {
        const payer = getMember(tx.payerId).name.toLowerCase();
        const to = tx.toId ? getMember(tx.toId).name.toLowerCase() : '';
        const hay = `${tx.title || ''} ${tx.category || ''} ${tx.notes || ''} ${payer} ${to}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const totalFilteredExp = filtered
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + Calc.toPaise(t.amount), 0);

    $('filteredSummaryText').textContent = `Showing ${filtered.length} txn${filtered.length === 1 ? '' : 's'} (${Calc.formatINR(Calc.fromPaise(totalFilteredExp))} spent)`;

    $('activityList').innerHTML = filtered.length
      ? filtered.map((tx) => renderTransactionCard(tx, false)).join('')
      : `<div class="empty-state"><span class="empty-emoji">🔍</span>No matching transactions found.</div>`;
  }

  function renderSummary(ledger) {
    const monthFilter = $('summaryMonthSelect').value || 'all';
    const analytics = Calc.computeAnalytics(state.transactions, monthFilter);

    $('sumTotalSpent').textContent = Calc.formatINR(analytics.totalSpent);
    $('sumAvgExpense').textContent = Calc.formatINR(analytics.avgExpense);
    $('sumTotalSettled').textContent = Calc.formatINR(analytics.totalSettled);
    $('sumTxnCount').textContent = String(analytics.expenseCount + analytics.settlementCount);
    $('sumCatPeriod').textContent = monthFilter === 'all' ? 'All time' : formatMonthLabel(monthFilter);

    // Pure SVG Donut Chart for Categories
    const chartWrap = $('categoryChartWrap');
    const catList = $('categoryBreakdownList');
    if (analytics.categories.length === 0) {
      chartWrap.innerHTML = '';
      catList.innerHTML = `<div class="empty-state"><span class="empty-emoji">📊</span>No expenses recorded for this period.</div>`;
    } else {
      const r = 48;
      const circ = 2 * Math.PI * r;
      let offset = 0;
      const slices = analytics.categories.map((c) => {
        const meta = CATEGORY_MAP[c.category] || CATEGORY_MAP.Other;
        const frac = analytics.totalSpent > 0 ? c.amount / analytics.totalSpent : 0;
        const dash = frac * circ;
        const seg = `<circle cx="68" cy="68" r="${r}" fill="none" stroke="${meta.color}" stroke-width="20"
          stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
          transform="rotate(-90 68 68)" />`;
        offset += dash;
        return seg;
      }).join('');

      const legend = analytics.categories.slice(0, 5).map((c) => {
        const meta = CATEGORY_MAP[c.category] || CATEGORY_MAP.Other;
        return `
          <div class="legend-item">
            <span class="legend-left">
              <span class="legend-dot" style="background:${meta.color}"></span>
              <span>${escapeHtml(meta.label)}</span>
            </span>
            <strong>${c.percent.toFixed(1)}%</strong>
          </div>
        `;
      }).join('');

      chartWrap.innerHTML = `
        <svg class="donut-svg" viewBox="0 0 136 136" role="img" aria-label="Category spending donut chart">
          <circle cx="68" cy="68" r="${r}" fill="none" stroke="var(--border)" stroke-width="20" />
          ${slices}
          <text x="68" y="65" text-anchor="middle" fill="var(--text-muted)" font-size="9.5" font-weight="600">SPENT</text>
          <text x="68" y="80" text-anchor="middle" fill="var(--text)" font-size="11.5" font-weight="800">${escapeHtml(Calc.formatINR(analytics.totalSpent, { whole: true }))}</text>
        </svg>
        <div class="donut-legend">${legend}</div>
      `;

      catList.innerHTML = analytics.categories.map((c) => {
        const meta = CATEGORY_MAP[c.category] || CATEGORY_MAP.Other;
        return `
          <div class="contrib-item">
            <div class="contrib-top">
              <span class="contrib-name">${meta.icon} ${escapeHtml(meta.label)}</span>
              <span class="contrib-net">${Calc.formatINR(c.amount)} (${c.percent.toFixed(1)}%)</span>
            </div>
            <div class="contrib-bar-bg">
              <div class="contrib-bar-fill" style="width:${Math.min(100, c.percent)}%; background:${meta.color}"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    // Monthly Trend Bar Chart
    const mChart = $('monthlyChartWrap');
    const mList = $('monthlyBreakdownList');
    if (analytics.monthly.length === 0) {
      mChart.innerHTML = '';
      mList.innerHTML = `<div class="empty-state">Add expenses to view monthly trends.</div>`;
    } else {
      const recentMonths = analytics.monthly.slice(-6);
      const maxVal = Math.max(1, ...recentMonths.map((m) => m.amount));
      mChart.innerHTML = recentMonths.map((m) => {
        const h = Math.max(6, Math.round((m.amount / maxVal) * 100));
        const shortLabel = formatMonthLabel(m.month).split(' ')[0];
        return `
          <div class="bar-col">
            <span class="bar-val">${escapeHtml(Calc.formatINR(m.amount, { whole: true }))}</span>
            <div class="bar-track">
              <div class="bar-fill" style="height:${h}%"></div>
            </div>
            <span class="bar-label">${escapeHtml(shortLabel)}</span>
          </div>
        `;
      }).join('');

      mList.innerHTML = analytics.monthly.slice().reverse().map((m) => `
        <div class="debt-item">
          <span class="debt-text"><strong>${escapeHtml(formatMonthLabel(m.month))}</strong></span>
          <span class="debt-amount">${Calc.formatINR(m.amount)}</span>
        </div>
      `).join('');
    }

    // Member Snapshot
    $('summaryMemberList').innerHTML = ledger.memberSummaries.map((m) => {
      const netCls = m.net > 0.004 ? 'positive-text' : (m.net < -0.004 ? 'negative-text' : 'neutral-text');
      const netTxt = Math.abs(m.net) < 0.005 ? 'Settled' : Calc.formatINR(m.net, { signed: true });
      return `
        <div class="debt-item">
          <div class="debt-info">
            <div class="avatar avatar-sm" style="background:${escapeHtml(m.color)}">${escapeHtml(getInitial(m.name))}</div>
            <div>
              <p class="setting-title">${escapeHtml(m.name)}</p>
              <p class="setting-desc">Paid ${Calc.formatINR(m.paid)} • Share ${Calc.formatINR(m.share)}</p>
            </div>
          </div>
          <span class="debt-amount ${netCls}">${netTxt}</span>
        </div>
      `;
    }).join('');
  }

  function renderSettings() {
    $('memberCountLabel').textContent = `${state.members.length} member${state.members.length === 1 ? '' : 's'}`;
    $('membersManageList').innerHTML = state.members.map((m) => {
      const used = state.transactions.some(
        (t) => t.payerId === m.id || t.toId === m.id || (t.participants || []).includes(m.id)
      );
      return `
        <div class="member-row">
          <div class="debt-info">
            <div class="avatar avatar-sm" style="background:${escapeHtml(m.color)}">${escapeHtml(getInitial(m.name))}</div>
            <span class="contrib-name">${escapeHtml(m.name)}${m.id === state.settings.activeUserId ? ' <span class="tx-tag">You</span>' : ''}</span>
          </div>
          <div class="tx-actions">
            <button type="button" class="tx-action-btn" data-action="edit-member" data-id="${escapeHtml(m.id)}">Edit</button>
            ${!used && state.members.length > 2
              ? `<button type="button" class="tx-action-btn delete" data-action="remove-member" data-id="${escapeHtml(m.id)}">Delete</button>`
              : `<span class="muted-text" style="font-size:11px; align-self:center; padding-left:4px;">${used ? 'In use' : 'Min 2'}</span>`
            }
          </div>
        </div>
      `;
    }).join('');
  }

  function renderAll() {
    applyTheme();
    populateSelectOptions();
    renderHeader();
    const ledger = Calc.computeLedger(state.members, state.transactions);
    renderDashboard(ledger);
    renderActivity();
    renderSummary(ledger);
    renderSettings();
  }

  // ---------- Add / Edit Transaction Modal ----------
  function setModalType(type) {
    modalTxType = type;
    $('segExpenseBtn').classList.toggle('active', type === 'expense');
    $('segSettlementBtn').classList.toggle('active', type === 'settlement');
    $('expenseFields').classList.toggle('hidden', type !== 'expense');
    $('settlementFields').classList.toggle('hidden', type !== 'settlement');
    const isEdit = Boolean($('txEditId').value);
    $('saveTxBtn').textContent = isEdit
      ? 'Update Transaction'
      : (type === 'expense' ? 'Save Expense' : 'Save Repayment');
    $('txFormError').classList.add('hidden');
  }

  function setSplitMode(mode) {
    modalSplitMode = mode;
    document.querySelectorAll('.split-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.split === mode);
    });
    if (mode === 'percentage') {
      seedEvenPercentages();
    } else if (mode === 'custom') {
      seedEvenCustom();
    }
    renderSplitParticipants();
  }

  function seedEvenPercentages() {
    const ids = Array.from(modalParticipants);
    if (ids.length === 0) return;
    const base = Math.floor((10000 / ids.length)) / 100;
    let rem = Math.round((100 - base * ids.length) * 100);
    ids.forEach((id) => {
      const add = rem > 0 ? 0.01 : 0;
      if (rem > 0) rem--;
      modalPercentages[id] = Math.round((base + add) * 100) / 100;
    });
  }

  function seedEvenCustom() {
    const amt = Number($('txAmount').value) || 0;
    const ids = Array.from(modalParticipants);
    const eq = Calc.computeEqualSplit(amt, ids);
    ids.forEach((id) => {
      modalCustomAmounts[id] = eq[id] || 0;
    });
  }

  function renderSplitParticipants() {
    const wrap = $('splitParticipantsWrap');
    const totalAmount = Number($('txAmount').value) || 0;
    const selectedIds = state.members.map((m) => m.id).filter((id) => modalParticipants.has(id));
    const equalPreview = modalSplitMode === 'equal' ? Calc.computeEqualSplit(totalAmount, selectedIds) : {};
    const pctPreview = modalSplitMode === 'percentage'
      ? Calc.computePercentageSplit(totalAmount, selectedIds, modalPercentages)
      : null;
    const customPreview = modalSplitMode === 'custom'
      ? Calc.validateCustomSplit(totalAmount, selectedIds, modalCustomAmounts)
      : null;

    // Status badge
    const badge = $('splitStatusBadge');
    if (selectedIds.length === 0) {
      badge.textContent = 'Select at least 1 person';
      badge.className = 'split-status err';
    } else if (modalSplitMode === 'equal') {
      badge.textContent = `${selectedIds.length} equal share${selectedIds.length > 1 ? 's' : ''}`;
      badge.className = 'split-status ok';
    } else if (modalSplitMode === 'percentage') {
      if (pctPreview.valid) {
        badge.textContent = `100% balanced`;
        badge.className = 'split-status ok';
      } else {
        const diff = Math.round((100 - pctPreview.totalPercent) * 100) / 100;
        badge.textContent = diff > 0 ? `${diff}% left` : `${Math.abs(diff)}% over`;
        badge.className = 'split-status err';
      }
    } else if (modalSplitMode === 'custom') {
      if (totalAmount > 0 && customPreview.valid) {
        badge.textContent = `Exact match`;
        badge.className = 'split-status ok';
      } else {
        const diff = customPreview.diff;
        badge.textContent = diff > 0 ? `${Calc.formatINR(diff)} left` : `${Calc.formatINR(Math.abs(diff))} over`;
        badge.className = 'split-status err';
      }
    }

    wrap.innerHTML = state.members.map((m) => {
      const checked = modalParticipants.has(m.id);
      let rightControl = '';
      if (!checked) {
        rightControl = `<span class="muted-text" style="font-size:11.5px;">Excluded</span>`;
      } else if (modalSplitMode === 'equal') {
        rightControl = `<span class="split-preview">${Calc.formatINR(equalPreview[m.id] || 0)}</span>`;
      } else if (modalSplitMode === 'percentage') {
        const val = modalPercentages[m.id] != null ? modalPercentages[m.id] : '';
        rightControl = `
          <div class="split-input-wrap">
            <input type="number" class="split-num" data-split-pct="${escapeHtml(m.id)}" value="${val}" min="0" max="100" step="0.01" inputmode="decimal" />
            <span class="muted-text">%</span>
          </div>
        `;
      } else {
        const val = modalCustomAmounts[m.id] != null ? modalCustomAmounts[m.id] : '';
        rightControl = `
          <div class="split-input-wrap">
            <span class="muted-text">₹</span>
            <input type="number" class="split-num" data-split-custom="${escapeHtml(m.id)}" value="${val}" min="0" step="0.01" inputmode="decimal" />
          </div>
        `;
      }

      return `
        <div class="split-row">
          <label class="split-left">
            <input type="checkbox" data-split-toggle="${escapeHtml(m.id)}" ${checked ? 'checked' : ''} />
            <div class="avatar avatar-sm" style="background:${escapeHtml(m.color)}">${escapeHtml(getInitial(m.name))}</div>
            <span class="contrib-name">${escapeHtml(m.name)}</span>
          </label>
          ${rightControl}
        </div>
      `;
    }).join('');
  }

  function openAddModal(type, prefill) {
    populateSelectOptions();
    $('txEditId').value = '';
    $('txModalTitle').textContent = type === 'settlement' ? 'Record Repayment' : 'Add Expense';
    $('txAmount').value = prefill && prefill.amount ? prefill.amount : '';
    $('txTitle').value = '';
    $('txDate').value = todayISO();
    $('settleDate').value = todayISO();
    $('settleTitle').value = '';
    $('txNotes').value = '';
    $('txCategory').value = 'Food';
    $('txPayer').value = state.settings.activeUserId;

    const fromId = (prefill && prefill.fromId) || state.settings.activeUserId;
    const defaultTo = state.members.find((m) => m.id !== fromId);
    $('settleFrom').value = fromId;
    $('settleTo').value = (prefill && prefill.toId) || (defaultTo ? defaultTo.id : fromId);

    modalParticipants = new Set(state.members.map((m) => m.id));
    modalPercentages = {};
    modalCustomAmounts = {};
    setModalType(type || 'expense');
    setSplitMode('equal');
    $('txModal').classList.remove('hidden');
  }

  function openEditModal(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    populateSelectOptions();
    $('txEditId').value = tx.id;
    $('txModalTitle').textContent = tx.type === 'settlement' ? 'Edit Repayment' : 'Edit Expense';
    $('txAmount').value = tx.amount;
    $('txNotes').value = tx.notes || '';

    if (tx.type === 'settlement') {
      $('settleFrom').value = tx.payerId;
      $('settleTo').value = tx.toId || '';
      $('settleDate').value = tx.date || todayISO();
      $('settleTitle').value = tx.title || '';
      setModalType('settlement');
    } else {
      $('txTitle').value = tx.title || '';
      $('txCategory').value = tx.category || 'Food';
      $('txDate').value = tx.date || todayISO();
      $('txPayer').value = tx.payerId;
      modalParticipants = new Set(tx.participants && tx.participants.length ? tx.participants : Object.keys(tx.splits || {}));
      modalPercentages = tx.percentages ? { ...tx.percentages } : {};
      modalCustomAmounts = tx.splitMode === 'custom' ? { ...(tx.splits || {}) } : {};
      setModalType('expense');
      modalSplitMode = tx.splitMode || 'equal';
      document.querySelectorAll('.split-tab').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.split === modalSplitMode);
      });
      renderSplitParticipants();
    }
    $('txModal').classList.remove('hidden');
  }

  function closeTxModal() {
    $('txModal').classList.add('hidden');
  }

  function handleTxSubmit(e) {
    e.preventDefault();
    const errEl = $('txFormError');
    errEl.classList.add('hidden');

    const editId = $('txEditId').value;
    const amount = Math.round((Number($('txAmount').value) || 0) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      errEl.textContent = 'Please enter a valid amount greater than ₹0.';
      errEl.classList.remove('hidden');
      return;
    }

    const nowIso = new Date().toISOString();
    let txRecord;

    if (modalTxType === 'settlement') {
      const fromId = $('settleFrom').value;
      const toId = $('settleTo').value;
      if (!fromId || !toId || fromId === toId) {
        errEl.textContent = 'Please choose two different people for a repayment.';
        errEl.classList.remove('hidden');
        return;
      }
      txRecord = {
        id: editId || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'settlement',
        title: ($('settleTitle').value || '').trim() || 'Settlement Repayment',
        amount,
        date: $('settleDate').value || todayISO(),
        category: 'Settlement',
        payerId: fromId,
        toId,
        splitMode: 'settlement',
        participants: [fromId, toId],
        splits: { [toId]: amount },
        percentages: null,
        notes: ($('txNotes').value || '').trim(),
        createdAt: nowIso,
        updatedAt: nowIso
      };
    } else {
      const title = ($('txTitle').value || '').trim();
      if (!title) {
        errEl.textContent = 'Please enter a title or description for the expense.';
        errEl.classList.remove('hidden');
        return;
      }
      const selectedIds = state.members.map((m) => m.id).filter((id) => modalParticipants.has(id));
      if (selectedIds.length === 0) {
        errEl.textContent = 'Select at least one person to split this expense with.';
        errEl.classList.remove('hidden');
        return;
      }

      let finalSplits = {};
      let finalPercentages = null;

      if (modalSplitMode === 'equal') {
        finalSplits = Calc.computeEqualSplit(amount, selectedIds);
      } else if (modalSplitMode === 'percentage') {
        const res = Calc.computePercentageSplit(amount, selectedIds, modalPercentages);
        if (!res.valid) {
          errEl.textContent = `Percentages must add up to 100% (currently ${res.totalPercent}%).`;
          errEl.classList.remove('hidden');
          return;
        }
        finalSplits = res.splits;
        finalPercentages = {};
        selectedIds.forEach((id) => {
          finalPercentages[id] = Number(modalPercentages[id]) || 0;
        });
      } else if (modalSplitMode === 'custom') {
        const res = Calc.validateCustomSplit(amount, selectedIds, modalCustomAmounts);
        if (!res.valid) {
          errEl.textContent = `Custom amounts must add up to ${Calc.formatINR(amount)} (difference: ${Calc.formatINR(Math.abs(res.diff))}).`;
          errEl.classList.remove('hidden');
          return;
        }
        finalSplits = res.splits;
      }

      txRecord = {
        id: editId || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'expense',
        title,
        amount,
        date: $('txDate').value || todayISO(),
        category: $('txCategory').value || 'Other',
        payerId: $('txPayer').value,
        toId: null,
        splitMode: modalSplitMode,
        participants: selectedIds,
        splits: finalSplits,
        percentages: finalPercentages,
        notes: ($('txNotes').value || '').trim(),
        createdAt: nowIso,
        updatedAt: nowIso
      };
    }

    if (editId) {
      const idx = state.transactions.findIndex((t) => t.id === editId);
      if (idx !== -1) {
        txRecord.createdAt = state.transactions[idx].createdAt || nowIso;
        state.transactions[idx] = txRecord;
      }
      showToast('Transaction updated');
    } else {
      state.transactions.push(txRecord);
      showToast(modalTxType === 'settlement' ? 'Repayment recorded' : 'Expense added');
    }

    state.isSample = false;
    saveState();
    closeTxModal();
    renderAll();
  }

  // ---------- Backup / Restore / Reset ----------
  // ---------- Share Hisab (WhatsApp, PDF, CSV) ----------
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function copyTextFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function openShareModal() {
    const ledger = Calc.computeLedger(state.members, state.transactions);
    const report = Exports.buildWhatsAppReport(state, ledger, Calc, new Date());
    $('sharePreviewText').value = report;
    $('shareModal').classList.remove('hidden');
  }

  function closeShareModal() {
    $('shareModal').classList.add('hidden');
  }

  async function handleConfirmWhatsAppShare() {
    const text = $('sharePreviewText').value || '';
    if (!text) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Dosti Ledger – Hisab Barabar',
          text
        });
        showToast('Report shared');
        closeShareModal();
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const url = Exports.buildWhatsAppURL(text);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (opened) {
      showToast('Opening WhatsApp share...');
    } else {
      copyTextFallback(text);
      showToast('Report copied! Paste into WhatsApp.');
    }
  }

  async function handleCopyShareText() {
    const text = $('sharePreviewText').value || '';
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        showToast('Hisab report copied to clipboard');
        return;
      } catch (e) {}
    }
    const ok = copyTextFallback(text);
    showToast(ok ? 'Hisab report copied to clipboard' : 'Select text and copy manually');
  }

  function handleDownloadPDF() {
    try {
      const ledger = Calc.computeLedger(state.members, state.transactions);
      const pdfStr = Exports.buildPDFBytes(state, ledger, Calc, new Date());
      const bytes = new Uint8Array(pdfStr.length);
      for (let i = 0; i < pdfStr.length; i++) {
        bytes[i] = pdfStr.charCodeAt(i) & 0xff;
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      downloadBlob(blob, `dosti-ledger-report-${todayISO()}.pdf`);
      showToast('PDF report downloaded');
    } catch (err) {
      showToast('Could not generate PDF report');
    }
  }

  function handleDownloadCSV() {
    try {
      const csv = Exports.buildCSV(state);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      downloadBlob(blob, `dosti-ledger-transactions-${todayISO()}.csv`);
      showToast('CSV exported');
    } catch (err) {
      showToast('Could not generate CSV file');
    }
  }

  function handleExportJSON() {
    const json = Storage.exportJSON(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dosti-ledger-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('JSON backup downloaded');
  }

  function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      try {
        const parsed = Storage.parseImportJSON(String(ev.target.result || ''));
        openConfirm(
          'Restore JSON Backup?',
          `Replace current data with ${parsed.members.length} members and ${parsed.transactions.length} transactions from "${file.name}"?`,
          'Restore Data',
          () => {
            state = parsed;
            saveState();
            renderAll();
            showToast('Backup restored successfully');
          },
          false
        );
      } catch (err) {
        showToast(err.message || 'Invalid backup file');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    // Bottom nav
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    $('openAddModalBtn').addEventListener('click', () => openAddModal('expense'));
    $('quickAddExpenseBtn').addEventListener('click', () => openAddModal('expense'));
    $('quickSettleBtn').addEventListener('click', () => openAddModal('settlement'));
    $('viewAllActivityBtn').addEventListener('click', () => switchView('activity'));
    $('manageMembersQuickBtn').addEventListener('click', () => switchView('settings'));

    // Header actions
    $('themeToggleBtn').addEventListener('click', toggleTheme);
    $('settingsThemeBtn').addEventListener('click', toggleTheme);

    $('activeUserBtn').addEventListener('click', () => {
      const idx = state.members.findIndex((m) => m.id === state.settings.activeUserId);
      const next = state.members[(idx + 1) % state.members.length];
      if (next) {
        state.settings.activeUserId = next.id;
        saveState();
        renderAll();
        showToast(`Viewing as ${next.name}`);
      }
    });

    $('settingsActiveUserSelect').addEventListener('change', (e) => {
      state.settings.activeUserId = e.target.value;
      saveState();
      renderAll();
    });

    $('dismissNoticeBtn').addEventListener('click', () => {
      state.settings.dismissedNotice = true;
      saveState();
      renderHeader();
    });

    // Modal controls
    $('closeTxModalBtn').addEventListener('click', closeTxModal);
    $('cancelTxBtn').addEventListener('click', closeTxModal);
    $('txModal').addEventListener('click', (e) => {
      if (e.target === $('txModal')) closeTxModal();
    });

    $('segExpenseBtn').addEventListener('click', () => setModalType('expense'));
    $('segSettlementBtn').addEventListener('click', () => setModalType('settlement'));

    document.querySelectorAll('.split-tab').forEach((btn) => {
      btn.addEventListener('click', () => setSplitMode(btn.dataset.split));
    });

    $('txAmount').addEventListener('input', () => {
      if (modalTxType === 'expense') renderSplitParticipants();
    });

    $('splitParticipantsWrap').addEventListener('change', (e) => {
      const toggleId = e.target.dataset.splitToggle;
      if (toggleId) {
        if (e.target.checked) modalParticipants.add(toggleId);
        else modalParticipants.delete(toggleId);
        if (modalSplitMode === 'percentage') seedEvenPercentages();
        if (modalSplitMode === 'custom') seedEvenCustom();
        renderSplitParticipants();
      }
    });

    $('splitParticipantsWrap').addEventListener('input', (e) => {
      const pctId = e.target.dataset.splitPct;
      const customId = e.target.dataset.splitCustom;
      if (pctId) {
        modalPercentages[pctId] = e.target.value === '' ? 0 : Number(e.target.value);
        updateSplitBadgeOnly();
      } else if (customId) {
        modalCustomAmounts[customId] = e.target.value === '' ? 0 : Number(e.target.value);
        updateSplitBadgeOnly();
      }
    });

    $('txForm').addEventListener('submit', handleTxSubmit);

    // Filters
    ['searchInput', 'filterType', 'filterCategory', 'filterMonth', 'filterPayer'].forEach((id) => {
      const evt = id === 'searchInput' ? 'input' : 'change';
      $(id).addEventListener(evt, renderActivity);
    });

    $('clearFiltersBtn').addEventListener('click', () => {
      $('searchInput').value = '';
      $('filterType').value = 'all';
      $('filterCategory').value = 'all';
      $('filterMonth').value = 'all';
      $('filterPayer').value = 'all';
      renderActivity();
    });

    $('summaryMonthSelect').addEventListener('change', () => {
      const ledger = Calc.computeLedger(state.members, state.transactions);
      renderSummary(ledger);
    });

    // Delegated actions on main content
    $('appMain').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'mark-paid') {
        const fromId = btn.dataset.from;
        const toId = btn.dataset.to;
        const amount = Math.round(Number(btn.dataset.amount) * 100) / 100;
        const fromMember = getMember(fromId);
        const toMember = getMember(toId);
        openConfirm(
          'Mark as Paid?',
          `Record full repayment of ${Calc.formatINR(amount)} from ${fromMember.name} to ${toMember.name}? This clears the pending balance without counting as a new expense.`,
          'Confirm Paid',
          () => {
            const nowIso = new Date().toISOString();
            state.transactions.push({
              id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type: 'settlement',
              title: `${fromMember.name} paid ${toMember.name}`,
              amount,
              date: todayISO(),
              category: 'Settlement',
              payerId: fromId,
              toId,
              splitMode: 'settlement',
              participants: [fromId, toId],
              splits: { [toId]: amount },
              percentages: null,
              notes: 'Marked as paid',
              createdAt: nowIso,
              updatedAt: nowIso
            });
            state.isSample = false;
            saveState();
            renderAll();
            showToast(`Marked ${Calc.formatINR(amount)} as paid`);
          },
          false
        );
      } else if (action === 'quick-settle') {
        openAddModal('settlement', {
          fromId: btn.dataset.from,
          toId: btn.dataset.to,
          amount: Number(btn.dataset.amount)
        });
      } else if (action === 'edit-member') {
        const member = getMember(btn.dataset.id);
        $('editMemberId').value = member.id;
        $('editMemberNameInput').value = member.name;
        $('editMemberError').classList.add('hidden');
        $('editMemberModal').classList.remove('hidden');
        setTimeout(() => $('editMemberNameInput').focus(), 60);
      } else if (action === 'edit-tx') {
        openEditModal(btn.dataset.id);
      } else if (action === 'delete-tx') {
        const tx = state.transactions.find((t) => t.id === btn.dataset.id);
        if (!tx) return;
        openConfirm(
          'Delete Transaction?',
          `Remove "${tx.title}" (${Calc.formatINR(tx.amount)}) permanently? Balances will recalculate immediately.`,
          'Delete',
          () => {
            state.transactions = state.transactions.filter((t) => t.id !== tx.id);
            saveState();
            renderAll();
            showToast('Transaction deleted');
          },
          true
        );
      } else if (action === 'remove-member') {
        const member = getMember(btn.dataset.id);
        state.members = state.members.filter((m) => m.id !== member.id);
        if (state.settings.activeUserId === member.id && state.members.length > 0) {
          state.settings.activeUserId = state.members[0].id;
        }
        saveState();
        renderAll();
        showToast(`${member.name} removed`);
      }
    });

    // Add member
    $('addMemberForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('newMemberName');
      const name = input.value.trim();
      if (!name) return;
      if (state.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
        showToast('Member with that name already exists');
        return;
      }
      const id = `m_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const color = MEMBER_COLORS[state.members.length % MEMBER_COLORS.length];
      state.members.push({ id, name, color });
      input.value = '';
      saveState();
      renderAll();
      showToast(`${name} added to group`);
    });

    // Share & Export (Dashboard + Modal)
    $('shareWhatsAppBtn').addEventListener('click', openShareModal);
    $('downloadPdfBtn').addEventListener('click', handleDownloadPDF);
    $('downloadCsvBtn').addEventListener('click', handleDownloadCSV);
    $('dashExportJsonBtn').addEventListener('click', handleExportJSON);
    $('dashImportJsonBtn').addEventListener('click', () => $('importJsonFile').click());

    $('closeShareModalBtn').addEventListener('click', closeShareModal);
    $('shareModal').addEventListener('click', (e) => {
      if (e.target === $('shareModal')) closeShareModal();
    });
    $('copyShareTextBtn').addEventListener('click', handleCopyShareText);
    $('confirmWhatsAppShareBtn').addEventListener('click', handleConfirmWhatsAppShare);

    // Backup / Reset (Settings)
    $('exportJsonBtn').addEventListener('click', handleExportJSON);
    $('importJsonBtn').addEventListener('click', () => $('importJsonFile').click());
    $('importJsonFile').addEventListener('change', handleImportFile);

    $('loadSampleBtn').addEventListener('click', () => {
      openConfirm(
        'Load Sample Data?',
        'This will replace your current ledger with sample friends and demo transactions so you can test the app.',
        'Load Sample',
        () => {
          state = Storage.loadSample();
          saveState();
          renderAll();
          showToast('Sample data loaded');
        },
        false
      );
    });

    $('resetDataBtn').addEventListener('click', () => {
      openConfirm(
        'Reset All Data?',
        'This will erase all expenses, repayments, and friends stored on this device. Consider exporting a JSON backup first.',
        'Reset Everything',
        () => {
          state = Storage.reset();
          renderAll();
          showToast('Ledger reset to fresh start');
        },
        true
      );
    });

    // Edit member modal
    $('cancelEditMemberBtn').addEventListener('click', () => {
      $('editMemberModal').classList.add('hidden');
    });
    $('editMemberModal').addEventListener('click', (e) => {
      if (e.target === $('editMemberModal')) $('editMemberModal').classList.add('hidden');
    });
    $('editMemberForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const errEl = $('editMemberError');
      errEl.classList.add('hidden');
      const id = $('editMemberId').value;
      const newName = ($('editMemberNameInput').value || '').trim();
      if (!newName) {
        errEl.textContent = 'Please enter a valid name.';
        errEl.classList.remove('hidden');
        return;
      }
      if (state.members.some((m) => m.id !== id && m.name.toLowerCase() === newName.toLowerCase())) {
        errEl.textContent = 'Another member already has this name.';
        errEl.classList.remove('hidden');
        return;
      }
      const target = state.members.find((m) => m.id === id);
      if (target) {
        target.name = newName;
        saveState();
        renderAll();
        showToast(`Renamed to ${newName}`);
      }
      $('editMemberModal').classList.add('hidden');
    });

    // Confirmation modal
    $('confirmCancelBtn').addEventListener('click', closeConfirm);
    $('confirmAcceptBtn').addEventListener('click', () => {
      const cb = confirmCallback;
      closeConfirm();
      if (typeof cb === 'function') cb();
    });
    $('confirmModal').addEventListener('click', (e) => {
      if (e.target === $('confirmModal')) closeConfirm();
    });
  }

  function updateSplitBadgeOnly() {
    const totalAmount = Number($('txAmount').value) || 0;
    const selectedIds = state.members.map((m) => m.id).filter((id) => modalParticipants.has(id));
    const badge = $('splitStatusBadge');
    if (modalSplitMode === 'percentage') {
      const res = Calc.computePercentageSplit(totalAmount, selectedIds, modalPercentages);
      if (res.valid) {
        badge.textContent = '100% balanced';
        badge.className = 'split-status ok';
      } else {
        const diff = Math.round((100 - res.totalPercent) * 100) / 100;
        badge.textContent = diff > 0 ? `${diff}% left` : `${Math.abs(diff)}% over`;
        badge.className = 'split-status err';
      }
    } else if (modalSplitMode === 'custom') {
      const res = Calc.validateCustomSplit(totalAmount, selectedIds, modalCustomAmounts);
      if (totalAmount > 0 && res.valid) {
        badge.textContent = 'Exact match';
        badge.className = 'split-status ok';
      } else {
        const diff = res.diff;
        badge.textContent = diff > 0 ? `${Calc.formatINR(diff)} left` : `${Calc.formatINR(Math.abs(diff))} over`;
        badge.className = 'split-status err';
      }
    }
  }

  // ---------- PWA Install & Service Worker ----------
  function isStandaloneMode() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }

  function updatePwaUI() {
    const badge = $('pwaStatusBadge');
    const desc = $('pwaInstallDesc');
    const btn = $('installAppBtn');
    const headerBtn = $('installHeaderBtn');
    if (isStandaloneMode()) {
      badge.textContent = 'Installed';
      desc.textContent = 'Dosti Ledger is installed and running in app mode. Your data remains safely in LocalStorage.';
      btn.textContent = '✓ App Installed';
      btn.disabled = true;
      headerBtn.classList.add('hidden');
    } else if (deferredInstallPrompt) {
      badge.textContent = 'Installable';
      btn.disabled = false;
      headerBtn.classList.remove('hidden');
    } else {
      badge.textContent = 'Ready';
      btn.disabled = false;
      headerBtn.classList.add('hidden');
    }
  }

  async function triggerInstall() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      updatePwaUI();
      if (choice && choice.outcome === 'accepted') {
        showToast('Dosti Ledger installed!');
      }
    } else {
      showToast('Use browser menu → "Add to Home Screen" / "Install app"');
    }
  }

  function initPWA() {
    updatePwaUI();

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updatePwaUI();
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      updatePwaUI();
      showToast('App installed! All your data is safe.');
    });

    $('installAppBtn').addEventListener('click', triggerInstall);
    $('installHeaderBtn').addEventListener('click', triggerInstall);

    $('applyUpdateBtn').addEventListener('click', () => {
      if (waitingServiceWorker) {
        waitingServiceWorker.postMessage({ type: 'SKIP_WAITING' });
      }
    });

    // Register Service Worker only on https or localhost (safe for GitHub Pages subfolder)
    const canRegister = 'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');

    if (canRegister) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js', { scope: './' })
          .then((reg) => {
            if (reg.waiting) {
              waitingServiceWorker = reg.waiting;
              $('updateBanner').classList.remove('hidden');
            }
            reg.addEventListener('updatefound', () => {
              const newWorker = reg.installing;
              if (!newWorker) return;
              newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  waitingServiceWorker = newWorker;
                  $('updateBanner').classList.remove('hidden');
                }
              });
            });
          })
          .catch(() => {
            // Silently ignore if preview environment blocks service workers
          });

        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (refreshing) return;
          refreshing = true;
          window.location.reload();
        });
      });
    }
  }

  // ---------- Init ----------
  bindEvents();
  renderAll();
  initPWA();
})();
