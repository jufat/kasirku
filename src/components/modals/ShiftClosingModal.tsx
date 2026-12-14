import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Power,
  Wallet,
  CheckCircle,
  User,
  Crown,
  RefreshCw,
  ArrowRight,
  Banknote,
  Sun,
  Moon,
  Clock,
  Coins,
  Smartphone,
  Plus,
  X,
  RotateCcw,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import {
  CashierSlot,
  ShiftCashDenominations,
  ShiftDigitalBalanceEntry,
} from '../../types/pos';

const DEFAULT_DENOMINATIONS: ShiftCashDenominations = {
  d100000: 0,
  d50000: 0,
  d20000: 0,
  d10000: 0,
  d5000: 0,
  d2000: 0,
  d1000: 0,
  pecahCoins: 0,
};

const FIXED_DIGITAL_CHANNELS: Array<{ id: string; label: string }> = [
  { id: 'dana', label: 'DANA' },
  { id: 'ovo', label: 'OVO' },
  { id: 'gopay', label: 'GoPay' },
  { id: 'seabank', label: 'SeaBank' },
  { id: 'bsi', label: 'BSI' },
  { id: 'gong', label: 'Gong' },
];

const DENOMINATION_ITEMS: Array<{
  key: keyof Omit<ShiftCashDenominations, 'pecahCoins'>;
  label: string;
  unitValue: number;
}> = [
  { key: 'd100000', label: 'Rp 100.000', unitValue: 100000 },
  { key: 'd50000', label: 'Rp 50.000', unitValue: 50000 },
  { key: 'd20000', label: 'Rp 20.000', unitValue: 20000 },
  { key: 'd10000', label: 'Rp 10.000', unitValue: 10000 },
  { key: 'd5000', label: 'Rp 5.000', unitValue: 5000 },
  { key: 'd2000', label: 'Rp 2.000', unitValue: 2000 },
  { key: 'd1000', label: 'Rp 1.000', unitValue: 1000 },
];

function calcDenominationTotal(d: ShiftCashDenominations): number {
  return (
    (d.d100000 || 0) * 100000 +
    (d.d50000 || 0) * 50000 +
    (d.d20000 || 0) * 20000 +
    (d.d10000 || 0) * 10000 +
    (d.d5000 || 0) * 5000 +
    (d.d2000 || 0) * 2000 +
    (d.d1000 || 0) * 1000 +
    (d.pecahCoins || 0)
  );
}

function parseDigits(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function formatRupiahInput(val: number): string {
  return val > 0 ? Math.trunc(val).toLocaleString('id-ID') : '';
}

export const ShiftClosingModal: React.FC = () => {
  const {
    isShiftModalOpen,
    setIsShiftModalOpen,
    shift,
    shiftHistory,
    drawerCashBalance,
    digitalBalance,
    closeShiftDrawer,
    openNewShift,
    cashierProfiles,
    standardDrawerCash,
    setStandardDrawerCash,
  } = usePOS();

  // Mode ketika shift sedang buka: 'tutup_toko' (malam) atau 'serah_terima' (siang)
  const [closingMode, setClosingMode] = useState<'tutup_toko' | 'serah_terima'>('tutup_toko');

  // Cash Physical Reconciliation & Denomination Counter
  const [denominations, setDenominations] = useState<ShiftCashDenominations>(DEFAULT_DENOMINATIONS);
  const [actualCash, setActualCash] = useState<number>(drawerCashBalance);
  const [isManualCashOverride, setIsManualCashOverride] = useState(false);
  const [showDenominationGrid, setShowDenominationGrid] = useState(true);

  // Digital Wallet & Bank Balances (DANA, OVO, GoPay, SeaBank, BSI, Gong, dan lainnya)
  const [digitalAmounts, setDigitalAmounts] = useState<Record<string, number>>({
    dana: 0,
    ovo: 0,
    gopay: 0,
    seabank: 0,
    bsi: 0,
    gong: 0,
  });
  const [otherDigitalRows, setOtherDigitalRows] = useState<ShiftDigitalBalanceEntry[]>([
    { id: 'other-1', label: '', amount: 0 },
  ]);
  const [syncSystemDigitalBalance, setSyncSystemDigitalBalance] = useState(false);
  const [showDigitalSection, setShowDigitalSection] = useState(true);

  const [closingNotes, setClosingNotes] = useState('');

  // Target Next Officer Selection (Hanya 3 Pilihan: Shift 1, Shift 2, Owner)
  const [nextSlot, setNextSlot] = useState<CashierSlot>('kasir_1');
  const [candidateCashierName, setCandidateCashierName] = useState('');
  const [isShiftSwapped, setIsShiftSwapped] = useState(false);

  // Deposit customization
  const [customDepositAmount, setCustomDepositAmount] = useState<number | null>(null);
  const [isEditingStandardCash, setIsEditingStandardCash] = useState(false);
  const [tempStandardCash, setTempStandardCash] = useState<number>(standardDrawerCash);

  // State for Opening Shift (ketika !shift.isOpen)
  const [openSlot, setOpenSlot] = useState<CashierSlot>('kasir_1');
  const [openCashierName, setOpenCashierName] = useState('');
  const [isOpenShiftSwapped, setIsOpenShiftSwapped] = useState(false);
  const [openStartingCash, setOpenStartingCash] = useState<number>(drawerCashBalance);
  const [openStartTime, setOpenStartTime] = useState<string>('');

  const getFormattedNow = () => {
    const now = new Date();
    const formattedDate = now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const formattedTime = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${formattedTime} WIB · ${formattedDate}`;
  };

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isShiftModalOpen && !wasOpenRef.current;
    wasOpenRef.current = isShiftModalOpen;
    if (justOpened) {
      setDenominations(DEFAULT_DENOMINATIONS);
      setActualCash(drawerCashBalance);
      setIsManualCashOverride(false);
      setShowDenominationGrid(true);
      setShowDigitalSection(true);
      setDigitalAmounts({
        dana: 0,
        ovo: 0,
        gopay: 0,
        seabank: 0,
        bsi: 0,
        gong: 0,
      });

      // Pre-populate any custom digital account labels from the most recent closed shift (amounts reset to 0)
      const prevCustomLabels = (shiftHistory?.[0]?.digitalBalances || []).filter(
        (d) => !FIXED_DIGITAL_CHANNELS.some((fc) => fc.label.toLowerCase() === d.label.toLowerCase())
      );
      setOtherDigitalRows(
        prevCustomLabels.length > 0
          ? prevCustomLabels.map((item, idx) => ({
              id: `other-${Date.now()}-${idx}`,
              label: item.label,
              amount: 0,
            }))
          : [{ id: `other-${Date.now()}`, label: '', amount: 0 }]
      );
      setSyncSystemDigitalBalance(false);
      setClosingNotes('');
      setIsShiftSwapped(false);
      setCustomDepositAmount(null);
      setIsEditingStandardCash(false);
      setTempStandardCash(standardDrawerCash);

      if (shift.isOpen) {
        if (shift.cashierSlot === 'kasir_2') {
          setClosingMode('tutup_toko');
          setNextSlot('kasir_1');
          setCandidateCashierName(cashierProfiles.kasir_1?.name || '');
        } else if (shift.cashierSlot === 'kasir_1') {
          setClosingMode('serah_terima');
          setNextSlot('kasir_2');
          setCandidateCashierName(cashierProfiles.kasir_2?.name || '');
        } else {
          setClosingMode('tutup_toko');
          setNextSlot('kasir_1');
          setCandidateCashierName(cashierProfiles.kasir_1?.name || '');
        }
      } else {
        setOpenSlot('kasir_1');
        setOpenCashierName(cashierProfiles.kasir_1?.name || 'Agus (Kasir Pagi)');
        setIsOpenShiftSwapped(false);
        setOpenStartingCash(drawerCashBalance);
        setOpenStartTime(getFormattedNow());
      }
    }
  }, [
    isShiftModalOpen,
    shift.isOpen,
    shift.cashierSlot,
    drawerCashBalance,
    cashierProfiles,
    standardDrawerCash,
    shiftHistory,
  ]);

  const denominationSum = useMemo(() => calcDenominationTotal(denominations), [denominations]);
  const hasAnyDenominationInput = useMemo(
    () => Object.values(denominations).some((v) => (v || 0) > 0),
    [denominations]
  );

  const totalFixedDigital = useMemo(
    () =>
      FIXED_DIGITAL_CHANNELS.reduce((sum, ch) => sum + Math.max(0, digitalAmounts[ch.id] || 0), 0),
    [digitalAmounts]
  );

  const totalOtherDigital = useMemo(
    () => otherDigitalRows.reduce((sum, row) => sum + Math.max(0, row.amount || 0), 0),
    [otherDigitalRows]
  );

  const totalDigitalBalance = totalFixedDigital + totalOtherDigital;
  const hasAnyDigitalInput = totalDigitalBalance > 0;

  if (!isShiftModalOpen) return null;

  const difference = actualCash - drawerCashBalance;
  const digitalDiff = totalDigitalBalance - digitalBalance;

  const calculatedDeposit = Math.max(0, actualCash - standardDrawerCash);
  const effectiveDepositAmount =
    customDepositAmount !== null ? Math.max(0, customDepositAmount) : calculatedDeposit;
  const remainingInDrawer = Math.max(0, actualCash - effectiveDepositAmount);

  const isDepositSuggested =
    closingMode === 'tutup_toko' ||
    (shift.cashierSlot === 'kasir_1' && nextSlot === 'owner') ||
    shift.cashierSlot === 'kasir_2';

  const handleDenomSheetChange = (
    key: keyof Omit<ShiftCashDenominations, 'pecahCoins'>,
    qty: number
  ) => {
    const cleanQty = Math.max(0, Math.trunc(isNaN(qty) ? 0 : qty));
    const nextDenoms = { ...denominations, [key]: cleanQty };
    setDenominations(nextDenoms);
    setActualCash(calcDenominationTotal(nextDenoms));
    setIsManualCashOverride(false);
  };

  const handlePecahCoinsChange = (rawAmount: string) => {
    const cleanVal = parseDigits(rawAmount);
    const nextDenoms = { ...denominations, pecahCoins: cleanVal };
    setDenominations(nextDenoms);
    setActualCash(calcDenominationTotal(nextDenoms));
    setIsManualCashOverride(false);
  };

  const handleResetDenominations = () => {
    setDenominations(DEFAULT_DENOMINATIONS);
    setActualCash(drawerCashBalance);
    setIsManualCashOverride(false);
  };

  const handleFixedDigitalChange = (channelId: string, rawVal: string) => {
    const cleanVal = parseDigits(rawVal);
    setDigitalAmounts((prev) => {
      const next = { ...prev, [channelId]: cleanVal };
      const nextTotal =
        FIXED_DIGITAL_CHANNELS.reduce((s, ch) => s + (next[ch.id] || 0), 0) + totalOtherDigital;
      if (nextTotal > 0 && !syncSystemDigitalBalance) {
        setSyncSystemDigitalBalance(true);
      }
      return next;
    });
  };

  const handleOtherDigitalLabelChange = (rowId: string, label: string) => {
    setOtherDigitalRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, label } : r)));
  };

  const handleOtherDigitalAmountChange = (rowId: string, rawVal: string) => {
    const cleanVal = parseDigits(rawVal);
    setOtherDigitalRows((prev) => {
      const next = prev.map((r) => (r.id === rowId ? { ...r, amount: cleanVal } : r));
      const nextOtherSum = next.reduce((s, r) => s + (r.amount || 0), 0);
      if (totalFixedDigital + nextOtherSum > 0 && !syncSystemDigitalBalance) {
        setSyncSystemDigitalBalance(true);
      }
      return next;
    });
  };

  const handleAddOtherDigitalRow = () => {
    setOtherDigitalRows((prev) => [
      ...prev,
      { id: `other-${Date.now()}-${prev.length}`, label: '', amount: 0 },
    ]);
  };

  const handleRemoveOtherDigitalRow = (rowId: string) => {
    setOtherDigitalRows((prev) => {
      if (prev.length <= 1) {
        return [{ id: `other-${Date.now()}`, label: '', amount: 0 }];
      }
      return prev.filter((r) => r.id !== rowId);
    });
  };

  const handleCopyLastDigitalFromHistory = () => {
    const lastRec = shiftHistory?.find((rec) => rec.digitalBalances && rec.digitalBalances.length > 0);
    if (!lastRec?.digitalBalances) return;

    const nextFixed: Record<string, number> = {
      dana: 0,
      ovo: 0,
      gopay: 0,
      seabank: 0,
      bsi: 0,
      gong: 0,
    };
    const nextOthers: ShiftDigitalBalanceEntry[] = [];

    lastRec.digitalBalances.forEach((entry, idx) => {
      const fixedMatch = FIXED_DIGITAL_CHANNELS.find(
        (fc) => fc.label.toLowerCase() === entry.label.trim().toLowerCase()
      );
      if (fixedMatch) {
        nextFixed[fixedMatch.id] = entry.amount || 0;
      } else if (entry.label.trim()) {
        nextOthers.push({
          id: `other-hist-${Date.now()}-${idx}`,
          label: entry.label,
          amount: entry.amount || 0,
        });
      }
    });

    setDigitalAmounts(nextFixed);
    setOtherDigitalRows(
      nextOthers.length > 0 ? nextOthers : [{ id: `other-${Date.now()}`, label: '', amount: 0 }]
    );
    setSyncSystemDigitalBalance(true);
  };

  const buildClosingBreakdownPayload = () => {
    const fixedEntries: ShiftDigitalBalanceEntry[] = FIXED_DIGITAL_CHANNELS.map((ch) => ({
      id: ch.id,
      label: ch.label,
      amount: Math.max(0, digitalAmounts[ch.id] || 0),
    }));
    const otherEntries: ShiftDigitalBalanceEntry[] = otherDigitalRows
      .filter((r) => r.label.trim() !== '' || r.amount > 0)
      .map((r) => ({
        id: r.id,
        label: r.label.trim() || 'Lainnya',
        amount: Math.max(0, r.amount || 0),
      }));

    const combinedDigital = [...fixedEntries, ...otherEntries];
    const hasRecordedDigital =
      hasAnyDigitalInput || otherDigitalRows.some((r) => r.label.trim() !== '' && r.amount > 0);

    return {
      cashDenominations: hasAnyDenominationInput ? denominations : undefined,
      digitalBalances: hasRecordedDigital ? combinedDigital : undefined,
      totalDigitalBalance: hasRecordedDigital ? totalDigitalBalance : undefined,
      syncSystemDigitalBalance: hasRecordedDigital && syncSystemDigitalBalance,
    };
  };

  const handleSelectNextSlot = (slot: CashierSlot) => {
    setNextSlot(slot);
    if (!isShiftSwapped) {
      setCandidateCashierName(cashierProfiles[slot]?.name || '');
    }
  };

  const handleSelectOpenSlot = (slot: CashierSlot) => {
    setOpenSlot(slot);
    if (!isOpenShiftSwapped) {
      setOpenCashierName(cashierProfiles[slot]?.name || '');
    }
  };

  const handleSaveStandardDrawerCash = () => {
    setStandardDrawerCash(tempStandardCash);
    setIsEditingStandardCash(false);
  };

  const handleExecuteNightClose = (e: React.FormEvent) => {
    e.preventDefault();

    const depositOptions =
      effectiveDepositAmount > 0
        ? {
            depositAmount: effectiveDepositAmount,
            depositRecipient: 'Owner / Brankas Konter',
            remainingCashForDrawer: remainingInDrawer,
          }
        : undefined;

    closeShiftDrawer(
      actualCash,
      closingNotes || 'Penutupan kasir malam (Toko Tutup)',
      depositOptions,
      'tutup_toko',
      buildClosingBreakdownPayload()
    );
    setIsShiftModalOpen(false);
  };

  const handleExecuteHandover = (e: React.FormEvent) => {
    e.preventDefault();

    const finalName =
      candidateCashierName.trim() || cashierProfiles[nextSlot]?.name || 'Petugas Kasir';

    const defaultTitle =
      nextSlot === 'kasir_1'
        ? 'Shift 1 (Pagi)'
        : nextSlot === 'kasir_2'
        ? 'Shift 2 (Sore)'
        : 'Shift Fleksibel (Owner)';

    const breakdownPayload = buildClosingBreakdownPayload();

    if (isDepositSuggested && effectiveDepositAmount > 0 && nextSlot === 'owner') {
      closeShiftDrawer(
        actualCash,
        closingNotes || 'Serah terima shift ke Owner dengan setoran',
        {
          depositAmount: effectiveDepositAmount,
          depositRecipient: `Owner (${cashierProfiles.owner.name})`,
          remainingCashForDrawer: remainingInDrawer,
        },
        'serah_terima',
        breakdownPayload
      );

      openNewShift(remainingInDrawer, finalName, nextSlot, defaultTitle, isShiftSwapped);
    } else {
      closeShiftDrawer(
        actualCash,
        closingNotes || 'Serah terima laci siang hari',
        undefined,
        'serah_terima',
        breakdownPayload
      );
      openNewShift(actualCash, finalName, nextSlot, defaultTitle, isShiftSwapped);
    }

    setIsShiftModalOpen(false);
  };

  const handleExecuteOpenShift = (e: React.FormEvent) => {
    e.preventDefault();

    const finalName =
      openCashierName.trim() || cashierProfiles[openSlot]?.name || 'Petugas Kasir';

    const defaultTitle =
      openSlot === 'kasir_1'
        ? 'Shift 1 (Pagi)'
        : openSlot === 'kasir_2'
        ? 'Shift 2 (Sore)'
        : 'Shift Fleksibel (Owner)';

    const startingCash = openStartingCash >= 0 ? openStartingCash : drawerCashBalance;
    const finalStartTime = openStartTime.trim() || getFormattedNow();

    openNewShift(startingCash, finalName, openSlot, defaultTitle, isOpenShiftSwapped, finalStartTime);
    setIsShiftModalOpen(false);
  };

  const hasHistoryDigital = Boolean(
    shiftHistory?.some((rec) => rec.digitalBalances && rec.digitalBalances.length > 0)
  );

  // Shared UI block for Step 1 (Cash Pecahan) + Step 2 (Saldo Digital) during closing
  const renderCashAndDigitalAuditInputs = (accent: 'indigo' | 'teal') => (
    <>
      {/* 1. Hitung Uang Fisik Aktual + Rincian Uang Pecahan */}
      <div className="space-y-2 p-3 rounded-xl border border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-amber-600 shrink-0" />
              <span>1. Hitung Uang Fisik &amp; Pecahan di Laci: *</span>
            </label>
            <p className="text-[10.5px] text-slate-500">
              Masukkan jumlah lembar 1.000 s/d 100.000 &amp; uang pecah/koin, atau ketik total langsung
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {hasAnyDenominationInput && (
              <button
                type="button"
                onClick={handleResetDenominations}
                className="px-2 py-1 text-[10.5px] font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Pecahan</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDenominationGrid((prev) => !prev)}
              className="px-2.5 py-1 text-[10.5px] font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
            >
              {showDenominationGrid ? 'Sembunyikan Pecahan' : 'Tampilkan Pecahan'}
            </button>
          </div>
        </div>

        {showDenominationGrid && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {DENOMINATION_ITEMS.map((item) => {
              const qty = denominations[item.key] || 0;
              const subtotal = qty * item.unitValue;
              return (
                <div
                  key={item.key}
                  className="bg-white p-2 rounded-xl border border-slate-200 focus-within:border-amber-400 transition space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-extrabold text-slate-800 font-mono">
                      {item.label}
                    </span>
                    <span className="text-[9.5px] font-semibold text-slate-400">lembar</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={qty || ''}
                    onChange={(e) => handleDenomSheetChange(item.key, Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:border-amber-500"
                  />
                  <div className="text-[10px] font-mono font-semibold text-emerald-700 tabular-nums truncate">
                    = Rp {subtotal.toLocaleString('id-ID')}
                  </div>
                </div>
              );
            })}

            {/* Uang Pecah / Koin / Receh (input nominal Rp langsung) */}
            <div className="bg-white p-2 rounded-xl border border-amber-200 focus-within:border-amber-500 transition space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-extrabold text-amber-900">
                  Uang Pecah / Koin
                </span>
                <span className="text-[9.5px] font-semibold text-amber-600">Rp</span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={formatRupiahInput(denominations.pecahCoins)}
                onChange={(e) => handlePecahCoinsChange(e.target.value)}
                placeholder="0"
                className="w-full px-2 py-1.5 bg-amber-50/50 border border-amber-200 rounded-lg font-mono font-bold text-xs text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:border-amber-500"
              />
              <div className="text-[10px] font-mono font-semibold text-amber-800 tabular-nums truncate">
                Receh &amp; koin (Rp {denominations.pecahCoins.toLocaleString('id-ID')})
              </div>
            </div>
          </div>
        )}

        {/* Total Uang Fisik Aktual */}
        <div className="pt-1 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-700">
              Total Uang Fisik Aktual di Laci (Rp):
            </span>
            {hasAnyDenominationInput && !isManualCashOverride ? (
              <span className="text-[10px] font-bold text-emerald-700 font-mono tabular-nums">
                Terhitung dari pecahan: Rp {denominationSum.toLocaleString('id-ID')}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActualCash(drawerCashBalance);
                  setIsManualCashOverride(false);
                }}
                className="text-[10px] text-teal-700 underline font-semibold cursor-pointer"
              >
                Samakan dengan Sistem (Rp {drawerCashBalance.toLocaleString('id-ID')})
              </button>
            )}
          </div>

          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">
              Rp
            </span>
            <input
              type="text"
              inputMode="numeric"
              required
              value={formatRupiahInput(actualCash)}
              onChange={(e) => {
                setActualCash(parseDigits(e.target.value));
                setIsManualCashOverride(true);
              }}
              className={`w-full pl-10 pr-3 py-2 bg-white border-2 border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900 tabular-nums focus:ring-2 focus:outline-none ${
                accent === 'indigo' ? 'focus:ring-indigo-500' : 'focus:ring-teal-500'
              }`}
              placeholder="0"
            />
          </div>

          {/* Status Selisih Fisik */}
          <div
            className={`p-2 rounded-xl border flex items-center justify-between font-mono font-bold text-[11px] tabular-nums ${
              difference === 0
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : difference > 0
                ? 'bg-blue-50 text-blue-900 border-blue-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
            }`}
          >
            <span>Selisih Fisik Laci:</span>
            <span>
              {difference === 0
                ? 'Rp 0 (Sesuai Sistem)'
                : difference > 0
                ? `+Rp ${difference.toLocaleString('id-ID')} (Lebih)`
                : `-Rp ${Math.abs(difference).toLocaleString('id-ID')} (Kurang)`}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Saldo Digital (DANA, OVO, GoPay, SeaBank, BSI, Gong, dan Lainnya) */}
      <div className="space-y-2.5 p-3 rounded-xl border border-teal-200 bg-teal-50/35">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-teal-700 shrink-0" />
              <span>2. Cek Saldo Digital &amp; Rekening Konter:</span>
            </label>
            <p className="text-[10.5px] text-slate-500">
              DANA, OVO, GoPay, SeaBank, BSI, Gong, dan akun digital lainnya (opsional)
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {hasHistoryDigital && (
              <button
                type="button"
                onClick={handleCopyLastDigitalFromHistory}
                className="px-2 py-1 text-[10.5px] font-bold text-teal-800 bg-white hover:bg-teal-50 border border-teal-200 rounded-lg cursor-pointer"
              >
                Isi dari Shift Lalu
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDigitalSection((prev) => !prev)}
              className="px-2.5 py-1 text-[10.5px] font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
            >
              {showDigitalSection ? 'Tutup Rincian' : 'Isi Saldo Digital'}
            </button>
          </div>
        </div>

        {showDigitalSection && (
          <div className="space-y-2.5">
            {/* Fixed Requested Digital Channels */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {FIXED_DIGITAL_CHANNELS.map((ch) => (
                <div
                  key={ch.id}
                  className="bg-white p-2 rounded-xl border border-slate-200 focus-within:border-teal-500 transition space-y-1"
                >
                  <span className="text-[11px] font-extrabold text-slate-800 block">
                    {ch.label}
                  </span>
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-slate-400">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatRupiahInput(digitalAmounts[ch.id] || 0)}
                      onChange={(e) => handleFixedDigitalChange(ch.id, e.target.value)}
                      placeholder="0"
                      className="w-full pl-7 pr-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:border-teal-500"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Akun Digital Lainnya ("dan yg lain") */}
            <div className="space-y-1.5 pt-1 border-t border-teal-200/70">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700">
                  Dompet / Bank Lainnya:
                </span>
                <button
                  type="button"
                  onClick={handleAddOtherDigitalRow}
                  className="px-2 py-1 text-[10.5px] font-bold text-teal-800 bg-white hover:bg-teal-50 border border-teal-300 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Tambah Akun Lain</span>
                </button>
              </div>

              <div className="space-y-1.5">
                {otherDigitalRows.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center bg-white p-1.5 rounded-xl border border-slate-200"
                  >
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) => handleOtherDigitalLabelChange(row.id, e.target.value)}
                      placeholder="Nama (mis. BRI / ShopeePay)"
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-teal-500"
                    />
                    <div className="relative">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-slate-400">
                        Rp
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formatRupiahInput(row.amount)}
                        onChange={(e) => handleOtherDigitalAmountChange(row.id, e.target.value)}
                        placeholder="0"
                        className="w-full pl-7 pr-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:border-teal-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveOtherDigitalRow(row.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      title="Hapus baris"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Ringkasan Saldo Digital & Gabungan */}
        <div className="p-2.5 bg-white rounded-xl border border-teal-200 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between font-bold text-slate-800">
            <span>Total Saldo Digital Terhitung:</span>
            <span className="text-xs font-extrabold text-teal-900 font-mono tabular-nums">
              Rp {totalDigitalBalance.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500">
            <span>Saldo Digital Tercatat di Sistem:</span>
            <span className="font-mono font-semibold tabular-nums">
              Rp {digitalBalance.toLocaleString('id-ID')}
              {hasAnyDigitalInput && (
                <span
                  className={`ml-1.5 font-bold ${
                    digitalDiff === 0
                      ? 'text-emerald-700'
                      : digitalDiff > 0
                      ? 'text-blue-700'
                      : 'text-rose-700'
                  }`}
                >
                  ({digitalDiff >= 0 ? '+' : ''}
                  {digitalDiff.toLocaleString('id-ID')})
                </span>
              )}
            </span>
          </div>

          {hasAnyDigitalInput && (
            <label className="flex items-center gap-2 pt-1 border-t border-slate-100 text-[11px] font-semibold text-teal-900 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncSystemDigitalBalance}
                onChange={(e) => setSyncSystemDigitalBalance(e.target.checked)}
                className="w-3.5 h-3.5 accent-teal-700 rounded cursor-pointer"
              />
              <span>
                Perbarui Saldo Digital di Dashboard menjadi Rp {totalDigitalBalance.toLocaleString('id-ID')}
              </span>
            </label>
          )}

          <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between font-extrabold text-slate-900 text-xs">
            <span>Total Kas Fisik + Saldo Digital:</span>
            <span className="font-mono text-sm text-emerald-800 tabular-nums">
              Rp {(actualCash + totalDigitalBalance).toLocaleString('id-ID')}
            </span>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-3.5 my-auto max-h-[96vh] flex flex-col">
        {/* =================================================================== */}
        {/* HEADER MODAL */}
        {/* =================================================================== */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0 ${
                !shift.isOpen
                  ? 'bg-gradient-to-br from-amber-500 to-amber-600'
                  : closingMode === 'tutup_toko'
                  ? 'bg-gradient-to-br from-indigo-700 to-slate-800'
                  : 'bg-gradient-to-br from-teal-600 to-emerald-600'
              }`}
            >
              {!shift.isOpen ? (
                <Sun className="w-5 h-5 text-amber-100" />
              ) : closingMode === 'tutup_toko' ? (
                <Moon className="w-5 h-5 text-amber-300" />
              ) : (
                <Power className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
                {!shift.isOpen
                  ? 'Buka Kasir / Mulai Shift Pagi'
                  : closingMode === 'tutup_toko'
                  ? 'Tutup Kasir Malam (Toko Tutup)'
                  : 'Serah Terima Shift Langsung (Siang)'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {!shift.isOpen
                  ? 'Konter buka operasional hari baru · Jam buka pagi tercatat otomatis'
                  : 'Hitung uang pecahan fisik laci & saldo digital (DANA, OVO, GoPay, SeaBank, BSI, Gong, dll)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsShiftModalOpen(false)}
            className="text-slate-400 hover:text-slate-600 font-bold text-lg p-1 rounded-lg cursor-pointer"
            title="Tutup"
          >
            ✕
          </button>
        </div>

        {/* =================================================================== */}
        {/* BODY A: JIKA REGISTER SEDANG TUTUP -> TAMPILKAN FORM BUKA SHIFT PAGI */}
        {/* =================================================================== */}
        {!shift.isOpen ? (
          <form onSubmit={handleExecuteOpenShift} className="space-y-3.5 text-xs overflow-y-auto pr-0.5">
            {/* Banner Audit Penutupan Semalam */}
            <div className="p-3 bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-xl shadow-xs space-y-2">
              <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5 text-amber-300" />
                  Catatan Tutup Shift Malam Terakhir:
                </span>
                <span className="text-[9.5px] bg-white/15 px-2 py-0.5 rounded font-mono">
                  Register Saat Ini: TUTUP
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-400 block text-[10px]">Ditutup Semalam Oleh:</span>
                  <span className="font-extrabold text-white flex items-center gap-1">
                    <User className="w-3 h-3 text-teal-400" />
                    {shift.closedBy || 'Siti (Kasir Sore)'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Jam Tutup Malam:</span>
                  <span className="font-mono font-bold text-amber-200">
                    {shift.closedAt || '22:15 WIB · Semalam'}
                  </span>
                </div>
              </div>
              <div className="pt-1.5 border-t border-white/10 flex justify-between items-baseline font-bold text-xs">
                <span className="text-slate-300">Sisa Uang Laci Ditinggal Semalam:</span>
                <span className="text-sm font-extrabold text-emerald-400 font-mono tabular-nums">
                  Rp {drawerCashBalance.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Input 1: Jam Mulai Shift Pagi */}
            <div className="space-y-1">
              <div className="flex justify-between items-center">
                <label className="font-extrabold text-slate-800 text-xs flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-teal-700" />
                  <span>1. Waktu Buka Kasir Pagi:</span>
                </label>
                <button
                  type="button"
                  onClick={() => setOpenStartTime(getFormattedNow())}
                  className="text-[10px] text-teal-700 underline font-semibold cursor-pointer"
                >
                  Ambil Jam Sekarang
                </button>
              </div>
              <input
                type="text"
                required
                value={openStartTime}
                onChange={(e) => setOpenStartTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border-2 border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900 focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                placeholder="Contoh: 08:00 WIB · 9 Nov 2026"
              />
              <p className="text-[10.5px] text-slate-500">
                Waktu ini akan tercatat dalam log pembukaan shift dan struk transaksi pelanggan.
              </p>
            </div>

            {/* Input 2: Pilih Slot Petugas Shift Pagi */}
            <div className="space-y-1.5 pt-1 border-t border-slate-100">
              <label className="font-extrabold text-slate-900 text-xs">
                2. Pilih Petugas yang Menjaga Pagi Ini:
              </label>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectOpenSlot('kasir_1')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    openSlot === 'kasir_1'
                      ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400 text-emerald-950 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9.5px] font-black bg-emerald-700 text-white px-1.5 py-0.2 rounded font-mono">
                      SHIFT 1
                    </span>
                    {openSlot === 'kasir_1' && <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />}
                  </div>
                  <div className="font-extrabold text-xs truncate">
                    {cashierProfiles.kasir_1?.name || 'Kasir 1'}
                  </div>
                  <div className="text-[9.5px] text-emerald-700 font-semibold mt-0.5">Shift Pagi (Standar)</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectOpenSlot('kasir_2')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    openSlot === 'kasir_2'
                      ? 'bg-teal-50 border-teal-500 ring-2 ring-teal-400 text-teal-950 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9.5px] font-black bg-teal-700 text-white px-1.5 py-0.2 rounded font-mono">
                      SHIFT 2
                    </span>
                    {openSlot === 'kasir_2' && <CheckCircle className="w-3.5 h-3.5 text-teal-600" />}
                  </div>
                  <div className="font-extrabold text-xs truncate">
                    {cashierProfiles.kasir_2?.name || 'Kasir 2'}
                  </div>
                  <div className="text-[9.5px] text-slate-500 mt-0.5">Shift Sore</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectOpenSlot('owner')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    openSlot === 'owner'
                      ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-400 text-amber-950 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9.5px] font-black bg-amber-500 text-amber-950 px-1.5 py-0.2 rounded font-mono flex items-center gap-0.5">
                      <Crown className="w-2.5 h-2.5" /> OWNER
                    </span>
                    {openSlot === 'owner' && <CheckCircle className="w-3.5 h-3.5 text-amber-600" />}
                  </div>
                  <div className="font-extrabold text-xs truncate">
                    {cashierProfiles.owner?.name || 'Owner'}
                  </div>
                  <div className="text-[9.5px] text-slate-500 mt-0.5">Diskon 100% / Rp 0</div>
                </button>
              </div>
            </div>

            {/* Input 3: Nama Kasir & Tukar Sip */}
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-extrabold text-slate-800 text-xs">
                  3. Nama Petugas yang Berjaga:
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !isOpenShiftSwapped;
                    setIsOpenShiftSwapped(nextVal);
                    if (!nextVal) {
                      setOpenCashierName(cashierProfiles[openSlot]?.name || '');
                    }
                  }}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer border ${
                    isOpenShiftSwapped
                      ? 'bg-amber-400 border-amber-500 text-amber-950 shadow-xs'
                      : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{isOpenShiftSwapped ? 'Tukar Sip: AKTIF' : 'Ada Tukar Sip?'}</span>
                </button>
              </div>

              <input
                type="text"
                required
                value={openCashierName}
                onChange={(e) => {
                  setOpenCashierName(e.target.value);
                  setIsOpenShiftSwapped(true);
                }}
                className="w-full px-3 py-1.5 bg-white border-2 border-slate-300 focus:border-teal-500 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/20 shadow-xs"
                placeholder="Ketik nama petugas yang berjaga..."
              />
            </div>

            {/* Input 4: Konfirmasi Modal Awal Kas Laci Pagi */}
            <div className="space-y-1 pt-1 border-t border-slate-100">
              <div className="flex justify-between items-baseline">
                <label className="font-extrabold text-slate-800 text-xs">
                  4. Modal Awal Uang Laci Kasir Pagi (Rp):
                </label>
                <span className="text-[10px] text-slate-500">Hitung fisik di laci</span>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">
                  Rp
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={openStartingCash || ''}
                  onChange={(e) => setOpenStartingCash(Number(e.target.value) || 0)}
                  className="w-full pl-10 pr-3 py-2 bg-slate-50 border-2 border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900 focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  placeholder="0"
                />
              </div>
              <p className="text-[10.5px] text-slate-500">
                Otomatis terisi dari sisa kas yang ditinggal semalam (Rp {drawerCashBalance.toLocaleString('id-ID')}). Anda dapat menyesuaikan jika ada tambahan modal receh pagi.
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsShiftModalOpen(false)}
                className="px-3 py-2 text-slate-500 hover:text-slate-700 font-semibold cursor-pointer text-xs"
              >
                Batal
              </button>

              <button
                type="submit"
                className="px-5 py-2.5 bg-gradient-to-r from-amber-500 via-amber-600 to-teal-600 hover:from-amber-400 hover:to-teal-500 text-white rounded-xl font-extrabold shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 text-xs shadow-amber-900/20"
              >
                <Sun className="w-4 h-4 text-amber-200" />
                <span>Buka Kasir &amp; Mulai Layanan Shift</span>
              </button>
            </div>
          </form>
        ) : (
          /* =================================================================== */
          /* BODY B: JIKA REGISTER SEDANG BUKA -> TUTUP TOKO MALAM VS GANTI SHIFT */
          /* =================================================================== */
          <div className="space-y-3.5 text-xs overflow-y-auto pr-0.5">
            {/* Status Shift yang Sedang Berjalan */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium text-[11px]">Shift Sedang Berjalan:</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-black uppercase tracking-wider ${
                    shift.cashierSlot === 'owner'
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : shift.cashierSlot === 'kasir_1'
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-teal-100 text-teal-900 border border-teal-300'
                  }`}
                >
                  {shift.cashierSlot === 'owner'
                    ? 'OWNER'
                    : shift.cashierSlot === 'kasir_1'
                    ? 'SHIFT 1 (PAGI)'
                    : 'SHIFT 2 (SORE)'}
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-slate-500 font-medium">Petugas Bertugas:</span>
                <div className="flex items-center gap-1 font-bold text-slate-900">
                  <User className="w-3 h-3 text-teal-600" />
                  <span>{shift.cashierName}</span>
                  {shift.isSwappedShift && (
                    <span className="text-[9px] bg-amber-100 text-amber-900 px-1 py-0.2 rounded font-bold border border-amber-300">
                      Tukar Sip
                    </span>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-slate-500 font-medium">Jam Buka Shift:</span>
                <span className="font-mono font-bold text-slate-700">{shift.startTime}</span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-bold text-xs">
                <div className="flex justify-between items-baseline">
                  <span className="text-slate-600">Kas Laci Sistem:</span>
                  <span className="font-extrabold text-emerald-900 font-mono tabular-nums">
                    Rp {drawerCashBalance.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between items-baseline">
                  <span className="text-slate-600">Saldo Digital Sistem:</span>
                  <span className="font-extrabold text-teal-900 font-mono tabular-nums">
                    Rp {digitalBalance.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            </div>

            {/* TAB SELECTOR: Tutup Toko Malam vs Ganti Shift Langsung */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setClosingMode('tutup_toko')}
                className={`py-2 px-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  closingMode === 'tutup_toko'
                    ? 'bg-white text-indigo-950 shadow-xs border border-slate-200 font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className={`w-3.5 h-3.5 ${closingMode === 'tutup_toko' ? 'text-amber-500' : 'text-slate-400'}`} />
                <span>Tutup Toko Malam</span>
              </button>

              <button
                type="button"
                onClick={() => setClosingMode('serah_terima')}
                className={`py-2 px-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  closingMode === 'serah_terima'
                    ? 'bg-white text-teal-950 shadow-xs border border-slate-200 font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${closingMode === 'serah_terima' ? 'text-teal-600' : 'text-slate-400'}`} />
                <span>Ganti Shift Siang</span>
              </button>
            </div>

            {/* FORM SESUAI PILIHAN MODE */}
            {closingMode === 'tutup_toko' ? (
              <form onSubmit={handleExecuteNightClose} className="space-y-3">
                <div className="p-2.5 bg-indigo-50/80 border border-indigo-200 text-indigo-950 rounded-xl text-xs space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5 text-indigo-900">
                    <Moon className="w-4 h-4 text-amber-500" />
                    <span>Konter Tidak 24 Jam · Toko Tutup Malam</span>
                  </div>
                  <p className="text-[11px] text-indigo-900 leading-relaxed">
                    Sistem akan mencatat <strong>jam tutup malam secara presisi</strong>, rincian uang pecahan laci, dan seluruh saldo digital (DANA, OVO, GoPay, SeaBank, BSI, Gong, dll).
                  </p>
                </div>

                {renderCashAndDigitalAuditInputs('indigo')}

                {/* Rincian Setor ke Owner & Sisa Laci */}
                <div className="p-3 bg-white rounded-xl border-2 border-amber-400 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between border-b border-amber-200 pb-1.5">
                    <span className="font-extrabold text-amber-950 flex items-center gap-1 text-xs">
                      <Banknote className="w-4 h-4 text-amber-700" /> Rincian Setoran Hasil Penjualan Malam:
                    </span>
                    <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded font-bold">
                      Setor ke Owner / Brankas
                    </span>
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Total Kas Fisik di Laci:</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        Rp {actualCash.toLocaleString('id-ID')}
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-slate-600">
                      <div className="flex items-center gap-1">
                        <span>Modal Laci Ditinggal untuk Pagi:</span>
                        <button
                          type="button"
                          onClick={() => setIsEditingStandardCash(!isEditingStandardCash)}
                          className="text-[10px] text-teal-700 underline font-semibold cursor-pointer"
                        >
                          {isEditingStandardCash ? 'Batal' : 'Ubah'}
                        </button>
                      </div>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        -Rp {standardDrawerCash.toLocaleString('id-ID')}
                      </span>
                    </div>

                    {isEditingStandardCash && (
                      <div className="p-2 bg-slate-50 border border-slate-300 rounded-lg flex items-center gap-2 mt-1">
                        <span className="text-[10px] text-slate-600 font-bold shrink-0">Set Nominal:</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={tempStandardCash || ''}
                          onChange={(e) => setTempStandardCash(Number(e.target.value) || 0)}
                          placeholder="0"
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs font-mono font-bold"
                        />
                        <button
                          type="button"
                          onClick={handleSaveStandardDrawerCash}
                          className="px-2 py-1 bg-teal-700 text-white rounded text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          Simpan
                        </button>
                      </div>
                    )}

                    <div className="pt-1.5 border-t border-slate-200 flex justify-between items-center font-extrabold text-sm">
                      <span className="text-amber-950">JUMLAH DISETOR KE OWNER:</span>
                      <span className="font-mono text-base text-amber-700 tabular-nums">
                        Rp {effectiveDepositAmount.toLocaleString('id-ID')}
                      </span>
                    </div>

                    <div className="flex justify-between text-[11px] text-emerald-800 font-bold pt-0.5">
                      <span>Sisa Kas Laci Ditinggal di Laci untuk Pagi:</span>
                      <span className="font-mono tabular-nums">Rp {remainingInDrawer.toLocaleString('id-ID')}</span>
                    </div>
                  </div>
                </div>

                {/* Catatan Tutup Malam */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1 text-[11px]">
                    Catatan Penutupan Malam (Opsional):
                  </label>
                  <input
                    type="text"
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    placeholder="Contoh: Toko tutup pukul 22:15 WIB, kas fisik & saldo digital cocok..."
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none text-xs"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsShiftModalOpen(false)}
                    className="px-3 py-2 text-slate-500 hover:text-slate-700 font-semibold cursor-pointer text-xs"
                  >
                    Batal
                  </button>

                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-gradient-to-r from-indigo-700 via-slate-800 to-slate-900 hover:from-indigo-600 hover:to-slate-800 text-white rounded-xl font-extrabold shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 text-xs shadow-slate-900/20"
                  >
                    <Moon className="w-4 h-4 text-amber-400" />
                    <span>Tutup Kasir Malam &amp; Simpan Rincian</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleExecuteHandover} className="space-y-3">
                <div className="p-2.5 bg-teal-50/80 border border-teal-200 text-teal-950 rounded-xl text-xs space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5 text-teal-900">
                    <RefreshCw className="w-3.5 h-3.5 text-teal-600" />
                    <span>Serah Terima Kasir Siang Hari (Toko Tetap Buka)</span>
                  </div>
                  <p className="text-[11px] text-teal-900 leading-relaxed">
                    Hitung pecahan uang laci &amp; saldo digital bersama petugas pengganti sebelum serah terima shift.
                  </p>
                </div>

                {renderCashAndDigitalAuditInputs('teal')}

                {/* 3. Pilih Petugas Pengganti */}
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <label className="font-extrabold text-slate-900 text-xs">
                    3. Pilih Petugas Pengganti:
                  </label>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectNextSlot('kasir_1')}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                        nextSlot === 'kasir_1'
                          ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400 text-emerald-950'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="text-[9px] font-black bg-emerald-700 text-white px-1 py-0.2 rounded font-mono w-max">
                        SHIFT 1
                      </span>
                      <div className="font-extrabold text-xs truncate mt-1">
                        {cashierProfiles.kasir_1?.name || 'Kasir 1'}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectNextSlot('kasir_2')}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                        nextSlot === 'kasir_2'
                          ? 'bg-teal-50 border-teal-500 ring-2 ring-teal-400 text-teal-950'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="text-[9px] font-black bg-teal-700 text-white px-1 py-0.2 rounded font-mono w-max">
                        SHIFT 2
                      </span>
                      <div className="font-extrabold text-xs truncate mt-1">
                        {cashierProfiles.kasir_2?.name || 'Kasir 2'}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectNextSlot('owner')}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                        nextSlot === 'owner'
                          ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-400 text-amber-950'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="text-[9px] font-black bg-amber-500 text-amber-950 px-1 py-0.2 rounded font-mono w-max">
                        OWNER
                      </span>
                      <div className="font-extrabold text-xs truncate mt-1">
                        {cashierProfiles.owner?.name || 'Owner'}
                      </div>
                    </button>
                  </div>
                </div>

                {/* 4. Nama Petugas & Tukar Sip */}
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-extrabold text-slate-800 text-xs">
                      4. Nama Petugas Pengganti:
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextVal = !isShiftSwapped;
                        setIsShiftSwapped(nextVal);
                        if (!nextVal) {
                          setCandidateCashierName(cashierProfiles[nextSlot]?.name || '');
                        }
                      }}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer border ${
                        isShiftSwapped
                          ? 'bg-amber-400 border-amber-500 text-amber-950 shadow-xs'
                          : 'bg-white border-slate-300 text-slate-600'
                      }`}
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{isShiftSwapped ? 'Tukar Sip: AKTIF' : 'Ada Tukar Sip?'}</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    required
                    value={candidateCashierName}
                    onChange={(e) => {
                      setCandidateCashierName(e.target.value);
                      setIsShiftSwapped(true);
                    }}
                    className="w-full px-3 py-1.5 bg-white border-2 border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    placeholder="Nama kasir pengganti..."
                  />
                </div>

                {/* Catatan Serah Terima */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1 text-[11px]">
                    Catatan Serah Terima (Opsional):
                  </label>
                  <input
                    type="text"
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    placeholder="Contoh: Uang laci & saldo digital diserahkan sesuai hitungan..."
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none text-xs"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsShiftModalOpen(false)}
                    className="px-3 py-2 text-slate-500 hover:text-slate-700 font-semibold cursor-pointer text-xs"
                  >
                    Batal
                  </button>

                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white rounded-xl font-extrabold shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 text-xs shadow-teal-900/20"
                  >
                    <ArrowRight className="w-4 h-4" />
                    <span>
                      Serahkan Laci &amp; Buka {nextSlot === 'kasir_1' ? 'Shift 1' : nextSlot === 'kasir_2' ? 'Shift 2' : 'Owner'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
