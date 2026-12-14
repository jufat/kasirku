import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  Download,
  Printer,
  X,
  Check,
  Search,
  Calendar,
  CheckCircle,
  SlidersHorizontal,
  BarChart3,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import {
  ReportPaperOrientation,
  ReportPeriodPreset,
  ReportSectionId,
} from '../../types/pos';
import {
  ALL_REPORT_SECTIONS,
  DEFAULT_ALL_SECTION_IDS,
  buildComprehensiveReportData,
  extractFlexibleDateKey,
  generateComprehensiveReportPdf,
  rp,
  rpCompact,
} from '../../utils/pdfReportBuilder';
import { toLocalDateKey } from '../../utils/customerAnalytics';
import { mergeAllDebtsForRecap } from '../../utils/debtArchive';

const PERIOD_OPTIONS: Array<{ id: ReportPeriodPreset; label: string }> = [
  { id: 'hari_ini', label: 'Hari Ini' },
  { id: 'mingguan', label: 'Mingguan' },
  { id: 'bulanan', label: 'Bulanan' },
  { id: 'tahunan', label: 'Tahunan' },
  { id: 'semua', label: 'Semua Data' },
  { id: 'kustom', label: 'Rentang Tanggal' },
];

const MONTH_OPTIONS = [
  { value: '01', label: 'Januari' },
  { value: '02', label: 'Februari' },
  { value: '03', label: 'Maret' },
  { value: '04', label: 'April' },
  { value: '05', label: 'Mei' },
  { value: '06', label: 'Juni' },
  { value: '07', label: 'Juli' },
  { value: '08', label: 'Agustus' },
  { value: '09', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
];

const QUICK_BUNDLES: Array<{ label: string; sections: ReportSectionId[] }> = [
  { label: 'Semua Lengkap (11 Bagian)', sections: DEFAULT_ALL_SECTION_IDS },
  {
    label: 'Harian Kasir & Transaksi',
    sections: ['ringkasan', 'kasir', 'atm_mini', 'ppob', 'service', 'percetakan'],
  },
  {
    label: 'Keuangan, Kas & Shift',
    sections: ['ringkasan', 'kas_harian', 'hutang_retur', 'shift'],
  },
  {
    label: 'Stok & Nilai Aset HPP',
    sections: ['ringkasan', 'stok'],
  },
];

const KPI_BORDER_ACCENTS = [
  'border-l-teal-600',
  'border-l-amber-500',
  'border-l-emerald-500',
  'border-l-blue-600',
  'border-l-violet-600',
  'border-l-rose-600',
];

export const ReportCenterModal: React.FC = () => {
  const {
    isReportModalOpen,
    setIsReportModalOpen,
    reportInitialSections,
    storeProfile,
    shift,
    drawerCashBalance,
    digitalBalance,
    products,
    transactions,
    atmMiniTransactions,
    agencyTransactions,
    ppobTransactions,
    services,
    printOrders,
    pawns,
    mutations,
    debts,
    archivedDebts,
    returns,
    shiftHistory,
  } = usePOS();

  const allDebtsForReport = useMemo(
    () => mergeAllDebtsForRecap(debts, archivedDebts),
    [debts, archivedDebts]
  );

  const [selectedSections, setSelectedSections] = useState<ReportSectionId[]>(
    DEFAULT_ALL_SECTION_IDS
  );
  const [periodPreset, setPeriodPreset] = useState<ReportPeriodPreset>('semua');
  const [weekAnchorDate, setWeekAnchorDate] = useState<string>(() => toLocalDateKey(new Date()));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [selectedYear, setSelectedYear] = useState<string>(() =>
    String(new Date().getFullYear())
  );
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(1);
    return toLocalDateKey(d);
  });
  const [customEndDate, setCustomEndDate] = useState<string>(() => toLocalDateKey(new Date()));
  const [orientation, setOrientation] = useState<ReportPaperOrientation>('portrait');
  const [includeCharts, setIncludeCharts] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSectionPicker, setShowSectionPicker] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<string>('');

  // Extract available years dynamically from recorded transactions + baseline years
  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const yrSet = new Set<string>([
      String(currentYear - 1),
      String(currentYear),
      String(currentYear + 1),
    ]);
    const collect = (raw?: string) => {
      const k = extractFlexibleDateKey(raw);
      if (k && /^\d{4}/.test(k)) yrSet.add(k.slice(0, 4));
    };
    transactions.forEach((t) => collect(t.date));
    atmMiniTransactions.forEach((t) => collect(t.date));
    agencyTransactions.forEach((t) => collect(t.date));
    ppobTransactions.forEach((t) => collect(t.date));
    services.forEach((s) => collect(s.dateIn));
    printOrders.forEach((p) => collect(p.date));
    mutations.forEach((m) => collect(m.timestamp));
    allDebtsForReport.forEach((d) => {
      collect(d.date);
      collect(d.paidOffAt);
    });
    return Array.from(yrSet).sort((a, b) => b.localeCompare(a));
  }, [
    transactions,
    atmMiniTransactions,
    agencyTransactions,
    ppobTransactions,
    services,
    printOrders,
    mutations,
    allDebtsForReport,
  ]);

  useEffect(() => {
    if (!isReportModalOpen) return;
    setPdfFeedback('');
    if (reportInitialSections && reportInitialSections.length > 0) {
      setSelectedSections(reportInitialSections);
    } else {
      setSelectedSections(DEFAULT_ALL_SECTION_IDS);
    }
  }, [isReportModalOpen, reportInitialSections]);

  const reportData = useMemo(
    () =>
      buildComprehensiveReportData({
        storeProfile,
        shift,
        drawerCashBalance,
        digitalBalance,
        products,
        transactions,
        atmMiniTransactions,
        agencyTransactions,
        ppobTransactions,
        services,
        printOrders,
        pawns,
        mutations,
        debts: allDebtsForReport,
        returns,
        shiftHistory,
        selectedSections,
        periodPreset,
        weekAnchorDate,
        selectedMonth,
        selectedYear,
        customStartDate,
        customEndDate,
        searchQuery,
        includeCharts,
      }),
    [
      storeProfile,
      shift,
      drawerCashBalance,
      digitalBalance,
      products,
      transactions,
      atmMiniTransactions,
      agencyTransactions,
      ppobTransactions,
      services,
      printOrders,
      pawns,
      mutations,
      allDebtsForReport,
      returns,
      shiftHistory,
      selectedSections,
      periodPreset,
      weekAnchorDate,
      selectedMonth,
      selectedYear,
      customStartDate,
      customEndDate,
      searchQuery,
      includeCharts,
    ]
  );

  if (!isReportModalOpen) return null;

  const toggleSection = (id: ReportSectionId) => {
    setSelectedSections((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const handleDownloadPdf = () => {
    setIsGeneratingPdf(true);
    setPdfFeedback('');
    try {
      const fileName = generateComprehensiveReportPdf(
        reportData,
        selectedSections,
        orientation,
        includeCharts
      );
      setPdfFeedback(`PDF berwarna berhasil diunduh: ${fileName}`);
      setTimeout(() => setPdfFeedback(''), 6000);
    } catch (err: any) {
      setPdfFeedback(err?.message || 'Gagal membuat file PDF.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handlePrintA4 = () => {
    document.body.classList.add('printing-a4-report');
    const cleanup = () => {
      document.body.classList.remove('printing-a4-report');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1500);
    }, 60);
  };

  const renderVisualChartsSection = () => {
    const {
      trendTitle,
      trendSubtitle,
      trendPoints,
      sectorSlices,
      totalSectorRevenue,
      paymentMix,
      cashFlowSummary,
    } = reportData.charts;

    const maxTrendVal = Math.max(
      1,
      ...trendPoints.map((p) => Math.max(p.omzet, p.laba))
    );
    const scaleMax = maxTrendVal <= 1 ? 100000 : maxTrendVal * 1.15;

    // SVG dimensions for grouped bar chart
    const svgW = 680;
    const svgH = 220;
    const padL = 62;
    const padR = 16;
    const padT = 22;
    const padB = 38;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const slotW = plotW / Math.max(1, trendPoints.length);
    const barW = Math.min(22, Math.max(7, slotW * 0.28));
    const barGap = 4;

    // Donut SVG params
    const donutSize = 138;
    const donutR = 48;
    const donutCircumference = 2 * Math.PI * donutR;
    const activeSlices = sectorSlices.filter((s) => s.value > 0);
    let cumulativeFraction = 0;

    // Cashflow split
    const cfSum = Math.max(1, cashFlowSummary.inflow + cashFlowSummary.outflow);
    const cfInPct = Math.round((cashFlowSummary.inflow / cfSum) * 100);
    const cfOutPct = 100 - cfInPct;

    return (
      <div className="space-y-3 report-section-block">
        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 report-section-header">
          <h5 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
            Diagram Visual &amp; Grafik Analitik Berwarna
          </h5>
          <span className="text-[11px] font-semibold text-slate-500">
            Otomatis ikut tercetak di PDF
          </span>
        </div>

        {/* 1. Grouped Bar Chart: Tren Omzet & Estimasi Laba */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h6 className="text-xs sm:text-sm font-extrabold text-slate-900">{trendTitle}</h6>
              <p className="text-[11px] text-slate-500">{trendSubtitle}</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-bold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-teal-600 inline-block" />
                Omzet Usaha
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-amber-500 inline-block" />
                Estimasi Laba
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full min-w-[460px] h-auto max-h-[240px]"
              role="img"
              aria-label={trendTitle}
            >
              {/* Horizontal Gridlines */}
              {[0, 0.33, 0.66, 1].map((ratio, idx) => {
                const y = padT + plotH - ratio * plotH;
                const val = Math.round(scaleMax * ratio);
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke={idx === 0 ? '#94a3b8' : '#cbd5e1'}
                      strokeWidth={idx === 0 ? 1.2 : 0.8}
                      strokeDasharray={idx === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="10"
                      fontWeight="600"
                    >
                      {val === 0 ? 'Rp 0' : rpCompact(val)}
                    </text>
                  </g>
                );
              })}

              {/* Grouped Bars */}
              {trendPoints.map((pt, idx) => {
                const cx = padL + slotW * idx + slotW / 2;
                const groupW = barW * 2 + barGap;
                const x1 = cx - groupW / 2;
                const x2 = x1 + barW + barGap;
                const h1 = pt.omzet > 0 ? Math.max(4, (pt.omzet / scaleMax) * plotH) : 0;
                const h2 = pt.laba > 0 ? Math.max(4, (pt.laba / scaleMax) * plotH) : 0;

                return (
                  <g key={pt.key}>
                    {h1 > 0 && (
                      <>
                        <rect
                          x={x1}
                          y={padT + plotH - h1}
                          width={barW}
                          height={h1}
                          rx={3}
                          fill="#0d9488"
                        />
                        {trendPoints.length <= 12 && (
                          <text
                            x={x1 + barW / 2}
                            y={padT + plotH - h1 - 4}
                            textAnchor="middle"
                            fill="#0f766e"
                            fontSize="8.5"
                            fontWeight="700"
                          >
                            {rpCompact(pt.omzet)}
                          </text>
                        )}
                      </>
                    )}
                    {h2 > 0 && (
                      <rect
                        x={x2}
                        y={padT + plotH - h2}
                        width={barW}
                        height={h2}
                        rx={3}
                        fill="#f59e0b"
                      />
                    )}

                    <text
                      x={cx}
                      y={padT + plotH + 15}
                      textAnchor="middle"
                      fill="#1e293b"
                      fontSize="10.5"
                      fontWeight="700"
                    >
                      {pt.label}
                    </text>
                    {pt.subLabel && (
                      <text
                        x={cx}
                        y={padT + plotH + 27}
                        textAnchor="middle"
                        fill="#64748b"
                        fontSize="9"
                      >
                        {pt.subLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* 2. Bottom Row: Sector Donut + Payment Mix & Cashflow */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Sector Donut */}
          <div className="lg:col-span-7 rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <h6 className="text-xs font-extrabold text-slate-900">
                Komposisi Omzet per Sektor Usaha
              </h6>
              <span className="text-[11px] font-mono font-bold text-slate-600">
                {rp(totalSectorRevenue)}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="shrink-0 relative flex items-center justify-center">
                <svg
                  width={donutSize}
                  height={donutSize}
                  viewBox={`0 0 ${donutSize} ${donutSize}`}
                  className="-rotate-90"
                  role="img"
                  aria-label="Diagram Donut Kontribusi Sektor Usaha"
                >
                  <circle
                    cx={donutSize / 2}
                    cy={donutSize / 2}
                    r={donutR}
                    fill="transparent"
                    stroke="#e2e8f0"
                    strokeWidth="22"
                  />
                  {activeSlices.map((slice) => {
                    const frac = slice.value / totalSectorRevenue;
                    const dash = frac * donutCircumference;
                    const offset = -cumulativeFraction * donutCircumference;
                    cumulativeFraction += frac;
                    return (
                      <circle
                        key={slice.id}
                        cx={donutSize / 2}
                        cy={donutSize / 2}
                        r={donutR}
                        fill="transparent"
                        stroke={slice.colorHex}
                        strokeWidth="22"
                        strokeDasharray={`${dash} ${donutCircumference}`}
                        strokeDashoffset={offset}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="text-[9px] font-bold uppercase text-slate-500">Total</span>
                  <span className="text-xs font-black font-mono text-slate-900">
                    {totalSectorRevenue > 0 ? rpCompact(totalSectorRevenue) : 'Rp 0'}
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2">
                {sectorSlices.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: s.colorHex }}
                      />
                      <span className="font-bold text-slate-800 truncate">{s.label}</span>
                    </div>
                    <div className="shrink-0 font-mono tabular-nums text-[11px] text-slate-600">
                      <span className="font-extrabold text-slate-900">{s.sharePct}%</span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span>{rpCompact(s.value)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Payment Mix & Cash Flow */}
          <div className="lg:col-span-5 rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
            <h6 className="text-xs font-extrabold text-slate-900">
              Metode Pembayaran &amp; Arus Kas Laci
            </h6>

            <div className="space-y-2">
              {paymentMix.map((pm) => (
                <div key={pm.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-800">{pm.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      <strong className="text-slate-900">{pm.sharePct}%</strong> ·{' '}
                      {rpCompact(pm.amount)}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(pm.sharePct > 0 ? 4 : 0, pm.sharePct))}%`,
                        backgroundColor: pm.colorHex,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-emerald-700">
                  Kas Masuk: {rpCompact(cashFlowSummary.inflow)}
                </span>
                <span className="text-rose-600">
                  Kas Keluar: {rpCompact(cashFlowSummary.outflow)}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
                {cashFlowSummary.inflow + cashFlowSummary.outflow > 0 && (
                  <>
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${cfInPct}%` }}
                    />
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${cfOutPct}%` }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPrintableDocumentBody = (isPrintTarget: boolean) => (
    <div
      className={
        isPrintTarget
          ? 'w-full bg-white text-slate-900 space-y-5 font-sans'
          : 'bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5 text-slate-900'
      }
    >
      {/* Document Letterhead */}
      <div className="bg-slate-900 text-white rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-base sm:text-lg font-extrabold tracking-tight uppercase">
            {reportData.storeName}
          </h4>
          <p className="text-xs text-slate-300 mt-0.5">
            {reportData.storeSubtitle} · Telp: {reportData.storePhone}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">{reportData.storeAddress}</p>
        </div>

        <div className="sm:text-right shrink-0">
          <p className="text-xs font-extrabold text-emerald-300 uppercase tracking-wide">
            Laporan Usaha Terpadu
          </p>
          <p className="text-xs font-semibold text-white mt-0.5">{reportData.periodLabel}</p>
          <p className="text-[11px] text-slate-300 font-mono tabular-nums mt-0.5">
            {reportData.generatedAtLabel} · {reportData.cashierSummary}
          </p>
        </div>
      </div>

      {/* Ringkasan Eksekutif */}
      {selectedSections.includes('ringkasan') && (
        <div className="space-y-3 report-section-block">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 report-section-header">
            <h5 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
              Ringkasan Eksekutif &amp; Neraca Keuangan
            </h5>
            <span className="text-[11px] font-semibold text-slate-500">
              {reportData.totalIncludedRecords} baris data terpilih
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
            {reportData.summaryMetrics.map((m, idx) => (
              <div
                key={m.label}
                className={`p-3 rounded-xl bg-slate-50 border border-slate-200 border-l-4 ${
                  KPI_BORDER_ACCENTS[idx % KPI_BORDER_ACCENTS.length]
                } space-y-0.5`}
              >
                <p className="text-[10px] font-bold text-slate-500 uppercase">{m.label}</p>
                <p className="text-sm sm:text-base font-black font-mono tabular-nums text-slate-900">
                  {m.value}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{m.detail}</p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-teal-700 text-white">
                  <th className="px-3 py-2 font-bold">Divisi / Sektor Usaha</th>
                  <th className="px-3 py-2 font-bold text-right">Jml Trx</th>
                  <th className="px-3 py-2 font-bold text-right">Omzet / Nominal</th>
                  <th className="px-3 py-2 font-bold text-right">Est. Laba / Jasa</th>
                  <th className="px-3 py-2 font-bold">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {reportData.divisionBreakdownRows.map((row) => (
                  <tr key={row[0]} className="odd:bg-white even:bg-slate-50/70">
                    <td className="px-3 py-2 font-bold text-slate-900">{row[0]}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{row[1]}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                      {row[2]}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {row[3]}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{row[4]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Colorful Visual Diagrams Section */}
      {includeCharts && renderVisualChartsSection()}

      {/* Detailed Selected Module Tables */}
      {reportData.sections.map((sec) => (
        <div key={sec.id} className="space-y-2 report-section-block">
          <div className="flex items-baseline justify-between gap-2 flex-wrap border-b border-slate-200 pb-1.5 report-section-header">
            <h5 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
              {sec.title}
            </h5>
            <span className="text-[11px] font-semibold text-slate-500">{sec.subtitle}</span>
          </div>

          {sec.rows.length === 0 ? (
            <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
              {sec.emptyMessage}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    {sec.headers.map((h, i) => (
                      <th
                        key={h}
                        className={`px-2.5 py-2 font-bold whitespace-nowrap ${
                          sec.rightAlignCols?.includes(i) ? 'text-right' : 'text-left'
                        }`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sec.rows.map((row, rIdx) => (
                    <tr key={`${sec.id}-${rIdx}`} className="odd:bg-white even:bg-slate-50/70">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-2.5 py-1.5 ${
                            sec.rightAlignCols?.includes(cIdx)
                              ? 'text-right font-mono tabular-nums whitespace-nowrap font-semibold'
                              : 'text-slate-700'
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {sec.footerRow && (
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-extrabold text-slate-900">
                      {sec.footerRow.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-2.5 py-2 ${
                            sec.rightAlignCols?.includes(cIdx)
                              ? 'text-right font-mono tabular-nums whitespace-nowrap'
                              : ''
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const selectedMonthYear = selectedMonth.slice(0, 4);
  const selectedMonthPart = selectedMonth.slice(5, 7);

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
        <div className="bg-slate-100 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
          {/* Top Modal Header */}
          <div className="px-4 sm:px-6 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-400/40 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-teal-300" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold leading-tight truncate">
                  Pusat Laporan PDF &amp; Diagram Berwarna
                </h3>
                <p className="text-[11px] text-slate-300 truncate">
                  Laporan Mingguan, Bulanan, Tahunan &amp; Grafik Berwarna siap unduh PDF (.pdf) atau Cetak A4
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePrintA4}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Cetak A4</span>
              </button>

              <button
                type="button"
                disabled={isGeneratingPdf}
                onClick={handleDownloadPdf}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{isGeneratingPdf ? 'Membuat PDF...' : 'Unduh PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Filter & Bundle Control Bar */}
          <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Period Presets */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <Calendar className="w-3.5 h-3.5 text-teal-700 shrink-0 hidden sm:block" />
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodPreset(opt.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                      periodPreset === opt.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Charts Toggle + Orientation + Section Picker Toggle */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIncludeCharts((v) => !v)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    includeCharts
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                      : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Diagram Berwarna: {includeCharts ? 'Aktif' : 'Nonaktif'}</span>
                </button>

                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setOrientation('portrait')}
                    className={`min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      orientation === 'portrait'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    A4 Berdiri
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation('landscape')}
                    className={`min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      orientation === 'landscape'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    A4 Mendatar
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowSectionPicker((v) => !v)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    showSectionPicker
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>Pilih Bagian ({selectedSections.length}/10)</span>
                </button>
              </div>
            </div>

            {/* Contextual Period Pickers (Mingguan / Bulanan / Tahunan / Kustom) + Quick Bundles + Search */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {QUICK_BUNDLES.map((b) => {
                  const isExactMatch =
                    b.sections.length === selectedSections.length &&
                    b.sections.every((s) => selectedSections.includes(s));
                  return (
                    <button
                      key={b.label}
                      type="button"
                      onClick={() => setSelectedSections(b.sections)}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                        isExactMatch
                          ? 'bg-teal-50 border-teal-400 text-teal-900'
                          : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {periodPreset === 'mingguan' && (
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                    <span className="text-[11px] font-bold text-slate-600">Pilih Minggu:</span>
                    <input
                      type="date"
                      value={weekAnchorDate}
                      onChange={(e) => setWeekAnchorDate(e.target.value)}
                      className="text-xs font-mono bg-transparent focus:outline-none text-slate-900"
                    />
                  </div>
                )}

                {periodPreset === 'bulanan' && (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={selectedMonthPart}
                      onChange={(e) => setSelectedMonth(`${selectedMonthYear}-${e.target.value}`)}
                      className="px-2.5 py-1 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-800"
                    >
                      {MONTH_OPTIONS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={selectedMonthYear}
                      onChange={(e) => setSelectedMonth(`${e.target.value}-${selectedMonthPart}`)}
                      className="px-2.5 py-1 text-xs font-mono font-bold border border-slate-300 rounded-lg bg-white text-slate-800"
                    >
                      {availableYears.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {periodPreset === 'tahunan' && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-600">Tahun:</span>
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(e.target.value)}
                      className="px-2.5 py-1 text-xs font-mono font-bold border border-slate-300 rounded-lg bg-white text-slate-800"
                    >
                      {availableYears.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {periodPreset === 'kustom' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className="px-2 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                    <span className="text-xs text-slate-400">s/d</span>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="px-2 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                )}

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter nama / SKU / ref..."
                    className="pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 w-44 sm:w-52"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Hapus filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Collapsible Granular Section Checkboxes */}
            {showSectionPicker && (
              <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {ALL_REPORT_SECTIONS.map((sec) => {
                  const active = selectedSections.includes(sec.id);
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => toggleSection(sec.id)}
                      className={`p-2 rounded-xl border text-left flex items-start gap-2 transition cursor-pointer ${
                        active
                          ? 'bg-teal-50/70 border-teal-400 text-teal-950'
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-white'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 mt-0.5 rounded flex items-center justify-center shrink-0 border ${
                          active
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                      </span>
                      <span className="min-w-0">
                        <span className="text-[11px] font-extrabold block leading-tight">
                          {sec.shortLabel}
                        </span>
                        <span className="text-[10px] text-slate-500 line-clamp-1">
                          {sec.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {pdfFeedback && (
              <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{pdfFeedback}</span>
              </div>
            )}
          </div>

          {/* Scrollable Live Document Preview */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-6">
            {renderPrintableDocumentBody(false)}
          </div>
        </div>
      </div>

      {/* Dedicated Hidden A4 Print Root rendered as direct child of body for clean multi-page printing */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="printable-report" data-orientation={orientation} className="hidden">
            {renderPrintableDocumentBody(true)}
          </div>,
          document.body
        )}
    </>
  );
};
