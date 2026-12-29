import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp,
  Wallet,
  Wrench,
  AlertTriangle,
  BookOpen,
  ShoppingCart,
  Send,
  Zap,
  ArrowUpRight,
  CheckCircle,
  CheckCircle2,
  BarChart3,
  Target,
  Edit3,
  Save,
  X,
  Scale,
  Smartphone,
  ArrowRightLeft,
  Calculator,
  Copy,
  Coins,
  ShieldAlert,
  Clock,
  RotateCcw,
  User,
  Users,
  UserCheck,
  Repeat,
  Sun,
  Moon,
  History,
  FileText,
  Printer,
  Bell,
  Search,
  ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { usePOS } from '../../context/POSContext';
import { POSTransaction } from '../../types/pos';
import {
  toLocalDateKey,
  extractDeduplicatedVisits,
  computeCustomerStatsForRange,
  CustomerPeriodStats,
} from '../../utils/customerAnalytics';
import { computeStockValuation } from '../../utils/stockValuation';
import { extractFlexibleDateKey } from '../../utils/pdfReportBuilder';
import { THEME_PRESETS, THEME_PRESET_LIST } from '../../utils/themePresets';

type TimeframeType = 'harian' | 'mingguan' | 'bulanan' | 'tahunan';
type ChartMetricMode = 'omzet' | 'volume' | 'target';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const SHORT_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const DashboardView: React.FC = () => {
  const {
    products,
    transactions,
    agencyTransactions,
    atmMiniTransactions,
    ppobTransactions,
    services,
    printOrders,
    pawns,
    mutations,
    debts,
    drawerCashBalance,
    digitalBalance,
    updateDigitalBalance,
    lastSyncEvent,
    clearLastSyncEvent,
    setActiveTab,
    setIsCashMutationModalOpen,
    restockProduct,
    shift,
    shiftHistory,
    setIsShiftModalOpen,
    openReportCenter,
    cartTotalCount,
    setIsMasterCartModalOpen,
    themeAccent,
    setThemeAccent,
  } = usePOS();

  const theme = THEME_PRESETS[themeAccent] || THEME_PRESETS.emerald;
  const stockValuation = useMemo(() => computeStockValuation(products), [products]);

  const [timeframe, setTimeframe] = useState<TimeframeType>('harian');
  const [chartMetric, setChartMetric] = useState<ChartMetricMode>('omzet');
  const [customerPeriodTab, setCustomerPeriodTab] = useState<'harian' | 'mingguan' | 'bulanan'>('harian');
  const [customerListFilter, setCustomerListFilter] = useState<'sama' | 'semua'>('sama');
  const [feedFilter, setFeedFilter] = useState<string>('semua');
  const [feedSearch, setFeedSearch] = useState<string>('');

  const [liveTimeInfo, setLiveTimeInfo] = useState<{ dateLabel: string; timeLabel: string }>({
    dateLabel: '',
    timeLabel: '',
  });

  const [revenueTarget, setRevenueTarget] = useState<number>(() => {
    const saved = localStorage.getItem('jufat_revenue_target');
    return saved ? Number(saved) : 25000000;
  });
  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [tempTargetInput, setTempTargetInput] = useState<string>(revenueTarget.toString());
  const [targetToast, setTargetToast] = useState('');

  // Digital Balance inline editor
  const [isEditingDigitalBalance, setIsEditingDigitalBalance] = useState(false);
  const [tempDigitalInput, setTempDigitalInput] = useState<string>(digitalBalance.toString());
  const [digitalToast, setDigitalToast] = useState('');

  // Shift Reconciliation & Denomination Counter
  const [physicalCashCounted, setPhysicalCashCounted] = useState<number>(drawerCashBalance);
  const [isDenominationOpen, setIsDenominationOpen] = useState(false);
  const [denominations, setDenominations] = useState<{ [key: string]: number }>({
    '100000': 0,
    '50000': 0,
    '20000': 0,
    '10000': 0,
    '5000': 0,
    '2000': 0,
    '1000': 0,
    koin: 0,
  });
  const [reconcileCopied, setReconcileCopied] = useState(false);
  const [reconcileToast, setReconcileToast] = useState('');

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const dateLabel = now.toLocaleDateString('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const timeLabel = `${now
        .toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
        .replace(/\./g, ':')} WIB`;
      setLiveTimeInfo({ dateLabel, timeLabel });
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isEditingDigitalBalance) {
      setTempDigitalInput(digitalBalance.toString());
    }
  }, [digitalBalance, isEditingDigitalBalance]);

  useEffect(() => {
    setPhysicalCashCounted((prev) =>
      prev === 0 || prev === drawerCashBalance ? drawerCashBalance : prev
    );
  }, [drawerCashBalance]);

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(tempTargetInput.replace(/\D/g, ''));
    if (val > 0) {
      setRevenueTarget(val);
      localStorage.setItem('jufat_revenue_target', val.toString());
      setIsEditingTarget(false);
      setTargetToast('Target pendapatan berhasil diperbarui.');
      setTimeout(() => setTargetToast(''), 3000);
    }
  };

  const handleSaveDigitalBalance = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(tempDigitalInput.replace(/\D/g, ''));
    if (!isNaN(val) && val >= 0) {
      updateDigitalBalance(val);
      setIsEditingDigitalBalance(false);
      setDigitalToast('Saldo digital operasional diperbarui.');
      setTimeout(() => setDigitalToast(''), 3000);
    }
  };

  const handleDenominationChange = (key: string, qty: number) => {
    const cleanQty = Math.max(0, isNaN(qty) ? 0 : qty);
    const updated = { ...denominations, [key]: cleanQty };
    setDenominations(updated);
    const totalFromDenoms =
      (updated['100000'] || 0) * 100000 +
      (updated['50000'] || 0) * 50000 +
      (updated['20000'] || 0) * 20000 +
      (updated['10000'] || 0) * 10000 +
      (updated['5000'] || 0) * 5000 +
      (updated['2000'] || 0) * 2000 +
      (updated['1000'] || 0) * 1000 +
      (updated.koin || 0);
    setPhysicalCashCounted(totalFromDenoms);
  };

  const handleResetDenominations = () => {
    setDenominations({
      '100000': 0,
      '50000': 0,
      '20000': 0,
      '10000': 0,
      '5000': 0,
      '2000': 0,
      '1000': 0,
      koin: 0,
    });
    setPhysicalCashCounted(drawerCashBalance);
  };

  // =========================================================================
  // REAL-TIME DIVISION & TODAY METRICS
  // =========================================================================
  const getRetailPortionOfPOS = (t: POSTransaction): number => {
    if (!t.isMasterCart) return t.total;
    const retailSub = t.items
      .filter((i) => !i.itemType || i.itemType === 'produk')
      .reduce((s, i) => s + i.subtotal, 0);
    if (retailSub <= 0 || t.total <= 0) return 0;
    const ratio = t.subtotal > 0 ? Math.min(1, t.total / t.subtotal) : 1;
    return Math.round(retailSub * ratio);
  };

  const getPOSProfit = (t: POSTransaction): number => {
    const cost = t.items.reduce(
      (s, it) => s + (Number(it.product.hpp) || 0) * (Number(it.quantity) || 0),
      0
    );
    return Math.max(0, (t.total || 0) - cost);
  };

  const totalSalesPOS = useMemo(
    () => transactions.reduce((acc, t) => acc + getRetailPortionOfPOS(t), 0),
    [transactions]
  );

  const totalAgencyProfit = useMemo(
    () =>
      (agencyTransactions || []).reduce((acc, a) => acc + (a.counterFee || 0), 0) +
      (atmMiniTransactions || []).reduce((acc, a) => acc + (a.counterFee || 0), 0),
    [agencyTransactions, atmMiniTransactions]
  );

  const totalBankingTransactionsCount =
    (agencyTransactions?.length || 0) + (atmMiniTransactions?.length || 0);

  const totalPPOBProfit = useMemo(
    () => ppobTransactions.reduce((acc, p) => acc + (p.profit || 0), 0),
    [ppobTransactions]
  );

  const totalServiceRevenue = useMemo(
    () =>
      services.reduce(
        (acc, s) => acc + (s.status === 'diambil' ? s.totalCost : s.downPayment),
        0
      ),
    [services]
  );

  const totalPrintRevenue = useMemo(
    () =>
      (printOrders || []).reduce(
        (acc, p) =>
          acc + (p.status === 'selesai' || p.status === 'diambil' ? p.totalAmount : p.downPayment),
        0
      ),
    [printOrders]
  );

  const totalPawnFee = useMemo(
    () =>
      (pawns || [])
        .filter((p) => p.status !== 'gagal_tebus')
        .reduce((acc, p) => acc + (p.serviceFee || 0), 0),
    [pawns]
  );

  const activePawnsCount = useMemo(
    () => (pawns || []).filter((p) => p.status === 'aktif' || p.status === 'diperpanjang').length,
    [pawns]
  );

  const activeServicesCount = services.filter(
    (s) => s.status === 'antrean' || s.status === 'proses'
  ).length;
  const lowStockProducts = products.filter((p) => p.stock <= p.minStock);
  const unpaidDebtTotal = debts
    .filter((d) => d.status !== 'lunas')
    .reduce((acc, d) => acc + d.remainingAmount, 0);

  // Today stats (accurate date key matching)
  const todayKey = toLocalDateKey(new Date());
  const todaySummary = useMemo(() => {
    const todayPOS = transactions.filter((t) => extractFlexibleDateKey(t.date) === todayKey);
    const todayPPOB = ppobTransactions.filter((p) => extractFlexibleDateKey(p.date) === todayKey);
    const todayAgency = (agencyTransactions || []).filter(
      (a) => extractFlexibleDateKey(a.date) === todayKey
    );
    const todayAtm = (atmMiniTransactions || []).filter(
      (a) => extractFlexibleDateKey(a.date) === todayKey
    );
    const todaySrv = services.filter(
      (s) =>
        extractFlexibleDateKey(s.dateIn) === todayKey ||
        extractFlexibleDateKey(s.dateCompleted) === todayKey
    );
    const todayPrint = (printOrders || []).filter(
      (p) => extractFlexibleDateKey(p.date) === todayKey
    );
    const todayPawns = (pawns || []).filter(
      (pw) => pw.status !== 'gagal_tebus' && extractFlexibleDateKey(pw.date) === todayKey
    );

    const sales =
      todayPOS.reduce((s, t) => s + getRetailPortionOfPOS(t), 0) +
      todayPPOB.reduce((s, p) => s + (p.sellingPrice || 0), 0) +
      todayAgency.reduce((s, a) => s + (a.counterFee || 0), 0) +
      todayAtm.reduce((s, a) => s + (a.counterFee || 0), 0) +
      todaySrv.reduce((s, sv) => s + (sv.status === 'diambil' ? sv.totalCost : sv.downPayment), 0) +
      todayPrint.reduce(
        (s, p) => s + (p.status === 'selesai' || p.status === 'diambil' ? p.totalAmount : p.downPayment),
        0
      ) +
      todayPawns.reduce((s, pw) => s + (pw.serviceFee || 0), 0);

    const count =
      todayPOS.length +
      todayPPOB.length +
      todayAgency.length +
      todayAtm.length +
      todaySrv.length +
      todayPrint.length +
      todayPawns.length;

    return { sales, count };
  }, [
    transactions,
    ppobTransactions,
    agencyTransactions,
    atmMiniTransactions,
    services,
    printOrders,
    pawns,
    todayKey,
  ]);

  // =========================================================================
  // UNIFIED REAL-DATA PERFORMANCE & VOLUME CHART
  // =========================================================================
  const unifiedChartData = useMemo(() => {
    interface ChartRow {
      key: string;
      periode: string;
      omzetKasir: number;
      labaJasa: number;
      totalPendapatan: number;
      target: number;
      kasir: number;
      atmMini: number;
      ppob: number;
      servisPrint: number;
      gadai: number;
      transaksi: number;
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const rows: ChartRow[] = [];
    const bucketMap = new Map<string, ChartRow>();

    if (timeframe === 'harian') {
      const dailyTarget = Math.round(revenueTarget / 30);
      for (let offset = 6; offset >= 0; offset--) {
        const d = new Date(todayStart.getTime() - offset * 86400000);
        const key = toLocalDateKey(d);
        const label =
          offset === 0
            ? 'Hari Ini'
            : `${SHORT_DAYS[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} ${SHORT_MONTHS[d.getMonth()]}`;
        const row: ChartRow = {
          key,
          periode: label,
          omzetKasir: 0,
          labaJasa: 0,
          totalPendapatan: 0,
          target: dailyTarget,
          kasir: 0,
          atmMini: 0,
          ppob: 0,
          servisPrint: 0,
          gadai: 0,
          transaksi: 0,
        };
        rows.push(row);
        bucketMap.set(key, row);
      }
    } else if (timeframe === 'mingguan') {
      const weeklyTarget = Math.round(revenueTarget / 4);
      for (let w = 3; w >= 0; w--) {
        const key = `W-${w}`;
        const endW = new Date(todayStart.getTime() - w * 7 * 86400000);
        const startW = new Date(endW.getTime() - 6 * 86400000);
        const label =
          w === 0
            ? '7 Hari Terakhir'
            : `${String(startW.getDate()).padStart(2, '0')}-${String(endW.getDate()).padStart(2, '0')} ${SHORT_MONTHS[endW.getMonth()]}`;
        const row: ChartRow = {
          key,
          periode: label,
          omzetKasir: 0,
          labaJasa: 0,
          totalPendapatan: 0,
          target: weeklyTarget,
          kasir: 0,
          atmMini: 0,
          ppob: 0,
          servisPrint: 0,
          gadai: 0,
          transaksi: 0,
        };
        rows.push(row);
        bucketMap.set(key, row);
      }
    } else if (timeframe === 'bulanan') {
      const year = now.getFullYear();
      for (let m = 0; m < 12; m++) {
        const key = `${year}-${String(m + 1).padStart(2, '0')}`;
        const row: ChartRow = {
          key,
          periode: SHORT_MONTHS[m],
          omzetKasir: 0,
          labaJasa: 0,
          totalPendapatan: 0,
          target: revenueTarget,
          kasir: 0,
          atmMini: 0,
          ppob: 0,
          servisPrint: 0,
          gadai: 0,
          transaksi: 0,
        };
        rows.push(row);
        bucketMap.set(key, row);
      }
    } else {
      const currYr = now.getFullYear();
      for (let y = currYr - 2; y <= currYr; y++) {
        const key = String(y);
        const row: ChartRow = {
          key,
          periode: `Tahun ${y}`,
          omzetKasir: 0,
          labaJasa: 0,
          totalPendapatan: 0,
          target: revenueTarget * 12,
          kasir: 0,
          atmMini: 0,
          ppob: 0,
          servisPrint: 0,
          gadai: 0,
          transaksi: 0,
        };
        rows.push(row);
        bucketMap.set(key, row);
      }
    }

    const findTargetRow = (dateKey: string | null): ChartRow | undefined => {
      if (!dateKey) return undefined;
      if (timeframe === 'harian') return bucketMap.get(dateKey);
      if (timeframe === 'bulanan') return bucketMap.get(dateKey.slice(0, 7));
      if (timeframe === 'tahunan') return bucketMap.get(dateKey.slice(0, 4));

      // mingguan: match against 4 rolling 7-day windows
      const [y, m, d] = dateKey.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1).getTime();
      const diffDays = Math.floor((todayStart.getTime() - dt) / 86400000);
      if (diffDays >= 0 && diffDays < 28) {
        const w = Math.floor(diffDays / 7);
        return bucketMap.get(`W-${w}`);
      }
      return undefined;
    };

    transactions.forEach((t) => {
      const r = findTargetRow(extractFlexibleDateKey(t.date));
      if (!r) return;
      const omzet = getRetailPortionOfPOS(t);
      const profit = getPOSProfit(t);
      r.omzetKasir += omzet;
      r.labaJasa += profit;
      r.totalPendapatan += omzet;
      r.kasir += 1;
      r.transaksi += 1;
    });

    (atmMiniTransactions || []).forEach((t) => {
      const r = findTargetRow(extractFlexibleDateKey(t.date));
      if (!r) return;
      const fee = t.counterFee || 0;
      r.labaJasa += fee;
      r.totalPendapatan += fee;
      r.atmMini += 1;
      r.transaksi += 1;
    });

    (agencyTransactions || []).forEach((t) => {
      const r = findTargetRow(extractFlexibleDateKey(t.date));
      if (!r) return;
      const fee = t.counterFee || 0;
      r.labaJasa += fee;
      r.totalPendapatan += fee;
      r.atmMini += 1;
      r.transaksi += 1;
    });

    ppobTransactions.forEach((p) => {
      const r = findTargetRow(extractFlexibleDateKey(p.date));
      if (!r) return;
      r.omzetKasir += p.sellingPrice || 0;
      r.labaJasa += p.profit || 0;
      r.totalPendapatan += p.sellingPrice || 0;
      r.ppob += 1;
      r.transaksi += 1;
    });

    services.forEach((s) => {
      const r = findTargetRow(extractFlexibleDateKey(s.dateIn));
      if (!r) return;
      const rev = s.status === 'diambil' ? s.totalCost : s.downPayment;
      r.labaJasa += s.laborFee || 0;
      r.totalPendapatan += rev;
      r.servisPrint += 1;
      r.transaksi += 1;
    });

    (printOrders || []).forEach((p) => {
      const r = findTargetRow(extractFlexibleDateKey(p.date));
      if (!r) return;
      const rev =
        p.status === 'selesai' || p.status === 'diambil' ? p.totalAmount : p.downPayment;
      r.labaJasa += Math.round(rev * 0.65);
      r.totalPendapatan += rev;
      r.servisPrint += 1;
      r.transaksi += 1;
    });

    (pawns || []).forEach((pw) => {
      if (pw.status === 'gagal_tebus') return;
      const r = findTargetRow(extractFlexibleDateKey(pw.date));
      if (!r) return;
      const fee = pw.serviceFee || 0;
      r.labaJasa += fee;
      r.totalPendapatan += fee;
      r.gadai += 1;
      r.transaksi += 1;
    });

    return rows;
  }, [
    timeframe,
    revenueTarget,
    transactions,
    atmMiniTransactions,
    agencyTransactions,
    ppobTransactions,
    services,
    printOrders,
    pawns,
  ]);

  const periodTotalOmzet = unifiedChartData.reduce((acc, item) => acc + item.totalPendapatan, 0);
  const periodTotalKasir = unifiedChartData.reduce((acc, item) => acc + item.omzetKasir, 0);
  const periodTotalJasa = unifiedChartData.reduce((acc, item) => acc + item.labaJasa, 0);
  const periodTotalTx = unifiedChartData.reduce((acc, item) => acc + item.transaksi, 0);

  const currentPoint = unifiedChartData[unifiedChartData.length - 1] || unifiedChartData[0];
  const targetForCurrent = currentPoint?.target || revenueTarget;
  const achievementRate =
    targetForCurrent > 0
      ? Math.round(((currentPoint?.totalPendapatan || 0) / targetForCurrent) * 100)
      : 0;
  const targetGap = (currentPoint?.totalPendapatan || 0) - targetForCurrent;

  // =========================================================================
  // CUSTOMER TRAFFIC ANALYTICS (1 Hari, 1 Minggu, 1 Bulan)
  // =========================================================================
  const customerAnalytics = useMemo(() => {
    const visits = extractDeduplicatedVisits({
      transactions,
      atmMiniTransactions,
      agencyTransactions,
      ppobTransactions,
      services,
      printOrders,
      pawns,
    });

    const stats1Hari = computeCustomerStatsForRange(visits, {
      periodId: 'harian',
      label: '1 Hari (Hari Ini)',
      sublabel: liveTimeInfo.dateLabel || 'Hari ini',
      days: 1,
    });
    const stats1Minggu = computeCustomerStatsForRange(visits, {
      periodId: 'mingguan',
      label: '1 Minggu',
      sublabel: '7 Hari Terakhir',
      days: 7,
    });
    const stats1Bulan = computeCustomerStatsForRange(visits, {
      periodId: 'bulanan',
      label: '1 Bulan',
      sublabel: '30 Hari Terakhir',
      days: 30,
    });

    const periods: CustomerPeriodStats[] = [stats1Hari, stats1Minggu, stats1Bulan];
    const comparisonChart = [
      {
        name: '1 Hari',
        totalMasuk: stats1Hari.totalVisits,
        pelangganBeda: stats1Hari.uniqueCustomers,
        pelangganSama: stats1Hari.repeatCustomers,
      },
      {
        name: '1 Minggu',
        totalMasuk: stats1Minggu.totalVisits,
        pelangganBeda: stats1Minggu.uniqueCustomers,
        pelangganSama: stats1Minggu.repeatCustomers,
      },
      {
        name: '1 Bulan',
        totalMasuk: stats1Bulan.totalVisits,
        pelangganBeda: stats1Bulan.uniqueCustomers,
        pelangganSama: stats1Bulan.repeatCustomers,
      },
    ];

    return { stats1Hari, stats1Minggu, stats1Bulan, periods, comparisonChart };
  }, [
    transactions,
    atmMiniTransactions,
    agencyTransactions,
    ppobTransactions,
    services,
    printOrders,
    pawns,
    liveTimeInfo.dateLabel,
  ]);

  const activeCustomerStats =
    customerPeriodTab === 'harian'
      ? customerAnalytics.stats1Hari
      : customerPeriodTab === 'mingguan'
      ? customerAnalytics.stats1Minggu
      : customerAnalytics.stats1Bulan;

  // =========================================================================
  // SHIFT & LIQUIDITY RECONCILIATION
  // =========================================================================
  const totalCashInShift = (mutations || [])
    .filter((m) => m.type === 'masuk' && m.paymentMethod === 'tunai')
    .reduce((sum, m) => sum + m.amount, 0);
  const totalCashOutShift = (mutations || [])
    .filter((m) => m.type === 'keluar' && m.paymentMethod === 'tunai')
    .reduce((sum, m) => sum + m.amount, 0);

  const selisihShift = physicalCashCounted - drawerCashBalance;
  const isShiftBalanced = selisihShift === 0;
  const isShiftSurplus = selisihShift > 0;

  const currentCash = Math.max(0, drawerCashBalance);
  const currentDigital = Math.max(0, digitalBalance);
  const totalOperationalAssets = currentCash + currentDigital;
  const cashPercentage =
    totalOperationalAssets > 0 ? Math.round((currentCash / totalOperationalAssets) * 100) : 50;
  const digitalPercentage = totalOperationalAssets > 0 ? 100 - cashPercentage : 50;

  const handleCopyReconciliationReport = () => {
    const nowTime = new Date().toLocaleString('id-ID');
    const statusText = isShiftBalanced
      ? 'SEIMBANG (MATCH 100%)'
      : isShiftSurplus
      ? `SURPLUS (+Rp ${selisihShift.toLocaleString('id-ID')})`
      : `DEFISIT (-Rp ${Math.abs(selisihShift).toLocaleString('id-ID')})`;

    const text = [
      'REKONSILIASI SHIFT JU-FAT CELL',
      `Waktu Audit    : ${nowTime}`,
      `Petugas        : ${shift.cashierName} (${shift.shiftName})`,
      `Kas Sistem     : Rp ${drawerCashBalance.toLocaleString('id-ID')}`,
      `Fisik Dihitung : Rp ${physicalCashCounted.toLocaleString('id-ID')}`,
      `Selisih        : ${statusText}`,
      `Saldo Digital  : Rp ${digitalBalance.toLocaleString('id-ID')}`,
      `Total Likuiditas: Rp ${(drawerCashBalance + digitalBalance).toLocaleString('id-ID')}`,
    ].join('\n');

    navigator.clipboard.writeText(text).then(() => {
      setReconcileCopied(true);
      setReconcileToast('Ringkasan rekonsiliasi shift berhasil disalin.');
      setTimeout(() => {
        setReconcileCopied(false);
        setReconcileToast('');
      }, 3000);
    });
  };

  const CustomChartTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const row = payload[0]?.payload;
    return (
      <div className="bg-slate-900/95 text-white p-3 rounded-xl shadow-xl border border-slate-700 text-xs space-y-1.5 min-w-[195px]">
        <div className="border-b border-slate-700 pb-1 flex items-center justify-between gap-2">
          <span className="font-bold text-teal-300">{label}</span>
          <span className="font-mono text-[10px] text-slate-400">{row?.transaksi || 0} trx</span>
        </div>
        {payload.map((entry: any, i: number) => (
          <div key={i} className="flex items-center justify-between gap-3 text-[11px]">
            <span style={{ color: entry.color }} className="font-semibold">
              {entry.name}
            </span>
            <span className="font-mono font-bold">
              {chartMetric === 'volume'
                ? `${Number(entry.value).toLocaleString('id-ID')} trx`
                : `Rp ${Number(entry.value).toLocaleString('id-ID')}`}
            </span>
          </div>
        ))}
      </div>
    );
  };

  // Greeting, Division Share Donut, Pending Reminders & Unified Today Feed
  const hourNow = new Date().getHours();
  const greetingText =
    hourNow < 11
      ? 'Selamat Pagi'
      : hourNow < 15
      ? 'Selamat Siang'
      : hourNow < 18
      ? 'Selamat Sore'
      : 'Selamat Malam';

  const dailyTarget = Math.max(1, Math.round(revenueTarget / 30));
  const dailyAchievement = Math.round((todaySummary.sales / dailyTarget) * 100);

  const divisionShareData = useMemo(() => {
    const items = [
      { name: 'Kasir POS', value: totalSalesPOS, color: '#0d9488' },
      { name: 'ATM & QRIS', value: totalAgencyProfit, color: '#f59e0b' },
      { name: 'Laba PPOB', value: totalPPOBProfit, color: '#0284c7' },
      { name: 'Service HP', value: totalServiceRevenue, color: '#2563eb' },
      { name: 'Percetakan', value: totalPrintRevenue, color: '#e11d48' },
      { name: 'Gadai Barang', value: totalPawnFee, color: '#0f766e' },
    ];
    return items.filter((it) => it.value > 0);
  }, [
    totalSalesPOS,
    totalAgencyProfit,
    totalPPOBProfit,
    totalServiceRevenue,
    totalPrintRevenue,
    totalPawnFee,
  ]);

  const totalAllDivisionValue = divisionShareData.reduce((s, d) => s + d.value, 0);

  const readyServicesCount = services.filter((s) => s.status === 'selesai').length;
  const activePrintQueueCount = (printOrders || []).filter(
    (o) => o.status === 'antrean' || o.status === 'proses'
  ).length;
  const overduePawnsCount = (pawns || []).filter(
    (p) => (p.status === 'aktif' || p.status === 'diperpanjang') && p.dueDate && p.dueDate <= todayKey
  ).length;
  const unpaidDebtCount = debts.filter((d) => d.status !== 'lunas').length;

  const pendingReminders = useMemo(() => {
    const list: {
      id: string;
      label: string;
      detail: string;
      tone: 'amber' | 'rose' | 'sky' | 'teal';
      actionLabel: string;
      onClick: () => void;
    }[] = [];

    if (cartTotalCount > 0) {
      list.push({
        id: 'cart',
        label: `${cartTotalCount} Item di Keranjang`,
        detail: 'Belum dibayar / checkout',
        tone: 'amber',
        actionLabel: 'Buka Keranjang',
        onClick: () => setIsMasterCartModalOpen(true),
      });
    }
    if (overduePawnsCount > 0) {
      list.push({
        id: 'pawn',
        label: `${overduePawnsCount} Gadai Jatuh Tempo`,
        detail: 'Perlu konfirmasi tebus / perpanjang',
        tone: 'rose',
        actionLabel: 'Cek Gadai',
        onClick: () => setActiveTab('gadai'),
      });
    }
    if (readyServicesCount > 0) {
      list.push({
        id: 'srv_ready',
        label: `${readyServicesCount} Service Siap Diambil`,
        detail: 'Menunggu pengambilan & pelunasan',
        tone: 'sky',
        actionLabel: 'Lihat Service',
        onClick: () => setActiveTab('service'),
      });
    }
    if (activePrintQueueCount > 0) {
      list.push({
        id: 'print',
        label: `${activePrintQueueCount} Order Cetak Aktif`,
        detail: 'Masih dalam antrean / pengerjaan',
        tone: 'teal',
        actionLabel: 'Buka Percetakan',
        onClick: () => setActiveTab('percetakan'),
      });
    }
    if (lowStockProducts.length > 0) {
      list.push({
        id: 'stock',
        label: `${lowStockProducts.length} Produk Stok Kritis`,
        detail: 'Di bawah batas minimum',
        tone: 'amber',
        actionLabel: 'Kelola Stok',
        onClick: () => setActiveTab('stok'),
      });
    }
    if (unpaidDebtCount > 0) {
      list.push({
        id: 'debt',
        label: `${unpaidDebtCount} Kasbon Belum Lunas`,
        detail: `Total Rp ${unpaidDebtTotal.toLocaleString('id-ID')}`,
        tone: 'rose',
        actionLabel: 'Cek Piutang',
        onClick: () => setActiveTab('hutang_retur'),
      });
    }
    return list;
  }, [
    cartTotalCount,
    overduePawnsCount,
    readyServicesCount,
    activePrintQueueCount,
    lowStockProducts.length,
    unpaidDebtCount,
    unpaidDebtTotal,
    setIsMasterCartModalOpen,
    setActiveTab,
  ]);

  const todayUnifiedFeed = useMemo(() => {
    interface FeedItem {
      id: string;
      division: 'kasir' | 'atm_mini' | 'ppob' | 'service' | 'percetakan' | 'gadai';
      divisionLabel: string;
      ref: string;
      customer: string;
      summary: string;
      time: string;
      amount: number;
      status: string;
      tab: string;
    }

    const extractClock = (raw?: string): string => {
      if (!raw) return '-';
      const m = raw.match(/(\d{1,2}[:.]\d{2})/);
      return m ? m[1].replace('.', ':') : raw.slice(0, 10);
    };

    const items: FeedItem[] = [];

    transactions.forEach((t) => {
      if (extractFlexibleDateKey(t.date) !== todayKey) return;
      items.push({
        id: `pos-${t.id}`,
        division: 'kasir',
        divisionLabel: t.isMasterCart ? 'Keranjang Besar' : 'Kasir POS',
        ref: t.invoiceNo,
        customer: t.customerName || 'Pelanggan Umum',
        summary: `${t.items.length} item (${t.paymentMethod})`,
        time: extractClock(t.date),
        amount: getRetailPortionOfPOS(t),
        status: t.paymentMethod === 'hutang' ? 'Kasbon' : 'Lunas',
        tab: 'kasir',
      });
    });

    (atmMiniTransactions || []).forEach((a) => {
      if (extractFlexibleDateKey(a.date) !== todayKey) return;
      items.push({
        id: `atm-${a.id}`,
        division: 'atm_mini',
        divisionLabel: 'ATM Mini',
        ref: a.traceNo || a.approvalCode || a.id.slice(-6),
        customer: a.customerName || 'Nasabah EDC',
        summary: `${a.bankName} · Rp ${(a.nominal || 0).toLocaleString('id-ID')}`,
        time: extractClock(a.date),
        amount: a.counterFee || 0,
        status: 'Tercatat',
        tab: 'atm_mini',
      });
    });

    (agencyTransactions || []).forEach((a) => {
      if (extractFlexibleDateKey(a.date) !== todayKey) return;
      items.push({
        id: `ag-${a.id}`,
        division: 'atm_mini',
        divisionLabel: 'Agen Transfer',
        ref: a.refNo,
        customer: a.customerName || 'Pelanggan Agen',
        summary: `${a.provider} · Rp ${(a.nominal || 0).toLocaleString('id-ID')}`,
        time: extractClock(a.date),
        amount: a.counterFee || 0,
        status: 'Tercatat',
        tab: 'atm_mini',
      });
    });

    ppobTransactions.forEach((p) => {
      if (extractFlexibleDateKey(p.date) !== todayKey) return;
      items.push({
        id: `ppob-${p.id}`,
        division: 'ppob',
        divisionLabel: 'Pulsa & PPOB',
        ref: p.refNo || p.id.slice(-6),
        customer: p.customerName || p.targetNumber,
        summary: p.packageName,
        time: extractClock(p.date),
        amount: p.sellingPrice || 0,
        status: 'Sukses',
        tab: 'ppob',
      });
    });

    services.forEach((s) => {
      if (
        extractFlexibleDateKey(s.dateIn) !== todayKey &&
        extractFlexibleDateKey(s.dateCompleted) !== todayKey
      )
        return;
      items.push({
        id: `srv-${s.id}`,
        division: 'service',
        divisionLabel: 'Service HP',
        ref: s.id,
        customer: s.customerName,
        summary: `${s.deviceModel} · ${s.problemDescription}`,
        time: extractClock(s.dateCompleted || s.dateIn),
        amount: s.status === 'diambil' ? s.totalCost : s.downPayment,
        status: s.status,
        tab: 'service',
      });
    });

    (printOrders || []).forEach((o) => {
      if (extractFlexibleDateKey(o.date) !== todayKey) return;
      items.push({
        id: `prt-${o.id}`,
        division: 'percetakan',
        divisionLabel: 'Percetakan',
        ref: o.id,
        customer: o.customerName || 'Pelanggan Umum',
        summary: `${o.items.length} jenis cetak`,
        time: extractClock(o.date),
        amount: o.status === 'selesai' || o.status === 'diambil' ? o.totalAmount : o.downPayment,
        status: o.status,
        tab: 'percetakan',
      });
    });

    (pawns || []).forEach((pw) => {
      if (extractFlexibleDateKey(pw.date) !== todayKey) return;
      items.push({
        id: `pwn-${pw.id}`,
        division: 'gadai',
        divisionLabel: 'Gadai Barang',
        ref: pw.pawnCode,
        customer: pw.customerName,
        summary: `${pw.itemName} (Pinj. Rp ${(pw.loanAmount || 0).toLocaleString('id-ID')})`,
        time: extractClock(pw.date),
        amount: pw.serviceFee || 0,
        status: pw.status,
        tab: 'gadai',
      });
    });

    return items.sort((a, b) => b.time.localeCompare(a.time));
  }, [
    transactions,
    atmMiniTransactions,
    agencyTransactions,
    ppobTransactions,
    services,
    printOrders,
    pawns,
    todayKey,
  ]);

  const filteredTodayFeed = useMemo(() => {
    const q = feedSearch.trim().toLowerCase();
    return todayUnifiedFeed.filter((item) => {
      const okDiv = feedFilter === 'semua' || item.division === feedFilter;
      if (!okDiv) return false;
      if (!q) return true;
      return (
        item.customer.toLowerCase().includes(q) ||
        item.ref.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.divisionLabel.toLowerCase().includes(q)
      );
    });
  }, [todayUnifiedFeed, feedFilter, feedSearch]);

  return (
    <div className="flex-1 overflow-y-auto p-3 sm:p-5 md:p-6 bg-[#f3f6f5] space-y-4 sm:space-y-5">
      {/* Real-Time Sync Toast Banner */}
      {lastSyncEvent && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {lastSyncEvent.actionTitle} · {lastSyncEvent.customerName} ·{' '}
                <span className="font-mono text-slate-500">{lastSyncEvent.timestamp}</span>
              </p>
              <p className="text-[11px] text-emerald-900 truncate">{lastSyncEvent.note}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearLastSyncEvent}
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer shrink-0"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Executive Greeting Hero Banner (Themed & Engaging) */}
      <div className={`${theme.heroBg} border ${theme.heroBorder} rounded-2xl p-5 sm:p-6 text-white shadow-sm`}>
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="text-xs text-white/80 font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{liveTimeInfo.dateLabel || 'Hari ini'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{liveTimeInfo.timeLabel || '--:-- WIB'}</span>
              <span aria-hidden="true">·</span>
              <span>{shift.isOpen ? shift.shiftName : 'Kasir Belum Dibuka'}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight text-balance">
              {greetingText}, {shift.cashierName}
            </h2>
            <p className="text-xs sm:text-sm text-white/85 max-w-2xl">
              Hari ini tercatat{' '}
              <strong className="font-mono tabular-nums text-white">
                {todaySummary.count} transaksi
              </strong>{' '}
              senilai{' '}
              <strong className="font-mono tabular-nums text-amber-300">
                Rp {todaySummary.sales.toLocaleString('id-ID')}
              </strong>{' '}
              ({dailyAchievement}% dari target harian).
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-3 shrink-0">
            {/* Compact Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('kasir')}
                className="px-4 py-2 min-h-[40px] bg-white hover:bg-amber-50 text-slate-900 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs active:scale-95"
              >
                <ShoppingCart className="w-4 h-4 text-teal-700" />
                <span>Transaksi Baru</span>
              </button>
              <button
                type="button"
                onClick={() => setIsCashMutationModalOpen(true)}
                className="px-3.5 py-2 min-h-[40px] bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95"
              >
                <Wallet className="w-3.5 h-3.5 text-amber-300" />
                <span>Catat Kas</span>
              </button>
              <button
                type="button"
                onClick={() => openReportCenter()}
                className="px-3.5 py-2 min-h-[40px] bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95"
              >
                <FileText className="w-3.5 h-3.5 text-white" />
                <span>Laporan PDF</span>
              </button>
            </div>

            {/* Subtle Theme Switcher */}
            <div className="flex items-center gap-2 text-[11px] text-white/80">
              <span>Nuansa warna:</span>
              <div className="flex items-center gap-1.5" role="group" aria-label="Pilih nuansa tampilan dashboard">
                {THEME_PRESET_LIST.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setThemeAccent(preset.id)}
                    title={preset.label}
                    aria-label={preset.label}
                    className={`w-4 h-4 rounded-full transition cursor-pointer ${preset.swatch} ${
                      preset.id === themeAccent
                        ? 'ring-2 ring-white scale-110'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Daily Progress Bar */}
        <div className="mt-4 pt-3 border-t border-white/15 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <span className="text-[11px] font-semibold text-white/85 whitespace-nowrap shrink-0">
            Progres Target Harian (Rp {dailyTarget.toLocaleString('id-ID')})
          </span>
          <div className="flex-1 h-2 bg-black/25 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-300 rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, dailyAchievement)}%` }}
            />
          </div>
          <span className="text-xs font-mono font-bold text-amber-200 tabular-nums shrink-0">
            {dailyAchievement}%
          </span>
        </div>
      </div>

      {/* 5 Primary KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('kasir')}
          className="bg-white p-3.5 sm:p-4 rounded-xl border border-emerald-200 hover:border-emerald-400 shadow-xs transition flex flex-col justify-between text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-bold text-slate-500 uppercase truncate">
              Omzet Hari Ini
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 w-full">
            <div className="text-base sm:text-lg font-extrabold text-emerald-950 font-mono tabular-nums truncate">
              Rp {todaySummary.sales.toLocaleString('id-ID')}
            </div>
            <p className="text-[11px] text-emerald-700 mt-0.5 truncate">
              {todaySummary.count} transaksi hari ini
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsCashMutationModalOpen(true)}
          className="bg-white p-3.5 sm:p-4 rounded-xl border border-amber-200 hover:border-amber-400 shadow-xs transition flex flex-col justify-between text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-bold text-slate-500 uppercase truncate">
              Kas Fisik Laci
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 w-full">
            <div className="text-base sm:text-lg font-extrabold text-slate-900 font-mono tabular-nums truncate">
              Rp {drawerCashBalance.toLocaleString('id-ID')}
            </div>
            <p className="text-[11px] text-amber-800 mt-0.5 truncate">Ketuk untuk catat kas</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('service')}
          className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 hover:border-blue-300 shadow-xs transition flex flex-col justify-between text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-bold text-slate-500 uppercase truncate">
              Service Diproses
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 w-full">
            <div className="text-base sm:text-lg font-extrabold text-blue-950 font-mono tabular-nums">
              {activeServicesCount} Unit
            </div>
            <p className="text-[11px] text-blue-700 mt-0.5 truncate">
              {services.filter((s) => s.status === 'antrean').length} antrean ·{' '}
              {services.filter((s) => s.status === 'proses').length} pengerjaan
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('stok')}
          className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 hover:border-amber-300 shadow-xs transition flex flex-col justify-between text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-bold text-slate-500 uppercase truncate">
              Stok Kritis
            </span>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                lowStockProducts.length > 0
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-slate-100 text-slate-400'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 w-full">
            <div
              className={`text-base sm:text-lg font-extrabold font-mono tabular-nums ${
                lowStockProducts.length > 0 ? 'text-amber-800' : 'text-slate-800'
              }`}
            >
              {lowStockProducts.length} Produk
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {lowStockProducts.length > 0 ? 'Ketuk untuk restok' : 'Semua stok aman'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('hutang_retur')}
          className="col-span-2 md:col-span-1 bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 hover:border-purple-300 shadow-xs transition flex flex-col justify-between text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-bold text-slate-500 uppercase truncate">
              Piutang Kasbon
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 w-full">
            <div className="text-base sm:text-lg font-extrabold text-purple-950 font-mono tabular-nums truncate">
              Rp {unpaidDebtTotal.toLocaleString('id-ID')}
            </div>
            <p className="text-[11px] text-purple-700 mt-0.5 truncate">
              {debts.filter((d) => d.status !== 'lunas').length} pelanggan belum lunas
            </p>
          </div>
        </button>
      </div>

      {/* Pusat Pengingat Transaksi ("Jangan Sampai Terlewat") */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-600 shrink-0" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Pusat Pengingat Transaksi
            </h3>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            {pendingReminders.length > 0
              ? `${pendingReminders.length} hal perlu dicek`
              : 'Semua terpantau rapi'}
          </span>
        </div>

        {pendingReminders.length === 0 ? (
          <div className="flex items-center gap-2.5 py-2.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Semua transaksi, keranjang, stok, dan jatuh tempo saat ini sudah rapi — tidak ada yang terlewat.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pendingReminders.map((rem) => {
              const toneClass =
                rem.tone === 'rose'
                  ? 'border-rose-200 bg-rose-50/60 hover:bg-rose-50 text-rose-950'
                  : rem.tone === 'sky'
                  ? 'border-sky-200 bg-sky-50/60 hover:bg-sky-50 text-sky-950'
                  : rem.tone === 'teal'
                  ? 'border-teal-200 bg-teal-50/60 hover:bg-teal-50 text-teal-950'
                  : 'border-amber-200 bg-amber-50/60 hover:bg-amber-50 text-amber-950';
              return (
                <button
                  key={rem.id}
                  type="button"
                  onClick={rem.onClick}
                  className={`p-3 rounded-xl border transition text-left flex items-center justify-between gap-2 cursor-pointer ${toneClass}`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">{rem.label}</div>
                    <div className="text-[11px] opacity-80 truncate">{rem.detail}</div>
                  </div>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold shrink-0 whitespace-nowrap">
                    <span>{rem.actionLabel}</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 6 Revenue Pillars Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Pilar Pendapatan &amp; Profit Konter
            </h3>
            <p className="text-xs text-slate-500">
              Ketuk kartu divisi untuk langsung membuka menu operasionalnya
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('kasir')}
            className="p-3 bg-slate-50 hover:bg-emerald-50/70 rounded-xl border border-slate-200 hover:border-emerald-300 transition cursor-pointer group text-left"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <ShoppingCart className="w-3.5 h-3.5 text-emerald-600" />
                <span>Kasir &amp; Produk</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 shrink-0" />
            </div>
            <div className="text-sm font-extrabold text-slate-900 font-mono tabular-nums truncate">
              Rp {totalSalesPOS.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {transactions.length} nota penjualan
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('atm_mini')}
            className="p-3 bg-slate-50 hover:bg-amber-50/70 rounded-xl border border-slate-200 hover:border-amber-300 transition cursor-pointer group text-left"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Send className="w-3.5 h-3.5 text-amber-600" />
                <span>Jasa ATM &amp; QRIS</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-600 shrink-0" />
            </div>
            <div className="text-sm font-extrabold text-amber-800 font-mono tabular-nums truncate">
              +Rp {totalAgencyProfit.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {totalBankingTransactionsCount} transaksi bank/QRIS
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ppob')}
            className="p-3 bg-slate-50 hover:bg-sky-50/70 rounded-xl border border-slate-200 hover:border-sky-300 transition cursor-pointer group text-left"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Zap className="w-3.5 h-3.5 text-sky-600" />
                <span>Laba PPOB</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 shrink-0" />
            </div>
            <div className="text-sm font-extrabold text-sky-800 font-mono tabular-nums truncate">
              +Rp {totalPPOBProfit.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {ppobTransactions.length} pulsa &amp; tagihan
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('service')}
            className="p-3 bg-slate-50 hover:bg-blue-50/70 rounded-xl border border-slate-200 hover:border-blue-300 transition cursor-pointer group text-left"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Wrench className="w-3.5 h-3.5 text-blue-600" />
                <span>Service HP</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0" />
            </div>
            <div className="text-sm font-extrabold text-blue-900 font-mono tabular-nums truncate">
              Rp {totalServiceRevenue.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {services.length} unit reparasi
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('percetakan')}
            className="p-3 bg-slate-50 hover:bg-rose-50/70 rounded-xl border border-slate-200 hover:border-rose-300 transition cursor-pointer group text-left"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Printer className="w-3.5 h-3.5 text-rose-600" />
                <span>Percetakan</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-rose-600 shrink-0" />
            </div>
            <div className="text-sm font-extrabold text-rose-900 font-mono tabular-nums truncate">
              Rp {totalPrintRevenue.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {printOrders.length} order cetak &amp; foto
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('gadai')}
            className="p-3 bg-slate-50 hover:bg-teal-50/70 rounded-xl border border-slate-200 hover:border-teal-300 transition cursor-pointer group text-left"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Scale className="w-3.5 h-3.5 text-teal-600" />
                <span>Gadai Barang</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-600 shrink-0" />
            </div>
            <div className="text-sm font-extrabold text-teal-900 font-mono tabular-nums truncate">
              +Rp {totalPawnFee.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {(pawns || []).length} gadai · {activePawnsCount} aktif
            </div>
          </button>
        </div>
      </div>

      {/* Dual Visualization Row: Bar Performance Chart + Division Share Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
                Grafik Kinerja Penjualan &amp; Volume Transaksi
              </h3>
              <p className="text-xs text-slate-500">
                Dihitung langsung dari transaksi nyata semua divisi usaha
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
              {[
                { id: 'harian', label: 'Harian' },
                { id: 'mingguan', label: 'Mingguan' },
                { id: 'bulanan', label: 'Bulanan' },
                { id: 'tahunan', label: 'Tahunan' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTimeframe(t.id as TimeframeType)}
                  className={`px-2.5 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                    timeframe === t.id
                      ? 'bg-white text-teal-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
              {[
                { id: 'omzet', label: 'Omzet & Laba' },
                { id: 'volume', label: 'Volume Trx' },
                { id: 'target', label: 'vs Target' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMetric(m.id as ChartMetricMode)}
                  className={`px-2.5 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                    chartMetric === m.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Target Revenue Strip */}
        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-400 text-amber-950 flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-slate-600">Target Bulanan:</span>
                {isEditingTarget ? (
                  <form onSubmit={handleSaveTarget} className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={tempTargetInput}
                      onChange={(e) => setTempTargetInput(e.target.value)}
                      className="w-32 px-2 py-0.5 text-xs font-mono font-bold bg-white border border-teal-400 rounded-md"
                    />
                    <button
                      type="submit"
                      className="px-2 py-0.5 bg-teal-600 text-white rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3 h-3" />
                      <span>Simpan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingTarget(false)}
                      className="px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded text-[11px] cursor-pointer"
                    >
                      Batal
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-extrabold font-mono text-slate-900">
                      Rp {revenueTarget.toLocaleString('id-ID')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTempTargetInput(revenueTarget.toString());
                        setIsEditingTarget(true);
                      }}
                      className="p-1 text-teal-700 hover:bg-teal-100 rounded cursor-pointer"
                      title="Ubah target pendapatan"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-600">
                Realisasi {currentPoint?.periode}:{' '}
                <strong className="font-mono text-slate-900">
                  Rp {(currentPoint?.totalPendapatan || 0).toLocaleString('id-ID')}
                </strong>{' '}
                ({achievementRate}% dari target periode)
              </p>
            </div>
          </div>

          <div className="w-full sm:w-64 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-slate-600">Pencapaian</span>
              <span className="font-mono text-teal-800">{achievementRate}%</span>
            </div>
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  achievementRate >= 100 ? 'bg-emerald-500' : 'bg-teal-600'
                }`}
                style={{ width: `${Math.min(100, achievementRate)}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>{targetGap >= 0 ? 'Surplus' : 'Kurang'}</span>
              <span className={targetGap >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-600 font-bold'}>
                {targetGap >= 0 ? '+' : '-'}Rp {Math.abs(targetGap).toLocaleString('id-ID')}
              </span>
            </div>
          </div>
        </div>

        {targetToast && (
          <div className="p-2 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{targetToast}</span>
          </div>
        )}

        {/* Period 4 Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Total Omzet ({timeframe})
            </span>
            <span className="text-sm sm:text-base font-extrabold text-slate-900 font-mono truncate block mt-0.5">
              Rp {periodTotalOmzet.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Penjualan Kasir &amp; PPOB
            </span>
            <span className="text-sm sm:text-base font-extrabold text-teal-900 font-mono truncate block mt-0.5">
              Rp {periodTotalKasir.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Akumulasi Laba &amp; Jasa
            </span>
            <span className="text-sm sm:text-base font-extrabold text-amber-800 font-mono truncate block mt-0.5">
              +Rp {periodTotalJasa.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Total Volume Transaksi
            </span>
            <span className="text-sm sm:text-base font-extrabold text-slate-900 font-mono truncate block mt-0.5">
              {periodTotalTx.toLocaleString('id-ID')} Transaksi
            </span>
          </div>
        </div>

        {/* Interactive Recharts Bar Chart */}
        <div className="w-full h-72 pt-1 select-none">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={unifiedChartData} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey="periode"
                tick={{ fill: '#64748b', fontSize: 11, fontWeight: 600 }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={chartMetric !== 'volume'}
                tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'monospace' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) =>
                  chartMetric === 'volume'
                    ? `${val}`
                    : val >= 1000000
                    ? `${(val / 1000000).toFixed(1)}Jt`
                    : `${Math.round(val / 1000)}k`
                }
              />
              <Tooltip content={<CustomChartTooltip />} />
              <Legend
                wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                formatter={(val) => <span className="text-slate-700 font-semibold">{val}</span>}
              />

              {chartMetric === 'target' && (
                <ReferenceLine
                  y={currentPoint?.target || revenueTarget}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  strokeWidth={2}
                />
              )}

              {chartMetric === 'omzet' && (
                <>
                  <Bar
                    dataKey="totalPendapatan"
                    name="Omzet Total"
                    fill="#0d9488"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="labaJasa"
                    name="Estimasi Laba & Jasa"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                </>
              )}

              {chartMetric === 'volume' && (
                <>
                  <Bar dataKey="kasir" name="Kasir POS" stackId="vol" fill="#0d9488" maxBarSize={42} />
                  <Bar dataKey="atmMini" name="ATM & QRIS" stackId="vol" fill="#f59e0b" maxBarSize={42} />
                  <Bar dataKey="ppob" name="Pulsa & PPOB" stackId="vol" fill="#0284c7" maxBarSize={42} />
                  <Bar dataKey="servisPrint" name="Servis & Cetak" stackId="vol" fill="#6366f1" maxBarSize={42} />
                  <Bar
                    dataKey="gadai"
                    name="Gadai Barang"
                    stackId="vol"
                    fill="#14b8a6"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                </>
              )}

              {chartMetric === 'target' && (
                <>
                  <Bar
                    dataKey="totalPendapatan"
                    name="Realisasi Omzet"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={40}
                  />
                  <Bar
                    dataKey="target"
                    name="Target Periode"
                    fill="#cbd5e1"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={40}
                  />
                </>
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
        </div>

        {/* Division Revenue Share Donut Chart */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
              Komposisi Pendapatan Divisi
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Porsi kontribusi tiap layanan konter secara keseluruhan
            </p>
          </div>

          {divisionShareData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs text-slate-500 gap-2">
              <BarChart3 className="w-8 h-8 text-slate-300" />
              <span>Belum ada data pendapatan untuk ditampilkan.</span>
              <button
                type="button"
                onClick={() => setActiveTab('kasir')}
                className="px-3 py-1.5 rounded-lg bg-teal-700 text-white font-bold cursor-pointer"
              >
                Mulai Transaksi Pertama
              </button>
            </div>
          ) : (
            <>
              <div className="relative w-full h-56 select-none">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={divisionShareData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                    >
                      {divisionShareData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any) => `Rp ${Number(val).toLocaleString('id-ID')}`}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-4">
                  <span className="text-[10px] font-semibold text-slate-500">Total Tercatat</span>
                  <span className="text-xs font-extrabold text-slate-900 font-mono tabular-nums leading-tight">
                    Rp {totalAllDivisionValue >= 1000000
                      ? `${(totalAllDivisionValue / 1000000).toFixed(1)}Jt`
                      : totalAllDivisionValue.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                {divisionShareData.map((d) => {
                  const pct =
                    totalAllDivisionValue > 0
                      ? Math.round((d.value / totalAllDivisionValue) * 100)
                      : 0;
                  return (
                    <div key={d.name} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0 text-slate-700 font-medium">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: d.color }}
                        />
                        <span className="truncate">{d.name}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 font-bold shrink-0">
                        {pct}% · Rp {d.value.toLocaleString('id-ID')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Unified Today Transaction Feed (All Divisions) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              Catatan Transaksi Hari Ini (Semua Divisi)
            </h3>
            <p className="text-xs text-slate-500">
              {todayUnifiedFeed.length} transaksi tercatat hari ini lintas kasir, ATM mini, PPOB, service, cetak, dan gadai
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={feedSearch}
                onChange={(e) => setFeedSearch(e.target.value)}
                placeholder="Cari nama, nota, barang..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 w-48 sm:w-56"
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none bg-slate-100 p-1 rounded-lg">
              {[
                { id: 'semua', label: 'Semua' },
                { id: 'kasir', label: 'Kasir' },
                { id: 'atm_mini', label: 'ATM' },
                { id: 'ppob', label: 'PPOB' },
                { id: 'service', label: 'Service' },
                { id: 'percetakan', label: 'Cetak' },
                { id: 'gadai', label: 'Gadai' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFeedFilter(t.id)}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 ${
                    feedFilter === t.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredTodayFeed.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 space-y-2">
            <Clock className="w-7 h-7 text-slate-300 mx-auto" />
            <p>
              {feedSearch || feedFilter !== 'semua'
                ? 'Tidak ada transaksi hari ini yang cocok dengan filter.'
                : 'Belum ada transaksi tercatat hari ini.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-72">
            <table className="w-full min-w-[680px] text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold text-[11px] border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-2 px-3">Waktu</th>
                  <th className="py-2 px-3">Divisi &amp; Referensi</th>
                  <th className="py-2 px-3">Pelanggan</th>
                  <th className="py-2 px-3">Rincian</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Nilai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTodayFeed.slice(0, 40).map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setActiveTab(item.tab)}
                    className="hover:bg-slate-50 cursor-pointer transition"
                  >
                    <td className="py-2 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.time}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{item.divisionLabel}</span>
                      <span className="text-slate-400"> · </span>
                      <span className="font-mono text-[11px] text-slate-500">{item.ref}</span>
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-800 max-w-[160px] truncate">
                      {item.customer}
                    </td>
                    <td className="py-2 px-3 text-slate-600 max-w-[220px] truncate">
                      {item.summary}
                    </td>
                    <td className="py-2 px-3 text-slate-700 capitalize whitespace-nowrap">
                      {item.status.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      Rp {item.amount.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Traffic Analytics (1 Hari · 1 Minggu · 1 Bulan) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              Pemantauan Pelanggan Masuk Otomatis
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Dihitung otomatis dari semua divisi konter (1 struk Keranjang Besar dihitung 1 kunjungan)
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shrink-0">
            <Clock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>
              {liveTimeInfo.dateLabel ? `${liveTimeInfo.dateLabel} · ${liveTimeInfo.timeLabel}` : '...'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {customerAnalytics.periods.map((stat) => {
            const isSelected = customerPeriodTab === stat.periodId;
            return (
              <button
                key={stat.periodId}
                type="button"
                onClick={() => setCustomerPeriodTab(stat.periodId)}
                className={`text-left p-3.5 transition cursor-pointer flex flex-col justify-between gap-2 ${
                  isSelected ? 'bg-teal-50/75' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div>
                  <span className="text-xs font-extrabold text-slate-900 block">
                    {stat.label}
                  </span>
                  <span className="text-[11px] text-slate-500">{stat.sublabel}</span>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black text-slate-900 font-mono tabular-nums leading-none">
                    {stat.totalVisits.toLocaleString('id-ID')}
                  </span>
                  <span className="text-xs font-bold text-slate-600">Pelanggan Masuk</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/80 text-xs">
                  <div>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <UserCheck className="w-3 h-3 text-teal-600" />
                      Pelanggan Beda
                    </span>
                    <span className="text-sm font-extrabold text-teal-900 font-mono tabular-nums block">
                      {stat.uniqueCustomers.toLocaleString('id-ID')} Orang
                    </span>
                  </div>
                  <div className="border-l border-slate-200/80 pl-2.5">
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Repeat className="w-3 h-3 text-amber-600" />
                      Pelanggan Sama
                    </span>
                    <span className="text-sm font-extrabold text-amber-900 font-mono tabular-nums block">
                      {stat.repeatCustomers.toLocaleString('id-ID')} Orang
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 border border-slate-200 rounded-xl p-3.5 bg-slate-50/50">
            <div className="text-xs font-bold text-slate-800 mb-2">
              Perbandingan 1 Hari · 1 Minggu · 1 Bulan
            </div>
            <div className="w-full h-44 select-none">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={customerAnalytics.comparisonChart}
                  margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#475569', fontSize: 11, fontWeight: 700 }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 10.5 }} />
                  <Bar dataKey="totalMasuk" name="Total Masuk" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="pelangganBeda" name="Pelanggan Beda" fill="#0284c7" radius={[3, 3, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="pelangganSama" name="Pelanggan Sama" fill="#d97706" radius={[3, 3, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-7 border border-slate-200 rounded-xl p-3.5 bg-white space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900">
                  Rincian {activeCustomerStats.label}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {activeCustomerStats.namedVisitsCount} kunjungan bernama ·{' '}
                  {activeCustomerStats.anonymousWalkInCount} pelanggan umum
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/70 self-start">
                <button
                  type="button"
                  onClick={() => setCustomerListFilter('sama')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                    customerListFilter === 'sama'
                      ? 'bg-white text-amber-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Pelanggan Sama ({activeCustomerStats.repeatCustomers})
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerListFilter('semua')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                    customerListFilter === 'semua'
                      ? 'bg-white text-teal-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Semua Unik ({activeCustomerStats.uniqueCustomers})
                </button>
              </div>
            </div>

            {(() => {
              const itemsToShow =
                customerListFilter === 'sama'
                  ? activeCustomerStats.repeatCustomerList
                  : activeCustomerStats.allCustomerList;

              if (itemsToShow.length === 0) {
                return (
                  <div className="py-5 px-3 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    {customerListFilter === 'sama'
                      ? `Belum ada pelanggan berulang pada periode ${activeCustomerStats.label.toLowerCase()}.`
                      : `Belum ada kunjungan pelanggan pada periode ${activeCustomerStats.label.toLowerCase()}.`}
                  </div>
                );
              }

              return (
                <div className="max-h-[184px] overflow-y-auto divide-y divide-slate-100 pr-1">
                  {itemsToShow.slice(0, 20).map((cust, idx) => (
                    <div
                      key={cust.key}
                      className="py-2 flex items-center justify-between gap-2 text-xs px-1"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-slate-100 text-slate-600 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{cust.displayName}</div>
                          <div className="text-[10.5px] text-slate-500 truncate">
                            {cust.divisions.join(', ')} · {cust.lastDateKey}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-extrabold text-teal-800 shrink-0">
                        {cust.visitCount}x
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Workspace: Stok Kritis & Aset HPP (Left) + Audit Kas, Saldo Digital & Shift (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Critical Stock & Inventory Valuation */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Stok Kritis (Perlu Restock)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('stok')}
                className="text-xs text-teal-700 font-bold hover:underline cursor-pointer shrink-0"
              >
                Kelola Stok
              </button>
            </div>

            {lowStockProducts.length === 0 ? (
              <div className="py-8 text-center text-slate-500 text-xs">
                <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-1.5" />
                Semua stok produk berada di atas batas minimum.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {lowStockProducts.slice(0, 6).map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">{p.name}</div>
                      <div className="text-[10.5px] text-slate-500 font-mono truncate">
                        {p.sku} · Min {p.minStock} {p.unit}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-rose-600 font-mono">
                        Sisa {p.stock}
                      </span>
                      <button
                        type="button"
                        onClick={() => restockProduct(p.id, 10)}
                        className="px-2.5 py-1 text-[11px] font-bold bg-teal-600 hover:bg-teal-500 text-white rounded-lg cursor-pointer"
                      >
                        +10
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl">
            <div>
              <span className="text-slate-500 font-semibold block text-[10px]">
                Aset Modal HPP Aktif
              </span>
              <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                Rp {stockValuation.totalAssetHpp.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 font-semibold block text-[10px]">
                Potensi Omzet Aktif
              </span>
              <span className="font-mono font-extrabold text-emerald-700 tabular-nums">
                Rp {stockValuation.totalPotentialRevenue.toLocaleString('id-ID')}
              </span>
            </div>
          </div>
        </div>

        {/* Audit Kas, Likuiditas Digital & Shift Control */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Audit Kas, Likuiditas &amp; Shift
                </h3>
                <p className="text-[11px] text-slate-500">
                  {shift.isOpen
                    ? `Aktif: ${shift.cashierName} (${shift.shiftName}) · Buka ${shift.startTime}`
                    : `Kasir Tutup · Terakhir ${shift.closedAt || 'Standby'}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={handleCopyReconciliationReport}
                className="px-2.5 py-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                {reconcileCopied ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{reconcileCopied ? 'Tersalin' : 'Salin WA'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsDenominationOpen((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer ${
                  isDenominationOpen
                    ? 'bg-teal-700 text-white'
                    : 'bg-teal-50 text-teal-800 border border-teal-200'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Hitung Pecahan</span>
              </button>
              <button
                type="button"
                onClick={() => setIsShiftModalOpen(true)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer ${
                  shift.isOpen
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                }`}
              >
                {shift.isOpen ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                <span>{shift.isOpen ? 'Tutup Kasir' : 'Buka Kasir'}</span>
              </button>
            </div>
          </div>

          {reconcileToast && (
            <div className="p-2 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              {reconcileToast}
            </div>
          )}

          {/* 3 Compact Liquidity Columns */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1">
              <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                Kas Laci Sistem
              </span>
              <div className="text-base font-black font-mono text-emerald-950 tabular-nums">
                Rp {drawerCashBalance.toLocaleString('id-ID')}
              </div>
              <div className="text-[10.5px] font-mono text-slate-600">
                +{totalCashInShift.toLocaleString('id-ID')} / -{totalCashOutShift.toLocaleString('id-ID')}
              </div>
            </div>

            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-amber-900">
                  Fisik Dihitung
                </span>
                <button
                  type="button"
                  onClick={() => setPhysicalCashCounted(drawerCashBalance)}
                  className="text-[10px] font-bold text-amber-800 hover:underline cursor-pointer"
                >
                  Samakan
                </button>
              </div>
              <input
                type="number"
                min="0"
                step="any"
                value={physicalCashCounted || ''}
                onChange={(e) => setPhysicalCashCounted(Number(e.target.value) || 0)}
                className="w-full px-2 py-1 text-sm font-mono font-black bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
              <div
                className={`text-[10.5px] font-mono font-bold ${
                  isShiftBalanced
                    ? 'text-emerald-700'
                    : isShiftSurplus
                    ? 'text-amber-700'
                    : 'text-rose-700'
                }`}
              >
                {isShiftBalanced
                  ? 'Seimbang (Rp 0)'
                  : `Selisih ${selisihShift > 0 ? '+' : '-'}Rp ${Math.abs(selisihShift).toLocaleString('id-ID')}`}
              </div>
            </div>

            <div className="p-3 bg-sky-50/70 border border-sky-200 rounded-xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-sky-900">
                  Saldo Digital Bank
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditingDigitalBalance((v) => !v)}
                  className="text-[10px] font-bold text-sky-800 hover:underline cursor-pointer"
                >
                  Ubah
                </button>
              </div>
              <div className="text-base font-black font-mono text-sky-950 tabular-nums">
                Rp {digitalBalance.toLocaleString('id-ID')}
              </div>
              <div className="text-[10.5px] font-mono text-slate-600">
                Rasio {cashPercentage}% Tunai : {digitalPercentage}% Digital
              </div>
            </div>
          </div>

          {/* Liquidity Split Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>
                Total Likuiditas Konter:{' '}
                <strong className="font-mono text-slate-900">
                  Rp {totalOperationalAssets.toLocaleString('id-ID')}
                </strong>
              </span>
              <span className="font-mono">
                {cashPercentage}% Kas / {digitalPercentage}% Digital
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
              <div className="h-full bg-emerald-500" style={{ width: `${cashPercentage}%` }} />
              <div className="h-full bg-sky-600" style={{ width: `${digitalPercentage}%` }} />
            </div>
          </div>

          {isEditingDigitalBalance && (
            <form
              onSubmit={handleSaveDigitalBalance}
              className="p-3 bg-sky-50 border border-sky-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <span className="font-bold text-sky-950 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-sky-600" />
                Update Saldo Digital:
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={tempDigitalInput}
                  onChange={(e) => setTempDigitalInput(e.target.value)}
                  className="w-40 px-2.5 py-1 font-mono font-bold bg-white border border-sky-300 rounded-lg"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-3 py-1 bg-sky-600 text-white rounded-lg font-bold cursor-pointer"
                >
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingDigitalBalance(false)}
                  className="px-2 py-1 bg-slate-200 text-slate-700 rounded-lg font-bold cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          )}

          {digitalToast && (
            <div className="p-2 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              {digitalToast}
            </div>
          )}

          {isDenominationOpen && (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-950 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-amber-700" />
                  Kalkulator Pecahan Uang Laci
                </span>
                <button
                  type="button"
                  onClick={handleResetDenominations}
                  className="text-[11px] font-bold text-amber-900 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { key: '100000', label: '100rb', val: 100000 },
                  { key: '50000', label: '50rb', val: 50000 },
                  { key: '20000', label: '20rb', val: 20000 },
                  { key: '10000', label: '10rb', val: 10000 },
                  { key: '5000', label: '5rb', val: 5000 },
                  { key: '2000', label: '2rb', val: 2000 },
                  { key: '1000', label: '1rb', val: 1000 },
                  { key: 'koin', label: 'Koin (Rp)', val: 1 },
                ].map((d) => (
                  <div key={d.key} className="bg-white p-2 rounded-lg border border-amber-200 text-xs">
                    <span className="text-[10px] font-bold text-slate-600 block">{d.label}</span>
                    <input
                      type="number"
                      min="0"
                      value={denominations[d.key] || ''}
                      onChange={(e) => handleDenominationChange(d.key, Number(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full mt-1 px-1.5 py-0.5 text-xs font-mono font-bold bg-amber-50/50 border border-amber-200 rounded"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {!isShiftBalanced && (
            <div
              className={`p-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                isShiftSurplus
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                Selisih kas fisik vs sistem:{' '}
                <strong className="font-mono">
                  {selisihShift > 0 ? '+' : '-'}Rp {Math.abs(selisihShift).toLocaleString('id-ID')}
                </strong>
                . Periksa kasbon, kembalian, atau pengeluaran kas.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Compact Shift History Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Riwayat Buka &amp; Tutup Shift Kasir
            </h3>
          </div>
          <span className="text-xs text-slate-500 font-mono">
            {shiftHistory.length} catatan shift
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase font-bold text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2 px-3">Shift &amp; Petugas</th>
                <th className="py-2 px-3">Buka → Tutup</th>
                <th className="py-2 px-3 text-right">Modal Awal</th>
                <th className="py-2 px-3 text-right">Fisik Laci</th>
                <th className="py-2 px-3 text-right">Saldo Digital</th>
                <th className="py-2 px-3 text-center">Selisih</th>
                <th className="py-2 px-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {shiftHistory && shiftHistory.length > 0 ? (
                shiftHistory.slice(0, 6).map((rec) => {
                  const isMatch = rec.difference === 0;
                  const nonZeroDigital = (rec.digitalBalances || []).filter((d) => d.amount > 0);
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span>{rec.cashierName}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-500">{rec.shiftName}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-700">
                        {rec.startTime} → {rec.endTime}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        Rp {rec.startingCash.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        Rp {rec.actualCash.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {rec.totalDigitalBalance !== undefined ? (
                          <div>
                            <div className="font-bold text-teal-800">
                              Rp {rec.totalDigitalBalance.toLocaleString('id-ID')}
                            </div>
                            {nonZeroDigital.length > 0 && (
                              <div className="text-[10px] text-slate-500 truncate max-w-[180px] ml-auto" title={nonZeroDigital.map((d) => `${d.label}: Rp ${d.amount.toLocaleString('id-ID')}`).join(' · ')}>
                                {nonZeroDigital.map((d) => d.label).join(', ')}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-bold tabular-nums">
                        <span
                          className={
                            isMatch
                              ? 'text-emerald-700'
                              : rec.difference > 0
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }
                        >
                          {isMatch
                            ? 'Rp 0'
                            : `${rec.difference > 0 ? '+' : '-'}Rp ${Math.abs(rec.difference).toLocaleString('id-ID')}`}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-500 text-[11px] max-w-[200px] truncate">
                        {rec.note || (rec.closeType === 'tutup_toko' ? 'Tutup Toko' : 'Serah Terima')}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Belum ada riwayat penutupan shift kasir.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
