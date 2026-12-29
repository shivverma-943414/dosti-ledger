/**
 * Dosti Ledger – Hisab Barabar
 * storage.js — Modular Data Persistence Layer (Version 1: LocalStorage)
 *
 * Version 2 Firebase Migration Note:
 * Implement a FirestoreAdapter matching the same public methods:
 *   load(), save(state), reset(), exportJSON(state), parseImportJSON(raw)
 * Then swap window.DostiStorage without modifying UI components.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'dosti_ledger_v1_data';
  const SCHEMA_VERSION = 1;

  const MEMBER_COLORS = [
    '#0D9488', '#2563EB', '#D97706', '#DC2626',
    '#7C3AED', '#059669', '#DB2777', '#0284C7'
  ];

  function createSampleState() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const prevDate = new Date(year, now.getMonth() - 1, 22);
    const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const iso = now.toISOString();

    return {
      schemaVersion: SCHEMA_VERSION,
      appName: 'Dosti Ledger – Hisab Barabar',
      updatedAt: iso,
      isSample: true,
      settings: {
        theme: 'light',
        activeUserId: 'm_aarav',
        dismissedNotice: false,
        currency: 'INR'
      },
      members: [
        { id: 'm_aarav', name: 'Aarav', color: '#0D9488' },
        { id: 'm_priya', name: 'Priya', color: '#2563EB' },
        { id: 'm_rohan', name: 'Rohan', color: '#D97706' },
        { id: 'm_sneha', name: 'Sneha', color: '#7C3AED' }
      ],
      transactions: [
        {
          id: 'tx_sample_1',
          type: 'expense',
          title: 'Dinner at DB City',
          amount: 2400,
          date: `${year}-${month}-12`,
          category: 'Food',
          payerId: 'm_aarav',
          splitMode: 'equal',
          participants: ['m_aarav', 'm_priya', 'm_rohan', 'm_sneha'],
          splits: { m_aarav: 600, m_priya: 600, m_rohan: 600, m_sneha: 600 },
          percentages: null,
          notes: 'Birthday treat split',
          createdAt: iso,
          updatedAt: iso
        },
        {
          id: 'tx_sample_2',
          type: 'expense',
          title: 'Auto & Cab Ride',
          amount: 500,
          date: `${year}-${month}-15`,
          category: 'Transport',
          payerId: 'm_priya',
          splitMode: 'percentage',
          participants: ['m_aarav', 'm_priya', 'm_rohan'],
          splits: { m_aarav: 250, m_priya: 150, m_rohan: 100 },
          percentages: { m_aarav: 50, m_priya: 30, m_rohan: 20 },
          notes: 'Station drop',
          createdAt: iso,
          updatedAt: iso
        },
        {
          id: 'tx_sample_3',
          type: 'expense',
          title: 'Chai, Snacks & Groceries',
          amount: 1000,
          date: `${year}-${month}-18`,
          category: 'Groceries',
          payerId: 'm_rohan',
          splitMode: 'custom',
          participants: ['m_aarav', 'm_priya', 'm_rohan', 'm_sneha'],
          splits: { m_aarav: 200, m_priya: 350, m_rohan: 150, m_sneha: 300 },
          percentages: null,
          notes: 'House party supplies',
          createdAt: iso,
          updatedAt: iso
        },
        {
          id: 'tx_sample_4',
          type: 'settlement',
          title: 'UPI Settlement',
          amount: 500,
          date: `${year}-${month}-20`,
          category: 'Settlement',
          payerId: 'm_sneha',
          toId: 'm_aarav',
          splitMode: 'settlement',
          participants: ['m_sneha', 'm_aarav'],
          splits: { m_aarav: 500 },
          percentages: null,
          notes: 'GPay paid',
          createdAt: iso,
          updatedAt: iso
        },
        {
          id: 'tx_sample_5',
          type: 'expense',
          title: 'Flat Wi-Fi & Electricity',
          amount: 1800,
          date: `${prevMonth}-22`,
          category: 'Bills',
          payerId: 'm_aarav',
          splitMode: 'equal',
          participants: ['m_aarav', 'm_priya', 'm_rohan'],
          splits: { m_aarav: 600, m_priya: 600, m_rohan: 600 },
          percentages: null,
          notes: 'Last month utilities',
          createdAt: iso,
          updatedAt: iso
        }
      ]
    };
  }

  function createEmptyState() {
    const iso = new Date().toISOString();
    return {
      schemaVersion: SCHEMA_VERSION,
      appName: 'Dosti Ledger – Hisab Barabar',
      updatedAt: iso,
      isSample: false,
      settings: {
        theme: 'light',
        activeUserId: 'm_you',
        dismissedNotice: false,
        currency: 'INR'
      },
      members: [
        { id: 'm_you', name: 'You', color: '#0D9488' },
        { id: 'm_friend1', name: 'Friend 1', color: '#2563EB' }
      ],
      transactions: []
    };
  }

  function validateState(data) {
    if (!data || typeof data !== 'object') {
      throw new Error('Backup file must contain a valid JSON object.');
    }
    if (!Array.isArray(data.members) || data.members.length === 0) {
      throw new Error('Backup file must include at least one group member.');
    }
    if (!Array.isArray(data.transactions)) {
      throw new Error('Backup file must include a transactions array.');
    }

    const memberIds = new Set();
    const members = data.members.map((m, idx) => {
      if (!m || typeof m.id !== 'string' || typeof m.name !== 'string' || !m.name.trim()) {
        throw new Error(`Invalid member entry at index ${idx}.`);
      }
      memberIds.add(m.id);
      return {
        id: m.id,
        name: m.name.trim().slice(0, 30),
        color: typeof m.color === 'string' ? m.color : MEMBER_COLORS[idx % MEMBER_COLORS.length]
      };
    });

    const transactions = data.transactions.map((tx, idx) => {
      if (!tx || typeof tx !== 'object') {
        throw new Error(`Invalid transaction at index ${idx}.`);
      }
      const amt = Number(tx.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        throw new Error(`Transaction #${idx + 1} has an invalid amount.`);
      }
      if (tx.type !== 'expense' && tx.type !== 'settlement') {
        throw new Error(`Transaction #${idx + 1} has an unknown type.`);
      }
      if (!memberIds.has(tx.payerId)) {
        throw new Error(`Transaction #${idx + 1} references an unknown payer.`);
      }
      return {
        id: typeof tx.id === 'string' ? tx.id : `tx_${Date.now()}_${idx}`,
        type: tx.type,
        title: typeof tx.title === 'string' ? tx.title.trim().slice(0, 80) : (tx.type === 'settlement' ? 'Settlement' : 'Expense'),
        amount: Math.round(amt * 100) / 100,
        date: typeof tx.date === 'string' ? tx.date : new Date().toISOString().slice(0, 10),
        category: typeof tx.category === 'string' ? tx.category : (tx.type === 'settlement' ? 'Settlement' : 'Other'),
        payerId: tx.payerId,
        toId: tx.toId || null,
        splitMode: tx.splitMode || (tx.type === 'settlement' ? 'settlement' : 'equal'),
        participants: Array.isArray(tx.participants) ? tx.participants.filter((id) => memberIds.has(id)) : [],
        splits: tx.splits && typeof tx.splits === 'object' ? tx.splits : {},
        percentages: tx.percentages && typeof tx.percentages === 'object' ? tx.percentages : null,
        notes: typeof tx.notes === 'string' ? tx.notes.slice(0, 120) : '',
        createdAt: typeof tx.createdAt === 'string' ? tx.createdAt : new Date().toISOString(),
        updatedAt: typeof tx.updatedAt === 'string' ? tx.updatedAt : new Date().toISOString()
      };
    });

    const activeUserId = data.settings && memberIds.has(data.settings.activeUserId)
      ? data.settings.activeUserId
      : members[0].id;

    return {
      schemaVersion: SCHEMA_VERSION,
      appName: 'Dosti Ledger – Hisab Barabar',
      updatedAt: new Date().toISOString(),
      isSample: false,
      settings: {
        theme: data.settings && data.settings.theme === 'dark' ? 'dark' : 'light',
        activeUserId,
        dismissedNotice: Boolean(data.settings && data.settings.dismissedNotice),
        currency: 'INR'
      },
      members,
      transactions
    };
  }

  const LocalStorageAdapter = {
    name: 'localStorage',
    storageAvailable: true,

    load() {
      try {
        const raw = global.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          const seed = createSampleState();
          this.save(seed);
          return seed;
        }
        const parsed = JSON.parse(raw);
        return validateState(parsed);
      } catch (err) {
        this.storageAvailable = false;
        return createSampleState();
      }
    },

    save(state) {
      try {
        state.updatedAt = new Date().toISOString();
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        return true;
      } catch (err) {
        this.storageAvailable = false;
        return false;
      }
    },

    reset() {
      const fresh = createEmptyState();
      this.save(fresh);
      return fresh;
    },

    loadSample() {
      const sample = createSampleState();
      this.save(sample);
      return sample;
    },

    exportJSON(state) {
      return JSON.stringify(
        {
          ...state,
          exportedAt: new Date().toISOString(),
          schemaVersion: SCHEMA_VERSION
        },
        null,
        2
      );
    },

    parseImportJSON(rawString) {
      let parsed;
      try {
        parsed = JSON.parse(rawString);
      } catch (e) {
        throw new Error('Selected file is not valid JSON.');
      }
      return validateState(parsed);
    }
  };

  global.DostiStorage = {
    adapter: LocalStorageAdapter,
    MEMBER_COLORS,
    createSampleState,
    createEmptyState,
    validateState
  };
})(window);
