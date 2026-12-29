/**
 * Dosti Ledger – Hisab Barabar
 * calculations.js — Pure Financial Calculation Engine (Exact Integer Paise Arithmetic)
 *
 * Works both in the browser (window.DostiCalc) and in Node.js (module.exports) for unit testing.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DostiCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function toPaise(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100);
  }

  function fromPaise(paise) {
    return Math.round(paise) / 100;
  }

  function formatINR(amount, opts) {
    const options = opts || {};
    const n = Number(amount);
    const safe = Number.isFinite(n) ? n : 0;
    const absVal = Math.abs(safe);
    const formatted = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: options.whole ? 0 : 2,
      maximumFractionDigits: options.whole ? 0 : 2
    }).format(absVal);
    if (options.signed) {
      if (safe > 0.004) return `+${formatted}`;
      if (safe < -0.004) return `-${formatted}`;
      return formatted;
    }
    return safe < -0.004 ? `-${formatted}` : formatted;
  }

  /**
   * Equal split using exact integer paise distribution so sum ALWAYS equals total.
   */
  function computeEqualSplit(totalAmount, participantIds) {
    const totalPaise = toPaise(totalAmount);
    if (!Array.isArray(participantIds) || participantIds.length === 0 || totalPaise <= 0) {
      return {};
    }
    const n = participantIds.length;
    const base = Math.floor(totalPaise / n);
    let remainder = totalPaise - base * n;
    const result = {};
    for (let i = 0; i < n; i++) {
      const share = base + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      result[participantIds[i]] = fromPaise(share);
    }
    return result;
  }

  /**
   * Percentage split using Largest Remainder Method (Hamilton) so sum ALWAYS equals total.
   */
  function computePercentageSplit(totalAmount, participantIds, percentagesMap) {
    const totalPaise = toPaise(totalAmount);
    if (!Array.isArray(participantIds) || participantIds.length === 0 || totalPaise <= 0) {
      return { splits: {}, totalPercent: 0, valid: false };
    }
    let totalPercent = 0;
    const rows = participantIds.map((id) => {
      const pct = Math.max(0, Number(percentagesMap && percentagesMap[id]) || 0);
      totalPercent += pct;
      const exactPaise = (totalPaise * pct) / 100;
      const floored = Math.floor(exactPaise);
      return {
        id,
        floored,
        frac: exactPaise - floored
      };
    });

    const roundedPct = Math.round(totalPercent * 100) / 100;
    const valid = Math.abs(roundedPct - 100) < 0.01;
    let remaining = totalPaise - rows.reduce((s, r) => s + r.floored, 0);

    // Distribute remainder paise to largest fractional parts
    const byFrac = rows.slice().sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < byFrac.length && remaining > 0; i++) {
      byFrac[i].floored += 1;
      remaining -= 1;
    }

    const splits = {};
    rows.forEach((r) => {
      splits[r.id] = fromPaise(r.floored);
    });
    return { splits, totalPercent: roundedPct, valid };
  }

  /**
   * Validate custom rupee splits strictly in integer paise.
   */
  function validateCustomSplit(totalAmount, participantIds, customMap) {
    const totalPaise = toPaise(totalAmount);
    let assignedPaise = 0;
    const splits = {};
    (participantIds || []).forEach((id) => {
      const valPaise = Math.max(0, toPaise(customMap && customMap[id]));
      assignedPaise += valPaise;
      splits[id] = fromPaise(valPaise);
    });
    const diffPaise = totalPaise - assignedPaise;
    return {
      splits,
      assigned: fromPaise(assignedPaise),
      diff: fromPaise(diffPaise),
      valid: totalPaise > 0 && diffPaise === 0
    };
  }

  /**
   * Compute full ledger metrics from members & transactions.
   * Repayments (type === 'settlement') adjust net balances but do NOT inflate total spending.
   */
  function computeLedger(members, transactions) {
    const stats = {};
    members.forEach((m) => {
      stats[m.id] = {
        id: m.id,
        name: m.name,
        color: m.color,
        paidPaise: 0,       // expenses paid
        sharePaise: 0,      // fair share of expenses
        settledOutPaise: 0, // repayments sent
        settledInPaise: 0,  // repayments received
        netPaise: 0         // positive = owed money, negative = owes money
      };
    });

    let totalExpensePaise = 0;
    let totalSettlementPaise = 0;
    let expenseCount = 0;
    let settlementCount = 0;

    (transactions || []).forEach((tx) => {
      const amtPaise = toPaise(tx.amount);
      if (amtPaise <= 0) return;

      if (tx.type === 'settlement') {
        totalSettlementPaise += amtPaise;
        settlementCount++;
        if (stats[tx.payerId] && stats[tx.toId] && tx.payerId !== tx.toId) {
          stats[tx.payerId].settledOutPaise += amtPaise;
          stats[tx.payerId].netPaise += amtPaise;
          stats[tx.toId].settledInPaise += amtPaise;
          stats[tx.toId].netPaise -= amtPaise;
        }
        return;
      }

      // Expense
      totalExpensePaise += amtPaise;
      expenseCount++;
      if (stats[tx.payerId]) {
        stats[tx.payerId].paidPaise += amtPaise;
        stats[tx.payerId].netPaise += amtPaise;
      }

      const splitEntries = Object.entries(tx.splits || {});
      splitEntries.forEach(([memberId, shareAmt]) => {
        const sPaise = toPaise(shareAmt);
        if (stats[memberId] && sPaise > 0) {
          stats[memberId].sharePaise += sPaise;
          stats[memberId].netPaise -= sPaise;
        }
      });
    });

    const memberSummaries = members.map((m) => {
      const s = stats[m.id];
      return {
        id: m.id,
        name: m.name,
        color: m.color,
        paid: fromPaise(s.paidPaise),
        share: fromPaise(s.sharePaise),
        settledOut: fromPaise(s.settledOutPaise),
        settledIn: fromPaise(s.settledInPaise),
        net: fromPaise(s.netPaise),
        netPaise: s.netPaise
      };
    });

    const settlements = simplifyDebts(memberSummaries);

    return {
      totalExpense: fromPaise(totalExpensePaise),
      totalSettlement: fromPaise(totalSettlementPaise),
      expenseCount,
      settlementCount,
      memberSummaries,
      settlements,
      balanceMap: memberSummaries.reduce((acc, m) => {
        acc[m.id] = m.net;
        return acc;
      }, {})
    };
  }

  /**
   * Greedy minimal cash-flow debt simplification: returns exact "who owes whom" transfers.
   */
  function simplifyDebts(memberSummaries) {
    const creditors = [];
    const debtors = [];

    memberSummaries.forEach((m) => {
      if (m.netPaise > 0) {
        creditors.push({ id: m.id, name: m.name, color: m.color, paise: m.netPaise });
      } else if (m.netPaise < 0) {
        debtors.push({ id: m.id, name: m.name, color: m.color, paise: -m.netPaise });
      }
    });

    creditors.sort((a, b) => b.paise - a.paise);
    debtors.sort((a, b) => b.paise - a.paise);

    const transfers = [];
    let i = 0;
    let j = 0;

    while (i < debtors.length && j < creditors.length) {
      const d = debtors[i];
      const c = creditors[j];
      const amt = Math.min(d.paise, c.paise);
      if (amt > 0) {
        transfers.push({
          fromId: d.id,
          fromName: d.name,
          fromColor: d.color,
          toId: c.id,
          toName: c.name,
          toColor: c.color,
          amount: fromPaise(amt)
        });
      }
      d.paise -= amt;
      c.paise -= amt;
      if (d.paise === 0) i++;
      if (c.paise === 0) j++;
    }

    return transfers;
  }

  /**
   * Monthly and Category-wise summaries for expenses only (plus total settlements count).
   */
  function computeAnalytics(transactions, monthFilter) {
    const allMonthsMap = {};
    const categoryMap = {};
    let totalSpentPaise = 0;
    let totalSettledPaise = 0;
    let expenseCount = 0;
    let settlementCount = 0;

    (transactions || []).forEach((tx) => {
      const monthKey = typeof tx.date === 'string' && tx.date.length >= 7 ? tx.date.slice(0, 7) : 'Unknown';
      const amtPaise = toPaise(tx.amount);
      if (amtPaise <= 0) return;

      if (tx.type === 'expense') {
        allMonthsMap[monthKey] = (allMonthsMap[monthKey] || 0) + amtPaise;
      }

      if (monthFilter && monthFilter !== 'all' && monthKey !== monthFilter) {
        return;
      }

      if (tx.type === 'settlement') {
        totalSettledPaise += amtPaise;
        settlementCount++;
        return;
      }

      totalSpentPaise += amtPaise;
      expenseCount++;
      const cat = tx.category || 'Other';
      categoryMap[cat] = (categoryMap[cat] || 0) + amtPaise;
    });

    const categories = Object.entries(categoryMap)
      .map(([category, paise]) => ({
        category,
        amount: fromPaise(paise),
        percent: totalSpentPaise > 0 ? Math.round((paise / totalSpentPaise) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    const monthly = Object.entries(allMonthsMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, paise]) => ({
        month,
        amount: fromPaise(paise)
      }));

    return {
      totalSpent: fromPaise(totalSpentPaise),
      totalSettled: fromPaise(totalSettledPaise),
      avgExpense: expenseCount > 0 ? fromPaise(Math.round(totalSpentPaise / expenseCount)) : 0,
      expenseCount,
      settlementCount,
      categories,
      monthly
    };
  }

  return {
    toPaise,
    fromPaise,
    formatINR,
    computeEqualSplit,
    computePercentageSplit,
    validateCustomSplit,
    computeLedger,
    simplifyDebts,
    computeAnalytics
  };
});
