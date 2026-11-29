import {
  AtmMiniTransaction,
  PPOBTransaction,
  TransactionActivityAction,
  TransactionActivityChange,
  TransactionActivityLogEntry,
} from '../types/pos';

let logSeq = 0;

export const formatRp = (val: number): string =>
  `Rp ${Math.trunc(Number(val) || 0).toLocaleString('id-ID')}`;

const formatPaymentLabel = (method?: string): string => {
  if (method === 'tunai') return 'Tunai';
  if (method === 'qris') return 'QRIS';
  if (method === 'hutang') return 'Kasbon / Hutang';
  return method || 'Tunai';
};

const formatStatusLabel = (status?: string): string => {
  if (status === 'sukses') return 'Sukses';
  if (status === 'proses') return 'Proses';
  if (status === 'gagal') return 'Gagal';
  return (status || 'Sukses').toUpperCase();
};

export const createActivityLogEntry = (params: {
  txId: string;
  refNo: string;
  domain: 'ppob' | 'atm_mini';
  action: TransactionActivityAction;
  title: string;
  summary: string;
  actor: string;
  changes?: TransactionActivityChange[];
}): TransactionActivityLogEntry => {
  logSeq = (logSeq + 1) % 10000;
  const now = new Date();
  return {
    id: `txlog-${now.getTime()}-${logSeq}`,
    txId: params.txId,
    refNo: params.refNo,
    domain: params.domain,
    timestamp: now.toLocaleString('id-ID'),
    isoTimestamp: now.toISOString(),
    action: params.action,
    title: params.title,
    summary: params.summary,
    actor: params.actor || 'Kasir',
    changes: params.changes && params.changes.length > 0 ? params.changes : undefined,
  };
};

export const buildAtmMiniCreatedLog = (
  tx: AtmMiniTransaction,
  actor: string,
  originNote?: string
): TransactionActivityLogEntry => {
  const serviceLabel =
    tx.type === 'tarik_tunai_atm'
      ? 'Tarik Tunai'
      : tx.type === 'transfer_atm'
      ? 'Transfer'
      : tx.type === 'topup_ewallet_atm'
      ? 'Top Up E-Wallet'
      : tx.type === 'mbanking_atm'
      ? 'M-Banking'
      : tx.type === 'ewallet_mbanking_atm'
      ? 'E-Wallet & M-Banking'
      : 'QRIS';

  const changes: TransactionActivityChange[] = [
    {
      field: 'status',
      label: 'Status Awal',
      before: '-',
      after: formatStatusLabel(tx.status),
    },
    {
      field: 'nominal',
      label: 'Nominal Pokok',
      before: '-',
      after: formatRp(tx.nominal),
    },
    {
      field: 'totalDebited',
      label: 'Total Transaksi',
      before: '-',
      after: formatRp(tx.totalDebited),
    },
    {
      field: 'counterFee',
      label: 'Jasa Konter',
      before: '-',
      after: formatRp(tx.counterFee),
    },
  ];

  if (tx.remainingDebt && tx.remainingDebt > 0) {
    changes.push({
      field: 'remainingDebt',
      label: 'Sisa Kasbon',
      before: '-',
      after: formatRp(tx.remainingDebt),
    });
  }

  return createActivityLogEntry({
    txId: tx.id,
    refNo: `EDC-${tx.traceNo}`,
    domain: 'atm_mini',
    action: 'dibuat',
    title: `Transaksi ATM Mini Dicatat`,
    summary: `${serviceLabel} ${tx.bankName} · Pokok ${formatRp(tx.nominal)} · Jasa ${formatRp(
      tx.counterFee
    )} · ${formatPaymentLabel(tx.paymentMethod)}${originNote ? ` · ${originNote}` : ''}`,
    actor,
    changes,
  });
};

export const buildPpobCreatedLog = (
  tx: PPOBTransaction,
  actor: string,
  originNote?: string
): TransactionActivityLogEntry => {
  const changes: TransactionActivityChange[] = [
    {
      field: 'status',
      label: 'Status Awal',
      before: '-',
      after: formatStatusLabel(tx.status),
    },
    {
      field: 'sellingPrice',
      label: 'Harga Jual',
      before: '-',
      after: formatRp(tx.sellingPrice),
    },
    {
      field: 'hpp',
      label: 'Harga Modal (HPP)',
      before: '-',
      after: formatRp(tx.hpp),
    },
    {
      field: 'profit',
      label: 'Laba Bersih',
      before: '-',
      after: formatRp(tx.profit),
    },
  ];

  return createActivityLogEntry({
    txId: tx.id,
    refNo: tx.refNo,
    domain: 'ppob',
    action: 'dibuat',
    title: 'Transaksi PPOB Dicatat',
    summary: `${tx.packageName} (${tx.targetNumber}) · Jual ${formatRp(
      tx.sellingPrice
    )} · Laba ${formatRp(tx.profit)} · ${formatPaymentLabel(tx.paymentMethod)}${
      originNote ? ` · ${originNote}` : ''
    }`,
    actor,
    changes,
  });
};

export const diffAtmMiniTransactionLogs = (
  prev: AtmMiniTransaction,
  next: AtmMiniTransaction,
  actor: string
): TransactionActivityLogEntry[] => {
  const entries: TransactionActivityLogEntry[] = [];
  const refNo = `EDC-${next.traceNo}`;

  // 1. Status change
  if (prev.status !== next.status) {
    entries.push(
      createActivityLogEntry({
        txId: next.id,
        refNo,
        domain: 'atm_mini',
        action: 'status_diubah',
        title: 'Perubahan Status ATM Mini',
        summary: `${next.bankName} (${next.customerName}) · Status: ${formatStatusLabel(
          prev.status
        )} -> ${formatStatusLabel(next.status)}`,
        actor,
        changes: [
          {
            field: 'status',
            label: 'Status',
            before: formatStatusLabel(prev.status),
            after: formatStatusLabel(next.status),
          },
        ],
      })
    );
  }

  // 2. Nominal / Fee / Financial changes
  const nominalChanges: TransactionActivityChange[] = [];
  if (prev.nominal !== next.nominal) {
    nominalChanges.push({
      field: 'nominal',
      label: 'Nominal Pokok',
      before: formatRp(prev.nominal),
      after: formatRp(next.nominal),
    });
  }
  if (prev.adminEdcFee !== next.adminEdcFee) {
    nominalChanges.push({
      field: 'adminEdcFee',
      label: 'Admin EDC / App',
      before: formatRp(prev.adminEdcFee),
      after: formatRp(next.adminEdcFee),
    });
  }
  if (prev.counterFee !== next.counterFee) {
    nominalChanges.push({
      field: 'counterFee',
      label: 'Jasa Konter',
      before: formatRp(prev.counterFee),
      after: formatRp(next.counterFee),
    });
  }
  if (prev.totalDebited !== next.totalDebited) {
    nominalChanges.push({
      field: 'totalDebited',
      label: 'Total Transaksi',
      before: formatRp(prev.totalDebited),
      after: formatRp(next.totalDebited),
    });
  }
  if (prev.cashHandedOrReceived !== next.cashHandedOrReceived) {
    nominalChanges.push({
      field: 'cashHandedOrReceived',
      label: prev.type === 'tarik_tunai_atm' ? 'Uang Diserahkan' : 'Uang Diterima',
      before: formatRp(prev.cashHandedOrReceived),
      after: formatRp(next.cashHandedOrReceived),
    });
  }
  if ((prev.discount || 0) !== (next.discount || 0)) {
    nominalChanges.push({
      field: 'discount',
      label: 'Diskon',
      before: formatRp(prev.discount || 0),
      after: formatRp(next.discount || 0),
    });
  }

  if (nominalChanges.length > 0) {
    entries.push(
      createActivityLogEntry({
        txId: next.id,
        refNo,
        domain: 'atm_mini',
        action: 'nominal_diubah',
        title: 'Perubahan Nominal ATM Mini',
        summary: nominalChanges.map((c) => `${c.label}: ${c.before} -> ${c.after}`).join(' · '),
        actor,
        changes: nominalChanges,
      })
    );
  }

  // 3. Other metadata changes
  const dataChanges: TransactionActivityChange[] = [];
  if (prev.customerName !== next.customerName) {
    dataChanges.push({
      field: 'customerName',
      label: 'Nama Nasabah',
      before: prev.customerName || '-',
      after: next.customerName || '-',
    });
  }
  if ((prev.targetAccountOrPhone || '') !== (next.targetAccountOrPhone || '')) {
    dataChanges.push({
      field: 'targetAccountOrPhone',
      label: 'No Tujuan / Akun',
      before: prev.targetAccountOrPhone || '-',
      after: next.targetAccountOrPhone || '-',
    });
  }
  if ((prev.paymentMethod || 'tunai') !== (next.paymentMethod || 'tunai')) {
    dataChanges.push({
      field: 'paymentMethod',
      label: 'Metode Bayar',
      before: formatPaymentLabel(prev.paymentMethod),
      after: formatPaymentLabel(next.paymentMethod),
    });
  }
  if ((prev.note || '') !== (next.note || '')) {
    dataChanges.push({
      field: 'note',
      label: 'Catatan',
      before: prev.note || '-',
      after: next.note || '-',
    });
  }

  if (dataChanges.length > 0) {
    entries.push(
      createActivityLogEntry({
        txId: next.id,
        refNo,
        domain: 'atm_mini',
        action: 'data_diubah',
        title: 'Pembaruan Data ATM Mini',
        summary: dataChanges.map((c) => `${c.label}: ${c.before} -> ${c.after}`).join(' · '),
        actor,
        changes: dataChanges,
      })
    );
  }

  return entries;
};

export const diffPpobTransactionLogs = (
  prev: PPOBTransaction,
  next: PPOBTransaction,
  actor: string
): TransactionActivityLogEntry[] => {
  const entries: TransactionActivityLogEntry[] = [];

  // 1. Status change
  if (prev.status !== next.status) {
    entries.push(
      createActivityLogEntry({
        txId: next.id,
        refNo: next.refNo,
        domain: 'ppob',
        action: 'status_diubah',
        title: 'Perubahan Status PPOB',
        summary: `${next.packageName} (${next.targetNumber}) · Status: ${formatStatusLabel(
          prev.status
        )} -> ${formatStatusLabel(next.status)}`,
        actor,
        changes: [
          {
            field: 'status',
            label: 'Status',
            before: formatStatusLabel(prev.status),
            after: formatStatusLabel(next.status),
          },
        ],
      })
    );
  }

  // 2. Nominal changes (Selling price / HPP / Profit / Discount)
  const nominalChanges: TransactionActivityChange[] = [];
  if (prev.sellingPrice !== next.sellingPrice) {
    nominalChanges.push({
      field: 'sellingPrice',
      label: 'Harga Jual',
      before: formatRp(prev.sellingPrice),
      after: formatRp(next.sellingPrice),
    });
  }
  if (prev.hpp !== next.hpp) {
    nominalChanges.push({
      field: 'hpp',
      label: 'Harga Modal (HPP)',
      before: formatRp(prev.hpp),
      after: formatRp(next.hpp),
    });
  }
  if (prev.profit !== next.profit) {
    nominalChanges.push({
      field: 'profit',
      label: 'Laba Bersih',
      before: formatRp(prev.profit),
      after: formatRp(next.profit),
    });
  }
  if ((prev.discount || 0) !== (next.discount || 0)) {
    nominalChanges.push({
      field: 'discount',
      label: 'Diskon',
      before: formatRp(prev.discount || 0),
      after: formatRp(next.discount || 0),
    });
  }

  if (nominalChanges.length > 0) {
    entries.push(
      createActivityLogEntry({
        txId: next.id,
        refNo: next.refNo,
        domain: 'ppob',
        action: 'nominal_diubah',
        title: 'Perubahan Nominal PPOB',
        summary: nominalChanges.map((c) => `${c.label}: ${c.before} -> ${c.after}`).join(' · '),
        actor,
        changes: nominalChanges,
      })
    );
  }

  // 3. Data changes
  const dataChanges: TransactionActivityChange[] = [];
  if (prev.targetNumber !== next.targetNumber) {
    dataChanges.push({
      field: 'targetNumber',
      label: 'Nomor Tujuan / ID',
      before: prev.targetNumber || '-',
      after: next.targetNumber || '-',
    });
  }
  if (prev.customerName !== next.customerName) {
    dataChanges.push({
      field: 'customerName',
      label: 'Nama Pelanggan',
      before: prev.customerName || '-',
      after: next.customerName || '-',
    });
  }
  if (prev.packageName !== next.packageName) {
    dataChanges.push({
      field: 'packageName',
      label: 'Paket / Layanan',
      before: prev.packageName || '-',
      after: next.packageName || '-',
    });
  }
  if (prev.paymentMethod !== next.paymentMethod) {
    dataChanges.push({
      field: 'paymentMethod',
      label: 'Metode Bayar',
      before: formatPaymentLabel(prev.paymentMethod),
      after: formatPaymentLabel(next.paymentMethod),
    });
  }

  if (dataChanges.length > 0) {
    entries.push(
      createActivityLogEntry({
        txId: next.id,
        refNo: next.refNo,
        domain: 'ppob',
        action: 'data_diubah',
        title: 'Pembaruan Data PPOB',
        summary: dataChanges.map((c) => `${c.label}: ${c.before} -> ${c.after}`).join(' · '),
        actor,
        changes: dataChanges,
      })
    );
  }

  return entries;
};

export const buildDebtPaymentActivityLog = (params: {
  txId: string;
  refNo: string;
  domain: 'ppob' | 'atm_mini';
  customerName: string;
  payAmount: number;
  discountAmount: number;
  prevRemain: number;
  newRemain: number;
  actor: string;
}): TransactionActivityLogEntry => {
  const isSettled = params.newRemain === 0;
  const changes: TransactionActivityChange[] = [
    {
      field: 'remainingDebt',
      label: 'Sisa Kasbon',
      before: formatRp(params.prevRemain),
      after: isSettled ? 'Rp 0 (Lunas)' : formatRp(params.newRemain),
    },
  ];
  if (params.payAmount > 0) {
    changes.push({
      field: 'paidAmount',
      label: 'Pembayaran Masuk',
      before: '-',
      after: formatRp(params.payAmount),
    });
  }
  if (params.discountAmount > 0) {
    changes.push({
      field: 'discount',
      label: 'Potongan / Diskon',
      before: '-',
      after: formatRp(params.discountAmount),
    });
  }

  return createActivityLogEntry({
    txId: params.txId,
    refNo: params.refNo,
    domain: params.domain,
    action: 'pembayaran_hutang',
    title: isSettled ? 'Kasbon Lunas Otomatis' : 'Cicilan Kasbon Dicatat',
    summary: `${params.customerName} · Bayar ${formatRp(params.payAmount)}${
      params.discountAmount > 0 ? ` (Diskon ${formatRp(params.discountAmount)})` : ''
    } · Sisa: ${isSettled ? 'Rp 0 (Lunas)' : formatRp(params.newRemain)}`,
    actor: params.actor,
    changes,
  });
};

export const buildTransactionDeletedActivityLog = (params: {
  txId: string;
  refNo: string;
  domain: 'ppob' | 'atm_mini';
  label: string;
  amount: number;
  actor: string;
  reason: string;
}): TransactionActivityLogEntry => {
  return createActivityLogEntry({
    txId: params.txId,
    refNo: params.refNo,
    domain: params.domain,
    action: 'dibatalkan',
    title: params.domain === 'ppob' ? 'Transaksi PPOB Dibatalkan / Dihapus' : 'Transaksi ATM Mini Dibatalkan',
    summary: `${params.label} · Nilai ${formatRp(params.amount)} · ${params.reason}`,
    actor: params.actor,
    changes: [
      {
        field: 'status',
        label: 'Status Akhir',
        before: 'Aktif',
        after: 'Dibatalkan / Dihapus',
      },
    ],
  });
};
