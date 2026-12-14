import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AgencyTransaction,
  AtmMiniTransaction,
  CashMutation,
  DebtRecord,
  POSTransaction,
  PPOBTransaction,
  PrintOrder,
  Product,
  PawnRecord,
  ReportPaperOrientation,
  ReportPeriodPreset,
  ReportSectionId,
  ReturnRecord,
  ServiceTicket,
  ShiftRecord,
  ShiftState,
  StoreProfile,
} from '../types/pos';
import { parseTxDateKey, toLocalDateKey } from './customerAnalytics';
import { computeStockValuation } from './stockValuation';

export interface ReportSectionMeta {
  id: ReportSectionId;
  label: string;
  shortLabel: string;
  description: string;
}

export const ALL_REPORT_SECTIONS: ReportSectionMeta[] = [
  {
    id: 'ringkasan',
    label: 'Ringkasan Eksekutif & Neraca Kas',
    shortLabel: 'Ringkasan',
    description: 'Rekap omzet total, laba jasa, kas laci, saldo digital & aset stok',
  },
  {
    id: 'kasir',
    label: 'Penjualan Kasir POS & Keranjang Besar',
    shortLabel: 'Kasir POS',
    description: 'Nota penjualan barang retail/grosir & gabungan multi-layanan',
  },
  {
    id: 'atm_mini',
    label: 'ATM Mini, EDC, SeaBank, QRIS & E-Wallet',
    shortLabel: 'ATM Mini & QRIS',
    description: 'Tarik tunai, transfer bank, top up e-wallet & transaksi agen',
  },
  {
    id: 'ppob',
    label: 'Pulsa, Paket Data, Token PLN & PPOB',
    shortLabel: 'Pulsa & PPOB',
    description: 'Transaksi pulsa, kuota, token listrik, tagihan & margin laba',
  },
  {
    id: 'service',
    label: 'Service HP & Reparasi',
    shortLabel: 'Service HP',
    description: 'Antrean unit, perbaikan, biaya sparepart, jasa teknisi & garansi',
  },
  {
    id: 'percetakan',
    label: 'Percetakan, Fotokopi & Cetak',
    shortLabel: 'Percetakan',
    description: 'Order print dokumen, foto, banner, jilid, DP & pelunasan',
  },
  {
    id: 'gadai',
    label: 'Gadai Barang & Pinjaman Jaminan',
    shortLabel: 'Gadai Barang',
    description: 'Data pinjaman jaminan, biaya jasa gadai & status tebusan',
  },
  {
    id: 'kas_harian',
    label: 'Buku Arus Kas Harian & Mutasi Laci',
    shortLabel: 'Kas & Mutasi',
    description: 'Catatan uang masuk, pengeluaran, belanja stok & saldo laci berjalan',
  },
  {
    id: 'stok',
    label: 'Inventaris Stok, HPP & Aset Gudang',
    shortLabel: 'Stok & HPP',
    description: 'Daftar produk aktif, stok menipis, nilai modal HPP & potensi omzet',
  },
  {
    id: 'hutang_retur',
    label: 'Catatan Piutang Kasbon & Retur Supplier',
    shortLabel: 'Hutang & Retur',
    description: 'Daftar piutang pelanggan belum lunas/lunas & klaim retur barang',
  },
  {
    id: 'shift',
    label: 'Riwayat Tutup Kasir & Shift Petugas',
    shortLabel: 'Riwayat Shift',
    description: 'Rekap serah terima kas, selisih fisik vs sistem & setoran shift',
  },
];

export const DEFAULT_ALL_SECTION_IDS: ReportSectionId[] = ALL_REPORT_SECTIONS.map((s) => s.id);

export interface ComprehensiveReportInput {
  storeProfile: StoreProfile;
  shift: ShiftState;
  drawerCashBalance: number;
  digitalBalance: number;
  products: Product[];
  transactions: POSTransaction[];
  atmMiniTransactions: AtmMiniTransaction[];
  agencyTransactions: AgencyTransaction[];
  ppobTransactions: PPOBTransaction[];
  services: ServiceTicket[];
  printOrders: PrintOrder[];
  pawns?: PawnRecord[];
  mutations: CashMutation[];
  debts: DebtRecord[];
  returns: ReturnRecord[];
  shiftHistory: ShiftRecord[];
  selectedSections: ReportSectionId[];
  periodPreset: ReportPeriodPreset;
  weekAnchorDate?: string; // YYYY-MM-DD (picks Monday-Sunday week containing this date)
  selectedMonth?: string; // YYYY-MM
  selectedYear?: string; // YYYY
  customStartDate?: string;
  customEndDate?: string;
  searchQuery?: string;
  includeCharts?: boolean;
}

export interface ReportTableSection {
  id: ReportSectionId;
  title: string;
  subtitle: string;
  headers: string[];
  rows: string[][];
  footerRow?: string[];
  rightAlignCols?: number[];
  emptyMessage: string;
}

export interface ReportChartTrendPoint {
  key: string;
  label: string;
  subLabel?: string;
  omzet: number;
  laba: number;
  count: number;
}

export interface ReportChartSlice {
  id: string;
  label: string;
  value: number;
  profit: number;
  count: number;
  sharePct: number;
  colorHex: string;
  rgb: [number, number, number];
}

export interface ReportPaymentMixItem {
  id: string;
  label: string;
  amount: number;
  count: number;
  sharePct: number;
  colorHex: string;
  rgb: [number, number, number];
}

export interface ReportChartsData {
  trendTitle: string;
  trendSubtitle: string;
  trendPoints: ReportChartTrendPoint[];
  sectorSlices: ReportChartSlice[];
  totalSectorRevenue: number;
  paymentMix: ReportPaymentMixItem[];
  totalPaymentAmount: number;
  cashFlowSummary: {
    inflow: number;
    outflow: number;
    net: number;
  };
}

export interface ComprehensiveReportData {
  generatedAtLabel: string;
  periodPreset: ReportPeriodPreset;
  periodLabel: string;
  periodFileSlug: string;
  startDateKey: string | null;
  endDateKey: string | null;
  storeName: string;
  storeSubtitle: string;
  storeAddress: string;
  storePhone: string;
  cashierSummary: string;
  summaryMetrics: Array<{
    label: string;
    value: string;
    detail: string;
  }>;
  divisionBreakdownRows: string[][];
  charts: ReportChartsData;
  sections: ReportTableSection[];
  totalIncludedRecords: number;
}

const INDONESIAN_MONTHS: Record<string, string> = {
  jan: '01',
  januari: '01',
  feb: '02',
  februari: '02',
  mar: '03',
  maret: '03',
  apr: '04',
  april: '04',
  mei: '05',
  may: '05',
  jun: '06',
  juni: '06',
  jul: '07',
  juli: '07',
  agu: '08',
  ags: '08',
  agustus: '08',
  aug: '08',
  sep: '09',
  sept: '09',
  september: '09',
  okt: '10',
  oktober: '10',
  oct: '10',
  nov: '11',
  november: '11',
  des: '12',
  desember: '12',
  dec: '12',
};

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const FULL_MONTH_NAMES = [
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
];

const SHORT_DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function extractFlexibleDateKey(raw?: string): string | null {
  if (!raw) return null;
  const direct = parseTxDateKey(raw);
  if (direct) return direct;

  const indMatch = raw
    .toLowerCase()
    .match(/(\d{1,2})\s+([a-z]{3,12})\s+(\d{4})/);
  if (indMatch) {
    const day = indMatch[1].padStart(2, '0');
    const month = INDONESIAN_MONTHS[indMatch[2]];
    const year = indMatch[3];
    if (month) return `${year}-${month}-${day}`;
  }

  return null;
}

function extractHourFromRawDate(raw?: string): number | null {
  if (!raw) return null;
  const isoMatch = raw.match(/T(\d{2}):\d{2}/);
  if (isoMatch) {
    const h = Number(isoMatch[1]);
    return Number.isFinite(h) ? h : null;
  }
  const timeMatch = raw.match(/\b([01]?\d|2[0-3])[:.](\d{2})\b/);
  if (timeMatch) {
    const h = Number(timeMatch[1]);
    return Number.isFinite(h) ? h : null;
  }
  return null;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n));
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatShortIndoDate(dateKey: string): string {
  const dt = parseDateKeyLocal(dateKey);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mmm = SHORT_MONTH_NAMES[dt.getMonth()] || '';
  return `${dd} ${mmm}`;
}

export function resolvePeriodRange(
  preset: ReportPeriodPreset,
  options?: {
    weekAnchorDate?: string;
    selectedMonth?: string;
    selectedYear?: string;
    customStart?: string;
    customEnd?: string;
  }
): { startKey: string | null; endKey: string | null; label: string; slug: string } {
  const now = new Date();
  const todayKey = toLocalDateKey(now);

  if (preset === 'hari_ini') {
    return {
      startKey: todayKey,
      endKey: todayKey,
      label: `Harian (${now.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })})`,
      slug: `Harian_${todayKey}`,
    };
  }

  if (preset === 'mingguan') {
    const anchorStr =
      options?.weekAnchorDate && /^\d{4}-\d{2}-\d{2}$/.test(options.weekAnchorDate)
        ? options.weekAnchorDate
        : todayKey;
    const anchor = parseDateKeyLocal(anchorStr);
    const dayOfWeek = anchor.getDay(); // 0=Sun, 1=Mon...
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(anchor);
    monday.setDate(anchor.getDate() + diffToMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const startKey = toLocalDateKey(monday);
    const endKey = toLocalDateKey(sunday);
    return {
      startKey,
      endKey,
      label: `Mingguan (${formatShortIndoDate(startKey)} - ${formatShortIndoDate(endKey)} ${sunday.getFullYear()})`,
      slug: `Mingguan_${startKey}_sd_${endKey}`,
    };
  }

  if (preset === 'bulanan') {
    const fallbackMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const ym =
      options?.selectedMonth && /^\d{4}-\d{2}$/.test(options.selectedMonth)
        ? options.selectedMonth
        : fallbackMonth;
    const [yStr, mStr] = ym.split('-');
    const yearNum = Number(yStr);
    const monthNum = Number(mStr); // 1-12
    const firstDay = new Date(yearNum, monthNum - 1, 1);
    const lastDay = new Date(yearNum, monthNum, 0);
    const startKey = toLocalDateKey(firstDay);
    const endKey = toLocalDateKey(lastDay);
    const monthLabel = FULL_MONTH_NAMES[monthNum - 1] || mStr;

    return {
      startKey,
      endKey,
      label: `Bulanan (${monthLabel} ${yearNum})`,
      slug: `Bulanan_${ym}`,
    };
  }

  if (preset === 'tahunan') {
    const yr =
      options?.selectedYear && /^\d{4}$/.test(options.selectedYear)
        ? options.selectedYear
        : String(now.getFullYear());
    return {
      startKey: `${yr}-01-01`,
      endKey: `${yr}-12-31`,
      label: `Tahunan (Tahun ${yr})`,
      slug: `Tahunan_${yr}`,
    };
  }

  if (preset === 'kustom') {
    const startKey =
      options?.customStart && options.customStart.trim() ? options.customStart.trim() : null;
    const endKey =
      options?.customEnd && options.customEnd.trim() ? options.customEnd.trim() : null;
    return {
      startKey,
      endKey,
      label:
        startKey && endKey
          ? `Periode ${startKey} s/d ${endKey}`
          : startKey
          ? `Mulai ${startKey}`
          : endKey
          ? `Sampai ${endKey}`
          : 'Periode Kustom',
      slug: `Kustom_${startKey || 'awal'}_${endKey || 'akhir'}`,
    };
  }

  return {
    startKey: null,
    endKey: null,
    label: 'Semua Data (Keseluruhan)',
    slug: `Semua_Data_${todayKey}`,
  };
}

function isWithinDateRange(
  rawDate: string | undefined,
  startKey: string | null,
  endKey: string | null
): boolean {
  if (!startKey && !endKey) return true;
  const key = extractFlexibleDateKey(rawDate);
  if (!key) return true;
  if (startKey && key < startKey) return false;
  if (endKey && key > endKey) return false;
  return true;
}

export const rp = (val: number): string => {
  const clean = Number.isFinite(val) ? Math.round(val) : 0;
  return `Rp ${clean.toLocaleString('id-ID')}`;
};

export const rpCompact = (val: number): string => {
  const clean = Number.isFinite(val) ? Math.round(val) : 0;
  const abs = Math.abs(clean);
  const sign = clean < 0 ? '-' : '';
  if (abs === 0) return '0';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)} rb`;
  }
  return `${sign}${abs}`;
};

const shortText = (val: string | undefined, max = 56): string => {
  if (!val) return '-';
  const clean = val.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
};

const matchesQuery = (q: string, fields: Array<string | number | undefined>): boolean => {
  if (!q) return true;
  const hay = fields
    .filter((f) => f !== undefined && f !== null)
    .map((f) => String(f).toLowerCase())
    .join(' ');
  return hay.includes(q);
};

interface NormalizedRevenueEvent {
  rawDate: string;
  dateKey: string | null;
  omzet: number;
  laba: number;
}

function buildTrendChartData(
  preset: ReportPeriodPreset,
  startKey: string | null,
  endKey: string | null,
  events: NormalizedRevenueEvent[]
): { trendTitle: string; trendSubtitle: string; trendPoints: ReportChartTrendPoint[] } {
  const points: ReportChartTrendPoint[] = [];

  if (preset === 'mingguan' && startKey) {
    const startDt = parseDateKeyLocal(startKey);
    const map = new Map<string, ReportChartTrendPoint>();

    for (let i = 0; i < 7; i++) {
      const d = new Date(startDt);
      d.setDate(startDt.getDate() + i);
      const key = toLocalDateKey(d);
      const dayLabel = SHORT_DAY_NAMES[d.getDay()];
      const subLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      const pt: ReportChartTrendPoint = { key, label: dayLabel, subLabel, omzet: 0, laba: 0, count: 0 };
      points.push(pt);
      map.set(key, pt);
    }

    events.forEach((ev) => {
      if (!ev.dateKey) return;
      const target = map.get(ev.dateKey);
      if (target) {
        target.omzet += ev.omzet;
        target.laba += ev.laba;
        target.count += 1;
      }
    });

    return {
      trendTitle: 'Diagram Batang Mingguan: Omzet vs Estimasi Laba (Senin - Minggu)',
      trendSubtitle: `Distribusi harian ${formatShortIndoDate(startKey)} s/d ${formatShortIndoDate(endKey || startKey)}`,
      trendPoints: points,
    };
  }

  if (preset === 'bulanan' && startKey && endKey) {
    const startDt = parseDateKeyLocal(startKey);
    const endDt = parseDateKeyLocal(endKey);
    const lastDom = endDt.getDate();
    const monthIndex = startDt.getMonth();
    const yearNum = startDt.getFullYear();

    const weekRanges: Array<{ key: string; label: string; subLabel: string; minD: number; maxD: number }> = [
      { key: 'W1', label: 'Mgg 1', subLabel: 'Tgl 1-7', minD: 1, maxD: 7 },
      { key: 'W2', label: 'Mgg 2', subLabel: 'Tgl 8-14', minD: 8, maxD: 14 },
      { key: 'W3', label: 'Mgg 3', subLabel: 'Tgl 15-21', minD: 15, maxD: 21 },
      { key: 'W4', label: 'Mgg 4', subLabel: 'Tgl 22-28', minD: 22, maxD: 28 },
    ];
    if (lastDom >= 29) {
      weekRanges.push({
        key: 'W5',
        label: 'Mgg 5',
        subLabel: lastDom === 29 ? 'Tgl 29' : `Tgl 29-${lastDom}`,
        minD: 29,
        maxD: lastDom,
      });
    }

    weekRanges.forEach((w) => {
      points.push({ key: w.key, label: w.label, subLabel: w.subLabel, omzet: 0, laba: 0, count: 0 });
    });

    events.forEach((ev) => {
      if (!ev.dateKey) return;
      const dom = Number(ev.dateKey.slice(8, 10));
      const idx = dom <= 7 ? 0 : dom <= 14 ? 1 : dom <= 21 ? 2 : dom <= 28 ? 3 : 4;
      const target = points[idx];
      if (target) {
        target.omzet += ev.omzet;
        target.laba += ev.laba;
        target.count += 1;
      }
    });

    return {
      trendTitle: `Diagram Batang Bulanan: Omzet vs Laba (${FULL_MONTH_NAMES[monthIndex]} ${yearNum})`,
      trendSubtitle: 'Rekap performa per pekan dalam bulan terpilih',
      trendPoints: points,
    };
  }

  if (preset === 'tahunan' && startKey) {
    const yr = startKey.slice(0, 4);
    for (let m = 0; m < 12; m++) {
      const mKey = `${yr}-${String(m + 1).padStart(2, '0')}`;
      points.push({
        key: mKey,
        label: SHORT_MONTH_NAMES[m],
        subLabel: yr,
        omzet: 0,
        laba: 0,
        count: 0,
      });
    }

    events.forEach((ev) => {
      if (!ev.dateKey || !ev.dateKey.startsWith(yr)) return;
      const mIdx = Number(ev.dateKey.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        points[mIdx].omzet += ev.omzet;
        points[mIdx].laba += ev.laba;
        points[mIdx].count += 1;
      }
    });

    return {
      trendTitle: `Diagram Batang Tahunan: Tren Omzet & Laba Jan - Des ${yr}`,
      trendSubtitle: 'Perbandingan performa 12 bulan penuh',
      trendPoints: points,
    };
  }

  if (preset === 'hari_ini') {
    const blocks = [
      { key: 'pagi', label: 'Pagi', subLabel: '00-11' },
      { key: 'siang', label: 'Siang', subLabel: '11-15' },
      { key: 'sore', label: 'Sore', subLabel: '15-18' },
      { key: 'malam', label: 'Malam', subLabel: '18-24' },
    ];
    blocks.forEach((b) => points.push({ ...b, omzet: 0, laba: 0, count: 0 }));

    events.forEach((ev) => {
      const hour = extractHourFromRawDate(ev.rawDate);
      const idx =
        hour === null ? 1 : hour < 11 ? 0 : hour < 15 ? 1 : hour < 18 ? 2 : 3;
      points[idx].omzet += ev.omzet;
      points[idx].laba += ev.laba;
      points[idx].count += 1;
    });

    return {
      trendTitle: 'Diagram Batang Harian: Sebaran Omzet & Laba Hari Ini',
      trendSubtitle: 'Berdasarkan sesi waktu pagi, siang, sore & malam',
      trendPoints: points,
    };
  }

  // 'semua' or 'kustom' -> smartly group by Month if > 14 distinct days, otherwise by Day
  const distinctDays = Array.from(
    new Set(events.map((e) => e.dateKey).filter((k): k is string => Boolean(k)))
  ).sort();

  const groupByMonth = distinctDays.length > 14;
  const bucketMap = new Map<string, ReportChartTrendPoint>();

  events.forEach((ev) => {
    const dk = ev.dateKey;
    if (!dk) return;
    const key = groupByMonth ? dk.slice(0, 7) : dk;
    let pt = bucketMap.get(key);
    if (!pt) {
      if (groupByMonth) {
        const y = key.slice(2, 4);
        const m = Number(key.slice(5, 7)) - 1;
        pt = {
          key,
          label: `${SHORT_MONTH_NAMES[m] || key.slice(5, 7)} '${y}`,
          omzet: 0,
          laba: 0,
          count: 0,
        };
      } else {
        pt = {
          key,
          label: `${dk.slice(8, 10)}/${dk.slice(5, 7)}`,
          subLabel: dk.slice(0, 4),
          omzet: 0,
          laba: 0,
          count: 0,
        };
      }
      bucketMap.set(key, pt);
    }
    pt.omzet += ev.omzet;
    pt.laba += ev.laba;
    pt.count += 1;
  });

  const sorted = Array.from(bucketMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-12);

  if (sorted.length === 0) {
    sorted.push({ key: 'empty', label: 'Belum Ada', omzet: 0, laba: 0, count: 0 });
  }

  return {
    trendTitle: groupByMonth
      ? 'Diagram Batang Tren Bulanan: Omzet vs Estimasi Laba'
      : 'Diagram Batang Tren Harian: Omzet vs Estimasi Laba',
    trendSubtitle: groupByMonth
      ? 'Akumulasi omzet & laba per bulan'
      : 'Akumulasi omzet & laba per tanggal transaksi',
    trendPoints: sorted,
  };
}

export function buildComprehensiveReportData(
  input: ComprehensiveReportInput
): ComprehensiveReportData {
  const { startKey, endKey, label: periodLabel, slug: periodFileSlug } = resolvePeriodRange(
    input.periodPreset,
    {
      weekAnchorDate: input.weekAnchorDate,
      selectedMonth: input.selectedMonth,
      selectedYear: input.selectedYear,
      customStart: input.customStartDate,
      customEnd: input.customEndDate,
    }
  );
  const q = (input.searchQuery || '').trim().toLowerCase();
  const activeSet = new Set<ReportSectionId>(
    input.selectedSections.length > 0 ? input.selectedSections : DEFAULT_ALL_SECTION_IDS
  );

  // Filter each dataset consistently
  const posTxs = input.transactions.filter(
    (t) =>
      isWithinDateRange(t.date, startKey, endKey) &&
      matchesQuery(q, [
        t.invoiceNo,
        t.customerName,
        t.cashier,
        t.paymentMethod,
        t.items.map((i) => i.product.name).join(' '),
      ])
  );

  const atmTxs = input.atmMiniTransactions.filter(
    (t) =>
      isWithinDateRange(t.date, startKey, endKey) &&
      matchesQuery(q, [
        t.traceNo,
        t.bankName,
        t.customerName,
        t.targetAccountOrPhone,
        t.cardType,
        t.type,
        t.note,
      ])
  );

  const agencyTxs = input.agencyTransactions.filter(
    (t) =>
      isWithinDateRange(t.date, startKey, endKey) &&
      matchesQuery(q, [t.refNo, t.provider, t.customerName, t.targetNumber, t.type])
  );

  const ppobTxs = input.ppobTransactions.filter(
    (t) =>
      isWithinDateRange(t.date, startKey, endKey) &&
      matchesQuery(q, [
        t.refNo,
        t.provider,
        t.packageName,
        t.targetNumber,
        t.customerName,
        t.category,
      ])
  );

  const srvList = input.services.filter(
    (s) =>
      isWithinDateRange(s.dateIn, startKey, endKey) &&
      matchesQuery(q, [
        s.id,
        s.customerName,
        s.customerPhone,
        s.deviceModel,
        s.problemDescription,
        s.technicianName,
        s.status,
      ])
  );

  const printList = input.printOrders.filter(
    (p) =>
      isWithinDateRange(p.date, startKey, endKey) &&
      matchesQuery(q, [
        p.id,
        p.customerName,
        p.customerPhone,
        p.status,
        p.items.map((i) => i.serviceName).join(' '),
      ])
  );

  const mutationList = input.mutations.filter(
    (m) =>
      isWithinDateRange(m.timestamp, startKey, endKey) &&
      matchesQuery(q, [m.description, m.category, m.recordedBy, m.paymentMethod, m.amount])
  );

  const productList = input.products.filter((p) =>
    matchesQuery(q, [p.sku, p.name, p.category, p.barcode, p.unit])
  );

  const debtList = input.debts.filter(
    (d) =>
      (input.periodPreset === 'semua' ||
        d.status !== 'lunas' ||
        isWithinDateRange(d.date, startKey, endKey) ||
        (d.paidOffAt ? isWithinDateRange(d.paidOffAt, startKey, endKey) : false)) &&
      matchesQuery(q, [d.invoiceOrRef, d.customerName, d.customerPhone, d.status, d.note])
  );

  const returnList = input.returns.filter(
    (r) =>
      (input.periodPreset === 'semua' || isWithinDateRange(r.date, startKey, endKey)) &&
      matchesQuery(q, [r.returNo, r.productName, r.sku, r.supplierName, r.reason, r.status])
  );

  const shiftList = input.shiftHistory.filter(
    (sh) =>
      (input.periodPreset === 'semua' ||
        isWithinDateRange(sh.endTime || sh.startTime, startKey, endKey)) &&
      matchesQuery(q, [sh.shiftName, sh.cashierName, sh.note, sh.closeType])
  );

  const pawnList = (input.pawns || []).filter(
    (pw) =>
      (input.periodPreset === 'semua' ||
        pw.status === 'aktif' ||
        pw.status === 'diperpanjang' ||
        isWithinDateRange(pw.date, startKey, endKey)) &&
      matchesQuery(q, [
        pw.pawnCode,
        pw.customerName,
        pw.customerPhone,
        pw.itemName,
        pw.itemCategory,
        pw.itemSpecOrImei,
        pw.status,
        pw.note,
      ])
  );

  // Executive Financial Aggregates
  const posProfitForTx = (t: POSTransaction) => {
    const cost = t.items.reduce(
      (s, it) => s + (Number(it.product.hpp) || 0) * (Number(it.quantity) || 0),
      0
    );
    return Math.max(0, (t.total || 0) - cost);
  };

  const posOmzet = posTxs.reduce((acc, t) => acc + (t.total || 0), 0);
  const posProfit = posTxs.reduce((acc, t) => acc + posProfitForTx(t), 0);

  const atmSuccess = atmTxs.filter((t) => t.status === 'sukses');
  const agencySuccess = agencyTxs.filter((t) => t.status === 'sukses');
  const atmNominalTotal =
    atmSuccess.reduce((acc, t) => acc + (t.nominal || 0), 0) +
    agencySuccess.reduce((acc, t) => acc + (t.nominal || 0), 0);
  const atmProfitTotal =
    atmSuccess.reduce((acc, t) => acc + (t.counterFee || 0), 0) +
    agencySuccess.reduce((acc, t) => acc + (t.counterFee || 0), 0);

  const ppobSuccess = ppobTxs.filter((t) => t.status !== 'gagal');
  const ppobOmzet = ppobSuccess.reduce((acc, t) => acc + (t.sellingPrice || 0), 0);
  const ppobProfit = ppobSuccess.reduce((acc, t) => acc + (t.profit || 0), 0);

  const serviceRevenue = srvList.reduce((acc, s) => acc + (s.totalCost || 0), 0);
  const serviceLaborProfit = srvList.reduce((acc, s) => acc + (s.laborFee || 0), 0);

  const printRevenue = printList.reduce((acc, p) => acc + (p.totalAmount || 0), 0);
  const printProfitEst = Math.round(printRevenue * 0.65);

  const mutMasukTunai = mutationList
    .filter((m) => m.type === 'masuk' && m.paymentMethod === 'tunai')
    .reduce((acc, m) => acc + m.amount, 0);
  const mutKeluarTunai = mutationList
    .filter((m) => m.type === 'keluar' && m.paymentMethod === 'tunai')
    .reduce((acc, m) => acc + m.amount, 0);
  const mutNonTunai = mutationList
    .filter((m) => m.type === 'masuk' && m.paymentMethod === 'non_tunai')
    .reduce((acc, m) => acc + m.amount, 0);

  const totalCashInflow = mutationList
    .filter((m) => m.type === 'masuk')
    .reduce((acc, m) => acc + m.amount, 0);
  const totalCashOutflow = mutationList
    .filter((m) => m.type === 'keluar')
    .reduce((acc, m) => acc + m.amount, 0);

  const stockVal = computeStockValuation(productList);
  const outstandingDebtTotal = debtList
    .filter((d) => d.status !== 'lunas')
    .reduce((acc, d) => acc + (d.remainingAmount || 0), 0);

  const totalGrossTurnover = posOmzet + ppobOmzet + serviceRevenue + printRevenue + atmProfitTotal;
  const totalEstimatedProfit =
    posProfit + atmProfitTotal + ppobProfit + serviceLaborProfit + printProfitEst;

  // Build Chart Series Events
  const revenueEvents: NormalizedRevenueEvent[] = [
    ...posTxs.map((t) => ({
      rawDate: t.date,
      dateKey: extractFlexibleDateKey(t.date),
      omzet: t.total || 0,
      laba: posProfitForTx(t),
    })),
    ...atmSuccess.map((t) => ({
      rawDate: t.date,
      dateKey: extractFlexibleDateKey(t.date),
      omzet: t.counterFee || 0,
      laba: t.counterFee || 0,
    })),
    ...agencySuccess.map((t) => ({
      rawDate: t.date,
      dateKey: extractFlexibleDateKey(t.date),
      omzet: t.counterFee || 0,
      laba: t.counterFee || 0,
    })),
    ...ppobSuccess.map((t) => ({
      rawDate: t.date,
      dateKey: extractFlexibleDateKey(t.date),
      omzet: t.sellingPrice || 0,
      laba: t.profit || 0,
    })),
    ...srvList.map((s) => ({
      rawDate: s.dateIn,
      dateKey: extractFlexibleDateKey(s.dateIn),
      omzet: s.totalCost || 0,
      laba: s.laborFee || 0,
    })),
    ...printList.map((p) => ({
      rawDate: p.date,
      dateKey: extractFlexibleDateKey(p.date),
      omzet: p.totalAmount || 0,
      laba: Math.round((p.totalAmount || 0) * 0.65),
    })),
  ];

  const { trendTitle, trendSubtitle, trendPoints } = buildTrendChartData(
    input.periodPreset,
    startKey,
    endKey,
    revenueEvents
  );

  // Sector Slices (Donut Chart)
  const rawSectors: Array<Omit<ReportChartSlice, 'sharePct'>> = [
    {
      id: 'kasir',
      label: 'Kasir POS & Grosir',
      value: posOmzet,
      profit: posProfit,
      count: posTxs.length,
      colorHex: '#0d9488',
      rgb: [13, 148, 136],
    },
    {
      id: 'ppob',
      label: 'Pulsa, Data & PPOB',
      value: ppobOmzet,
      profit: ppobProfit,
      count: ppobSuccess.length,
      colorHex: '#2563eb',
      rgb: [37, 99, 235],
    },
    {
      id: 'service',
      label: 'Service HP & Teknisi',
      value: serviceRevenue,
      profit: serviceLaborProfit,
      count: srvList.length,
      colorHex: '#f59e0b',
      rgb: [245, 158, 11],
    },
    {
      id: 'percetakan',
      label: 'Percetakan & Fotokopi',
      value: printRevenue,
      profit: printProfitEst,
      count: printList.length,
      colorHex: '#e11d48',
      rgb: [225, 29, 72],
    },
    {
      id: 'atm_mini',
      label: 'Jasa ATM / QRIS / SeaBank',
      value: atmProfitTotal,
      profit: atmProfitTotal,
      count: atmSuccess.length + agencySuccess.length,
      colorHex: '#10b981',
      rgb: [16, 185, 129],
    },
  ];
  const totalSectorRevenue = rawSectors.reduce((s, x) => s + x.value, 0);
  const sectorSlices: ReportChartSlice[] = rawSectors.map((s) => ({
    ...s,
    sharePct: totalSectorRevenue > 0 ? Math.round((s.value / totalSectorRevenue) * 1000) / 10 : 0,
  }));

  // Payment Mix Bar Data
  const payTotals: Record<'tunai' | 'qris' | 'transfer' | 'hutang', { amount: number; count: number }> = {
    tunai: { amount: 0, count: 0 },
    qris: { amount: 0, count: 0 },
    transfer: { amount: 0, count: 0 },
    hutang: { amount: 0, count: 0 },
  };

  posTxs.forEach((t) => {
    const m = t.paymentMethod || 'tunai';
    payTotals[m].amount += t.total || 0;
    payTotals[m].count += 1;
  });
  ppobSuccess.forEach((t) => {
    const m = t.paymentMethod || 'tunai';
    payTotals[m].amount += t.sellingPrice || 0;
    payTotals[m].count += 1;
  });
  printList.forEach((p) => {
    const m = p.paymentMethod || 'tunai';
    payTotals[m].amount += p.totalAmount || 0;
    payTotals[m].count += 1;
  });
  atmSuccess.forEach((a) => {
    const m = a.paymentMethod || 'tunai';
    payTotals[m].amount += a.counterFee || 0;
    payTotals[m].count += 1;
  });
  agencySuccess.forEach((ag) => {
    const m = ag.paymentMethod === 'transfer' ? 'transfer' : 'tunai';
    payTotals[m].amount += ag.counterFee || 0;
    payTotals[m].count += 1;
  });

  const totalPaymentAmount =
    payTotals.tunai.amount +
    payTotals.qris.amount +
    payTotals.transfer.amount +
    payTotals.hutang.amount;

  const paymentMix: ReportPaymentMixItem[] = [
    {
      id: 'tunai',
      label: 'Tunai (Cash)',
      amount: payTotals.tunai.amount,
      count: payTotals.tunai.count,
      sharePct:
        totalPaymentAmount > 0
          ? Math.round((payTotals.tunai.amount / totalPaymentAmount) * 1000) / 10
          : 0,
      colorHex: '#10b981',
      rgb: [16, 185, 129],
    },
    {
      id: 'qris',
      label: 'QRIS Statis/Dinamis',
      amount: payTotals.qris.amount,
      count: payTotals.qris.count,
      sharePct:
        totalPaymentAmount > 0
          ? Math.round((payTotals.qris.amount / totalPaymentAmount) * 1000) / 10
          : 0,
      colorHex: '#0284c7',
      rgb: [2, 132, 199],
    },
    {
      id: 'transfer',
      label: 'Transfer / SeaBank',
      amount: payTotals.transfer.amount,
      count: payTotals.transfer.count,
      sharePct:
        totalPaymentAmount > 0
          ? Math.round((payTotals.transfer.amount / totalPaymentAmount) * 1000) / 10
          : 0,
      colorHex: '#7c3aed',
      rgb: [124, 58, 237],
    },
    {
      id: 'hutang',
      label: 'Kasbon / Piutang',
      amount: payTotals.hutang.amount,
      count: payTotals.hutang.count,
      sharePct:
        totalPaymentAmount > 0
          ? Math.round((payTotals.hutang.amount / totalPaymentAmount) * 1000) / 10
          : 0,
      colorHex: '#ef4444',
      rgb: [239, 68, 68],
    },
  ];

  const summaryMetrics = [
    {
      label: 'Omzet Usaha (POS + Jasa)',
      value: rp(totalGrossTurnover),
      detail: `${posTxs.length + ppobSuccess.length + srvList.length + printList.length} transaksi utama`,
    },
    {
      label: 'Estimasi Laba Kotor',
      value: rp(totalEstimatedProfit),
      detail: 'POS + Jasa ATM + Laba PPOB + Service',
    },
    {
      label: 'Saldo Kas Fisik Laci',
      value: rp(input.drawerCashBalance),
      detail: `Masuk ${rp(mutMasukTunai)} · Keluar ${rp(mutKeluarTunai)}`,
    },
    {
      label: 'Saldo Rekening Digital',
      value: rp(input.digitalBalance),
      detail: `Perputaran ATM/QRIS ${rp(atmNominalTotal)}`,
    },
    {
      label: 'Aset Modal Stok (HPP)',
      value: rp(stockVal.totalAssetHpp),
      detail: `${stockVal.totalProducts} SKU · ${stockVal.totalUnits.toLocaleString('id-ID')} unit`,
    },
    {
      label: 'Piutang / Kasbon Aktif',
      value: rp(outstandingDebtTotal),
      detail: `${debtList.filter((d) => d.status !== 'lunas').length} pelanggan belum lunas`,
    },
  ];

  const divisionBreakdownRows: string[][] = [
    [
      '1. Penjualan Kasir POS & Keranjang',
      String(posTxs.length),
      rp(posOmzet),
      rp(posProfit),
      'Penjualan barang & paket grosir',
    ],
    [
      '2. ATM Mini, SeaBank, QRIS & E-Wallet',
      String(atmSuccess.length + agencySuccess.length),
      rp(atmNominalTotal),
      rp(atmProfitTotal),
      'Perputaran tarik/transfer & laba jasa',
    ],
    [
      '3. Pulsa, Paket Data, PLN & PPOB',
      String(ppobSuccess.length),
      rp(ppobOmzet),
      rp(ppobProfit),
      `Modal HPP ${rp(ppobSuccess.reduce((a, b) => a + b.hpp, 0))}`,
    ],
    [
      '4. Service HP & Reparasi',
      String(srvList.length),
      rp(serviceRevenue),
      rp(serviceLaborProfit),
      `${srvList.filter((s) => s.status === 'selesai' || s.status === 'diambil').length} selesai/diambil`,
    ],
    [
      '5. Percetakan, Print & Fotokopi',
      String(printList.length),
      rp(printRevenue),
      rp(printProfitEst),
      `DP masuk ${rp(printList.reduce((a, p) => a + (p.downPayment || 0), 0))}`,
    ],
    [
      '6. Arus Kas Non-Tunai / QRIS',
      String(mutationList.filter((m) => m.paymentMethod === 'non_tunai').length),
      rp(mutNonTunai),
      '-',
      'Mutasi rekening / QRIS masuk',
    ],
  ];

  const sections: ReportTableSection[] = [];

  if (activeSet.has('kasir')) {
    sections.push({
      id: 'kasir',
      title: 'Penjualan Kasir POS & Keranjang Besar',
      subtitle: `${posTxs.length} nota transaksi · Total ${rp(posOmzet)}`,
      headers: ['No. Nota', 'Waktu', 'Kasir', 'Pelanggan', 'Rincian Item', 'Metode', 'Total'],
      rows: posTxs.map((t) => [
        t.invoiceNo,
        shortText(t.date, 22),
        shortText(t.cashier, 18),
        shortText(t.customerName, 20),
        shortText(
          t.items.map((i) => `${i.product.name} (${i.quantity}x)`).join(', '),
          44
        ),
        t.paymentMethod.toUpperCase(),
        rp(t.total),
      ]),
      footerRow: ['TOTAL', '', `${posTxs.length} Nota`, '', '', '', rp(posOmzet)],
      rightAlignCols: [6],
      emptyMessage: 'Tidak ada transaksi Kasir POS pada periode/filter ini.',
    });
  }

  if (activeSet.has('atm_mini')) {
    const combinedAtmRows: string[][] = [
      ...atmTxs.map((t) => [
        t.traceNo,
        shortText(t.date, 20),
        shortText(`${t.bankName} (${t.cardType})`, 26),
        shortText(t.customerName, 20),
        shortText(t.targetAccountOrPhone || t.cardNumberMasked, 22),
        rp(t.nominal),
        rp(t.counterFee),
        t.status.toUpperCase(),
      ]),
      ...agencyTxs.map((t) => [
        t.refNo,
        shortText(t.date, 20),
        shortText(`${t.provider} (${t.type.replace(/_/g, ' ')})`, 26),
        shortText(t.customerName, 20),
        shortText(t.targetNumber, 22),
        rp(t.nominal),
        rp(t.counterFee),
        t.status.toUpperCase(),
      ]),
    ];

    sections.push({
      id: 'atm_mini',
      title: 'ATM Mini, SeaBank, Tarik Tunai QRIS & E-Wallet',
      subtitle: `${combinedAtmRows.length} transaksi · Nominal ${rp(atmNominalTotal)} · Laba Jasa ${rp(atmProfitTotal)}`,
      headers: ['Trace / Ref', 'Waktu', 'Bank / Layanan', 'Nasabah', 'Rekening / Tujuan', 'Nominal', 'Jasa', 'Status'],
      rows: combinedAtmRows,
      footerRow: [
        'TOTAL SUKSES',
        '',
        `${atmSuccess.length + agencySuccess.length} Trx`,
        '',
        '',
        rp(atmNominalTotal),
        rp(atmProfitTotal),
        '',
      ],
      rightAlignCols: [5, 6],
      emptyMessage: 'Tidak ada transaksi ATM Mini / QRIS / SeaBank / E-Wallet pada periode ini.',
    });
  }

  if (activeSet.has('ppob')) {
    const ppobHppTotal = ppobSuccess.reduce((a, t) => a + t.hpp, 0);
    sections.push({
      id: 'ppob',
      title: 'Pulsa, Paket Data, Token PLN & Tagihan PPOB',
      subtitle: `${ppobTxs.length} transaksi · Omzet ${rp(ppobOmzet)} · Laba ${rp(ppobProfit)}`,
      headers: ['Ref', 'Waktu', 'Provider & Paket', 'Tujuan / ID Pel', 'Pelanggan', 'Modal HPP', 'Harga Jual', 'Laba', 'Status'],
      rows: ppobTxs.map((t) => [
        t.refNo,
        shortText(t.date, 18),
        shortText(`${t.provider} - ${t.packageName}`, 28),
        shortText(t.targetNumber, 18),
        shortText(t.customerName, 16),
        rp(t.hpp),
        rp(t.sellingPrice),
        rp(t.profit),
        t.status.toUpperCase(),
      ]),
      footerRow: ['TOTAL', '', `${ppobSuccess.length} Sukses`, '', '', rp(ppobHppTotal), rp(ppobOmzet), rp(ppobProfit), ''],
      rightAlignCols: [5, 6, 7],
      emptyMessage: 'Tidak ada transaksi PPOB pada periode/filter ini.',
    });
  }

  if (activeSet.has('service')) {
    const totalPart = srvList.reduce((a, s) => a + (s.sparepartCost || 0), 0);
    const totalLabor = srvList.reduce((a, s) => a + (s.laborFee || 0), 0);
    const totalCost = srvList.reduce((a, s) => a + (s.totalCost || 0), 0);
    sections.push({
      id: 'service',
      title: 'Service HP & Reparasi Perangkat',
      subtitle: `${srvList.length} tiket service · Total Biaya ${rp(totalCost)} · Jasa Teknisi ${rp(totalLabor)}`,
      headers: ['ID Tiket', 'Tgl Masuk', 'Pelanggan', 'Unit & Keluhan', 'Teknisi', 'Sparepart', 'Jasa', 'Total', 'Status'],
      rows: srvList.map((s) => [
        s.id,
        shortText(s.dateIn, 18),
        shortText(`${s.customerName} (${s.customerPhone})`, 22),
        shortText(`${s.deviceModel} - ${s.problemDescription}`, 34),
        shortText(s.technicianName, 14),
        rp(s.sparepartCost),
        rp(s.laborFee),
        rp(s.totalCost),
        s.status.toUpperCase(),
      ]),
      footerRow: ['TOTAL', '', `${srvList.length} Unit`, '', '', rp(totalPart), rp(totalLabor), rp(totalCost), ''],
      rightAlignCols: [5, 6, 7],
      emptyMessage: 'Tidak ada data tiket Service HP pada periode/filter ini.',
    });
  }

  if (activeSet.has('percetakan')) {
    const totalDp = printList.reduce((a, p) => a + (p.downPayment || 0), 0);
    const totalRem = printList.reduce((a, p) => a + (p.remainingAmount || 0), 0);
    sections.push({
      id: 'percetakan',
      title: 'Percetakan, Fotokopi, Banner & Cetak Foto',
      subtitle: `${printList.length} order cetak · Total ${rp(printRevenue)} · Sisa Tagihan ${rp(totalRem)}`,
      headers: ['ID Order', 'Tanggal', 'Pelanggan', 'Rincian Layanan', 'Total', 'DP Masuk', 'Sisa', 'Status'],
      rows: printList.map((p) => [
        p.id,
        shortText(p.date, 18),
        shortText(`${p.customerName} (${p.customerPhone})`, 22),
        shortText(
          p.items.map((i) => `${i.serviceName} (${i.quantity} ${i.unit})`).join(', '),
          38
        ),
        rp(p.totalAmount),
        rp(p.downPayment),
        rp(p.remainingAmount),
        p.status.toUpperCase(),
      ]),
      footerRow: ['TOTAL', '', `${printList.length} Order`, '', rp(printRevenue), rp(totalDp), rp(totalRem), ''],
      rightAlignCols: [4, 5, 6],
      emptyMessage: 'Tidak ada order Percetakan pada periode/filter ini.',
    });
  }

  if (activeSet.has('kas_harian')) {
    sections.push({
      id: 'kas_harian',
      title: 'Buku Arus Kas Harian & Mutasi Laci',
      subtitle: `${mutationList.length} mutasi · Masuk Tunai ${rp(mutMasukTunai)} · Keluar Tunai ${rp(mutKeluarTunai)}`,
      headers: ['Waktu', 'Arah', 'Metode', 'Kategori', 'Keterangan', 'Petugas', 'Nominal', 'Saldo Laci'],
      rows: mutationList.map((m) => [
        shortText(m.timestamp, 18),
        m.type === 'masuk' ? 'MASUK' : 'KELUAR',
        m.paymentMethod === 'tunai' ? 'Tunai' : 'Non-Tunai',
        m.category.replace(/_/g, ' '),
        shortText(m.description, 44),
        shortText(m.recordedBy, 14),
        `${m.type === 'masuk' ? '+' : '-'}${rp(m.amount)}`,
        rp(m.runningCashBalance),
      ]),
      footerRow: [
        'RINGKASAN',
        '',
        '',
        '',
        `Masuk Tunai ${rp(mutMasukTunai)} | Keluar ${rp(mutKeluarTunai)}`,
        '',
        rp(mutMasukTunai - mutKeluarTunai),
        rp(input.drawerCashBalance),
      ],
      rightAlignCols: [6, 7],
      emptyMessage: 'Tidak ada mutasi kas harian pada periode/filter ini.',
    });
  }

  if (activeSet.has('stok')) {
    sections.push({
      id: 'stok',
      title: 'Inventaris Stok Gudang, HPP & Potensi Omzet',
      subtitle: `${stockVal.totalProducts} SKU · ${stockVal.totalUnits.toLocaleString('id-ID')} unit · Aset HPP ${rp(stockVal.totalAssetHpp)} · Potensi Omzet ${rp(stockVal.totalPotentialRevenue)}`,
      headers: ['SKU', 'Nama Barang', 'Kategori', 'Stok', 'HPP', 'Harga Ecer', 'Nilai Aset HPP', 'Potensi Omzet', 'Status'],
      rows: productList.map((p) => {
        const asset = Math.max(0, p.stock) * Math.max(0, p.hpp);
        const rev = Math.max(0, p.stock) * Math.max(0, p.price);
        const status =
          p.stock <= 0 ? 'HABIS' : p.stock <= p.minStock ? 'MENIPIS' : 'AMAN';
        return [
          p.sku,
          shortText(p.name, 30),
          shortText(p.category, 16),
          `${p.stock} ${p.unit}`,
          rp(p.hpp),
          rp(p.price),
          rp(asset),
          rp(rev),
          status,
        ];
      }),
      footerRow: [
        'TOTAL ASET',
        `${stockVal.totalProducts} Produk`,
        '',
        `${stockVal.totalUnits.toLocaleString('id-ID')} Unit`,
        '',
        '',
        rp(stockVal.totalAssetHpp),
        rp(stockVal.totalPotentialRevenue),
        '',
      ],
      rightAlignCols: [3, 4, 5, 6, 7],
      emptyMessage: 'Tidak ada data produk di katalog stok.',
    });
  }

  if (activeSet.has('gadai')) {
    const totalLoan = pawnList.reduce((a, p) => a + (p.loanAmount || 0), 0);
    const totalFee = pawnList.reduce((a, p) => a + (p.serviceFee || 0), 0);
    const totalPaid = pawnList.reduce((a, p) => a + (p.paidAmount || 0), 0);
    const totalRem = pawnList.reduce((a, p) => a + (p.remainingAmount || 0), 0);

    sections.push({
      id: 'gadai',
      title: 'Gadai Barang & Pinjaman Jaminan',
      subtitle: `${pawnList.length} transaksi gadai · Pinjaman ${rp(totalLoan)} · Sisa tebusan ${rp(totalRem)}`,
      headers: ['Kode', 'Tanggal / JT', 'Nasabah', 'Barang Jaminan', 'Pinjaman', 'Jasa', 'Sisa Tebus', 'Status'],
      rows: pawnList.map((pw) => [
        pw.pawnCode,
        `${pw.date} / ${pw.dueDate}`,
        shortText(
          pw.customerPhone && pw.customerPhone !== '-'
            ? `${pw.customerName} (${pw.customerPhone})`
            : pw.customerName,
          24
        ),
        shortText(`${pw.itemName} [${pw.itemCategory}]`, 24),
        rp(pw.loanAmount),
        rp(pw.serviceFee),
        rp(pw.remainingAmount),
        pw.status.replace(/_/g, ' ').toUpperCase(),
      ]),
      footerRow: [
        'TOTAL GADAI',
        '',
        '',
        `${pawnList.length} Unit`,
        rp(totalLoan),
        rp(totalFee),
        rp(totalRem),
        `Bayar ${rp(totalPaid)}`,
      ],
      rightAlignCols: [4, 5, 6],
      emptyMessage: 'Tidak ada transaksi gadai pada periode ini.',
    });
  }

  if (activeSet.has('hutang_retur')) {
    const totalDebtAmt = debtList.reduce((a, d) => a + d.totalAmount, 0);
    const totalPaidAmt = debtList.reduce((a, d) => a + d.paidAmount, 0);
    const totalRemDebt = debtList.reduce((a, d) => a + d.remainingAmount, 0);

    const combinedRows: string[][] = [
      ...debtList.map((d) => {
        const paidKey = d.paidOffAt ? extractFlexibleDateKey(d.paidOffAt) : null;
        const statusLabel =
          d.status === 'lunas'
            ? `LUNAS${paidKey ? ` (${paidKey})` : ''}`
            : `${d.status.replace(/_/g, ' ').toUpperCase()} · JT ${d.dueDate}`;
        return [
          'KASBON',
          d.invoiceOrRef,
          d.date,
          shortText(`${d.customerName} (${d.customerPhone})`, 24),
          rp(d.totalAmount),
          rp(d.paidAmount),
          rp(d.remainingAmount),
          statusLabel,
        ];
      }),
      ...returnList.map((r) => [
        'RETUR',
        r.returNo,
        r.date,
        shortText(`${r.productName} (${r.supplierName})`, 24),
        rp(r.unitHpp * r.quantity),
        `${r.quantity} pcs`,
        '-',
        r.status.replace(/_/g, ' ').toUpperCase(),
      ]),
    ];

    sections.push({
      id: 'hutang_retur',
      title: 'Catatan Piutang Kasbon & Retur Barang Supplier',
      subtitle: `${debtList.length} piutang (sisa ${rp(totalRemDebt)}) · ${returnList.length} retur barang`,
      headers: ['Jenis', 'Ref / Nota', 'Tanggal', 'Pelanggan / Barang', 'Total Nilai', 'Dibayar / Qty', 'Sisa Piutang', 'Status'],
      rows: combinedRows,
      footerRow: [
        'TOTAL PIUTANG',
        '',
        '',
        `${debtList.length} Kasbon · ${returnList.length} Retur`,
        rp(totalDebtAmt),
        rp(totalPaidAmt),
        rp(totalRemDebt),
        '',
      ],
      rightAlignCols: [4, 5, 6],
      emptyMessage: 'Tidak ada catatan piutang kasbon maupun retur barang.',
    });
  }

  if (activeSet.has('shift')) {
    sections.push({
      id: 'shift',
      title: 'Riwayat Tutup Kasir & Shift Petugas',
      subtitle: `Shift aktif: ${input.shift.shiftName} (${input.shift.cashierName}) · ${shiftList.length} riwayat tutup shift`,
      headers: ['Shift', 'Petugas', 'Buka -> Tutup', 'Kas Awal', 'Kas Fisik', 'Selisih', 'Setoran', 'Total Digital', 'Jenis & Rincian'],
      rows: shiftList.map((sh) => {
        const nonZeroDigital = (sh.digitalBalances || [])
          .filter((d) => d.amount > 0)
          .map((d) => `${d.label} ${rp(d.amount)}`)
          .join(', ');
        const typeLabel = sh.closeType === 'tutup_toko' ? 'Tutup Toko' : 'Serah Terima';
        const detailCol = nonZeroDigital ? `${typeLabel} · ${shortText(nonZeroDigital, 42)}` : typeLabel;
        return [
          `#${sh.shiftNumber} ${sh.shiftName}`,
          shortText(sh.cashierName, 16),
          shortText(`${sh.startTime} - ${sh.endTime}`, 28),
          rp(sh.startingCash),
          rp(sh.actualCash),
          `${sh.difference >= 0 ? '+' : ''}${rp(sh.difference)}`,
          rp(sh.depositAmount || 0),
          sh.totalDigitalBalance !== undefined ? rp(sh.totalDigitalBalance) : '-',
          detailCol,
        ];
      }),
      rightAlignCols: [3, 4, 5, 6, 7],
      emptyMessage: 'Belum ada riwayat penutupan shift kasir yang tercatat.',
    });
  }

  const totalIncludedRecords = sections.reduce((acc, s) => acc + s.rows.length, 0);

  return {
    generatedAtLabel: new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    periodPreset: input.periodPreset,
    periodLabel,
    periodFileSlug,
    startDateKey: startKey,
    endDateKey: endKey,
    storeName: input.storeProfile.name || 'Ju-Fat Cell',
    storeSubtitle: input.storeProfile.subtitle || 'POS, Service & Agen Keuangan',
    storeAddress: input.storeProfile.address || '-',
    storePhone: input.storeProfile.phone || '-',
    cashierSummary: `${input.shift.cashierName} (${input.shift.shiftName})`,
    summaryMetrics,
    divisionBreakdownRows,
    charts: {
      trendTitle,
      trendSubtitle,
      trendPoints,
      sectorSlices,
      totalSectorRevenue,
      paymentMix,
      totalPaymentAmount,
      cashFlowSummary: {
        inflow: totalCashInflow,
        outflow: totalCashOutflow,
        net: totalCashInflow - totalCashOutflow,
      },
    },
    sections,
    totalIncludedRecords,
  };
}

/**
 * Draw a crisp vector donut slice on jsPDF using polygon segments.
 */
function drawPdfPieSlice(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
  rgb: [number, number, number]
) {
  const span = endDeg - startDeg;
  if (span <= 0.1) return;
  doc.setFillColor(rgb[0], rgb[1], rgb[2]);

  if (span >= 359.5) {
    doc.circle(cx, cy, radius, 'F');
    return;
  }

  const steps = Math.max(6, Math.ceil(span / 3));
  const startRad = (startDeg * Math.PI) / 180;
  doc.moveTo(cx, cy);
  for (let i = 0; i <= steps; i++) {
    const a = startRad + ((span * Math.PI) / 180) * (i / steps);
    doc.lineTo(cx + radius * Math.cos(a), cy + radius * Math.sin(a));
  }
  doc.lineTo(cx, cy);
  doc.fill();
}

/**
 * Render colorful vector visual charts directly inside the A4 PDF document.
 */
function drawPdfChartsBlock(
  doc: jsPDF,
  report: ComprehensiveReportData,
  marginX: number,
  contentWidth: number,
  cursorY: number,
  pageHeight: number
): number {
  const ensure = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 16) {
      doc.addPage();
      cursorY = 14;
    }
  };

  // --- 1. Colorful Grouped Bar Chart (Trends: Mingguan / Bulanan / Tahunan) ---
  const barBoxH = 62;
  ensure(barBoxH + 8);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('DIAGRAM VISUAL & GRAFIK ANALITIK BERWARNA', marginX, cursorY);
  cursorY += 4;

  // Card background
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, cursorY, contentWidth, barBoxH, 2, 2, 'FD');

  // Title & Legend
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(report.charts.trendTitle, marginX + 4, cursorY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(report.charts.trendSubtitle, marginX + 4, cursorY + 9.5);

  // Color Legend (top right)
  const legX = marginX + contentWidth - 46;
  doc.setFillColor(13, 148, 136); // Teal
  doc.roundedRect(legX, cursorY + 3.2, 3, 3, 0.5, 0.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(30, 41, 59);
  doc.text('Omzet', legX + 4.2, cursorY + 5.7);

  doc.setFillColor(245, 158, 11); // Amber
  doc.roundedRect(legX + 19, cursorY + 3.2, 3, 3, 0.5, 0.5, 'F');
  doc.text('Est. Laba', legX + 23.2, cursorY + 5.7);

  // Plot area
  const plotLeft = marginX + 18;
  const plotRight = marginX + contentWidth - 5;
  const plotTop = cursorY + 14;
  const plotBottom = cursorY + barBoxH - 11;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const pts = report.charts.trendPoints;
  const rawMax = Math.max(
    1,
    ...pts.map((p) => Math.max(p.omzet, p.laba))
  );
  // Round up clean scale
  const maxVal = rawMax <= 1 ? 100000 : rawMax * 1.15;

  // Horizontal gridlines (4 levels: 0, 33%, 66%, 100%)
  for (let g = 0; g <= 3; g++) {
    const ratio = g / 3;
    const gy = plotBottom - ratio * plotH;
    doc.setDrawColor(g === 0 ? 148 : 226, g === 0 ? 163 : 232, g === 0 ? 184 : 240);
    doc.setLineWidth(g === 0 ? 0.3 : 0.18);
    doc.line(plotLeft, gy, plotRight, gy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    const valAtGrid = Math.round(maxVal * ratio);
    doc.text(valAtGrid === 0 ? 'Rp 0' : rpCompact(valAtGrid), plotLeft - 2, gy + 1.2, {
      align: 'right',
    });
  }

  // Grouped bars
  const groupCount = Math.max(1, pts.length);
  const slotW = plotW / groupCount;
  const barGap = 0.8;
  const singleBarW = Math.min(7.5, Math.max(2.2, (slotW * 0.68 - barGap) / 2));

  pts.forEach((pt, idx) => {
    const centerX = plotLeft + slotW * idx + slotW / 2;
    const totalGroupW = singleBarW * 2 + barGap;
    const x1 = centerX - totalGroupW / 2;
    const x2 = x1 + singleBarW + barGap;

    const h1 = pt.omzet > 0 ? Math.max(1.2, (pt.omzet / maxVal) * plotH) : 0;
    const h2 = pt.laba > 0 ? Math.max(1.2, (pt.laba / maxVal) * plotH) : 0;

    // Bar 1: Omzet (Teal)
    if (h1 > 0) {
      doc.setFillColor(13, 148, 136);
      doc.roundedRect(x1, plotBottom - h1, singleBarW, h1, 0.6, 0.6, 'F');
      if (pts.length <= 12) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(15, 118, 110);
        doc.text(rpCompact(pt.omzet), x1 + singleBarW / 2, plotBottom - h1 - 1, {
          align: 'center',
        });
      }
    }

    // Bar 2: Laba (Amber)
    if (h2 > 0) {
      doc.setFillColor(245, 158, 11);
      doc.roundedRect(x2, plotBottom - h2, singleBarW, h2, 0.6, 0.6, 'F');
    }

    // X-axis Labels
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(pts.length > 9 ? 6.2 : 6.8);
    doc.setTextColor(30, 41, 59);
    doc.text(pt.label, centerX, plotBottom + 4, { align: 'center' });

    if (pt.subLabel) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.6);
      doc.setTextColor(100, 116, 139);
      doc.text(pt.subLabel, centerX, plotBottom + 7.2, { align: 'center' });
    }
  });

  cursorY += barBoxH + 4;

  // --- 2. Side-by-side Row: Sector Donut Chart + Payment Mix & Cash Flow ---
  const lowerBoxH = 54;
  ensure(lowerBoxH + 6);

  const leftW = contentWidth * 0.54;
  const gapMid = 3;
  const rightW = contentWidth - leftW - gapMid;
  const rightX = marginX + leftW + gapMid;

  // Left Card: Donut Chart (Kontribusi Sektor Usaha)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, cursorY, leftW, lowerBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Komposisi Omzet per Sektor Usaha', marginX + 4, cursorY + 5.5);

  const donutCx = marginX + 21;
  const donutCy = cursorY + 30;
  const outerR = 15.5;
  const innerR = 8.8;

  const activeSlices = report.charts.sectorSlices.filter((s) => s.value > 0);
  if (activeSlices.length === 0) {
    doc.setFillColor(226, 232, 240);
    doc.circle(donutCx, donutCy, outerR, 'F');
  } else {
    let angle = -90;
    activeSlices.forEach((slice) => {
      const deg = (slice.value / report.charts.totalSectorRevenue) * 360;
      drawPdfPieSlice(doc, donutCx, donutCy, outerR, angle, angle + deg, slice.rgb);
      angle += deg;
    });
  }

  // White donut hole + center total
  doc.setFillColor(248, 250, 252);
  doc.circle(donutCx, donutCy, innerR, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(100, 116, 139);
  doc.text('TOTAL', donutCx, donutCy - 1.2, { align: 'center' });
  doc.setFontSize(6.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    report.charts.totalSectorRevenue > 0 ? rpCompact(report.charts.totalSectorRevenue) : 'Rp 0',
    donutCx,
    donutCy + 2.6,
    { align: 'center' }
  );

  // Donut Legend on right side of left card
  const legendStartX = marginX + 41;
  let ly = cursorY + 12.5;
  report.charts.sectorSlices.forEach((s) => {
    doc.setFillColor(s.rgb[0], s.rgb[1], s.rgb[2]);
    doc.roundedRect(legendStartX, ly - 2.3, 2.8, 2.8, 0.5, 0.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.7);
    doc.setTextColor(30, 41, 59);
    doc.text(s.label, legendStartX + 4, ly, { maxWidth: leftW - 60 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${s.sharePct}% (${rpCompact(s.value)})`, marginX + leftW - 3.5, ly, {
      align: 'right',
    });

    ly += 7.8;
  });

  // Right Card: Payment Mix + Cash Flow Horizontal Bars
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightX, cursorY, rightW, lowerBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Metode Pembayaran & Arus Kas', rightX + 4, cursorY + 5.5);

  let py = cursorY + 11.5;
  const barTrackW = rightW - 8;
  report.charts.paymentMix.forEach((pm) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(30, 41, 59);
    doc.text(pm.label, rightX + 4, py);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`${pm.sharePct}% · ${rpCompact(pm.amount)}`, rightX + rightW - 4, py, {
      align: 'right',
    });

    // Track
    doc.setFillColor(226, 232, 240);
    doc.roundedRect(rightX + 4, py + 1.2, barTrackW, 2.2, 0.8, 0.8, 'F');

    // Fill
    if (pm.sharePct > 0) {
      const fw = Math.max(2, (pm.sharePct / 100) * barTrackW);
      doc.setFillColor(pm.rgb[0], pm.rgb[1], pm.rgb[2]);
      doc.roundedRect(rightX + 4, py + 1.2, fw, 2.2, 0.8, 0.8, 'F');
    }
    py += 7.4;
  });

  // Mini Cash Flow Masuk vs Keluar bar at bottom of right card
  const cfY = cursorY + 41.5;
  doc.setDrawColor(226, 232, 240);
  doc.line(rightX + 4, cfY - 2, rightX + rightW - 4, cfY - 2);

  const cfTotal = Math.max(
    1,
    report.charts.cashFlowSummary.inflow + report.charts.cashFlowSummary.outflow
  );
  const inPct = Math.round((report.charts.cashFlowSummary.inflow / cfTotal) * 100);
  const outPct = 100 - inPct;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(5, 150, 105);
  doc.text(`Masuk: ${rpCompact(report.charts.cashFlowSummary.inflow)}`, rightX + 4, cfY + 1.5);

  doc.setTextColor(225, 29, 72);
  doc.text(
    `Keluar: ${rpCompact(report.charts.cashFlowSummary.outflow)}`,
    rightX + rightW - 4,
    cfY + 1.5,
    { align: 'right' }
  );

  doc.setFillColor(226, 232, 240);
  doc.roundedRect(rightX + 4, cfY + 3.2, barTrackW, 3, 1, 1, 'F');
  if (report.charts.cashFlowSummary.inflow + report.charts.cashFlowSummary.outflow > 0) {
    const inW = (inPct / 100) * barTrackW;
    if (inW > 0) {
      doc.setFillColor(16, 185, 129);
      doc.roundedRect(rightX + 4, cfY + 3.2, inW, 3, 1, 1, 'F');
    }
    if (outPct > 0) {
      doc.setFillColor(225, 29, 72);
      doc.roundedRect(rightX + 4 + inW, cfY + 3.2, barTrackW - inW, 3, 0.8, 0.8, 'F');
    }
  }

  return cursorY + lowerBoxH + 8;
}

/**
 * Build and download a real multi-page A4 vector PDF file covering all selected POS modules + colorful vector diagrams.
 */
export function generateComprehensiveReportPdf(
  report: ComprehensiveReportData,
  selectedIds: ReportSectionId[],
  orientation: ReportPaperOrientation = 'portrait',
  includeCharts = true
): string {
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 14;

  // Header Banner
  doc.setFillColor(15, 23, 42); // Slate-900
  doc.roundedRect(marginX, cursorY, contentWidth, 24, 2.5, 2.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(report.storeName.toUpperCase(), marginX + 5, cursorY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${report.storeSubtitle} | Telp: ${report.storePhone}`,
    marginX + 5,
    cursorY + 13.5
  );
  doc.text(report.storeAddress, marginX + 5, cursorY + 18.5, {
    maxWidth: contentWidth * 0.58,
  });

  // Right side report meta
  doc.setTextColor(110, 231, 183); // Emerald-300
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('LAPORAN RESMI USAHA', pageWidth - marginX - 5, cursorY + 8, { align: 'right' });

  doc.setTextColor(241, 245, 249);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Periode: ${report.periodLabel}`, pageWidth - marginX - 5, cursorY + 13.5, {
    align: 'right',
  });
  doc.text(
    `Dicetak: ${report.generatedAtLabel} | Petugas: ${report.cashierSummary}`,
    pageWidth - marginX - 5,
    cursorY + 18.5,
    { align: 'right' }
  );

  cursorY += 30;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 16) {
      doc.addPage();
      cursorY = 14;
    }
  };

  // Ringkasan Eksekutif Section
  if (selectedIds.includes('ringkasan')) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('RINGKASAN EKSEKUTIF & NERACA KEUANGAN', marginX, cursorY);
    cursorY += 4;

    const cardCols = 3;
    const gap = 3;
    const cardW = (contentWidth - gap * (cardCols - 1)) / cardCols;
    const cardH = 16;

    const cardAccentColors: Array<[number, number, number]> = [
      [13, 148, 136],
      [245, 158, 11],
      [16, 185, 129],
      [37, 99, 235],
      [124, 58, 237],
      [225, 29, 72],
    ];

    report.summaryMetrics.forEach((m, idx) => {
      const row = Math.floor(idx / cardCols);
      const col = idx % cardCols;
      const x = marginX + col * (cardW + gap);
      const y = cursorY + row * (cardH + gap);
      const accent = cardAccentColors[idx % cardAccentColors.length];

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, cardW, cardH, 1.5, 1.5, 'FD');

      // Colored left indicator bar
      doc.setFillColor(accent[0], accent[1], accent[2]);
      doc.roundedRect(x, y, 1.4, cardH, 0.7, 0.7, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(71, 85, 105);
      doc.text(m.label.toUpperCase(), x + 3.5, y + 4.8);

      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(m.value, x + 3.5, y + 10.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(100, 116, 139);
      doc.text(m.detail, x + 3.5, y + 14.2, { maxWidth: cardW - 6 });
    });

    cursorY += 2 * (cardH + gap) + 3;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Divisi / Sektor Usaha', 'Jml Trx', 'Omzet / Nominal', 'Est. Laba / Jasa', 'Keterangan']],
      body: report.divisionBreakdownRows,
      theme: 'grid',
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [13, 148, 136],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        1: { halign: 'right', cellWidth: 16 },
        2: { halign: 'right', cellWidth: 32 },
        3: { halign: 'right', cellWidth: 32 },
      },
    });

    const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    cursorY = (lastY || cursorY + 45) + 7;
  }

  // Colorful Vector Diagrams & Charts Section
  if (includeCharts) {
    cursorY = drawPdfChartsBlock(doc, report, marginX, contentWidth, cursorY, pageHeight);
  }

  // Detailed Module Tables
  for (const sec of report.sections) {
    ensureSpace(24);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(sec.title.toUpperCase(), marginX, cursorY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(sec.subtitle, marginX, cursorY + 4);
    cursorY += 6.5;

    if (sec.rows.length === 0) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(marginX, cursorY, contentWidth, 9, 1.5, 1.5, 'FD');
      doc.setFontSize(7.8);
      doc.setTextColor(100, 116, 139);
      doc.text(sec.emptyMessage, marginX + 4, cursorY + 5.7);
      cursorY += 14;
      continue;
    }

    const colStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
    (sec.rightAlignCols || []).forEach((colIdx) => {
      colStyles[colIdx] = { halign: 'right' };
    });

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 15 },
      head: [sec.headers],
      body: sec.rows,
      foot: sec.footerRow ? [sec.footerRow] : undefined,
      showFoot: sec.footerRow ? 'lastPage' : 'never',
      theme: 'striped',
      styles: {
        fontSize: orientation === 'landscape' ? 7.4 : 6.8,
        cellPadding: 1.7,
        textColor: [30, 41, 59],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: orientation === 'landscape' ? 7.5 : 6.9,
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: orientation === 'landscape' ? 7.5 : 6.9,
      },
      columnStyles: colStyles,
    });

    const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    cursorY = (lastY || cursorY + 24) + 8;
  }

  // Page numbers & footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 10.5, pageWidth - marginX, pageHeight - 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${report.storeName} · Laporan Usaha Terpadu (${report.periodLabel})`,
      marginX,
      pageHeight - 6.5
    );
    doc.text(
      `Halaman ${i} dari ${pageCount}`,
      pageWidth - marginX,
      pageHeight - 6.5,
      { align: 'right' }
    );
  }

  const safeName = report.storeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const fileName = `Laporan_${safeName || 'konter'}_${report.periodFileSlug}.pdf`;
  doc.save(fileName);
  return fileName;
}
