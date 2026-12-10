import React, { useMemo, useState } from 'react';
import {
  Landmark,
  Plus,
  Search,
  Printer,
  Edit3,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileText,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import {
  PawnFundingChannel,
  PawnRecord,
  PawnStatus,
} from '../../types/pos';

type GadaiFilter = 'all' | 'aktif' | 'diperpanjang' | 'jatuh_tempo' | 'lunas' | 'gagal_tebus';

const ITEM_CATEGORY_PRESETS = [
  'HP / Gadget',
  'Laptop / PC',
  'Emas / Perhiasan',
  'Elektronik',
  'Kendaraan / BPKB',
  'Lainnya',
];

const parseFreeNumber = (raw: string): number => {
  const cleaned = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const parts = cleaned.split('.');
  const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const sanitizeNumericDraft = (raw: string): string => {
  const cleaned = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned;
  return `${cleaned.slice(0, firstDot + 1)}${cleaned.slice(firstDot + 1).replace(/\./g, '')}`;
};

const addDaysIso = (baseIso: string, days: number): string => {
  const d = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const formatRp = (val: number): string => {
  const num = Number.isFinite(val) ? val : 0;
  return `Rp ${num.toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
};

interface FreeAmountFieldProps {
  label: string;
  valueStr: string;
  onChangeStr: (val: string) => void;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  quickSteps?: number[];
}

const FreeAmountField: React.FC<FreeAmountFieldProps> = ({
  label,
  valueStr,
  onChangeStr,
  placeholder = '0',
  hint,
  required,
  quickSteps = [50000, 100000, 500000, 1000000],
}) => {
  const numericPreview = parseFreeNumber(valueStr);

  const handleQuickAdd = (delta: number) => {
    const next = numericPreview + delta;
    onChangeStr(String(next));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-slate-700">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        <span className="text-[11px] font-mono font-bold text-teal-800 tabular-nums">
          {formatRp(numericPreview)}
        </span>
      </div>
      <div className="relative flex items-center">
        <span className="absolute left-3 text-xs font-extrabold text-slate-400 pointer-events-none select-none">
          Rp
        </span>
        <input
          type="text"
          inputMode="decimal"
          value={valueStr}
          onChange={(e) => onChangeStr(sanitizeNumericDraft(e.target.value))}
          placeholder={placeholder}
          className="w-full min-h-[42px] pl-9 pr-14 py-2 bg-white border border-slate-300 focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 rounded-xl text-sm font-mono font-extrabold text-slate-900 tabular-nums outline-none transition"
        />
        {valueStr !== '' && valueStr !== '0' && (
          <button
            type="button"
            onClick={() => onChangeStr('0')}
            className="absolute right-2 px-2 py-1 text-[10px] font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
          >
            Nolkan
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap gap-1">
          {quickSteps.map((step) => (
            <button
              key={step}
              type="button"
              onClick={() => handleQuickAdd(step)}
              className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-teal-50 hover:text-teal-800 border border-slate-200 text-[10.5px] font-mono font-bold text-slate-600 transition cursor-pointer"
            >
              +{step >= 1000000 ? `${step / 1000000}Jt` : `${step / 1000}rb`}
            </button>
          ))}
        </div>
        {hint && <span className="text-[10.5px] text-slate-500">{hint}</span>}
      </div>
    </div>
  );
};

export const GadaiView: React.FC = () => {
  const {
    pawns,
    addPawnRecord,
    payPawnRecord,
    extendPawnRecord,
    updatePawnRecord,
    deletePawnRecord,
    openReceipt,
    openReportCenter,
  } = usePOS();

  const todayStr = new Date().toISOString().slice(0, 10);

  const [filterStatus, setFilterStatus] = useState<GadaiFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('HP / Gadget');
  const [itemCond, setItemCond] = useState('');
  const [loanStr, setLoanStr] = useState('');
  const [feeStr, setFeeStr] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [dueDate, setDueDate] = useState(addDaysIso(todayStr, 30));
  const [channel, setChannel] = useState<PawnFundingChannel>('tunai');
  const [createNote, setCreateNote] = useState('');
  const [createError, setCreateError] = useState('');

  // Pay / Tebus Modal State
  const [payingPawn, setPayingPawn] = useState<PawnRecord | null>(null);
  const [payMode, setPayMode] = useState<'tebus_lunas' | 'cicilan'>('tebus_lunas');
  const [payAmountStr, setPayAmountStr] = useState('');
  const [extraFeeStr, setExtraFeeStr] = useState('0');
  const [discountStr, setDiscountStr] = useState('0');
  const [payChannel, setPayChannel] = useState<PawnFundingChannel>('tunai');
  const [payNote, setPayNote] = useState('');

  // Extend Modal State
  const [extendingPawn, setExtendingPawn] = useState<PawnRecord | null>(null);
  const [newDueDate, setNewDueDate] = useState('');
  const [extFeeStr, setExtFeeStr] = useState('');
  const [extPayNow, setExtPayNow] = useState(true);
  const [extChannel, setExtChannel] = useState<PawnFundingChannel>('tunai');
  const [extNote, setExtNote] = useState('');

  // Free Edit Modal State
  const [editingPawn, setEditingPawn] = useState<PawnRecord | null>(null);
  const [editCustName, setEditCustName] = useState('');
  const [editCustPhone, setEditCustPhone] = useState('');
  const [editItemName, setEditItemName] = useState('');
  const [editItemCategory, setEditItemCategory] = useState('');
  const [editItemCond, setEditItemCond] = useState('');
  const [editLoanStr, setEditLoanStr] = useState('');
  const [editFeeStr, setEditFeeStr] = useState('');
  const [editPaidStr, setEditPaidStr] = useState('');
  const [editRemainStr, setEditRemainStr] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editStatus, setEditStatus] = useState<PawnStatus>('aktif');
  const [editNote, setEditNote] = useState('');

  const isOverdueRecord = (p: PawnRecord): boolean => {
    if (p.status === 'lunas' || p.status === 'gagal_tebus') return false;
    return Boolean(p.dueDate && p.dueDate < todayStr);
  };

  const stats = useMemo(() => {
    const activeItems = pawns.filter((p) => p.status === 'aktif' || p.status === 'diperpanjang');
    const overdueItems = activeItems.filter((p) => p.dueDate && p.dueDate <= todayStr);
    const lunasItems = pawns.filter((p) => p.status === 'lunas');
    return {
      activeCount: activeItems.length,
      activeRemaining: activeItems.reduce((sum, p) => sum + (p.remainingAmount || 0), 0),
      activePrincipal: activeItems.reduce((sum, p) => sum + (p.loanAmount || 0), 0),
      totalServiceFees: pawns
        .filter((p) => p.status !== 'gagal_tebus')
        .reduce((sum, p) => sum + (p.serviceFee || 0), 0),
      overdueCount: overdueItems.length,
      lunasCount: lunasItems.length,
    };
  }, [pawns, todayStr]);

  const filteredPawns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pawns.filter((p) => {
      let statusOk = true;
      if (filterStatus === 'aktif') statusOk = p.status === 'aktif';
      else if (filterStatus === 'diperpanjang') statusOk = p.status === 'diperpanjang';
      else if (filterStatus === 'jatuh_tempo') statusOk = isOverdueRecord(p);
      else if (filterStatus === 'lunas') statusOk = p.status === 'lunas';
      else if (filterStatus === 'gagal_tebus') statusOk = p.status === 'gagal_tebus';

      if (!statusOk) return false;
      if (!q) return true;

      return (
        p.pawnCode.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.customerPhone.toLowerCase().includes(q) ||
        p.itemName.toLowerCase().includes(q) ||
        p.itemCategory.toLowerCase().includes(q) ||
        String(p.loanAmount).includes(q) ||
        (p.note && p.note.toLowerCase().includes(q))
      );
    });
  }, [pawns, filterStatus, searchQuery, todayStr]);

  const openCreateModal = () => {
    const today = new Date().toISOString().slice(0, 10);
    setCustName('');
    setCustPhone('');
    setItemName('');
    setItemCategory('HP / Gadget');
    setItemCond('');
    setLoanStr('');
    setFeeStr('');
    setStartDate(today);
    setDueDate(addDaysIso(today, 30));
    setChannel('tunai');
    setCreateNote('');
    setCreateError('');
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim() || !itemName.trim()) {
      setCreateError('Isi minimal Nama Nasabah dan Nama Barang Jaminan.');
      return;
    }

    const loanAmount = parseFreeNumber(loanStr);
    const serviceFee = parseFreeNumber(feeStr);

    addPawnRecord({
      date: startDate || todayStr,
      dueDate: dueDate || addDaysIso(startDate || todayStr, 30),
      customerName: custName,
      customerPhone: custPhone.trim(),
      itemName,
      itemCategory,
      itemConditionNote: itemCond,
      estimatedValue: 0,
      loanAmount,
      serviceFee,
      initialPaid: 0,
      disbursementChannel: channel,
      note: createNote,
    });

    setIsCreateOpen(false);
  };

  const openPayModal = (p: PawnRecord, mode: 'tebus_lunas' | 'cicilan') => {
    setPayingPawn(p);
    setPayMode(mode);
    setPayAmountStr(mode === 'tebus_lunas' ? String(p.remainingAmount) : '');
    setExtraFeeStr('0');
    setDiscountStr('0');
    setPayChannel('tunai');
    setPayNote('');
  };

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPawn) return;

    payPawnRecord(payingPawn.id, {
      payAmount: parseFreeNumber(payAmountStr),
      extraFeeAmount: parseFreeNumber(extraFeeStr),
      discountAmount: parseFreeNumber(discountStr),
      channel: payChannel,
      mode: payMode,
      note: payNote,
    });

    setPayingPawn(null);
  };

  const openExtendModal = (p: PawnRecord) => {
    setExtendingPawn(p);
    setNewDueDate(addDaysIso(p.dueDate || todayStr, 30));
    setExtFeeStr('');
    setExtPayNow(true);
    setExtChannel('tunai');
    setExtNote('');
  };

  const handleExtendSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendingPawn) return;

    extendPawnRecord(extendingPawn.id, {
      newDueDate: newDueDate || addDaysIso(extendingPawn.dueDate || todayStr, 30),
      extensionFee: parseFreeNumber(extFeeStr),
      payFeeNow: extPayNow,
      channel: extChannel,
      note: extNote,
    });

    setExtendingPawn(null);
  };

  const openEditModal = (p: PawnRecord) => {
    setEditingPawn(p);
    setEditCustName(p.customerName);
    setEditCustPhone(p.customerPhone === '-' ? '' : p.customerPhone);
    setEditItemName(p.itemName);
    setEditItemCategory(p.itemCategory);
    setEditItemCond(p.itemConditionNote || '');
    setEditLoanStr(String(p.loanAmount));
    setEditFeeStr(String(p.serviceFee));
    setEditPaidStr(String(p.paidAmount));
    setEditRemainStr(String(p.remainingAmount));
    setEditDueDate(p.dueDate);
    setEditStatus(p.status);
    setEditNote(p.note || '');
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPawn) return;

    const loanAmount = parseFreeNumber(editLoanStr);
    const serviceFee = parseFreeNumber(editFeeStr);
    const paidAmount = parseFreeNumber(editPaidStr);
    const totalRepayable = loanAmount + serviceFee;
    const remainingAmount =
      editRemainStr.trim() !== ''
        ? parseFreeNumber(editRemainStr)
        : Math.max(0, totalRepayable - (editingPawn.discount || 0) - paidAmount);

    updatePawnRecord(editingPawn.id, {
      customerName: editCustName.trim() || editingPawn.customerName,
      customerPhone: editCustPhone.trim() || '-',
      itemName: editItemName.trim() || editingPawn.itemName,
      itemCategory: editItemCategory.trim() || 'Lainnya',
      itemConditionNote: editItemCond.trim() || undefined,
      loanAmount,
      serviceFee,
      totalRepayable,
      paidAmount,
      remainingAmount,
      dueDate: editDueDate || editingPawn.dueDate,
      status: editStatus,
      note: editNote.trim() || undefined,
    });

    setEditingPawn(null);
  };

  const createLoanNum = parseFreeNumber(loanStr);
  const createFeeNum = parseFreeNumber(feeStr);
  const createTotalRepay = createLoanNum + createFeeNum;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#f8f9fa] overflow-hidden">
      {/* Top Action Header */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-6 py-3.5 shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                Gadai Barang &amp; Pinjaman Jaminan
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Nominal pinjaman, biaya jasa &amp; tebusan bebas ditulis berapa saja tanpa batasan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openReportCenter(['ringkasan', 'gadai'])}
              className="min-h-[42px] px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileText className="w-4 h-4 text-teal-700" />
              <span>Laporan PDF</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[42px] px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4 text-amber-300" />
              <span>Catat Gadai Baru</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-5 md:p-6 space-y-4">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 border-l-4 border-l-teal-600">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
              Tagihan Gadai Aktif
            </div>
            <div className="text-base sm:text-xl font-black text-slate-900 font-mono tabular-nums mt-1">
              {formatRp(stats.activeRemaining)}
            </div>
            <div className="text-[11px] text-teal-700 font-semibold mt-0.5">
              {stats.activeCount} transaksi berjalan
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 border-l-4 border-l-amber-500">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
              Pokok Dipinjamkan
            </div>
            <div className="text-base sm:text-xl font-black text-slate-900 font-mono tabular-nums mt-1">
              {formatRp(stats.activePrincipal)}
            </div>
            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
              Modal tertahan di nasabah
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 border-l-4 border-l-emerald-500">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
              Total Jasa Gadai
            </div>
            <div className="text-base sm:text-xl font-black text-emerald-700 font-mono tabular-nums mt-1">
              {formatRp(stats.totalServiceFees)}
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
              {stats.lunasCount} unit sudah ditebus lunas
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 border-l-4 border-l-rose-500">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
              Jatuh Tempo / Lewat
            </div>
            <div className="text-base sm:text-xl font-black text-rose-700 font-mono tabular-nums mt-1">
              {stats.overdueCount} Unit
            </div>
            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
              Perlu konfirmasi atau perpanjangan
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `Semua (${pawns.length})` },
                { id: 'aktif', label: 'Aktif' },
                { id: 'diperpanjang', label: 'Diperpanjang' },
                { id: 'jatuh_tempo', label: `Jatuh Tempo (${stats.overdueCount})` },
                { id: 'lunas', label: 'Tebus / Lunas' },
                { id: 'gagal_tebus', label: 'Gagal Tebus' },
              ] as Array<{ id: GadaiFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  filterStatus === tab.id
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode GD, nama, HP, barang..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 focus:border-teal-600 focus:bg-white rounded-xl text-xs font-medium text-slate-800 outline-none transition"
            />
          </div>
        </div>

        {/* Pawn Records List */}
        {filteredPawns.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 sm:p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Landmark className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                {pawns.length === 0
                  ? 'Belum Ada Catatan Gadai'
                  : 'Tidak Ada Data Gadai yang Cocok'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Catat barang jaminan gadai dengan nominal pinjaman dan biaya jasa bebas angka berapa
                saja tanpa batas.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[42px] px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-amber-300" />
              <span>Catat Gadai Pertama</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPawns.map((pawn) => {
              const overdue = isOverdueRecord(pawn);
              const isExpanded = Boolean(expandedHistoryIds[pawn.id]);
              const isSettled = pawn.status === 'lunas';
              const isDefaulted = pawn.status === 'gagal_tebus';

              const statusLabel = isSettled
                ? 'LUNAS / DITEBUS'
                : isDefaulted
                ? 'GAGAL TEBUS'
                : overdue
                ? 'LEWAT JATUH TEMPO'
                : pawn.status === 'diperpanjang'
                ? 'DIPERPANJANG'
                : 'AKTIF';

              const statusColor = isSettled
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : isDefaulted
                ? 'bg-slate-200 text-slate-700 border-slate-300'
                : overdue
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : pawn.status === 'diperpanjang'
                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                : 'bg-amber-50 text-amber-800 border-amber-200';

              return (
                <div
                  key={pawn.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3"
                >
                  {/* Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-lg">
                          {pawn.pawnCode}
                        </span>
                        <span
                          className={`text-[10.5px] font-extrabold px-2 py-0.5 rounded-lg border ${statusColor}`}
                        >
                          {statusLabel}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {pawn.itemCategory}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                        {pawn.itemName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="font-bold text-slate-800">{pawn.customerName}</span>
                        {pawn.customerPhone && pawn.customerPhone !== '-' && (
                          <span>HP/WA: {pawn.customerPhone}</span>
                        )}
                      </div>
                    </div>

                    {/* Dates & Channel */}
                    <div className="text-left sm:text-right text-[11px] text-slate-500 space-y-0.5 shrink-0">
                      <div>
                        Tgl Gadai:{' '}
                        <span className="font-mono font-bold text-slate-700">{pawn.date}</span>
                      </div>
                      <div className={overdue ? 'text-rose-700 font-bold' : ''}>
                        Jatuh Tempo:{' '}
                        <span className="font-mono font-extrabold">{pawn.dueDate}</span>
                      </div>
                      <div>
                        Dana:{' '}
                        <span className="font-bold text-slate-700">
                          {pawn.disbursementChannel === 'tunai'
                            ? 'Tunai Laci'
                            : pawn.disbursementChannel === 'transfer'
                            ? 'Transfer Digital'
                            : 'Catat Saja'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Numeric Breakdown Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">
                        Pinjaman Cair
                      </div>
                      <div className="text-xs sm:text-sm font-mono font-black text-slate-900 tabular-nums mt-0.5">
                        {formatRp(pawn.loanAmount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">
                        Biaya Jasa
                      </div>
                      <div className="text-xs sm:text-sm font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
                        {formatRp(pawn.serviceFee)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">
                        Sudah Dibayar
                      </div>
                      <div className="text-xs sm:text-sm font-mono font-bold text-teal-800 tabular-nums mt-0.5">
                        {formatRp(pawn.paidAmount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">
                        Sisa Tebusan
                      </div>
                      <div
                        className={`text-xs sm:text-sm font-mono font-black tabular-nums mt-0.5 ${
                          pawn.remainingAmount > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatRp(pawn.remainingAmount)}
                      </div>
                    </div>
                  </div>

                  {(pawn.itemConditionNote || pawn.note) && (
                    <div className="text-xs text-slate-600 bg-amber-50/50 border border-amber-200/70 rounded-xl px-3 py-2 space-y-0.5">
                      {pawn.itemConditionNote && (
                        <div>
                          <span className="font-bold text-slate-800">Kondisi/Kelengkapan:</span>{' '}
                          {pawn.itemConditionNote}
                        </div>
                      )}
                      {pawn.note && (
                        <div>
                          <span className="font-bold text-slate-800">Catatan:</span> {pawn.note}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isSettled && !isDefaulted && (
                        <>
                          <button
                            type="button"
                            onClick={() => openPayModal(pawn, 'tebus_lunas')}
                            className="min-h-[38px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Bayar / Tebus</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openExtendModal(pawn)}
                            className="min-h-[38px] px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Perpanjang</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(pawn)}
                        className="min-h-[38px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Bebas</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openReceipt(pawn)}
                        className="min-h-[38px] px-3 py-1.5 bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Bukti</span>
                      </button>

                      {!isSettled && (
                        <button
                          type="button"
                          onClick={() =>
                            updatePawnRecord(pawn.id, {
                              status: isDefaulted ? 'aktif' : 'gagal_tebus',
                            })
                          }
                          className="min-h-[38px] px-2.5 py-1.5 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-600 hover:text-rose-700 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{isDefaulted ? 'Aktifkan Lagi' : 'Gagal Tebus'}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(pawn.paymentHistory?.length || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHistoryIds((prev) => ({
                              ...prev,
                              [pawn.id]: !prev[pawn.id],
                            }))
                          }
                          className="min-h-[36px] px-2.5 py-1 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg flex items-center gap-1 cursor-pointer"
                        >
                          <span>Riwayat ({pawn.paymentHistory.length})</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      {confirmDeleteId === pawn.id ? (
                        <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-xl px-2 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              deletePawnRecord(pawn.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 bg-rose-600 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-slate-600 text-[11px] font-semibold cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(pawn.id)}
                          className="min-h-[36px] px-2.5 py-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          title="Hapus catatan gadai"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Payment History Collapsible */}
                  {isExpanded && (pawn.paymentHistory?.length || 0) > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <div className="text-[11px] font-extrabold text-slate-500 uppercase">
                        Riwayat Pembayaran &amp; Perpanjangan
                      </div>
                      <div className="space-y-1">
                        {pawn.paymentHistory.map((h) => (
                          <div
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 rounded-lg px-3 py-1.5 border border-slate-200/70"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-[11px] text-slate-500 mr-2">
                                {h.date} {h.timestamp}
                              </span>
                              <span className="font-bold text-slate-800 uppercase mr-1.5">
                                {h.type.replace(/_/g, ' ')}
                              </span>
                              {h.note && <span className="text-slate-600">· {h.note}</span>}
                            </div>
                            <div className="font-mono font-bold text-emerald-700 tabular-nums shrink-0">
                              {formatRp(h.totalPaid)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL 1: CATAT GADAI BARU */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCreateSubmit}
            className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Catat Gadai Barang Baru
                </h3>
                <p className="text-xs text-slate-500">
                  Semua nominal bebas diisi angka berapa saja tanpa batas minimal/maksimal
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {createError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold rounded-xl">
                  {createError}
                </div>
              )}

              {/* Nasabah */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Nasabah <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="cth: Bpk. Andi"
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 focus:border-teal-600 rounded-xl text-xs font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    No HP / WhatsApp (Opsional)
                  </label>
                  <input
                    type="text"
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    placeholder="Opsional (boleh dikosongkan)"
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 focus:border-teal-600 rounded-xl text-xs font-mono outline-none"
                  />
                </div>
              </div>

              {/* Barang Jaminan */}
              <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Barang Jaminan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="cth: iPhone 13 128GB / Laptop Asus / Kalung Emas 5gr"
                    className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-300 focus:border-teal-600 rounded-xl text-xs font-semibold outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Kategori Barang
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ITEM_CATEGORY_PRESETS.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setItemCategory(cat)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          itemCategory === cat
                            ? 'bg-teal-700 text-white'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Kondisi &amp; Kelengkapan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={itemCond}
                    onChange={(e) => setItemCond(e.target.value)}
                    placeholder="cth: Unit + Charger + Dus"
                    className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-300 focus:border-teal-600 rounded-xl text-xs outline-none"
                  />
                </div>
              </div>

              {/* Nominal Bebas Tanpa Batas */}
              <div className="space-y-3 border border-teal-200 bg-teal-50/40 rounded-2xl p-3.5">
                <div className="text-xs font-extrabold text-teal-900">
                  Nominal Gadai (Tulis angka berapa saja tanpa batasan)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <FreeAmountField
                    label="Nominal Pinjaman / Cair"
                    valueStr={loanStr}
                    onChangeStr={setLoanStr}
                    hint="Dana diberikan ke nasabah"
                  />
                  <FreeAmountField
                    label="Biaya Jasa / Admin Gadai"
                    valueStr={feeStr}
                    onChangeStr={setFeeStr}
                    quickSteps={[10000, 25000, 50000, 100000]}
                    hint="Bebas nominal Rp langsung"
                  />
                </div>

                <div className="bg-white border border-teal-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 font-semibold">Total Tagihan Tebus:</span>{' '}
                    <span className="font-mono font-black text-rose-700 tabular-nums">
                      {formatRp(createTotalRepay)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tanggal & Sumber Dana */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Tanggal Gadai
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Tanggal Jatuh Tempo
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono outline-none"
                  />
                  <div className="flex gap-1 mt-1.5">
                    {[7, 14, 30, 60].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDueDate(addDaysIso(startDate || todayStr, d))}
                        className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[10.5px] font-bold text-slate-600 cursor-pointer"
                      >
                        +{d} Hr
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  Sumber Pencairan Dana
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'tunai', label: 'Tunai Kas Laci', desc: 'Potong Kas Laci' },
                      { id: 'transfer', label: 'Transfer / Digital', desc: 'Potong Saldo Digital' },
                      { id: 'tanpa_mutasi', label: 'Catat Saja', desc: 'Tanpa ubah saldo kas' },
                    ] as Array<{ id: PawnFundingChannel; label: string; desc: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setChannel(opt.id)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        channel === opt.id
                          ? 'bg-teal-50 border-teal-600 text-teal-950'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{opt.label}</div>
                      <div className="text-[10.5px] text-slate-500">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={createNote}
                  onChange={(e) => setCreateNote(e.target.value)}
                  placeholder="cth: Perjanjian khusus, titipan password HP..."
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="min-h-[40px] px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Simpan Data Gadai
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: BAYAR CICILAN / TEBUS LUNAS */}
      {payingPawn && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handlePaySubmit}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Pembayaran / Tebus Gadai
                </h3>
                <p className="text-xs text-slate-500">
                  {payingPawn.pawnCode} · {payingPawn.customerName} ({payingPawn.itemName})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingPawn(null)}
                className="w-9 h-9 rounded-xl hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">Sisa Tebusan Saat Ini:</span>
                <span className="font-mono font-black text-base text-rose-700 tabular-nums">
                  {formatRp(payingPawn.remainingAmount)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPayMode('tebus_lunas');
                    setPayAmountStr(String(payingPawn.remainingAmount));
                  }}
                  className={`min-h-[40px] rounded-xl border text-xs font-extrabold cursor-pointer ${
                    payMode === 'tebus_lunas'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Tebus Lunas
                </button>
                <button
                  type="button"
                  onClick={() => setPayMode('cicilan')}
                  className={`min-h-[40px] rounded-xl border text-xs font-extrabold cursor-pointer ${
                    payMode === 'cicilan'
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Bayar Cicilan / Sebagian
                </button>
              </div>

              <FreeAmountField
                label="Nominal Dibayar (Bebas angka berapa saja)"
                valueStr={payAmountStr}
                onChangeStr={setPayAmountStr}
                hint="Bisa kurang, pas, atau lebih"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FreeAmountField
                  label="Tambahan Jasa / Denda (Opsional)"
                  valueStr={extraFeeStr}
                  onChangeStr={setExtraFeeStr}
                  quickSteps={[10000, 25000, 50000]}
                />
                <FreeAmountField
                  label="Potongan / Diskon (Opsional)"
                  valueStr={discountStr}
                  onChangeStr={setDiscountStr}
                  quickSteps={[10000, 25000, 50000]}
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  Dana Masuk Ke
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'tunai', label: 'Tunai Laci' },
                      { id: 'transfer', label: 'Transfer' },
                      { id: 'tanpa_mutasi', label: 'Catat Saja' },
                    ] as Array<{ id: PawnFundingChannel; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPayChannel(opt.id)}
                      className={`min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer ${
                        payChannel === opt.id
                          ? 'bg-teal-50 border-teal-600 text-teal-900'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Catatan Pembayaran (Opsional)
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="cth: Ditebus keluarga nasabah"
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPayingPawn(null)}
                className="min-h-[40px] px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Simpan Pembayaran
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: PERPANJANG JATUH TEMPO */}
      {extendingPawn && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleExtendSubmit}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Perpanjang Tenor Gadai
                </h3>
                <p className="text-xs text-slate-500">
                  {extendingPawn.pawnCode} · {extendingPawn.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtendingPawn(null)}
                className="w-9 h-9 rounded-xl hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Jatuh Tempo Baru
                </label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono outline-none"
                />
                <div className="flex gap-1.5 mt-1.5">
                  {[7, 15, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setNewDueDate(addDaysIso(extendingPawn.dueDate || todayStr, d))}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      +{d} Hari
                    </button>
                  ))}
                </div>
              </div>

              <FreeAmountField
                label="Biaya Jasa Perpanjangan (Bebas angka berapa saja)"
                valueStr={extFeeStr}
                onChangeStr={setExtFeeStr}
                quickSteps={[10000, 25000, 50000, 100000]}
              />

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={extPayNow}
                  onChange={(e) => setExtPayNow(e.target.checked)}
                  className="w-4 h-4 accent-teal-700"
                />
                <span className="text-xs font-bold text-slate-800">
                  Jasa perpanjangan langsung dibayar sekarang (jika tidak dicentang, masuk ke sisa tebusan)
                </span>
              </label>

              {extPayNow && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Dana Masuk Ke
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'tunai', label: 'Tunai Laci' },
                        { id: 'transfer', label: 'Transfer' },
                        { id: 'tanpa_mutasi', label: 'Catat Saja' },
                      ] as Array<{ id: PawnFundingChannel; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExtChannel(opt.id)}
                        className={`min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer ${
                          extChannel === opt.id
                            ? 'bg-teal-50 border-teal-600 text-teal-900'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Catatan Perpanjangan (Opsional)
                </label>
                <input
                  type="text"
                  value={extNote}
                  onChange={(e) => setExtNote(e.target.value)}
                  placeholder="cth: Konfirmasi via WA"
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setExtendingPawn(null)}
                className="min-h-[40px] px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Simpan Perpanjangan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: EDIT BEBAS DATA & ANGKA GADAI */}
      {editingPawn && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleEditSubmit}
            className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Edit Bebas Data Gadai ({editingPawn.pawnCode})
                </h3>
                <p className="text-xs text-slate-500">
                  Ubah seluruh nominal atau keterangan gadai secara bebas tanpa batasan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPawn(null)}
                className="w-9 h-9 rounded-xl hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Nasabah
                  </label>
                  <input
                    type="text"
                    value={editCustName}
                    onChange={(e) => setEditCustName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    No HP / WA (Opsional)
                  </label>
                  <input
                    type="text"
                    value={editCustPhone}
                    onChange={(e) => setEditCustPhone(e.target.value)}
                    placeholder="Opsional"
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Nama Barang</label>
                  <input
                    type="text"
                    value={editItemName}
                    onChange={(e) => setEditItemName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Kategori</label>
                  <input
                    type="text"
                    value={editItemCategory}
                    onChange={(e) => setEditItemCategory(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Kondisi / Kelengkapan
                  </label>
                  <input
                    type="text"
                    value={editItemCond}
                    onChange={(e) => setEditItemCond(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                <FreeAmountField
                  label="Nominal Pinjaman"
                  valueStr={editLoanStr}
                  onChangeStr={setEditLoanStr}
                />
                <FreeAmountField
                  label="Biaya Jasa Gadai"
                  valueStr={editFeeStr}
                  onChangeStr={setEditFeeStr}
                />
                <FreeAmountField
                  label="Total Sudah Dibayar"
                  valueStr={editPaidStr}
                  onChangeStr={setEditPaidStr}
                />
                <FreeAmountField
                  label="Sisa Tebusan (Kosongkan = hitung otomatis)"
                  valueStr={editRemainStr}
                  onChangeStr={setEditRemainStr}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Jatuh Tempo</label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Status Gadai</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as PawnStatus)}
                    className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold bg-white outline-none"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="diperpanjang">Diperpanjang</option>
                    <option value="lunas">Lunas / Ditebus</option>
                    <option value="gagal_tebus">Gagal Tebus</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Catatan</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditingPawn(null)}
                className="min-h-[40px] px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
