import { DebtRecord } from '../types/pos';

export const PAID_DEBT_RETENTION_DAYS = 7;
export const PAID_DEBT_RETENTION_MS = PAID_DEBT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

function parsePaidOffMs(debt: DebtRecord): number | null {
  if (!debt.paidOffAt) return null;
  const parsed = Date.parse(debt.paidOffAt);
  return Number.isFinite(parsed) ? parsed : null;
}

function upsertArchiveRecord(map: Map<string, DebtRecord>, record: DebtRecord): boolean {
  const existing = map.get(record.id);
  if (!existing) {
    map.set(record.id, record);
    return true;
  }
  const changed =
    existing.paidAmount !== record.paidAmount ||
    existing.remainingAmount !== record.remainingAmount ||
    existing.status !== record.status ||
    existing.paidOffAt !== record.paidOffAt ||
    existing.discount !== record.discount ||
    existing.note !== record.note;
  if (changed) {
    map.set(record.id, { ...existing, ...record });
    return true;
  }
  return false;
}

export function partitionDebtsForAutoArchive(
  debts: DebtRecord[],
  existingArchive: DebtRecord[],
  nowMs: number = Date.now()
): {
  activeDebts: DebtRecord[];
  archivedDebts: DebtRecord[];
  removedFromActiveCount: number;
  didChangeActive: boolean;
  didChangeArchive: boolean;
} {
  const nowIso = new Date(nowMs).toISOString();
  const archiveMap = new Map<string, DebtRecord>();
  existingArchive.forEach((item) => {
    if (item && item.id) {
      archiveMap.set(item.id, item);
    }
  });

  const activeDebts: DebtRecord[] = [];
  let removedFromActiveCount = 0;
  let didChangeActive = false;
  let didChangeArchive = false;

  debts.forEach((debt) => {
    if (debt.status !== 'lunas') {
      activeDebts.push(debt);
      return;
    }

    const existingPaidMs = parsePaidOffMs(debt);
    const normalizedDebt: DebtRecord =
      existingPaidMs !== null
        ? debt
        : {
            ...debt,
            paidOffAt: nowIso,
          };

    if (existingPaidMs === null) {
      didChangeActive = true;
    }

    // Always ensure settled debts are permanently backed up in archive
    if (upsertArchiveRecord(archiveMap, normalizedDebt)) {
      didChangeArchive = true;
    }

    const paidAtMs = existingPaidMs ?? nowMs;
    const elapsedMs = nowMs - paidAtMs;

    if (elapsedMs >= PAID_DEBT_RETENTION_MS) {
      removedFromActiveCount += 1;
      didChangeActive = true;
      return;
    }

    activeDebts.push(normalizedDebt);
  });

  const archivedDebts = Array.from(archiveMap.values()).sort((a, b) => {
    const aTime = Date.parse(a.paidOffAt || a.date || '') || 0;
    const bTime = Date.parse(b.paidOffAt || b.date || '') || 0;
    return bTime - aTime;
  });

  return {
    activeDebts,
    archivedDebts,
    removedFromActiveCount,
    didChangeActive,
    didChangeArchive,
  };
}

export function mergeAllDebtsForRecap(
  activeDebts: DebtRecord[],
  archivedDebts: DebtRecord[]
): DebtRecord[] {
  const byId = new Map<string, DebtRecord>();
  archivedDebts.forEach((item) => {
    if (item && item.id) byId.set(item.id, item);
  });
  activeDebts.forEach((item) => {
    if (item && item.id) byId.set(item.id, item);
  });

  return Array.from(byId.values()).sort((a, b) => {
    const aKey = a.date || a.paidOffAt || '';
    const bKey = b.date || b.paidOffAt || '';
    return bKey.localeCompare(aKey);
  });
}

export function getDebtAutoDeleteCountdown(
  debt: DebtRecord,
  nowMs: number = Date.now()
): { remainingDays: number; remainingHours: number; label: string } | null {
  if (debt.status !== 'lunas') return null;
  const paidMs = parsePaidOffMs(debt) ?? nowMs;
  const remainingMs = Math.max(0, paidMs + PAID_DEBT_RETENTION_MS - nowMs);
  if (remainingMs <= 0) {
    return { remainingDays: 0, remainingHours: 0, label: 'Segera terhapus' };
  }
  const remainingHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (remainingHours <= 24) {
    return {
      remainingDays: remainingHours === 24 ? 1 : 0,
      remainingHours,
      label: remainingHours === 24 ? 'Hapus dlm 1 hr' : `Hapus dlm ${remainingHours} jam`,
    };
  }
  const remainingDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  return {
    remainingDays,
    remainingHours,
    label: `Hapus dlm ${remainingDays} hr`,
  };
}
