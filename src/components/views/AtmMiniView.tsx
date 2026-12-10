import React, { useState, useMemo, useRef } from 'react';
import {
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  Send,
  Smartphone,
  CheckCircle,
  History,
  Printer,
  Sparkles,
  Layers,
  Search,
  ShieldCheck,
  Building,
  QrCode,
  ScanLine,
  SmartphoneNfc,
  X,
  Banknote,
  AlertCircle,
  Info,
  Menu,
  ArrowLeft,
  Receipt,
  Wallet,
  Building2,
  Tag,
  Crown,
  Percent,
  ShoppingCart,
  Edit2,
  Clock,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import { AtmMiniType, AtmMiniTransaction } from '../../types/pos';
import { CustomerNameLookupInput } from '../CustomerNameLookupInput';
import {
  TransactionTimelineList,
  BackgroundActivityFeedPanel,
} from '../TransactionActivityLogFeed';
import {
  buildCustomerDirectory,
  searchCustomerDirectory,
  CustomerDirectoryEntry,
  CustomerSuggestionKind,
} from '../../utils/customerLookup';

const BANK_LIST = [
  'BRI',
  'BCA',
  'Bank Mandiri',
  'BNI',
  'BSI (Bank Syariah Indonesia)',
  'CIMB Niaga',
  'Bank Danamon',
  'Bank Jateng / BPD',
  'Bank Jatim',
  'Bank BJB',
  'SeaBank',
  'Bank Jago',
];

const CARD_TYPES = ['GPN', 'Mastercard', 'Visa', 'BCA Card'] as const;

const EWALLET_LIST = [
  'DANA',
  'GoPay',
  'OVO',
  'i.Saku',
  'ShopeePay',
  'LinkAja',
  'Maxim Driver',
  'AstraPay',
];

const MBANKING_APPS = [
  'BRImo (Bank BRI)',
  'BCA Mobile / myBCA',
  'Livin\' by Mandiri',
  'BNI Mobile Banking',
  'BSI Mobile',
  'CIMB OCTO Mobile',
  'SeaBank App',
  'Bank Jago App',
  'Allo Bank',
  'Bank BJB Digi',
  'Aplikasi M-Banking Lainnya',
];

const MBANKING_TYPES = [
  'Tarik Tunai Tanpa Kartu (Cardless Cashout)',
  'Transfer Antar Bank via M-Banking',
  'Setor Tunai Tanpa Kartu (Cardless Deposit)',
  'Bayar Tagihan / Virtual Account M-Banking',
];

const QRIS_PROVIDERS = [
  'QRIS Merchant Ju-Fat Cell',
  'QRIS BCA Merchant',
  'QRIS BRImo Merchant',
  'QRIS Livin\' Mandiri',
  'QRIS ShopeePay Merchant',
  'QRIS DANA / GoPay',
  'QRIS Pelanggan (Semua Bank / E-Wallet)',
];

const QRIS_TYPES = [
  'Terima Pembayaran QRIS (Nasabah Scan QR Toko)',
  'Tarik Tunai QRIS (QRIS Cashout - Tarik Uang Tunai)',
  'Transfer / Top Up Saldo QRIS',
];

const sanitizeRupiahInput = (raw: string): string => {
  const withoutTrailingCents = raw.replace(/,0{1,2}\s*$/, '');
  return withoutTrailingCents.replace(/[^\d.]/g, '');
};

const parseExactRupiah = (raw: string): number => {
  const withoutTrailingCents = raw.replace(/,0{1,2}\s*$/, '');
  const digits = withoutTrailingCents.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
};

type AtmChannelKey = 'kartu_debit' | 'ewallet' | 'mbanking' | 'qris';

const resolveAtmTxChannelAndProvider = (
  tx: AtmMiniTransaction
): { channel: AtmChannelKey; providerLabel: string; channelLabel: string } => {
  const bankLower = (tx.bankName || '').toLowerCase();
  const targetLower = (tx.targetAccountOrPhone || '').toLowerCase();
  const maskLower = (tx.cardNumberMasked || '').toLowerCase();

  // 1. E-Wallet detection (strict brand matching so OVO != GoPay != DANA)
  const matchedEwallet = EWALLET_LIST.find(
    (ew) =>
      bankLower === ew.toLowerCase() ||
      bankLower.includes(ew.toLowerCase()) ||
      maskLower.includes(`ew-${ew.toLowerCase()}`) ||
      targetLower.includes(`(${ew.toLowerCase()})`) ||
      targetLower.includes(`e-wallet ${ew.toLowerCase()}`)
  );

  if (
    tx.type === 'topup_ewallet_atm' ||
    tx.cardType === 'E-Wallet' ||
    maskLower.startsWith('ew-') ||
    Boolean(matchedEwallet)
  ) {
    return {
      channel: 'ewallet',
      providerLabel: matchedEwallet || tx.bankName || 'E-Wallet Lainnya',
      channelLabel: 'E-Wallet',
    };
  }

  // 2. QRIS detection
  if (
    tx.type === 'qris_atm' ||
    tx.cardType === 'QRIS' ||
    bankLower.includes('qris') ||
    targetLower.includes('qris') ||
    maskLower.startsWith('rrn-')
  ) {
    const matchedQris = QRIS_PROVIDERS.find(
      (qp) =>
        bankLower === qp.toLowerCase() ||
        qp.toLowerCase().includes(bankLower) ||
        (bankLower.length >= 4 && qp.toLowerCase().startsWith(bankLower))
    );
    return {
      channel: 'qris',
      providerLabel: matchedQris || tx.bankName || 'QRIS Merchant',
      channelLabel: 'QRIS',
    };
  }

  // 3. M-Banking detection
  const matchedApp = MBANKING_APPS.find((app) => {
    const firstWord = app.split(' ')[0].toLowerCase();
    return (
      bankLower === app.toLowerCase() ||
      bankLower.includes(firstWord) ||
      targetLower.includes(firstWord)
    );
  });

  if (
    tx.type === 'mbanking_atm' ||
    tx.cardType === 'M-Banking' ||
    maskLower.startsWith('app ') ||
    Boolean(matchedApp)
  ) {
    return {
      channel: 'mbanking',
      providerLabel: matchedApp || tx.bankName || 'M-Banking',
      channelLabel: 'M-Banking',
    };
  }

  // 4. Kartu Debit / Transfer Bank
  const matchedBank = BANK_LIST.find(
    (b) => bankLower === b.toLowerCase() || bankLower.includes(b.toLowerCase()) || b.toLowerCase().includes(bankLower)
  );
  return {
    channel: 'kartu_debit',
    providerLabel: matchedBank || tx.bankName || 'Bank EDC',
    channelLabel: 'Kartu Debit',
  };
};

const getAtmTxServiceLabel = (tx: AtmMiniTransaction): string => {
  if (tx.type === 'tarik_tunai_atm') return 'Tarik Tunai';
  if (tx.type === 'transfer_atm') return 'Transfer Bank';
  if (tx.type === 'topup_ewallet_atm') return 'Top Up';
  if (tx.type === 'mbanking_atm') return 'M-Banking';
  if (tx.type === 'ewallet_mbanking_atm') return 'E-Wallet / App';
  return 'QRIS';
};

const getAtmTxCleanTarget = (tx: AtmMiniTransaction): string => {
  const raw = (tx.targetAccountOrPhone || '').trim();
  const mask = (tx.cardNumberMasked || '').trim();

  // Extract phone number from strings like "Tarik Tunai E-Wallet OVO (0812345)" or "0812345 (OVO)"
  const phoneMatch = raw.match(/(?:\+?62|0)8[\d-]{7,13}/);
  if (phoneMatch) return phoneMatch[0];

  const parenMatch = raw.match(/\(([^)]+)\)/);
  if (raw.startsWith('Tarik Tunai') && parenMatch?.[1]) {
    if (!EWALLET_LIST.some((ew) => parenMatch[1].toLowerCase() === ew.toLowerCase())) {
      return parenMatch[1];
    }
  }

  if (raw && !raw.startsWith('Kartu Debit ATM (') && !raw.startsWith('Tarik Tunai QRIS') && !raw.startsWith('QRIS ·')) {
    // Strip trailing "(OVO)" / "(GoPay)" so provider name isn't duplicated
    const stripped = raw.replace(/\s*\((?:DANA|GoPay|OVO|i\.Saku|ShopeePay|LinkAja|Maxim Driver|AstraPay)\)\s*$/i, '').trim();
    if (stripped) return stripped;
  }

  if (mask.startsWith('EW-')) {
    const parts = mask.split('·');
    if (parts[1]?.trim()) return parts[1].trim();
  }

  if (mask && mask.includes('****')) {
    const last4 = mask.match(/(\d{4})$/)?.[1];
    if (last4) return `Kartu •••• ${last4}`;
  }

  return mask || raw || '';
};

const CHANNEL_ORDER: AtmChannelKey[] = ['ewallet', 'kartu_debit', 'mbanking', 'qris'];

export const AtmMiniView: React.FC = () => {
  const {
    atmMiniTransactions,
    agencyTransactions,
    ppobTransactions,
    services,
    debts,
    printOrders,
    recordAtmMiniTransaction,
    updateAtmMiniTransaction,
    openReceipt,
    setActiveTab,
    setIsMobileSidebarOpen,
    drawerCashBalance,
    digitalBalance,
    shift,
    addAtmMiniToCart,
    setIsMasterCartModalOpen,
    cartTotalCount,
    txActivityLogs,
  } = usePOS();

  const isOwner = shift.cashierSlot === 'owner' || shift.role === 'owner';

  // 2 Primary Tabs: 'tarik_tunai' | 'transfer_topup'
  const [primaryTab, setPrimaryTab] = useState<'tarik_tunai' | 'transfer_topup'>('tarik_tunai');
  const [tarikChannel, setTarikChannel] = useState<'kartu_debit' | 'ewallet' | 'mbanking' | 'qris'>('kartu_debit');
  const [transferChannel, setTransferChannel] = useState<'kartu_debit' | 'ewallet' | 'mbanking' | 'qris'>('kartu_debit');

  // Form states
  const [bankName, setBankName] = useState('BRI');
  const [cardType, setCardType] = useState<AtmMiniTransaction['cardType']>('GPN');
  const [cardNumberLast4, setCardNumberLast4] = useState('7192');
  const [customerName, setCustomerName] = useState('');
  const [targetAccountOrPhone, setTargetAccountOrPhone] = useState('');
  const [ewalletProvider, setEwalletProvider] = useState('DANA');
  const [mbankingApp, setMbankingApp] = useState(MBANKING_APPS[0]);
  const [mbankingType, setMbankingType] = useState(MBANKING_TYPES[0]);
  const [qrisProvider, setQrisProvider] = useState(QRIS_PROVIDERS[0]);
  const [qrisType, setQrisType] = useState(QRIS_TYPES[0]);
  const [qrisRrn, setQrisRrn] = useState('RRN-882901');
  const [nominalInput, setNominalInput] = useState<string>('500.000');
  const [adminEdcFeeInput, setAdminEdcFeeInput] = useState<string>('3.000');
  const [counterFeeInput, setCounterFeeInput] = useState<string>('5.000');
  const nominal = parseExactRupiah(nominalInput);
  const adminEdcFee = parseExactRupiah(adminEdcFeeInput);
  const counterFee = parseExactRupiah(counterFeeInput);
  const setNominal = (valOrUpdater: number | ((prev: number) => number)) => {
    setNominalInput((prevStr) => {
      const prevNum = parseExactRupiah(prevStr);
      const nextNum = typeof valOrUpdater === 'function' ? valOrUpdater(prevNum) : valOrUpdater;
      return nextNum > 0 ? Math.trunc(nextNum).toLocaleString('id-ID') : '';
    });
  };
  const setAdminEdcFee = (val: number) =>
    setAdminEdcFeeInput(val > 0 ? Math.trunc(val).toLocaleString('id-ID') : '');
  const setCounterFee = (val: number) =>
    setCounterFeeInput(val > 0 ? Math.trunc(val).toLocaleString('id-ID') : '');
  const [counterFeeDiscount, setCounterFeeDiscount] = useState<number>(0);
  const [note, setNote] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setTimeout(() => {
      setErrorMessage((prev) => (prev === msg ? '' : prev));
    }, 5500);
  };

  // Table filter & activity logs view switcher
  const [filterType, setFilterType] = useState<'all' | AtmChannelKey>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [historyGrouping, setHistoryGrouping] = useState<'grouped' | 'chronological'>('grouped');
  const [search, setSearch] = useState('');
  const [mobileTab, setMobileTab] = useState<'terminal' | 'history'>('terminal');
  const [historyViewMode, setHistoryViewMode] = useState<'table' | 'logs'>('table');

  const handleFilterTypeChange = (nextType: 'all' | AtmChannelKey) => {
    setFilterType(nextType);
    setProviderFilter('all');
  };

  // Edit ATM Mini Transaction modal state
  const [editingAtmTx, setEditingAtmTx] = useState<AtmMiniTransaction | null>(null);
  const [editStatus, setEditStatus] = useState<'sukses' | 'gagal'>('sukses');
  const [editNominalInput, setEditNominalInput] = useState<string>('');
  const [editAdminEdcInput, setEditAdminEdcInput] = useState<string>('');
  const [editCounterFeeInput, setEditCounterFeeInput] = useState<string>('');
  const [editCustomerName, setEditCustomerName] = useState<string>('');
  const [editTargetAccount, setEditTargetAccount] = useState<string>('');
  const [editNote, setEditNote] = useState<string>('');

  // Interactive Payment Dialog states
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [cashReceivedInputText, setCashReceivedInputText] = useState<string>('');
  const cashReceivedInput = parseExactRupiah(cashReceivedInputText);
  const setCashReceivedInput = (val: number) =>
    setCashReceivedInputText(val > 0 ? Math.trunc(val).toLocaleString('id-ID') : '');
  const [selectedTxDetail, setSelectedTxDetail] = useState<AtmMiniTransaction | null>(null);
  const [atmMiniPaymentMethod, setAtmMiniPaymentMethod] = useState<'tunai' | 'qris' | 'hutang'>('tunai');
  const [atmMiniCustomerPhone, setAtmMiniCustomerPhone] = useState('');
  const [atmMiniDebtorName, setAtmMiniDebtorName] = useState('');
  const [atmMiniKasbonError, setAtmMiniKasbonError] = useState<string | null>(null);
  const [atmMiniDueDate, setAtmMiniDueDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  // Skema Admin Tarik Tunai:
  // 'tambah_transfer': nasabah kirim 103.000, fisik diserahkan 100.000 (laci keluar 100.000)
  // 'potong_tunai': nasabah kirim 100.000, fisik diserahkan 97.000 (laci keluar 97.000)
  // 'tunai_konter': nasabah kirim/debet 100.000, fisik diserahkan 100.000 (laci keluar 100.000), admin bayar tunai di konter -> masuk uang laci (+totalAdmin)
  const [adminDeductionType, setAdminDeductionType] = useState<'tambah_transfer' | 'potong_tunai' | 'tunai_konter'>('tambah_transfer');

  // Active mode mapped to AtmMiniType
  const activeMode: AtmMiniType =
    primaryTab === 'tarik_tunai'
      ? 'tarik_tunai_atm'
      : transferChannel === 'kartu_debit'
      ? 'transfer_atm'
      : transferChannel === 'ewallet'
      ? 'topup_ewallet_atm'
      : transferChannel === 'mbanking'
      ? 'mbanking_atm'
      : 'qris_atm';

  const tarikTunaiSource = tarikChannel;

  const isCurrentChannelCard =
    (primaryTab === 'tarik_tunai' && tarikChannel === 'kartu_debit') ||
    (primaryTab === 'transfer_topup' && transferChannel === 'kartu_debit');

  // Direct customer lookup from past ATM Mini & Agen strictly scoped to active provider
  const lastAutoFilledNameRef = useRef<string>('');
  const lastAutoFilledTargetRef = useRef<string>('');

  const handleSelectEwalletProvider = (ew: string) => {
    setEwalletProvider(ew);
    if (lastAutoFilledTargetRef.current && targetAccountOrPhone === lastAutoFilledTargetRef.current) {
      setTargetAccountOrPhone('');
    }
    lastAutoFilledNameRef.current = '';
    lastAutoFilledTargetRef.current = '';
  };

  const handleSelectBankName = (nextBank: string) => {
    setBankName(nextBank);
    if (lastAutoFilledTargetRef.current && targetAccountOrPhone === lastAutoFilledTargetRef.current) {
      setTargetAccountOrPhone('');
    }
    lastAutoFilledNameRef.current = '';
    lastAutoFilledTargetRef.current = '';
  };

  const handleSelectMbankingApp = (nextApp: string) => {
    setMbankingApp(nextApp);
    if (lastAutoFilledTargetRef.current && targetAccountOrPhone === lastAutoFilledTargetRef.current) {
      setTargetAccountOrPhone('');
    }
    lastAutoFilledNameRef.current = '';
    lastAutoFilledTargetRef.current = '';
  };

  const customerDirectory = useMemo(
    () =>
      buildCustomerDirectory({
        atmMiniTransactions,
        agencyTransactions,
        ppobTransactions,
        services,
        debts,
        printOrders,
      }),
    [atmMiniTransactions, agencyTransactions, ppobTransactions, services, debts, printOrders]
  );

  const preferredCustomerKinds = useMemo<CustomerSuggestionKind[]>(() => {
    const channel = primaryTab === 'tarik_tunai' ? tarikChannel : transferChannel;
    if (channel === 'ewallet') return ['ewallet'];
    if (channel === 'mbanking') return ['mbanking'];
    if (channel === 'qris') return ['qris'];
    if (primaryTab === 'tarik_tunai') return ['card'];
    return ['bank'];
  }, [primaryTab, tarikChannel, transferChannel]);

  const strictCustomerFilter = useMemo(() => {
    const channel = primaryTab === 'tarik_tunai' ? tarikChannel : transferChannel;
    if (channel === 'ewallet') {
      return {
        kinds: ['ewallet'] as CustomerSuggestionKind[],
        providerIncludes: [ewalletProvider.toLowerCase()],
      };
    }
    if (channel === 'mbanking') {
      const shortApp = mbankingApp.split(' ')[0].toLowerCase();
      return {
        kinds: ['mbanking'] as CustomerSuggestionKind[],
        providerIncludes: [mbankingApp.toLowerCase(), shortApp],
      };
    }
    if (channel === 'qris') {
      return {
        kinds: ['qris'] as CustomerSuggestionKind[],
        providerIncludes: [qrisProvider.toLowerCase()],
      };
    }
    if (primaryTab === 'tarik_tunai') {
      return {
        kinds: ['card'] as CustomerSuggestionKind[],
        providerIncludes: [bankName.toLowerCase()],
      };
    }
    return {
      kinds: ['bank'] as CustomerSuggestionKind[],
      providerIncludes: [bankName.toLowerCase()],
    };
  }, [primaryTab, tarikChannel, transferChannel, ewalletProvider, mbankingApp, qrisProvider, bankName]);

  const customerSuggestions = useMemo(
    () =>
      searchCustomerDirectory(
        customerDirectory,
        customerName,
        preferredCustomerKinds,
        8,
        strictCustomerFilter
      ),
    [customerDirectory, customerName, preferredCustomerKinds, strictCustomerFilter]
  );

  const exactCustomerMatches = useMemo(() => {
    const clean = customerName.trim().toLowerCase();
    if (clean.length < 2) return [];
    return customerSuggestions.filter((e) => e.customerName.toLowerCase() === clean);
  }, [customerSuggestions, customerName]);

  const applyCustomerDirectoryEntry = (entry: CustomerDirectoryEntry) => {
    setCustomerName(entry.customerName);
    setAtmMiniDebtorName(entry.customerName);
    lastAutoFilledNameRef.current = entry.customerName.toLowerCase();

    const activeChannel = primaryTab === 'tarik_tunai' ? tarikChannel : transferChannel;

    if (activeChannel === 'ewallet') {
      if (entry.targetValue && entry.kind !== 'card') {
        setTargetAccountOrPhone(entry.targetValue);
        setAtmMiniCustomerPhone(entry.targetValue);
        lastAutoFilledTargetRef.current = entry.targetValue;
      }
      return;
    }

    if (activeChannel === 'kartu_debit') {
      if (entry.cardLast4) {
        setCardNumberLast4(entry.cardLast4);
      }
      if (primaryTab === 'transfer_topup' && entry.targetValue && entry.kind !== 'card') {
        setTargetAccountOrPhone(entry.targetValue);
        lastAutoFilledTargetRef.current = entry.targetValue;
      }
      if (entry.targetValue && entry.kind !== 'card') {
        setAtmMiniCustomerPhone(entry.targetValue);
      }
      return;
    }

    if (activeChannel === 'mbanking') {
      if (entry.targetValue && entry.kind !== 'card') {
        setTargetAccountOrPhone(entry.targetValue);
        lastAutoFilledTargetRef.current = entry.targetValue;
      }
      return;
    }

    if (activeChannel === 'qris' && entry.targetValue && entry.kind !== 'card') {
      setAtmMiniCustomerPhone(entry.targetValue);
    }
  };

  const handleCustomerNameInputChange = (val: string) => {
    setCustomerName(val);
    const clean = val.trim().toLowerCase();
    if (!clean) {
      lastAutoFilledNameRef.current = '';
      lastAutoFilledTargetRef.current = '';
      return;
    }

    // Jika ketik nama persis sama & field nomor tujuan masih kosong, otomatis isi nomor dari provider yang sama
    if (clean !== lastAutoFilledNameRef.current && !targetAccountOrPhone.trim()) {
      const exactMatches = searchCustomerDirectory(
        customerDirectory,
        clean,
        preferredCustomerKinds,
        5,
        strictCustomerFilter
      ).filter((e) => e.customerName.toLowerCase() === clean);

      if (exactMatches.length === 1) {
        const match = exactMatches[0];
        if (match.kind !== 'card' && match.targetValue) {
          applyCustomerDirectoryEntry(match);
        }
      }
    }
  };

  // Handle switching primary tab
  const handlePrimaryTabChange = (tab: 'tarik_tunai' | 'transfer_topup') => {
    setPrimaryTab(tab);
    if (tab === 'tarik_tunai') {
      if (tarikChannel === 'kartu_debit') {
        setAdminEdcFee(3000);
        setCounterFee(5000);
        setCardType('GPN');
      } else if (tarikChannel === 'ewallet') {
        setAdminEdcFee(0);
        setCounterFee(5000);
        setCardType('M-Banking');
      } else if (tarikChannel === 'mbanking') {
        setAdminEdcFee(0);
        setCounterFee(5000);
        setCardType('M-Banking');
      } else {
        setAdminEdcFee(0);
        setCounterFee(5000);
        setCardType('QRIS');
      }
    } else {
      if (transferChannel === 'kartu_debit') {
        setAdminEdcFee(2500);
        setCounterFee(6000);
        setCardType('GPN');
      } else if (transferChannel === 'ewallet') {
        setAdminEdcFee(1500);
        setCounterFee(3500);
        setCardType('GPN');
      } else if (transferChannel === 'mbanking') {
        setAdminEdcFee(0);
        setCounterFee(5000);
        setCardType('M-Banking');
      } else {
        setAdminEdcFee(0);
        setCounterFee(5000);
        setCardType('QRIS');
      }
    }
  };

  const handleTarikChannelChange = (channel: 'kartu_debit' | 'ewallet' | 'mbanking' | 'qris') => {
    setTarikChannel(channel);
    if (channel === 'kartu_debit') {
      setAdminEdcFee(3000);
      setCounterFee(5000);
      setCardType('GPN');
    } else if (channel === 'ewallet') {
      setAdminEdcFee(0);
      setCounterFee(5000);
      setCardType('M-Banking');
    } else if (channel === 'mbanking') {
      setAdminEdcFee(0);
      setCounterFee(5000);
      setCardType('M-Banking');
    } else {
      setAdminEdcFee(0);
      setCounterFee(5000);
      setCardType('QRIS');
    }
  };

  const handleTransferChannelChange = (channel: 'kartu_debit' | 'ewallet' | 'mbanking' | 'qris') => {
    setTransferChannel(channel);
    if (channel === 'kartu_debit') {
      setAdminEdcFee(2500);
      setCounterFee(6000);
      setCardType('GPN');
    } else if (channel === 'ewallet') {
      setAdminEdcFee(1500);
      setCounterFee(3500);
      setCardType('GPN');
    } else if (channel === 'mbanking') {
      setAdminEdcFee(0);
      setCounterFee(5000);
      setCardType('M-Banking');
    } else {
      setAdminEdcFee(0);
      setCounterFee(5000);
      setCardType('QRIS');
    }
  };

  const isTarikTunai = primaryTab === 'tarik_tunai';
  const effectiveCounterFee = Math.max(0, counterFee - counterFeeDiscount);
  const totalAdmin = adminEdcFee + effectiveCounterFee;
  const isPotongTunai = isTarikTunai && adminDeductionType === 'potong_tunai';
  const isTunaiKonter = isTarikTunai && adminDeductionType === 'tunai_konter';

  // Skenario 1 (tambah_transfer): Nasabah kirim 103.000, fisik diserahkan 100.000 (Laci keluar 100.000)
  // Skenario 2 (potong_tunai): Nasabah kirim 100.000, fisik diserahkan 97.000 (Laci keluar 97.000)
  // Skenario 3 (tunai_konter): Nasabah kirim 100.000, fisik diserahkan 100.000 (Laci -100.000), admin dibayar tunai di konter -> Masuk Uang Laci (+totalAdmin)
  const totalDebited = isPotongTunai || isTunaiKonter ? nominal : nominal + totalAdmin;
  const cashHandedOut = isPotongTunai ? Math.max(0, nominal - totalAdmin) : nominal;
  const netDrawerDeltaTarik = (isTunaiKonter ? totalAdmin : 0) - cashHandedOut;

  // Step 1: Open Payment & Confirmation Dialog
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (nominal <= 0) {
      showError('Nominal transaksi harus lebih dari Rp 0!');
      return;
    }

    if (effectiveCounterFee === 0 && !isOwner && counterFeeDiscount > 0) {
      showError('Jasa Konter Rp 0 (Diskon 100%) hanya diizinkan untuk OWNER yang sedang bertugas!');
      return;
    }

    if (primaryTab === 'tarik_tunai') {
      if (tarikChannel === 'ewallet' && !targetAccountOrPhone.trim()) {
        showError('Nomor HP Akun E-Wallet nasabah wajib diisi untuk penarikan tunai!');
        return;
      }
    } else {
      if (transferChannel === 'kartu_debit' && !targetAccountOrPhone.trim()) {
        showError('Nomor Rekening Tujuan & Bank Penerima wajib diisi!');
        return;
      }
      if (transferChannel === 'ewallet' && !targetAccountOrPhone.trim()) {
        showError('Nomor handphone akun e-wallet tujuan wajib diisi!');
        return;
      }
      if (transferChannel === 'mbanking' && !targetAccountOrPhone.trim()) {
        showError('Nomor Rekening Tujuan & Bank Penerima wajib diisi!');
        return;
      }
    }

    setErrorMessage('');

    // Default payment method & cash received in modal
    setAtmMiniPaymentMethod('tunai');
    setCashReceivedInput(isTunaiKonter ? totalAdmin : totalDebited);
    setAtmMiniDebtorName(customerName.trim());
    setAtmMiniKasbonError(null);
    setIsPaymentModalOpen(true);
  };

  // Helper: Gabungkan transaksi Transfer/TopUp/M-Banking/QRIS ke Keranjang Besar
  const handleAddTransferToMasterCart = (closeModal: boolean = false) => {
    if (primaryTab !== 'transfer_topup') return;
    if (nominal <= 0) {
      showError('Nominal transaksi harus lebih dari Rp 0!');
      return;
    }
    if (effectiveCounterFee === 0 && !isOwner && counterFeeDiscount > 0) {
      showError('Jasa Konter Rp 0 (Diskon 100%) hanya diizinkan untuk OWNER yang sedang bertugas!');
      return;
    }
    if (transferChannel === 'kartu_debit' && !targetAccountOrPhone.trim()) {
      showError('Nomor Rekening Tujuan & Bank Penerima wajib diisi!');
      return;
    }
    if (transferChannel === 'ewallet' && !targetAccountOrPhone.trim()) {
      showError('Nomor handphone akun e-wallet tujuan wajib diisi!');
      return;
    }
    if (transferChannel === 'mbanking' && !targetAccountOrPhone.trim()) {
      showError('Nomor Rekening Tujuan & Bank Penerima wajib diisi!');
      return;
    }
    setErrorMessage('');

    let providerName = bankName;
    let actualCardType: AtmMiniTransaction['cardType'] = cardType;
    let maskedIdentifier = `5221 **** **** ${cardNumberLast4.trim() || '8888'}`;
    let destination: string | undefined = undefined;

    if (transferChannel === 'kartu_debit') {
      providerName = bankName;
      actualCardType = cardType;
      maskedIdentifier = `5221 **** **** ${cardNumberLast4.trim() || '8888'}`;
      destination = targetAccountOrPhone;
    } else if (transferChannel === 'ewallet') {
      providerName = ewalletProvider;
      actualCardType = 'E-Wallet';
      maskedIdentifier = `EW-${ewalletProvider.toUpperCase()} · ${targetAccountOrPhone}`;
      destination = `${targetAccountOrPhone} (${ewalletProvider})`;
    } else if (transferChannel === 'mbanking') {
      providerName = mbankingApp;
      actualCardType = 'M-Banking';
      maskedIdentifier = `APP ${mbankingApp.split(' ')[0]} · ${
        cardNumberLast4.trim() ? 'Kode: ' + cardNumberLast4.trim() : 'Cardless'
      }`;
      destination = targetAccountOrPhone
        ? `${targetAccountOrPhone} [${mbankingType.split(' ')[0]}]`
        : mbankingType;
    } else {
      providerName = qrisProvider.split(' ')[0] + ' ' + (qrisProvider.split(' ')[1] || '');
      actualCardType = 'QRIS';
      maskedIdentifier = qrisRrn || `RRN-${Math.floor(100000 + Math.random() * 900000)}`;
      destination = `QRIS · ${qrisType}`;
    }

    const resolvedDisplayName =
      customerName.trim() ||
      (activeMode === 'qris_atm'
        ? 'Pelanggan QRIS'
        : activeMode === 'mbanking_atm'
        ? 'Nasabah M-Banking'
        : isCurrentChannelCard
        ? 'Nasabah EDC'
        : 'Nasabah');

    addAtmMiniToCart({
      type: activeMode,
      bankName: providerName,
      cardType: actualCardType,
      cardNumberMasked: maskedIdentifier,
      customerName: resolvedDisplayName,
      nominal,
      adminEdcFee,
      counterFee: effectiveCounterFee,
      targetAccountOrPhone: destination,
      note: note.trim() || undefined,
    });

    if (closeModal) setIsPaymentModalOpen(false);
    setTargetAccountOrPhone('');
    setNote('');
    setCounterFeeDiscount(0);
    setToastMessage(
      `Layanan ${providerName} Rp ${totalDebited.toLocaleString('id-ID')} masuk ke Keranjang Besar — siap digabung dengan menu lain!`
    );
    setTimeout(() => setToastMessage(''), 5500);
  };

  // Step 2: Confirm and process transaction + open thermal receipt
  const handleConfirmAndExecuteTransaction = () => {
    const isTarikTunai = primaryTab === 'tarik_tunai';
    const cashPaymentTarget = isTunaiKonter ? totalAdmin : totalDebited;
    const isPartialAtmMini =
      (!isTarikTunai || isTunaiKonter) &&
      atmMiniPaymentMethod === 'tunai' &&
      cashReceivedInput > 0 &&
      cashReceivedInput < cashPaymentTarget;

    // Validasi khusus pembayaran Kasbon / Hutang & Bayar Sebagian
    let finalCustomerName = customerName.trim();
    if (atmMiniPaymentMethod === 'hutang' || isPartialAtmMini) {
      const debtorName = atmMiniDebtorName.trim() || customerName.trim();
      if (!debtorName || debtorName.toLowerCase() === 'nasabah edc' || debtorName.toLowerCase() === 'pelanggan umum' || debtorName.toLowerCase() === 'nasabah') {
        setAtmMiniKasbonError(
          isPartialAtmMini
            ? 'Untuk Bayar Sebagian (Sisa Kasbon), Nama Pelanggan wajib diisi agar tersimpan jelas di Buku Hutang!'
            : 'Nama Orang / Pelanggan yang Kasbon wajib diisi agar tersimpan jelas di Buku Hutang!'
        );
        return;
      }
      finalCustomerName = debtorName;
      setCustomerName(debtorName);
    }

    let providerName = bankName;
    let actualCardType: AtmMiniTransaction['cardType'] = cardType;
    let maskedIdentifier = `5221 **** **** ${cardNumberLast4.trim() || '8888'}`;
    let destination: string | undefined = undefined;

    if (primaryTab === 'tarik_tunai') {
      if (tarikChannel === 'kartu_debit') {
        providerName = bankName;
        actualCardType = cardType;
        maskedIdentifier = `5221 **** **** ${cardNumberLast4.trim() || '8888'}`;
        destination = `Kartu Debit ATM (${bankName} - ${cardType})`;
      } else if (tarikChannel === 'ewallet') {
        providerName = ewalletProvider;
        actualCardType = 'E-Wallet';
        maskedIdentifier = `EW-${ewalletProvider.toUpperCase()} · ${targetAccountOrPhone}`;
        destination = `Tarik Tunai E-Wallet ${ewalletProvider} (${targetAccountOrPhone})${cardNumberLast4.trim() ? ' · Ref: ' + cardNumberLast4.trim() : ''}`;
      } else if (tarikChannel === 'mbanking') {
        providerName = mbankingApp;
        actualCardType = 'M-Banking';
        maskedIdentifier = `APP ${mbankingApp.split(' ')[0]} · ${cardNumberLast4.trim() ? 'Kode: ' + cardNumberLast4.trim() : targetAccountOrPhone || 'Cardless'}`;
        destination = `Tarik Tunai M-Banking ${mbankingApp} (${targetAccountOrPhone})${cardNumberLast4.trim() ? ' · Token: ' + cardNumberLast4.trim() : ''}`;
      } else {
        providerName = qrisProvider.split(' ')[0] + ' ' + (qrisProvider.split(' ')[1] || '');
        actualCardType = 'QRIS';
        maskedIdentifier = qrisRrn || `RRN-${Math.floor(100000 + Math.random() * 900000)}`;
        destination = `Tarik Tunai QRIS · ${qrisProvider}`;
      }
    } else {
      if (transferChannel === 'kartu_debit') {
        providerName = bankName;
        actualCardType = cardType;
        maskedIdentifier = `5221 **** **** ${cardNumberLast4.trim() || '8888'}`;
        destination = targetAccountOrPhone;
      } else if (transferChannel === 'ewallet') {
        providerName = ewalletProvider;
        actualCardType = 'E-Wallet';
        maskedIdentifier = `EW-${ewalletProvider.toUpperCase()} · ${targetAccountOrPhone}`;
        destination = `${targetAccountOrPhone} (${ewalletProvider})`;
      } else if (transferChannel === 'mbanking') {
        providerName = mbankingApp;
        actualCardType = 'M-Banking';
        maskedIdentifier = `APP ${mbankingApp.split(' ')[0]} · ${cardNumberLast4.trim() ? 'Kode: ' + cardNumberLast4.trim() : 'Cardless'}`;
        destination = targetAccountOrPhone ? `${targetAccountOrPhone} [${mbankingType.split(' ')[0]}]` : mbankingType;
      } else {
        providerName = qrisProvider.split(' ')[0] + ' ' + (qrisProvider.split(' ')[1] || '');
        actualCardType = 'QRIS';
        maskedIdentifier = qrisRrn || `RRN-${Math.floor(100000 + Math.random() * 900000)}`;
        destination = `QRIS · ${qrisType}`;
      }
    }

    const resolvedDisplayName =
      finalCustomerName ||
      (activeMode === 'qris_atm' || (primaryTab === 'tarik_tunai' && tarikChannel === 'qris')
        ? 'Pelanggan QRIS'
        : activeMode === 'mbanking_atm' || (primaryTab === 'tarik_tunai' && tarikChannel !== 'kartu_debit')
        ? 'Nasabah M-Banking / E-Wallet'
        : isCurrentChannelCard
        ? 'Nasabah EDC'
        : 'Nasabah');

    const tx = recordAtmMiniTransaction(
      activeMode,
      providerName,
      actualCardType,
      maskedIdentifier,
      resolvedDisplayName,
      nominal,
      adminEdcFee,
      effectiveCounterFee,
      destination,
      note,
      isPartialAtmMini ? 'hutang' : atmMiniPaymentMethod,
      atmMiniCustomerPhone || targetAccountOrPhone,
      atmMiniDueDate,
      adminDeductionType,
      counterFeeDiscount > 0 ? counterFeeDiscount : undefined,
      isPartialAtmMini ? cashReceivedInput : (atmMiniPaymentMethod === 'hutang' ? 0 : (isTunaiKonter ? totalAdmin : totalDebited))
    );

    setIsPaymentModalOpen(false);

    const serviceName =
      primaryTab === 'tarik_tunai'
        ? (tarikChannel === 'qris' ? 'Tarik Tunai QRIS' : tarikChannel === 'kartu_debit' ? 'Tarik Tunai Kartu EDC' : 'Tarik Tunai')
        : transferChannel === 'kartu_debit'
        ? 'Transfer EDC'
        : transferChannel === 'ewallet'
        ? 'Top Up E-Wallet'
        : transferChannel === 'mbanking'
        ? 'Mobile Banking'
        : 'Sistem QRIS';

    const toastCashMsg =
      primaryTab === 'tarik_tunai'
        ? isTunaiKonter
          ? `Tarik Tunai ${tx.bankName}: Uang tarikan keluar -Rp ${tx.cashHandedOrReceived.toLocaleString('id-ID')} & Admin tunai masuk uang laci +Rp ${totalAdmin.toLocaleString('id-ID')}.`
          : `Tarik Tunai ${tx.bankName}: Uang fisik laci berkurang -Rp ${tx.cashHandedOrReceived.toLocaleString('id-ID')} (${isPotongTunai ? 'potong admin' : 'nasabah kirim sekalian admin'}).`
        : `Transaksi ${serviceName} berhasil diproses & uang tunai Rp ${tx.cashHandedOrReceived.toLocaleString('id-ID')} dicatat ke laci!`;

    setToastMessage(toastCashMsg);
    setTimeout(() => setToastMessage(''), 4500);

    // Auto open receipt thermal modal
    openReceipt(tx);

    // Reset fields
    setTargetAccountOrPhone('');
    setNote('');
  };

  const openEditAtmModal = (tx: AtmMiniTransaction) => {
    setEditingAtmTx(tx);
    setEditStatus(tx.status === 'gagal' ? 'gagal' : 'sukses');
    setEditNominalInput(tx.nominal > 0 ? Math.trunc(tx.nominal).toLocaleString('id-ID') : '0');
    setEditAdminEdcInput(
      tx.adminEdcFee > 0 ? Math.trunc(tx.adminEdcFee).toLocaleString('id-ID') : '0'
    );
    setEditCounterFeeInput(
      tx.counterFee > 0 ? Math.trunc(tx.counterFee).toLocaleString('id-ID') : '0'
    );
    setEditCustomerName(tx.customerName);
    setEditTargetAccount(tx.targetAccountOrPhone || '');
    setEditNote(tx.note || '');
  };

  const handleSaveAtmEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAtmTx) return;
    const nextNominal = parseExactRupiah(editNominalInput);
    const nextAdminEdc = parseExactRupiah(editAdminEdcInput);
    const nextCounterFee = parseExactRupiah(editCounterFeeInput);

    updateAtmMiniTransaction({
      ...editingAtmTx,
      status: editStatus,
      nominal: nextNominal,
      adminEdcFee: nextAdminEdc,
      counterFee: nextCounterFee,
      customerName: editCustomerName.trim() || editingAtmTx.customerName,
      targetAccountOrPhone: editTargetAccount.trim() || undefined,
      note: editNote.trim() || undefined,
    });

    setToastMessage(
      `Perubahan transaksi ${editingAtmTx.traceNo} tersimpan & terekam otomatis di log aktivitas.`
    );
    setTimeout(() => setToastMessage(''), 4000);
    setEditingAtmTx(null);
  };

  // Calculations for daily metrics (exclude failed transactions)
  const totalTarikHariIni = atmMiniTransactions
    .filter((t) => t.type === 'tarik_tunai_atm' && t.status !== 'gagal')
    .reduce((acc, t) => acc + t.nominal, 0);

  const totalTransferHariIni = atmMiniTransactions
    .filter((t) => t.type === 'transfer_atm' && t.status !== 'gagal')
    .reduce((acc, t) => acc + t.nominal, 0);

  const totalTopUpHariIni = atmMiniTransactions
    .filter((t) => t.type === 'topup_ewallet_atm' && t.status !== 'gagal')
    .reduce((acc, t) => acc + t.nominal, 0);

  const totalMbankingQrisHariIni = atmMiniTransactions
    .filter((t) => (t.type === 'mbanking_atm' || t.type === 'qris_atm') && t.status !== 'gagal')
    .reduce((acc, t) => acc + t.nominal, 0);

  const totalLabaAtmMini = atmMiniTransactions
    .filter((t) => t.status !== 'gagal')
    .reduce((acc, t) => acc + t.counterFee, 0);

  // Per-channel & per-provider strict filtering and grouping
  const classifiedTxs = useMemo(
    () =>
      atmMiniTransactions.map((tx) => ({
        tx,
        meta: resolveAtmTxChannelAndProvider(tx),
      })),
    [atmMiniTransactions]
  );

  const channelCounts = useMemo(() => {
    const counts: Record<'all' | AtmChannelKey, number> = {
      all: classifiedTxs.length,
      kartu_debit: 0,
      ewallet: 0,
      mbanking: 0,
      qris: 0,
    };
    classifiedTxs.forEach(({ meta }) => {
      counts[meta.channel] += 1;
    });
    return counts;
  }, [classifiedTxs]);

  const providerSubTabs = useMemo(() => {
    if (filterType === 'all') return [] as Array<{ id: string; label: string; count: number }>;

    const countMap = new Map<string, number>();
    classifiedTxs.forEach(({ meta }) => {
      if (meta.channel === filterType) {
        countMap.set(meta.providerLabel, (countMap.get(meta.providerLabel) || 0) + 1);
      }
    });

    const baseList =
      filterType === 'ewallet'
        ? EWALLET_LIST
        : filterType === 'kartu_debit'
        ? Array.from(new Set([...Array.from(countMap.keys()), 'BRI', 'BCA', 'Bank Mandiri', 'BNI', 'SeaBank']))
        : filterType === 'mbanking'
        ? Array.from(new Set([...Array.from(countMap.keys()), ...MBANKING_APPS.slice(0, 6)]))
        : Array.from(new Set([...Array.from(countMap.keys()), ...QRIS_PROVIDERS.slice(0, 5)]));

    const orderedProviders = Array.from(new Set([...baseList, ...Array.from(countMap.keys())]));
    return orderedProviders.map((prov) => ({
      id: prov,
      label: prov,
      count: countMap.get(prov) || 0,
    }));
  }, [classifiedTxs, filterType]);

  const filteredTxEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classifiedTxs.filter(({ tx, meta }) => {
      if (filterType !== 'all' && meta.channel !== filterType) return false;
      if (
        filterType !== 'all' &&
        providerFilter !== 'all' &&
        meta.providerLabel.toLowerCase() !== providerFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        tx.customerName.toLowerCase().includes(q) ||
        tx.traceNo.toLowerCase().includes(q) ||
        tx.bankName.toLowerCase().includes(q) ||
        meta.providerLabel.toLowerCase().includes(q) ||
        (tx.targetAccountOrPhone && tx.targetAccountOrPhone.toLowerCase().includes(q))
      );
    });
  }, [classifiedTxs, filterType, providerFilter, search]);

  const filteredTx = useMemo(() => filteredTxEntries.map((e) => e.tx), [filteredTxEntries]);

  const groupedProviderSections = useMemo(() => {
    const groupMap = new Map<
      string,
      {
        key: string;
        channel: AtmChannelKey;
        channelLabel: string;
        providerLabel: string;
        items: AtmMiniTransaction[];
        totalNominal: number;
        totalCounterFee: number;
      }
    >();

    filteredTxEntries.forEach(({ tx, meta }) => {
      const key = `${meta.channel}::${meta.providerLabel}`;
      let group = groupMap.get(key);
      if (!group) {
        group = {
          key,
          channel: meta.channel,
          channelLabel: meta.channelLabel,
          providerLabel: meta.providerLabel,
          items: [],
          totalNominal: 0,
          totalCounterFee: 0,
        };
        groupMap.set(key, group);
      }
      group.items.push(tx);
      if (tx.status !== 'gagal') {
        group.totalNominal += tx.nominal;
        group.totalCounterFee += tx.counterFee;
      }
    });

    return Array.from(groupMap.values()).sort((a, b) => {
      const chDiff = CHANNEL_ORDER.indexOf(a.channel) - CHANNEL_ORDER.indexOf(b.channel);
      if (chDiff !== 0) return chDiff;
      return a.providerLabel.localeCompare(b.providerLabel, 'id');
    });
  }, [filteredTxEntries]);

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-[#f8fafc]">
      {/* Mobile Header Bar & Switcher (No bottom menu obstructing the view) */}
      <div className="md:hidden flex items-center justify-between bg-white border-b border-slate-200 px-3 py-2 shrink-0 gap-2">
        <div className="grid grid-cols-2 flex-1 p-1 bg-slate-100 rounded-xl gap-1">
          <button
            type="button"
            onClick={() => setMobileTab('terminal')}
            className={`py-2 px-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 ${
              mobileTab === 'terminal'
                ? 'bg-white text-teal-950 shadow-sm font-black ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-4 h-4 text-teal-700" />
            <span>{isCurrentChannelCard ? 'EDC Terminal' : 'Form Transaksi'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('history')}
            className={`py-2 px-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 ${
              mobileTab === 'history'
                ? 'bg-white text-teal-950 shadow-sm font-black ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-4 h-4 text-teal-700" />
            <span>Riwayat ({atmMiniTransactions.length})</span>
          </button>
        </div>

        {/* Quick Nav: Back to Kasir or Open Sidebar Drawer */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('kasir')}
            className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition flex items-center gap-1 cursor-pointer"
            title="Kembali ke Kasir Utama"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kasir</span>
          </button>
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className="p-1.5 bg-teal-50 hover:bg-teal-100 text-teal-800 rounded-lg transition flex items-center cursor-pointer"
            title="Buka Menu Lengkap POS"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Left Column: ATM Mini Form */}
      <div
        className={`${
          mobileTab === 'terminal' ? 'flex' : 'hidden'
        } md:flex w-full md:w-[420px] lg:w-[445px] bg-white md:border-r border-slate-200 flex-col h-full shadow-xs shrink-0 overflow-y-auto pb-10 md:pb-4`}
      >
        {/* Terminal Header */}
        <div className="p-3.5 sm:p-4 bg-gradient-to-r from-teal-700 via-emerald-600 to-cyan-700 text-white shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-400 text-amber-950 flex items-center justify-center font-bold shadow-md shrink-0">
                <CreditCard className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-extrabold tracking-tight truncate">
                  {isCurrentChannelCard ? 'ATM Mini & Mesin EDC' : 'ATM Mini & Layanan Digital'}
                </h3>
                <p className="text-[11px] text-teal-100 truncate">
                  {isCurrentChannelCard
                    ? 'Tarik Tunai, Transfer Antar Bank & EDC Konter'
                    : primaryTab === 'tarik_tunai'
                    ? tarikChannel === 'qris'
                      ? 'Layanan Tarik Tunai QRIS'
                      : tarikChannel === 'ewallet'
                      ? `Tarik Tunai E-Wallet (${ewalletProvider})`
                      : `Tarik Tunai M-Banking (${mbankingApp.split(' ')[0]})`
                    : transferChannel === 'qris'
                    ? 'Pembayaran QRIS Merchant'
                    : transferChannel === 'ewallet'
                    ? `Top Up E-Wallet (${ewalletProvider})`
                    : `Transfer Bank (${mbankingApp.split(' ')[0]})`}
                </p>
              </div>
            </div>
          </div>

          {/* Exactly 2 Primary Tabs: Tarik Tunai and Transfer / Top Up */}
          <div className="grid grid-cols-2 gap-2 mt-3 sm:mt-4 pt-3 border-t border-emerald-800/80">
            <button
              type="button"
              onClick={() => handlePrimaryTabChange('tarik_tunai')}
              className={`py-2.5 px-3 rounded-xl transition cursor-pointer flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                primaryTab === 'tarik_tunai'
                  ? 'bg-amber-400 text-slate-950 shadow-md font-black ring-2 ring-white/60'
                  : 'bg-emerald-950/50 hover:bg-emerald-900/80 text-teal-100 hover:text-white border border-emerald-800/60'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <ArrowDownLeft className={`w-4 h-4 shrink-0 ${primaryTab === 'tarik_tunai' ? 'text-slate-950' : 'text-teal-300'}`} />
                <span className="text-xs font-black">Tarik Tunai</span>
              </div>
              <span className={`text-[9px] ${primaryTab === 'tarik_tunai' ? 'text-slate-800 font-bold' : 'text-teal-300/80'}`}>
                Kartu ATM / Fisik
              </span>
            </button>

            <button
              type="button"
              onClick={() => handlePrimaryTabChange('transfer_topup')}
              className={`py-2.5 px-3 rounded-xl transition cursor-pointer flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                primaryTab === 'transfer_topup'
                  ? 'bg-amber-400 text-slate-950 shadow-md font-black ring-2 ring-white/60'
                  : 'bg-emerald-950/50 hover:bg-emerald-900/80 text-teal-100 hover:text-white border border-emerald-800/60'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Send className={`w-4 h-4 shrink-0 ${primaryTab === 'transfer_topup' ? 'text-slate-950' : 'text-teal-300'}`} />
                <span className="text-xs font-black">Transfer / Top Up</span>
              </div>
              <span className={`text-[9px] ${primaryTab === 'transfer_topup' ? 'text-slate-800 font-bold' : 'text-teal-300/80'}`}>
                Antar Bank, E-Wallet & QRIS
              </span>
            </button>
          </div>
        </div>

        {/* Transaction Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 pb-12 sm:pb-8 space-y-4 flex-1">
          {/* Real-Time Synced Balances Status Bar */}
          <div className="flex items-center justify-between p-2.5 bg-gradient-to-r from-emerald-50/90 to-sky-50/90 border border-emerald-200/80 rounded-xl text-xs gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex rounded-full h-2 w-2 bg-emerald-600 shrink-0" />
              <div className="min-w-0">
                <span className="text-[10px] text-slate-500 font-semibold block">Kas Fisik Laci:</span>
                <span className="font-mono font-black text-emerald-900 text-xs truncate block tabular-nums">
                  Rp {drawerCashBalance.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            <div className="h-6 w-px bg-slate-200 shrink-0" />

            <div className="flex items-center gap-1.5 min-w-0 text-right">
              <div className="min-w-0">
                <span className="text-[10px] text-slate-500 font-semibold block">
                  {isCurrentChannelCard ? 'Saldo Rekening EDC:' : 'Saldo Rekening Digital:'}
                </span>
                <span className="font-mono font-black text-sky-900 text-xs truncate block tabular-nums">
                  Rp {digitalBalance.toLocaleString('id-ID')}
                </span>
              </div>
              <Building2 className="w-3.5 h-3.5 text-sky-600 shrink-0 hidden sm:block" />
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-center justify-between gap-2 font-bold">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage('')}
                className="p-1 text-rose-500 hover:text-rose-800 rounded-md cursor-pointer shrink-0"
                aria-label="Tutup pesan error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {toastMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center justify-between gap-2 font-bold animate-fade-in flex-wrap">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{toastMessage}</span>
              </div>
              {cartTotalCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIsMasterCartModalOpen(true)}
                  className="px-2.5 py-1.5 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-lg flex items-center gap-1 text-[11px] cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                >
                  <ShoppingCart className="w-3 h-3 text-amber-300" />
                  <span>Buka Keranjang Besar ({cartTotalCount})</span>
                </button>
              )}
            </div>
          )}

          {/* Sub-Channel Selector Bar (Clean, neat, unified grid layout) */}
          {primaryTab === 'tarik_tunai' ? (
            <div className="p-2.5 bg-slate-50 border border-slate-200/90 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-xs px-0.5">
                <span className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-teal-700" />
                  <span>Sumber Penarikan:</span>
                </span>
                <span className="text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                  {tarikChannel === 'kartu_debit'
                    ? 'Kartu Debit ATM'
                    : tarikChannel === 'ewallet'
                    ? 'E-Wallet'
                    : tarikChannel === 'mbanking'
                    ? 'Mobile Banking'
                    : 'QRIS Tarik Tunai'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTarikChannelChange('kartu_debit')}
                  className={`py-2 px-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    tarikChannel === 'kartu_debit'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Kartu Debit</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTarikChannelChange('ewallet')}
                  className={`py-2 px-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    tarikChannel === 'ewallet'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">E-Wallet</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTarikChannelChange('mbanking')}
                  className={`py-2 px-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    tarikChannel === 'mbanking'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">M-Banking</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTarikChannelChange('qris')}
                  className={`px-2 py-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    tarikChannel === 'qris'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">QRIS</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-2.5 bg-slate-50 border border-slate-200/90 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-xs px-0.5">
                <span className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Layanan Dipilih:</span>
                </span>
                <span className="text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                  {transferChannel === 'kartu_debit'
                    ? 'Kartu Debit'
                    : transferChannel === 'ewallet'
                    ? 'E-Wallet'
                    : transferChannel === 'mbanking'
                    ? 'Mobile Banking'
                    : 'Sistem QRIS'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTransferChannelChange('kartu_debit')}
                  className={`py-2 px-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    transferChannel === 'kartu_debit'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Kartu Debit</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTransferChannelChange('ewallet')}
                  className={`py-2 px-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    transferChannel === 'ewallet'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">E-Wallet</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTransferChannelChange('mbanking')}
                  className={`py-2 px-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    transferChannel === 'mbanking'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">M-Banking</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTransferChannelChange('qris')}
                  className={`px-2 py-2 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    transferChannel === 'qris'
                      ? 'bg-teal-800 text-white shadow-xs font-black ring-1 ring-teal-900'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">QRIS</span>
                </button>
              </div>
            </div>
          )}

          {/* Dynamic Configuration Form per Service & Channel */}

          {/* 1. Tarik Tunai - Kartu Debit */}
          {primaryTab === 'tarik_tunai' && tarikChannel === 'kartu_debit' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Bank Penerbit Kartu ATM
                  </label>
                  <select
                    value={bankName}
                    onChange={(e) => handleSelectBankName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  >
                    {BANK_LIST.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Pemilik / Nasabah ({bankName})
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder={`Ketik nama nasabah ${bankName}...`}
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  4 Digit Terakhir Kartu ATM
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={cardNumberLast4}
                  onChange={(e) => setCardNumberLast4(e.target.value.replace(/\D/g, ''))}
                  placeholder="7192"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-slate-900 focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* 2. Tarik Tunai - E-Wallet */}
          {primaryTab === 'tarik_tunai' && tarikChannel === 'ewallet' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Pilih Dompet Digital (E-Wallet):
                  </label>
                  <span className="text-[11px] font-bold text-teal-800 whitespace-nowrap">
                    Aktif: {ewalletProvider}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {EWALLET_LIST.map((ew) => {
                    const active = ewalletProvider === ew;
                    return (
                      <button
                        key={ew}
                        type="button"
                        onClick={() => handleSelectEwalletProvider(ew)}
                        className={`py-2 px-2 text-xs font-bold rounded-lg border transition cursor-pointer text-center whitespace-nowrap truncate ${
                          active
                            ? 'bg-teal-700 text-white border-teal-800 shadow-xs ring-1 ring-teal-800'
                            : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        {ew}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    No. HP {ewalletProvider} Nasabah <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={targetAccountOrPhone}
                    onChange={(e) => setTargetAccountOrPhone(e.target.value)}
                    placeholder={`No. HP akun ${ewalletProvider}...`}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Nasabah ({ewalletProvider})
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder={`Cari nama di ${ewalletProvider}...`}
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3. Tarik Tunai - Mobile Banking */}
          {primaryTab === 'tarik_tunai' && tarikChannel === 'mbanking' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Aplikasi M-Banking
                  </label>
                  <select
                    value={mbankingApp}
                    onChange={(e) => handleSelectMbankingApp(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  >
                    {MBANKING_APPS.map((app) => (
                      <option key={app} value={app}>
                        {app}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Pemilik / Nasabah
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder={`Cari nama di ${mbankingApp.split(' ')[0]}...`}
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Nomor Rekening / No. HP Nasabah (Opsional)
                </label>
                <input
                  type="text"
                  value={targetAccountOrPhone}
                  onChange={(e) => setTargetAccountOrPhone(e.target.value)}
                  placeholder="0812xxxx atau Nomor Rekening Bank"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Tarik Tunai - QRIS */}
          {primaryTab === 'tarik_tunai' && tarikChannel === 'qris' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 min-w-0">
                  <QrCode className="w-4 h-4 text-teal-600 shrink-0" />
                  <span className="truncate">QRIS Nasional (Tarik Tunai)</span>
                </div>
                <span className="text-[10.5px] font-mono text-teal-800 font-bold whitespace-nowrap shrink-0">
                  NMID: ID10202688190
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Penyedia / Kanal QRIS
                  </label>
                  <select
                    value={qrisProvider}
                    onChange={(e) => setQrisProvider(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800 focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  >
                    {QRIS_PROVIDERS.map((qp) => (
                      <option key={qp} value={qp}>
                        {qp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Pemilik Akun / Nasabah
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder="Ketik nama nasabah..."
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800 focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 4. Transfer / Top Up - Kartu Debit */}
          {primaryTab === 'transfer_topup' && transferChannel === 'kartu_debit' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Bank Pengirim Kartu ATM
                  </label>
                  <select
                    value={bankName}
                    onChange={(e) => handleSelectBankName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  >
                    {BANK_LIST.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Pemilik / Nasabah ({bankName})
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder={`Cari nama di ${bankName}...`}
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Nomor Rekening Tujuan & Bank Penerima
                </label>
                <input
                  type="text"
                  required
                  value={targetAccountOrPhone}
                  onChange={(e) => setTargetAccountOrPhone(e.target.value)}
                  placeholder="Contoh: 012901048821503 (BRI An. Sugeng)"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* 5. Transfer / Top Up - E-Wallet */}
          {primaryTab === 'transfer_topup' && transferChannel === 'ewallet' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Tujuan Pengiriman E-Wallet:
                  </label>
                  <span className="text-[11px] font-bold text-teal-800 whitespace-nowrap">
                    Aktif: {ewalletProvider}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {EWALLET_LIST.map((ew) => {
                    const active = ewalletProvider === ew;
                    return (
                      <button
                        key={ew}
                        type="button"
                        onClick={() => handleSelectEwalletProvider(ew)}
                        className={`py-2 px-2 text-xs font-bold rounded-lg border transition cursor-pointer text-center whitespace-nowrap truncate ${
                          active
                            ? 'bg-teal-700 text-white border-teal-800 shadow-xs ring-1 ring-teal-800'
                            : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        {ew}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    No. HP {ewalletProvider} Tujuan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={targetAccountOrPhone}
                    onChange={(e) => setTargetAccountOrPhone(e.target.value)}
                    placeholder={`No. HP akun ${ewalletProvider}...`}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Penerima ({ewalletProvider})
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder={`Cari nama di ${ewalletProvider}...`}
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 6. Transfer / Top Up - Mobile Banking */}
          {primaryTab === 'transfer_topup' && transferChannel === 'mbanking' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Aplikasi M-Banking
                  </label>
                  <select
                    value={mbankingApp}
                    onChange={(e) => handleSelectMbankingApp(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  >
                    {MBANKING_APPS.map((app) => (
                      <option key={app} value={app}>
                        {app}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Pemilik / Nasabah
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder={`Cari nama di ${mbankingApp.split(' ')[0]}...`}
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Nomor Rekening Tujuan & Bank Penerima
                </label>
                <input
                  type="text"
                  required
                  value={targetAccountOrPhone}
                  onChange={(e) => setTargetAccountOrPhone(e.target.value)}
                  placeholder="Contoh: 012901048821503 (BRI An. Sugeng)"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* 7. Transfer / Top Up - QRIS */}
          {primaryTab === 'transfer_topup' && transferChannel === 'qris' && (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 min-w-0">
                  <QrCode className="w-4 h-4 text-teal-600 shrink-0" />
                  <span className="truncate">QRIS Nasional (Ju-Fat Cell)</span>
                </div>
                <span className="text-[10.5px] font-mono text-teal-800 font-bold whitespace-nowrap shrink-0">
                  NMID: ID10202688190
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Penyedia / Kanal QRIS
                  </label>
                  <select
                    value={qrisProvider}
                    onChange={(e) => setQrisProvider(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800 focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  >
                    {QRIS_PROVIDERS.map((qp) => (
                      <option key={qp} value={qp}>
                        {qp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nama Akun Pembayar / Pelanggan
                  </label>
                  <CustomerNameLookupInput
                    value={customerName}
                    onChange={handleCustomerNameInputChange}
                    onSelectSuggestion={applyCustomerDirectoryEntry}
                    suggestions={customerSuggestions}
                    placeholder="Ketik nama pelanggan..."
                    alignDropdown="right"
                    inputClassName="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800 focus:ring-2 focus:ring-teal-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Ringkas 1 baris jika ada kecocokan persis di provider aktif dan nomor tujuan belum terisi */}
          {customerName.trim().length >= 2 &&
            !targetAccountOrPhone.trim() &&
            exactCustomerMatches.length > 0 && (
              <div className="px-3 py-2 bg-teal-50/70 border border-teal-200 rounded-xl flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1 flex items-center gap-1.5 truncate">
                  <History className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span className="font-semibold text-teal-900 truncate">
                    {exactCustomerMatches[0].customerName} ({exactCustomerMatches[0].provider || exactCustomerMatches[0].channelTag})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => applyCustomerDirectoryEntry(exactCustomerMatches[0])}
                  className="font-mono font-bold text-teal-800 hover:text-teal-950 underline cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                >
                  Pakai {exactCustomerMatches[0].displayTarget}
                </button>
              </div>
            )}

          {/* Nominal Transaksi Dinamis */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <span>
                  {primaryTab === 'tarik_tunai'
                    ? 'Nominal Uang Ditarik Nasabah'
                    : 'Nominal Transaksi (Rp)'}
                </span>
                <span className="text-[10px] font-extrabold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                  Dinamis (Bebas)
                </span>
              </label>
              <span className="text-xs font-mono text-emerald-800 font-extrabold">
                Rp {nominal.toLocaleString('id-ID')}
              </span>
            </div>

            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-slate-500 font-extrabold text-base">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                required
                value={nominalInput}
                onChange={(e) => setNominalInput(sanitizeRupiahInput(e.target.value))}
                placeholder="0 (Ketik nominal berapa saja)"
                className="w-full pl-12 pr-20 py-2.5 text-lg font-black bg-white border-2 border-teal-500/70 focus:border-teal-600 rounded-xl font-mono text-slate-900 focus:ring-2 focus:ring-teal-400/40 focus:outline-none shadow-xs transition"
              />
              {nominal > 0 && (
                <button
                  type="button"
                  onClick={() => setNominal(0)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 text-[11px] font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                  title="Hapus / Reset Angka"
                >
                  Hapus (C)
                </button>
              )}
            </div>

            {/* Quick Presets & Dynamic Additives */}
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
                <span>Pilih Cepat (Nominal Langsung):</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[50000, 100000, 200000, 500000, 1000000, 1500000, 2000000, 5000000].map(
                  (amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setNominal(amt)}
                      className={`min-h-[38px] py-2 px-2 text-xs font-mono font-bold rounded-lg border transition cursor-pointer text-center active:scale-95 tabular-nums ${
                        nominal === amt
                          ? 'bg-teal-700 text-white border-teal-800 shadow-xs'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                      }`}
                    >
                      {amt >= 1000000 ? `${amt / 1000000} Jt` : `${amt / 1000} rb`}
                    </button>
                  )
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium pt-0.5">
                <span>Tambah Cepat (+ Akumulasi):</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[10000, 50000, 100000, 500000, 1000000].map((addAmt) => (
                  <button
                    key={addAmt}
                    type="button"
                    onClick={() => setNominal((prev) => prev + addAmt)}
                    className="min-h-[36px] py-1.5 px-1 text-xs font-mono font-bold rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 transition cursor-pointer text-center active:scale-95 tabular-nums"
                    title={`Tambah +Rp ${addAmt.toLocaleString('id-ID')}`}
                  >
                    +{addAmt >= 1000000 ? `${addAmt / 1000000}Jt` : `${addAmt / 1000}rb`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Fee & Calculation Engine */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/90 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">
                {(primaryTab === 'transfer_topup' && transferChannel === 'qris') || (primaryTab === 'tarik_tunai' && tarikChannel === 'qris')
                  ? 'Biaya MDR / Sistem QRIS:'
                  : (primaryTab === 'tarik_tunai' && (tarikChannel === 'mbanking' || tarikChannel === 'ewallet')) ||
                    (primaryTab === 'transfer_topup' && transferChannel === 'mbanking')
                  ? 'Biaya Admin Transaksi App:'
                  : primaryTab === 'transfer_topup' && transferChannel === 'ewallet'
                  ? 'Biaya Admin Dompet / Aplikasi:'
                  : 'Biaya Admin Mesin EDC:'}
              </span>
              <div className="flex items-center gap-1 font-mono">
                <span className="text-slate-400">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={adminEdcFeeInput}
                  onChange={(e) => setAdminEdcFeeInput(sanitizeRupiahInput(e.target.value))}
                  placeholder="0"
                  className="w-24 text-right px-2 py-0.5 bg-white border border-slate-300 rounded text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-emerald-800 font-bold flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Jasa Konter Ju-Fat (Laba):</span>
                </span>
                <div className="flex items-center gap-1 font-mono">
                  <span className="text-slate-400">Rp</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={counterFeeInput}
                    onChange={(e) => setCounterFeeInput(sanitizeRupiahInput(e.target.value))}
                    placeholder="0"
                    className="w-24 text-right px-2 py-0.5 bg-white border border-emerald-300 rounded text-xs font-bold text-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* DISKON JASA KONTER */}
              <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-1 font-bold text-slate-700">
                    <Tag className="w-3 h-3 text-emerald-600" />
                    <span>Diskon Jasa:</span>
                    {isOwner && (
                      <span className="text-[9px] bg-amber-100 text-amber-800 border border-amber-300 px-1 rounded font-black">
                        👑 Owner
                      </span>
                    )}
                  </div>
                  {counterFeeDiscount > 0 && (
                    <button
                      type="button"
                      onClick={() => setCounterFeeDiscount(0)}
                      className="text-[10px] text-rose-600 underline cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: '0', val: 0 },
                    { label: '1rb', val: 1000 },
                    { label: '2rb', val: 2000 },
                    { label: '3rb', val: 3000 },
                    { label: '5rb', val: 5000 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setCounterFeeDiscount(p.val)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                        counterFeeDiscount === p.val
                          ? 'bg-emerald-600 text-white border-emerald-600 font-black'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      if (isOwner) {
                        setCounterFeeDiscount(counterFee);
                      } else {
                        showError('Gratis Jasa Konter (Rp 0) hanya diizinkan untuk OWNER yang sedang bertugas!');
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-black border transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      counterFeeDiscount === counterFee && counterFee > 0
                        ? 'bg-amber-400 text-slate-950 border-amber-400 font-black'
                        : isOwner
                        ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                        : 'bg-slate-100 text-slate-400 border-slate-200 opacity-60'
                    }`}
                  >
                    <span>Bebas Jasa (Rp 0)</span>
                  </button>
                </div>

                {counterFeeDiscount > 0 && (
                  <div className="flex justify-between items-center text-[10px] pt-0.5 font-bold">
                    <span className="text-slate-500">Jasa Efektif:</span>
                    <span className="font-mono text-emerald-800">
                      {effectiveCounterFee === 0 ? (
                        <span className="text-amber-700 font-black">Rp 0 (GRATIS OWNER)</span>
                      ) : (
                        `Rp ${effectiveCounterFee.toLocaleString('id-ID')}`
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Opsi Skema Biaya Admin Khusus Tarik Tunai */}
            {isTarikTunai && (
              <div className="p-3 bg-gradient-to-r from-amber-50/90 via-orange-50/70 to-amber-50/90 rounded-xl border border-amber-300 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Pilih Skema Biaya Admin Tarik Tunai:</span>
                  </label>
                  <span className="text-[10px] font-mono font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300 whitespace-nowrap shrink-0 tabular-nums">
                    Admin: Rp {totalAdmin.toLocaleString('id-ID')}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  {/* Option 1: Kirim Sekalian Admin */}
                  <button
                    type="button"
                    onClick={() => setAdminDeductionType('tambah_transfer')}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      adminDeductionType === 'tambah_transfer'
                        ? 'bg-teal-50 border-teal-600 ring-2 ring-teal-500 shadow-xs'
                        : 'bg-white border-amber-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${adminDeductionType === 'tambah_transfer' ? 'bg-teal-600' : 'bg-slate-300'}`} />
                        <span>Kirim Sekalian Admin</span>
                      </span>
                      <span className="text-[11px] font-mono font-bold text-teal-900 tabular-nums whitespace-nowrap">
                        Transfer Rp {(nominal + totalAdmin).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-600 pl-4">
                      <span>Diserahkan tunai: <strong className="font-mono text-slate-900 tabular-nums">Rp {nominal.toLocaleString('id-ID')}</strong></span>
                      <span className="text-rose-600 font-black font-mono tabular-nums whitespace-nowrap">Laci: -Rp {nominal.toLocaleString('id-ID')}</span>
                    </div>
                  </button>

                  {/* Option 2: Potong dari Uang Tunai */}
                  <button
                    type="button"
                    onClick={() => setAdminDeductionType('potong_tunai')}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      adminDeductionType === 'potong_tunai'
                        ? 'bg-amber-50 border-amber-600 ring-2 ring-amber-500 shadow-xs'
                        : 'bg-white border-amber-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${adminDeductionType === 'potong_tunai' ? 'bg-amber-600' : 'bg-slate-300'}`} />
                        <span>Potong dari Uang Tunai</span>
                      </span>
                      <span className="text-[11px] font-mono font-bold text-amber-900 tabular-nums whitespace-nowrap">
                        Transfer Rp {nominal.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-600 pl-4">
                      <span>Diserahkan dipotong admin: <strong className="font-mono text-amber-900 tabular-nums">Rp {Math.max(0, nominal - totalAdmin).toLocaleString('id-ID')}</strong></span>
                      <span className="text-rose-600 font-black font-mono tabular-nums whitespace-nowrap">Laci: -Rp {Math.max(0, nominal - totalAdmin).toLocaleString('id-ID')}</span>
                    </div>
                  </button>

                  {/* Option 3: Admin Bayar Tunai di Konter (Masuk Uang Laci) */}
                  <button
                    type="button"
                    onClick={() => setAdminDeductionType('tunai_konter')}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      adminDeductionType === 'tunai_konter'
                        ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-500 shadow-xs'
                        : 'bg-white border-amber-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${adminDeductionType === 'tunai_konter' ? 'bg-emerald-600' : 'bg-slate-300'}`} />
                        <span>Admin Bayar Tunai di Konter</span>
                      </span>
                      <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                        Masuk Uang Laci
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] text-slate-600 pl-4">
                      <span>Transfer pokok: <strong className="font-mono text-slate-900 tabular-nums">Rp {nominal.toLocaleString('id-ID')}</strong> · Serahkan: <strong className="font-mono text-rose-700 tabular-nums">Rp {nominal.toLocaleString('id-ID')}</strong></span>
                      <span className="text-emerald-700 font-black font-mono tabular-nums whitespace-nowrap">
                        Admin Tunai Laci: +Rp {totalAdmin.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* Breakdown regarding physical cash and debited card balance */}
            <div className="pt-2 border-t border-slate-200 space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-bold text-slate-700">
                  {primaryTab === 'tarik_tunai' && tarikChannel === 'qris'
                    ? 'Total Ditransfer via QRIS oleh Nasabah:'
                    : primaryTab === 'transfer_topup' && transferChannel === 'qris'
                    ? 'Total Dibayar via QRIS:'
                    : primaryTab === 'transfer_topup' && transferChannel === 'ewallet'
                    ? 'Total Dibayar Nasabah:'
                    : primaryTab === 'transfer_topup' && transferChannel === 'mbanking'
                    ? 'Total Didebet dari Rekening / Dibayar Nasabah:'
                    : isTunaiKonter
                    ? 'Total Ditransfer / Didebet Nasabah (Pokok):'
                    : isTarikTunai
                    ? 'Total Ditransfer / Didebet Nasabah:'
                    : 'Total Didebet dari Kartu Nasabah:'}
                </span>
                <span className="text-base font-extrabold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                  Rp {totalDebited.toLocaleString('id-ID')}
                </span>
              </div>

              {isTarikTunai ? (
                isTunaiKonter ? (
                  <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-300 text-emerald-950 text-[11px] space-y-1">
                    <div className="flex items-center justify-between font-bold">
                      <span>Uang Tarikan Diserahkan (Keluar Laci):</span>
                      <span className="font-mono font-black text-rose-700 tabular-nums">
                        -Rp {cashHandedOut.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-bold text-emerald-800">
                      <span>Bayar Admin Tunai di Konter (Masuk Laci):</span>
                      <span className="font-mono font-black tabular-nums">
                        +Rp {totalAdmin.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] font-black pt-1 border-t border-emerald-200 text-slate-900">
                      <span>Selisih Bersih Kas Laci:</span>
                      <span className={`font-mono tabular-nums ${netDrawerDeltaTarik >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {netDrawerDeltaTarik >= 0 ? '+' : '-'}Rp {Math.abs(netDrawerDeltaTarik).toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-300 text-amber-950 text-[11px] space-y-1">
                    <div className="flex items-center justify-between font-bold">
                      <span>Uang Fisik Diberikan dari Laci:</span>
                      <span className="font-mono text-sm font-black text-amber-900 tabular-nums">
                        Rp {cashHandedOut.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-rose-700 font-bold pt-0.5 border-t border-amber-200">
                      <span>Pengurangan Saldo Kas Laci:</span>
                      <span className="font-mono font-black tabular-nums">
                        -Rp {cashHandedOut.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                )
              ) : (
                <div className="p-2 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-900 text-[11px] flex items-center justify-between font-medium">
                  <span>Uang Fisik Diterima ke Laci:</span>
                  <span className="font-bold font-mono tabular-nums">
                    Rp {totalDebited.toLocaleString('id-ID')}
                  </span>
                </div>
              )}
            </div>

            <div className="text-[11px] text-emerald-700 font-semibold flex items-center justify-between pt-1">
              <span>Laba Bersih Jasa Konter:</span>
              <span className="font-bold font-mono text-emerald-800">
                {effectiveCounterFee === 0 ? (
                  <span className="text-amber-700 font-black">+Rp 0 (GRATIS OWNER)</span>
                ) : (
                  `+Rp ${effectiveCounterFee.toLocaleString('id-ID')}`
                )}
              </span>
            </div>
          </div>

          {/* Action / Submit Button */}
          <button
            type="submit"
            className="w-full py-3 bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-600 hover:from-teal-500 hover:to-emerald-500 text-white font-extrabold rounded-xl shadow-md shadow-teal-900/20 transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            {(primaryTab === 'transfer_topup' && transferChannel === 'qris') || (primaryTab === 'tarik_tunai' && tarikChannel === 'qris') ? (
              <QrCode className="w-4 h-4 text-amber-300" />
            ) : (primaryTab === 'tarik_tunai' && tarikChannel === 'ewallet') ||
              (primaryTab === 'transfer_topup' && transferChannel === 'ewallet') ? (
              <Smartphone className="w-4 h-4 text-amber-300" />
            ) : (primaryTab === 'tarik_tunai' && tarikChannel === 'mbanking') ||
              (primaryTab === 'transfer_topup' && transferChannel === 'mbanking') ? (
              <ShieldCheck className="w-4 h-4 text-amber-300" />
            ) : (
              <CreditCard className="w-4 h-4 text-amber-300" />
            )}
            <span>
              {primaryTab === 'tarik_tunai'
                ? tarikChannel === 'kartu_debit'
                  ? 'Gesek Kartu & Proses Tarik Tunai'
                  : tarikChannel === 'ewallet'
                  ? `Proses Tarik Tunai E-Wallet (${ewalletProvider})`
                  : tarikChannel === 'mbanking'
                  ? 'Konfirmasi & Proses Transaksi M-Banking'
                  : 'Scan QRIS & Selesaikan Tarik Tunai'
                : transferChannel === 'kartu_debit'
                ? 'Gesek Kartu & Proses Transfer'
                : transferChannel === 'ewallet'
                ? `Proses Top Up E-Wallet (${ewalletProvider})`
                : transferChannel === 'mbanking'
                ? 'Konfirmasi & Proses Transaksi M-Banking'
                : 'Scan QRIS & Selesaikan Pembayaran'}
            </span>
          </button>

          {primaryTab === 'transfer_topup' && (
            <button
              type="button"
              onClick={() => handleAddTransferToMasterCart(false)}
              className="w-full py-2.5 px-4 bg-white hover:bg-teal-50 text-teal-800 border border-teal-300 font-bold text-xs rounded-xl shadow-2xs transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
              title="Gabungkan transaksi transfer / top up ini dengan belanja kasir, PPOB, atau percetakan dalam 1 pembayaran"
            >
              <ShoppingCart className="w-4 h-4 text-teal-600" />
              <span>+ Gabung ke Keranjang Besar (Bayar Sekaligus Menu Lain)</span>
            </button>
          )}
        </form>
      </div>

      {/* Right Column: Mini ATM Analytics & Live Transaction Ledger */}
      <div
        className={`${
          mobileTab === 'history' ? 'flex' : 'hidden'
        } md:flex flex-1 flex-col h-full overflow-hidden min-w-0`}
      >
        {/* KPI Strip for Mini ATM */}
        <div className="p-3 sm:p-4 bg-white border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 shrink-0">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Tarik Tunai Hari Ini
            </span>
            <span className="text-base font-extrabold text-slate-900 font-mono">
              Rp {totalTarikHariIni.toLocaleString('id-ID')}
            </span>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Transfer Hari Ini
            </span>
            <span className="text-base font-extrabold text-slate-900 font-mono">
              Rp {totalTransferHariIni.toLocaleString('id-ID')}
            </span>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              E-Wallet, M-Banking & QRIS
            </span>
            <span className="text-base font-extrabold text-slate-900 font-mono">
              Rp {(totalTopUpHariIni + totalMbankingQrisHariIni).toLocaleString('id-ID')}
            </span>
          </div>

          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
            <span className="text-[10px] font-bold text-emerald-800 uppercase block">
              Laba Bersih Jasa Konter
            </span>
            <span className="text-base font-extrabold text-emerald-900 font-mono">
              +Rp {totalLabaAtmMini.toLocaleString('id-ID')}
            </span>
          </div>
        </div>

        {/* Mode Switcher, Filter & Search Bar */}
        <div className="p-3.5 bg-white border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setHistoryViewMode('table')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
                    historyViewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-2xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daftar Transaksi ({filteredTx.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryViewMode('logs')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                    historyViewMode === 'logs'
                      ? 'bg-white text-slate-900 shadow-2xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  <span>
                    Log Aktivitas ({txActivityLogs.filter((l) => l.domain === 'atm_mini').length})
                  </span>
                </button>
              </div>

              {historyViewMode === 'table' && providerFilter === 'all' && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setHistoryGrouping('grouped')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                      historyGrouping === 'grouped'
                        ? 'bg-white text-teal-800 shadow-2xs font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span>Per Provider</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryGrouping('chronological')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
                      historyGrouping === 'chronological'
                        ? 'bg-white text-slate-900 shadow-2xs font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Terbaru
                  </button>
                </div>
              )}
            </div>

            {historyViewMode === 'table' && (
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama nasabah, nomor, OVO, GoPay, bank..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {historyViewMode === 'table' && (
            <div className="space-y-2">
              {/* Baris 1: Kategori Kanal Utama */}
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
                {(
                  [
                    { id: 'all', label: 'Semua', count: channelCounts.all },
                    { id: 'kartu_debit', label: 'Kartu Debit', count: channelCounts.kartu_debit },
                    { id: 'ewallet', label: 'E-Wallet', count: channelCounts.ewallet },
                    { id: 'mbanking', label: 'M-Banking', count: channelCounts.mbanking },
                    { id: 'qris', label: 'QRIS', count: channelCounts.qris },
                  ] as const
                ).map((tab) => {
                  const active = filterType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleFilterTypeChange(tab.id)}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                        active
                          ? 'bg-teal-700 text-white shadow-xs font-black ring-1 ring-teal-800'
                          : 'bg-slate-100 text-slate-700 hover:bg-teal-50 hover:text-teal-900'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[10.5px] font-mono tabular-nums ${
                          active ? 'text-teal-100' : 'text-slate-400'
                        }`}
                      >
                        ({tab.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Baris 2: Sub-Filter Provider Spesifik (OVO saja, GoPay saja, DANA saja, BRI saja, dll) */}
              {filterType !== 'all' && providerSubTabs.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pt-1.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setProviderFilter('all')}
                    className={`min-h-[34px] px-3 py-1 text-xs font-bold rounded-lg border transition cursor-pointer shrink-0 whitespace-nowrap ${
                      providerFilter === 'all'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Semua {filterType === 'ewallet' ? 'E-Wallet' : filterType === 'kartu_debit' ? 'Bank' : filterType === 'mbanking' ? 'M-Banking' : 'QRIS'}
                  </button>
                  {providerSubTabs.map((sub) => {
                    const active = providerFilter.toLowerCase() === sub.id.toLowerCase();
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setProviderFilter(sub.id)}
                        className={`min-h-[34px] px-3 py-1 text-xs font-bold rounded-lg border transition cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                          active
                            ? 'bg-teal-50 text-teal-900 border-teal-600 ring-1 ring-teal-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span>{sub.label}</span>
                        <span className="text-[10.5px] font-mono tabular-nums text-slate-400">
                          {sub.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Transaction Table or Background Activity Log Feed */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
          {historyViewMode === 'logs' ? (
            <BackgroundActivityFeedPanel
              logs={txActivityLogs}
              domain="atm_mini"
              onSelectTxId={(txId) => {
                const found = atmMiniTransactions.find((t) => t.id === txId);
                if (found) setSelectedTxDetail(found);
              }}
            />
          ) : filteredTx.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 py-10 px-4 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-600">
                {providerFilter !== 'all'
                  ? `Belum ada transaksi ${providerFilter}`
                  : 'Belum ada transaksi tercatat untuk kategori ini'}
              </p>
              {providerFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setProviderFilter('all')}
                  className="px-3 py-1.5 text-xs font-bold text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 rounded-lg transition cursor-pointer"
                >
                  Tampilkan Semua Provider
                </button>
              )}
            </div>
          ) : historyGrouping === 'grouped' && providerFilter === 'all' ? (
            <div className="space-y-4">
              {groupedProviderSections.map((section) => (
                <div
                  key={section.key}
                  className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
                >
                  {/* Provider Section Header */}
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {section.providerLabel}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                        {section.channelLabel}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {section.items.length} transaksi
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] shrink-0">
                      <span className="font-mono font-bold text-slate-800 tabular-nums whitespace-nowrap">
                        Total Rp {section.totalNominal.toLocaleString('id-ID')}
                      </span>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                        +Rp {section.totalCounterFee.toLocaleString('id-ID')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFilterType(section.channel);
                          setProviderFilter(section.providerLabel);
                        }}
                        className="px-2.5 py-1 text-[11px] font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition cursor-pointer whitespace-nowrap"
                      >
                        Fokus {section.providerLabel}
                      </button>
                    </div>
                  </div>

                  {/* Mobile Card List (< sm) - clean 3-row spacing, zero overlapping names */}
                  <div className="sm:hidden divide-y divide-slate-100">
                    {section.items.map((tx) => {
                      const cleanTarget = getAtmTxCleanTarget(tx);
                      return (
                        <div key={tx.id} className="p-3 space-y-1.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 truncate min-w-0 flex-1">
                              {tx.customerName}
                            </span>
                            <span className="text-xs font-mono font-extrabold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                              Rp {tx.totalDebited.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0 truncate">
                            {cleanTarget && (
                              <>
                                <span className="font-mono text-slate-700 truncate tabular-nums">
                                  {cleanTarget}
                                </span>
                                <span aria-hidden="true" className="text-slate-300 shrink-0">·</span>
                              </>
                            )}
                            <span className="whitespace-nowrap">{getAtmTxServiceLabel(tx)}</span>
                            <span aria-hidden="true" className="text-slate-300 shrink-0">·</span>
                            <span
                              className={`font-semibold whitespace-nowrap ${
                                tx.status === 'gagal' ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {tx.status === 'gagal' ? 'Gagal' : 'Sukses'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="text-[10.5px] font-mono text-slate-500 tabular-nums truncate">
                              Pokok Rp {tx.nominal.toLocaleString('id-ID')} ·{' '}
                              <span className="text-emerald-700 font-bold">
                                +Rp {tx.counterFee.toLocaleString('id-ID')}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setSelectedTxDetail(tx)}
                                className="px-2 py-1 text-[11px] font-bold text-teal-800 bg-teal-50 rounded-md border border-teal-200 cursor-pointer"
                              >
                                Detail
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditAtmModal(tx)}
                                className="p-1.5 text-slate-600 bg-slate-100 rounded-md cursor-pointer"
                                title="Ubah Transaksi"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openReceipt(tx)}
                                className="p-1.5 text-slate-700 bg-slate-100 rounded-md cursor-pointer"
                                title="Cetak Struk"
                              >
                                <Printer className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Clean Table (>= sm) - 6 non-overlapping columns */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-600 font-bold">
                          <th className="py-2 px-3">Nasabah &amp; Tujuan</th>
                          <th className="py-2 px-3">Layanan &amp; Trace</th>
                          <th className="py-2 px-3 text-right">Nominal</th>
                          <th className="py-2 px-3 text-right">Jasa</th>
                          <th className="py-2 px-3 text-right">Total &amp; Status</th>
                          <th className="py-2 px-3 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {section.items.map((tx) => {
                          const cleanTarget = getAtmTxCleanTarget(tx);
                          return (
                            <tr key={tx.id} className="hover:bg-slate-50/80 transition">
                              <td className="py-2.5 px-3 max-w-[210px]">
                                <div className="font-bold text-slate-900 truncate">
                                  {tx.customerName}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono truncate tabular-nums mt-0.5">
                                  {cleanTarget || '-'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <div className="font-semibold text-slate-800">
                                  {getAtmTxServiceLabel(tx)}
                                </div>
                                <div className="text-[10.5px] text-slate-400 font-mono tabular-nums mt-0.5">
                                  {tx.traceNo} · {tx.date}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-800 tabular-nums whitespace-nowrap">
                                Rp {tx.nominal.toLocaleString('id-ID')}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                                +Rp {tx.counterFee.toLocaleString('id-ID')}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <div className="font-mono font-extrabold text-slate-900 tabular-nums">
                                  Rp {tx.totalDebited.toLocaleString('id-ID')}
                                </div>
                                <div className="text-[10.5px] mt-0.5 flex items-center justify-end gap-1">
                                  <span
                                    className={`font-bold ${
                                      tx.status === 'gagal' ? 'text-rose-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    {tx.status === 'gagal' ? 'Gagal' : 'Sukses'}
                                  </span>
                                  {tx.type === 'tarik_tunai_atm' && tx.adminDeductionType === 'tunai_konter' && (
                                    <span className="text-emerald-700 font-semibold">
                                      · +Admin Laci
                                    </span>
                                  )}
                                  {tx.type === 'tarik_tunai_atm' && tx.adminDeductionType === 'potong_tunai' && (
                                    <span className="text-amber-700 font-semibold">
                                      · Potong Admin
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTxDetail(tx)}
                                    className="min-h-[32px] px-2.5 py-1 text-xs font-bold text-teal-800 hover:text-teal-950 bg-teal-50 hover:bg-teal-100 rounded-lg border border-teal-200 transition cursor-pointer whitespace-nowrap"
                                    title="Lihat Rincian & Log Aktivitas"
                                  >
                                    Detail
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditAtmModal(tx)}
                                    className="min-h-[32px] px-2 py-1 text-xs font-bold text-slate-700 hover:text-emerald-800 bg-slate-100 hover:bg-emerald-50 rounded-lg flex items-center transition cursor-pointer"
                                    title="Ubah Status atau Nominal Transaksi"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openReceipt(tx)}
                                    className="min-h-[32px] px-2 py-1 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                                    title="Cetak Struk Transaksi"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-slate-600" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              {providerFilter !== 'all' && (
                <div className="px-3.5 py-2.5 bg-teal-50/70 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-extrabold text-teal-950">
                      Khusus {providerFilter}
                    </span>
                    <span aria-hidden="true" className="text-teal-300">·</span>
                    <span className="font-mono tabular-nums text-teal-800">
                      {filteredTx.length} transaksi
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      Total Rp{' '}
                      {filteredTx
                        .filter((t) => t.status !== 'gagal')
                        .reduce((acc, t) => acc + t.nominal, 0)
                        .toLocaleString('id-ID')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setProviderFilter('all')}
                      className="text-[11px] font-bold text-teal-800 hover:text-teal-950 underline cursor-pointer"
                    >
                      Lihat Semua
                    </button>
                  </div>
                </div>
              )}

              {/* Mobile Card List (< sm) */}
              <div className="sm:hidden divide-y divide-slate-100">
                {filteredTxEntries.map(({ tx, meta }) => {
                  const cleanTarget = getAtmTxCleanTarget(tx);
                  return (
                    <div key={tx.id} className="p-3 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate min-w-0 flex-1">
                          {tx.customerName}
                        </span>
                        <span className="text-xs font-mono font-extrabold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                          Rp {tx.totalDebited.toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0 truncate">
                        <span className="font-semibold text-teal-800 whitespace-nowrap">
                          {meta.providerLabel}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 shrink-0">·</span>
                        {cleanTarget && (
                          <>
                            <span className="font-mono text-slate-700 truncate tabular-nums">
                              {cleanTarget}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 shrink-0">·</span>
                          </>
                        )}
                        <span
                          className={`font-semibold whitespace-nowrap ${
                            tx.status === 'gagal' ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {tx.status === 'gagal' ? 'Gagal' : 'Sukses'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="text-[10.5px] font-mono text-slate-500 tabular-nums truncate">
                          Pokok Rp {tx.nominal.toLocaleString('id-ID')} ·{' '}
                          <span className="text-emerald-700 font-bold">
                            +Rp {tx.counterFee.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedTxDetail(tx)}
                            className="px-2 py-1 text-[11px] font-bold text-teal-800 bg-teal-50 rounded-md border border-teal-200 cursor-pointer"
                          >
                            Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditAtmModal(tx)}
                            className="p-1.5 text-slate-600 bg-slate-100 rounded-md cursor-pointer"
                            title="Ubah Transaksi"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openReceipt(tx)}
                            className="p-1.5 text-slate-700 bg-slate-100 rounded-md cursor-pointer"
                            title="Cetak Struk"
                          >
                            <Printer className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= sm) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 font-bold">
                      <th className="py-2.5 px-3">Nasabah &amp; Tujuan</th>
                      <th className="py-2.5 px-3">Provider &amp; Layanan</th>
                      <th className="py-2.5 px-3 text-right">Nominal</th>
                      <th className="py-2.5 px-3 text-right">Jasa</th>
                      <th className="py-2.5 px-3 text-right">Total &amp; Status</th>
                      <th className="py-2.5 px-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTxEntries.map(({ tx, meta }) => {
                      const cleanTarget = getAtmTxCleanTarget(tx);
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-2.5 px-3 max-w-[210px]">
                            <div className="font-bold text-slate-900 truncate">
                              {tx.customerName}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono truncate tabular-nums mt-0.5">
                              {cleanTarget || '-'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-bold text-slate-800">
                              {meta.providerLabel} ·{' '}
                              <span className="font-medium text-slate-600">
                                {getAtmTxServiceLabel(tx)}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-400 font-mono tabular-nums mt-0.5">
                              {tx.traceNo} · {tx.date}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-800 tabular-nums whitespace-nowrap">
                            Rp {tx.nominal.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                            +Rp {tx.counterFee.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="font-mono font-extrabold text-slate-900 tabular-nums">
                              Rp {tx.totalDebited.toLocaleString('id-ID')}
                            </div>
                            <div className="text-[10.5px] mt-0.5 flex items-center justify-end gap-1">
                              <span
                                className={`font-bold ${
                                  tx.status === 'gagal' ? 'text-rose-700' : 'text-emerald-700'
                                }`}
                              >
                                {tx.status === 'gagal' ? 'Gagal' : 'Sukses'}
                              </span>
                              {tx.type === 'tarik_tunai_atm' && tx.adminDeductionType === 'tunai_konter' && (
                                <span className="text-emerald-700 font-semibold">
                                  · +Admin Laci
                                </span>
                              )}
                              {tx.type === 'tarik_tunai_atm' && tx.adminDeductionType === 'potong_tunai' && (
                                <span className="text-amber-700 font-semibold">
                                  · Potong Admin
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedTxDetail(tx)}
                                className="min-h-[32px] px-2.5 py-1 text-xs font-bold text-teal-800 hover:text-teal-950 bg-teal-50 hover:bg-teal-100 rounded-lg border border-teal-200 transition cursor-pointer whitespace-nowrap"
                                title="Lihat Rincian & Log Aktivitas"
                              >
                                Detail
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditAtmModal(tx)}
                                className="min-h-[32px] px-2 py-1 text-xs font-bold text-slate-700 hover:text-emerald-800 bg-slate-100 hover:bg-emerald-50 rounded-lg flex items-center transition cursor-pointer"
                                title="Ubah Status atau Nominal Transaksi"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openReceipt(tx)}
                                className="min-h-[32px] px-2 py-1 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                                title="Cetak Struk Transaksi"
                              >
                                <Printer className="w-3.5 h-3.5 text-slate-600" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 1. DIALOG PEMBAYARAN & KONFIRMASI MESIN EDC ATM MINI (MODAL AKTIF)         */}
      {/* ========================================================================= */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden my-auto animate-scale-up">
            {/* Modal Header */}
            <div className="p-4 bg-gradient-to-r from-teal-700 via-emerald-700 to-cyan-700 text-white flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400 text-amber-950 flex items-center justify-center font-black shadow">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold tracking-tight">
                    {isCurrentChannelCard ? 'Dialog Pembayaran & Otorisasi EDC' : 'Dialog Konfirmasi Transaksi Digital'}
                  </h3>
                  <p className="text-[11px] text-teal-100">
                    {isCurrentChannelCard ? 'Ju-Fat Cell · Terminal Sunmi P2 Pro Multi-Payment' : 'Ju-Fat Cell · Transaksi Digital Non-EDC'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
                title="Tutup Dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Service & Customer Identification Badge */}
              <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-teal-700 text-white tracking-wider">
                    {activeMode === 'tarik_tunai_atm'
                      ? `Layanan Tarik Tunai (${tarikTunaiSource === 'kartu_debit' ? 'Kartu ATM' : tarikTunaiSource === 'ewallet' ? 'E-Wallet' : 'M-Banking'})`
                      : activeMode === 'transfer_atm'
                      ? (isCurrentChannelCard ? 'Layanan Transfer EDC' : 'Layanan Transfer Bank')
                      : activeMode === 'topup_ewallet_atm'
                      ? 'Top Up E-Wallet'
                      : activeMode === 'mbanking_atm'
                      ? 'Mobile Banking'
                      : 'Sistem QRIS Merchant'}
                  </span>
                  {isCurrentChannelCard ? (
                    <span className="text-[11px] font-mono text-teal-900 font-bold">
                      EDC-JUFAT-01
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                      TRANSAKSI DIGITAL
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div>
                    <span className="text-[10px] text-slate-500 font-medium block">Kanal / Bank:</span>
                    <span className="font-extrabold text-slate-900">
                      {activeMode === 'tarik_tunai_atm'
                        ? tarikTunaiSource === 'kartu_debit'
                          ? `${bankName} (${cardType})`
                          : tarikTunaiSource === 'ewallet'
                          ? `E-Wallet: ${ewalletProvider}`
                          : `M-Banking: ${mbankingApp}`
                        : activeMode === 'topup_ewallet_atm'
                        ? ewalletProvider
                        : activeMode === 'mbanking_atm'
                        ? mbankingApp
                        : activeMode === 'qris_atm'
                        ? qrisProvider
                        : `${bankName} (${cardType})`}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 font-medium block">Nama Nasabah:</span>
                    <span className="font-bold text-slate-900">
                      {customerName || 'Nasabah Langsung (Walk-in)'}
                    </span>
                  </div>
                </div>

                {(targetAccountOrPhone || activeMode === 'qris_atm' || (activeMode === 'tarik_tunai_atm' && tarikTunaiSource !== 'kartu_debit')) && (
                  <div className="pt-1 border-t border-teal-200/60 text-xs">
                    <span className="text-[10px] text-slate-500 font-medium block">
                      {activeMode === 'topup_ewallet_atm' || (activeMode === 'tarik_tunai_atm' && tarikTunaiSource === 'ewallet')
                        ? 'No. Handphone E-Wallet Nasabah:'
                        : activeMode === 'qris_atm'
                        ? 'RRN Referensi QRIS:'
                        : 'No. Rekening / VA / Token Tujuan:'}
                    </span>
                    <span className="font-mono font-black text-teal-950 text-sm">
                      {targetAccountOrPhone || (activeMode === 'tarik_tunai_atm' ? cardNumberLast4 : '') || qrisRrn}
                    </span>
                  </div>
                )}
              </div>

              {/* Financial Calculation Breakdown Table */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between items-center text-slate-600">
                  <span>Nominal Pokok Transaksi:</span>
                  <span className="font-mono font-bold text-slate-900">
                    Rp {nominal.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span>
                    {activeMode === 'qris_atm'
                      ? 'Biaya MDR / Sistem QRIS:'
                      : activeMode === 'mbanking_atm'
                      ? 'Biaya Admin Aplikasi:'
                      : activeMode === 'topup_ewallet_atm'
                      ? 'Biaya Admin Layanan:'
                      : isCurrentChannelCard
                      ? 'Biaya Admin EDC / Bank:'
                      : 'Biaya Admin Transaksi / App:'}
                  </span>
                  <span className="font-mono font-semibold text-slate-700">
                    Rp {adminEdcFee.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between items-center text-emerald-800 font-medium">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Jasa Konter Ju-Fat (Laba):</span>
                  </span>
                  <span className="font-mono font-bold text-emerald-700">
                    {effectiveCounterFee === 0 ? (
                      <span className="text-amber-700 font-black">+Rp 0 (GRATIS OWNER)</span>
                    ) : (
                      `+Rp ${effectiveCounterFee.toLocaleString('id-ID')}`
                    )}
                  </span>
                </div>

                <div className="border-t-2 border-slate-200 pt-2 space-y-1.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-black text-slate-900 uppercase">
                      {activeMode === 'qris_atm'
                        ? 'Total Bayar via QRIS:'
                        : activeMode === 'topup_ewallet_atm'
                        ? 'Total Diproses E-Wallet:'
                        : isTunaiKonter
                        ? 'Debet / Transfer Pokok Nasabah:'
                        : isTarikTunai
                        ? 'Total Ditransfer / Didebet Nasabah:'
                        : 'Total Didebet dari Kartu Nasabah:'}
                    </span>
                    <span className="text-xl font-black font-mono text-emerald-800 tabular-nums">
                      Rp {totalDebited.toLocaleString('id-ID')}
                    </span>
                  </div>
                  {isTunaiKonter && (
                    <div className="flex items-center justify-between bg-emerald-100/80 border border-emerald-300 rounded-lg px-2.5 py-1.5 text-xs font-black text-emerald-950">
                      <span>Admin Bayar Tunai di Konter (Masuk Laci):</span>
                      <span className="font-mono tabular-nums">+Rp {totalAdmin.toLocaleString('id-ID')}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Pilihan Metode Pembayaran: Tunai, QRIS, Kasbon (Hutang) */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 block">
                  {isTunaiKonter
                    ? 'Metode Terima Biaya Admin di Konter:'
                    : isCurrentChannelCard
                    ? 'Metode Pembayaran Transaksi EDC:'
                    : 'Metode Pembayaran Transaksi:'}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'tunai', label: 'Tunai', icon: Banknote },
                    { id: 'qris', label: 'QRIS', icon: QrCode },
                    { id: 'hutang', label: 'Kasbon', icon: Receipt },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = atmMiniPaymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAtmMiniPaymentMethod(m.id as any)}
                        className={`py-2 px-1 text-xs font-bold rounded-xl flex flex-col items-center gap-1 transition cursor-pointer border ${
                          active
                            ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white border-teal-600 shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="text-[11px]">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Conditional Payment Guidance based on atmMiniPaymentMethod */}
              {atmMiniPaymentMethod === 'qris' && (
                <div className="p-3 bg-sky-50 border-2 border-sky-300 rounded-xl space-y-1.5 text-sky-950">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-sky-600" />
                      <span>QRIS Merchant Ju-Fat Cell</span>
                    </span>
                    <span className="text-[10px] bg-sky-200 text-sky-800 px-1.5 py-0.5 rounded font-mono">
                      ID10202688190
                    </span>
                  </div>
                  <p className="text-xs text-sky-900">
                    {isTunaiKonter
                      ? <>Minta nasabah scan QRIS untuk biaya admin sebesar <span className="font-bold font-mono">Rp {totalAdmin.toLocaleString('id-ID')}</span>.</>
                      : <>Minta nasabah scan QRIS toko sebesar <span className="font-bold font-mono">Rp {totalDebited.toLocaleString('id-ID')}</span>.</>}
                  </p>
                  <p className="text-[10px] text-sky-700">
                    {isTunaiKonter
                      ? '💡 Catatan: Bila admin dibayar uang fisik agar masuk Uang Laci, pilih metode Tunai.'
                      : '💡 Saldo masuk ke rekening QRIS toko, kas laci tetap seimbang.'}
                  </p>
                </div>
              )}

              {atmMiniPaymentMethod === 'hutang' && (
                <div className="p-3 bg-amber-50 border-2 border-amber-400 rounded-xl space-y-2.5 text-amber-950">
                  <div className="flex items-center justify-between font-bold text-xs text-amber-900 pb-1.5 border-b border-amber-200">
                    <div className="flex items-center gap-1.5">
                      <Receipt className="w-4 h-4 text-amber-600" />
                      <span>Data Kasbon Nasabah (Masuk Buku Hutang)</span>
                    </div>
                    <span className="text-[10px] text-rose-600 font-bold bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                      Nama Wajib Diisi *
                    </span>
                  </div>

                  {/* Input Nama Pelanggan yang Berhutang / Kasbon */}
                  <div>
                    <label className="text-[11px] font-extrabold text-amber-950 flex items-center justify-between mb-1">
                      <span>Nama Orang / Pelanggan yang Kasbon *</span>
                      <span className="text-[10px] text-amber-800 font-semibold">Tersimpan di Daftar Hutang</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={atmMiniDebtorName}
                      onChange={(e) => {
                        setAtmMiniDebtorName(e.target.value);
                        if (atmMiniKasbonError) setAtmMiniKasbonError(null);
                      }}
                      placeholder="Ketik nama orang yang berhutang (cth: Pak Sugeng, Mas Budi, Bu Erni)..."
                      className={`w-full px-3 py-2 text-xs bg-white border-2 rounded-xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-xs ${
                        atmMiniKasbonError ? 'border-rose-500 bg-rose-50/50' : 'border-amber-400'
                      }`}
                    />
                    {atmMiniKasbonError && (
                      <p className="text-[10px] font-bold text-rose-600 mt-1">
                        ⚠️ {atmMiniKasbonError}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[10px] font-bold text-amber-900 block mb-0.5">
                        Jatuh Tempo Kasbon:
                      </label>
                      <input
                        type="date"
                        value={atmMiniDueDate}
                        onChange={(e) => setAtmMiniDueDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg font-mono focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-amber-900 block mb-0.5">
                        No. WA / HP (Opsional):
                      </label>
                      <input
                        type="text"
                        value={atmMiniCustomerPhone}
                        onChange={(e) => setAtmMiniCustomerPhone(e.target.value)}
                        placeholder="Boleh dikosongkan..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg font-mono focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  <div className="p-2 bg-amber-100/90 rounded-lg text-[11px] text-amber-950 font-medium border border-amber-300 flex items-center gap-1.5">
                    <CheckCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      Dicatat sebesar <strong className="font-mono font-bold">Rp {(isTunaiKonter ? totalAdmin : totalDebited).toLocaleString('id-ID')}</strong> {isTunaiKonter ? '(Kasbon Admin Konter)' : ''} di Buku Hutang atas nama:{' '}
                      <strong className="underline font-bold text-amber-950">
                        {atmMiniDebtorName.trim() || customerName.trim() || '(Ketik nama di atas)'}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              {atmMiniPaymentMethod === 'tunai' && (
                isTarikTunai ? (
                  isTunaiKonter ? (
                    <div className="p-3 bg-emerald-50 border-2 border-emerald-300 rounded-xl space-y-2.5 text-emerald-950">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-xs">
                          <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>Petunjuk Kasir: Serahkan Tarikan & Terima Admin Tunai</span>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-200/80 text-emerald-950 border border-emerald-300 whitespace-nowrap shrink-0">
                          Admin Masuk Laci
                        </span>
                      </div>

                      <div className="p-2 bg-white/90 rounded-lg text-[11px] leading-snug space-y-1 border border-emerald-200">
                        <div className="flex items-center justify-between text-slate-800">
                          <span>1. Nasabah transfer / debet pokok:</span>
                          <strong className="font-mono tabular-nums">Rp {nominal.toLocaleString('id-ID')}</strong>
                        </div>
                        <div className="flex items-center justify-between text-rose-700 font-bold">
                          <span>2. Serahkan uang tarikan dari laci:</span>
                          <strong className="font-mono tabular-nums">-Rp {cashHandedOut.toLocaleString('id-ID')}</strong>
                        </div>
                        <div className="flex items-center justify-between text-emerald-800 font-black">
                          <span>3. Terima admin tunai (Masuk Uang Laci):</span>
                          <strong className="font-mono tabular-nums">+Rp {totalAdmin.toLocaleString('id-ID')}</strong>
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-emerald-100 font-black text-slate-900">
                          <span>Dampak Bersih Saldo Kas Laci:</span>
                          <span className={`font-mono tabular-nums ${netDrawerDeltaTarik >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {netDrawerDeltaTarik >= 0 ? '+' : '-'}Rp {Math.abs(netDrawerDeltaTarik).toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>

                      {/* Cash Admin Change Calculator */}
                      <div className="space-y-1.5 pt-1 border-t border-emerald-200">
                        <label className="text-[11px] font-bold text-emerald-900 flex items-center justify-between">
                          <span>Uang Tunai Admin Diberikan Nasabah:</span>
                          <span className="font-mono text-emerald-950">Tagihan: Rp {totalAdmin.toLocaleString('id-ID')}</span>
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                            Rp
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={cashReceivedInputText}
                            onChange={(e) => setCashReceivedInputText(sanitizeRupiahInput(e.target.value))}
                            className="w-full pl-9 pr-3 py-1.5 text-sm font-mono font-black bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            placeholder={totalAdmin.toLocaleString('id-ID')}
                          />
                        </div>

                        <div className="flex items-center gap-1 overflow-x-auto pt-0.5">
                          <button
                            type="button"
                            onClick={() => setCashReceivedInput(totalAdmin)}
                            className="px-2 py-0.5 text-[10px] font-bold bg-emerald-200/80 hover:bg-emerald-300 text-emerald-950 rounded transition cursor-pointer whitespace-nowrap"
                          >
                            Uang Pas
                          </button>
                          {[5000, 10000, 20000, 50000, 100000].map((quickCash) => (
                            <button
                              key={quickCash}
                              type="button"
                              onClick={() => setCashReceivedInput(quickCash)}
                              className="px-2 py-0.5 text-[10px] font-mono font-bold bg-white border border-emerald-300 text-emerald-800 rounded hover:bg-emerald-100 transition cursor-pointer shrink-0"
                            >
                              Rp {quickCash.toLocaleString('id-ID')}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center justify-between pt-0.5 text-xs">
                          <span className="font-bold text-slate-700">
                            {cashReceivedInput >= totalAdmin
                              ? 'Kembalian Uang Admin:'
                              : cashReceivedInput > 0
                              ? 'Sisa Kasbon Admin (Buku Hutang):'
                              : 'Kurang Bayar Admin:'}
                          </span>
                          <span
                            className={`font-mono font-black text-sm tabular-nums ${
                              cashReceivedInput >= totalAdmin
                                ? 'text-emerald-700'
                                : cashReceivedInput > 0
                                ? 'text-amber-700'
                                : 'text-rose-600'
                            }`}
                          >
                            {cashReceivedInput >= totalAdmin
                              ? `Rp ${(cashReceivedInput - totalAdmin).toLocaleString('id-ID')}`
                              : `Rp ${(totalAdmin - cashReceivedInput).toLocaleString('id-ID')}`}
                          </span>
                        </div>

                        {cashReceivedInput > 0 && cashReceivedInput < totalAdmin && (
                          <div className="mt-1 p-2 bg-amber-50 border border-amber-300 rounded-xl space-y-1.5">
                            <p className="text-[10px] text-amber-900 leading-tight">
                              💡 <strong>Bayar Sebagian Admin:</strong> Tunai Rp {cashReceivedInput.toLocaleString('id-ID')} masuk laci & sisa <strong className="font-mono">Rp {(totalAdmin - cashReceivedInput).toLocaleString('id-ID')}</strong> dicatat ke Buku Kasbon:
                            </p>
                            <input
                              type="text"
                              value={atmMiniDebtorName}
                              onChange={(e) => {
                                setAtmMiniDebtorName(e.target.value);
                                if (atmMiniKasbonError) setAtmMiniKasbonError(null);
                              }}
                              placeholder="Ketik nama pelanggan yang kasbon admin..."
                              className="w-full px-2.5 py-1 text-xs bg-white border border-amber-400 rounded-lg font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                            {atmMiniKasbonError && (
                              <p className="text-[10px] font-bold text-rose-600">⚠️ {atmMiniKasbonError}</p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-amber-50 border-2 border-amber-300 rounded-xl space-y-2 text-amber-950">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-bold text-xs">
                          <Banknote className="w-4 h-4 text-amber-600" />
                          <span>Petunjuk Kasir: Serahkan Uang Tunai ke Nasabah</span>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-200/90 text-amber-950 border border-amber-300">
                          {isPotongTunai ? '✂️ Potong dari Tunai' : '📲 Kirim Sekalian Admin'}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between pt-1 border-t border-amber-200">
                        <span className="text-xs font-bold text-slate-800">Uang Fisik Diserahkan dari Laci:</span>
                        <span className="text-xl font-black font-mono text-amber-950">
                          Rp {cashHandedOut.toLocaleString('id-ID')}
                        </span>
                      </div>

                      <div className="p-2 bg-white/80 rounded-lg text-[11px] leading-tight space-y-1 border border-amber-200">
                        {isPotongTunai ? (
                          <>
                            <p className="text-slate-800">
                              • Nasabah transfer pas: <strong className="font-mono">Rp {nominal.toLocaleString('id-ID')}</strong> (tidak sekalian admin).
                            </p>
                            <p className="text-slate-800">
                              • Admin <strong className="font-mono">Rp {totalAdmin.toLocaleString('id-ID')}</strong> dipotong langsung dari uang tunai.
                            </p>
                            <p className="text-rose-700 font-bold">
                              ⚡ Kas Laci Berkurang: <span className="font-mono font-black">-Rp {cashHandedOut.toLocaleString('id-ID')}</span>.
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="text-slate-800">
                              • Nasabah transfer sekalian admin: <strong className="font-mono">Rp {totalDebited.toLocaleString('id-ID')}</strong>.
                            </p>
                            <p className="text-slate-800">
                              • Kasir menyerahkan nominal penuh: <strong className="font-mono">Rp {nominal.toLocaleString('id-ID')}</strong>.
                            </p>
                            <p className="text-rose-700 font-bold">
                              ⚡ Kas Laci Berkurang: <span className="font-mono font-black">-Rp {nominal.toLocaleString('id-ID')}</span>.
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  )
                ) : (
                  <div className="p-3 bg-emerald-50 border-2 border-emerald-300 rounded-xl space-y-2 text-emerald-950">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-bold text-xs">
                        <Banknote className="w-4 h-4 text-emerald-700" />
                        <span>Uang Fisik Diterima ke Laci Kasir (Dicatat Penuh)</span>
                      </div>
                      <span className="text-[11px] font-mono font-black text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300">
                        Wajib: Rp {totalDebited.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="text-[10px] text-emerald-800 leading-tight">
                      ⚡ Kas laci akan otomatis bertambah <strong>Rp {totalDebited.toLocaleString('id-ID')}</strong> (Nominal Pokok + Admin Bank + Laba Jasa).
                    </p>

                    {/* Cash Received Calculator for Cashier */}
                    <div className="space-y-1.5 pt-1 border-t border-emerald-200">
                      <label className="text-[11px] font-bold text-emerald-900 block">
                        Jumlah Uang Tunai Diberikan Nasabah:
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={cashReceivedInputText}
                          onChange={(e) => setCashReceivedInputText(sanitizeRupiahInput(e.target.value))}
                          className="w-full pl-9 pr-3 py-1.5 text-sm font-mono font-black bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          placeholder={totalDebited.toLocaleString('id-ID')}
                        />
                      </div>

                      {/* Quick money chips */}
                      <div className="flex items-center gap-1 overflow-x-auto pt-1">
                        <button
                          type="button"
                          onClick={() => setCashReceivedInput(totalDebited)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-emerald-200/80 hover:bg-emerald-300 text-emerald-950 rounded transition cursor-pointer"
                        >
                          Uang Pas
                        </button>
                        {[50000, 100000, 200000, 500000, 1000000].map((quickCash) => (
                          <button
                            key={quickCash}
                            type="button"
                            onClick={() => setCashReceivedInput(quickCash)}
                            className="px-2 py-0.5 text-[10px] font-mono font-bold bg-white border border-emerald-300 text-emerald-800 rounded hover:bg-emerald-100 transition cursor-pointer shrink-0"
                          >
                            Rp {quickCash.toLocaleString('id-ID')}
                          </button>
                        ))}
                      </div>

                      {/* Change Amount & Sisa Kasbon */}
                      <div className="flex items-center justify-between pt-1 text-xs">
                        <span className="font-bold text-slate-700">
                          {cashReceivedInput >= totalDebited
                            ? 'Uang Kembalian Kasir:'
                            : cashReceivedInput > 0
                            ? 'Sisa Kasbon (Masuk Buku Hutang):'
                            : 'Kurang Bayar:'}
                        </span>
                        <span
                          className={`font-mono font-black text-sm ${
                            cashReceivedInput >= totalDebited
                              ? 'text-emerald-700'
                              : cashReceivedInput > 0
                              ? 'text-amber-700'
                              : 'text-rose-600'
                          }`}
                        >
                          {cashReceivedInput >= totalDebited
                            ? `Rp ${(cashReceivedInput - totalDebited).toLocaleString('id-ID')}`
                            : `Rp ${(totalDebited - cashReceivedInput).toLocaleString('id-ID')}`}
                        </span>
                      </div>

                      {/* Info & Input Pelanggan Kasbon jika Bayar Sebagian */}
                      {cashReceivedInput > 0 && cashReceivedInput < totalDebited && (
                        <div className="mt-2 p-2.5 bg-amber-50 border border-amber-300 rounded-xl space-y-2">
                          <p className="text-[10px] text-amber-900 leading-tight">
                            💡 <strong>Mode Bayar Sebagian:</strong> Uang Rp {cashReceivedInput.toLocaleString('id-ID')} dicatat masuk laci kasir, dan sisa <strong className="font-mono">Rp {(totalDebited - cashReceivedInput).toLocaleString('id-ID')}</strong> otomatis dicatat ke Buku Kasbon atas nama nasabah di bawah ini:
                          </p>
                          <div>
                            <label className="text-[10px] font-extrabold text-amber-950 flex items-center justify-between mb-0.5">
                              <span>Nama Pelanggan yang Kasbon Sisa: *</span>
                              <span className="text-[9px] text-rose-600 font-bold bg-rose-50 px-1 rounded border border-rose-200">
                                Wajib Diisi
                              </span>
                            </label>
                            <input
                              type="text"
                              value={atmMiniDebtorName}
                              onChange={(e) => {
                                setAtmMiniDebtorName(e.target.value);
                                if (atmMiniKasbonError) setAtmMiniKasbonError(null);
                              }}
                              placeholder="Ketik nama pelanggan yang berhutang..."
                              className="w-full px-2.5 py-1 text-xs bg-white border border-amber-400 rounded-lg font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                            {atmMiniKasbonError && (
                              <p className="text-[10px] font-bold text-rose-600 mt-1">⚠️ {atmMiniKasbonError}</p>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[10px]">
                            <div>
                              <span className="font-bold text-amber-900 block mb-0.5">Jatuh Tempo:</span>
                              <input
                                type="date"
                                value={atmMiniDueDate}
                                onChange={(e) => setAtmMiniDueDate(e.target.value)}
                                className="w-full px-2 py-1 bg-white border border-amber-300 rounded text-xs font-mono"
                              />
                            </div>
                            <div>
                              <span className="font-bold text-amber-900 block mb-0.5">No. HP / WA:</span>
                              <input
                                type="text"
                                value={atmMiniCustomerPhone}
                                onChange={(e) => setAtmMiniCustomerPhone(e.target.value)}
                                placeholder="Opsional..."
                                className="w-full px-2 py-1 bg-white border border-amber-300 rounded text-xs font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}

              {/* Status Otorisasi EDC - Hanya untuk Kartu Debit */}
              {((primaryTab === 'tarik_tunai' && tarikChannel === 'kartu_debit') ||
                (primaryTab === 'transfer_topup' && transferChannel === 'kartu_debit')) && (
                <div className="p-2.5 bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-between text-[11px] text-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    <span className="font-semibold text-slate-800">
                      Siap Diproses via Mesin EDC
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    Kartu {cardType}
                  </span>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="py-2.5 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Kembali
              </button>
              {primaryTab === 'transfer_topup' && (
                <button
                  type="button"
                  onClick={() => handleAddTransferToMasterCart(true)}
                  className="py-2.5 px-3 bg-teal-50 hover:bg-teal-100 border border-teal-300 text-teal-800 font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingCart className="w-3.5 h-3.5 text-teal-600" />
                  <span>+ Gabung Keranjang</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleConfirmAndExecuteTransaction}
                className="flex-1 py-2.5 px-4 bg-gradient-to-r from-teal-600 via-emerald-600 to-cyan-600 hover:from-teal-500 hover:to-emerald-500 text-white font-black text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <CheckCircle className="w-4 h-4 text-amber-300" />
                <span>Konfirmasi & Selesaikan Transaksi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. DIALOG DETAIL RIWAYAT TRANSAKSI EDC (MODAL LIHAT DATA & LOG AKTIVITAS) */}
      {/* ========================================================================= */}
      {selectedTxDetail && (() => {
        const liveTx =
          atmMiniTransactions.find((t) => t.id === selectedTxDetail.id) || selectedTxDetail;
        const isDetailCard =
          liveTx.cardType !== 'M-Banking' &&
          liveTx.cardType !== 'E-Wallet' &&
          liveTx.cardType !== 'QRIS' &&
          liveTx.type !== 'qris_atm' &&
          liveTx.type !== 'mbanking_atm' &&
          liveTx.type !== 'topup_ewallet_atm' &&
          !liveTx.cardNumberMasked?.startsWith('EW-') &&
          !liveTx.cardNumberMasked?.startsWith('APP ') &&
          !liveTx.cardNumberMasked?.startsWith('RRN-');

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden my-auto animate-scale-up flex flex-col max-h-[90vh]">
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold">
                    {isDetailCard
                      ? `Rincian Transaksi EDC #${liveTx.traceNo}`
                      : `Rincian Transaksi Digital #${liveTx.traceNo}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTxDetail(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 text-xs overflow-y-auto flex-1">
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">Status Transaksi:</span>
                  <span
                    className={`font-bold uppercase ${
                      liveTx.status === 'gagal' ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {liveTx.status}
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">Waktu Transaksi:</span>
                  <span className="font-semibold text-slate-800 font-mono tabular-nums">
                    {liveTx.date}
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">Layanan:</span>
                  <span className="font-bold text-teal-800 uppercase">
                    {liveTx.type === 'tarik_tunai_atm'
                      ? isDetailCard
                        ? 'Tarik Tunai EDC'
                        : 'Tarik Tunai'
                      : liveTx.type === 'transfer_atm'
                      ? isDetailCard
                        ? 'Transfer EDC'
                        : 'Transfer Bank'
                      : liveTx.type === 'topup_ewallet_atm'
                      ? 'Top Up E-Wallet'
                      : liveTx.type === 'mbanking_atm'
                      ? 'Mobile Banking'
                      : liveTx.type === 'ewallet_mbanking_atm'
                      ? 'E-Wallet & M-Banking'
                      : 'Sistem QRIS'}
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">Bank / Provider:</span>
                  <span className="font-bold text-slate-800">{liveTx.bankName}</span>
                </div>
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">
                    {isDetailCard ? 'No Kartu:' : 'No Akun / Ref:'}
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    {liveTx.cardNumberMasked}
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">Nama Nasabah:</span>
                  <span className="font-bold text-slate-900">{liveTx.customerName}</span>
                </div>
                {liveTx.targetAccountOrPhone && (
                  <div className="flex justify-between pb-2 border-b border-slate-100">
                    <span className="text-slate-500">No Tujuan:</span>
                    <span className="font-mono font-bold text-teal-900">
                      {liveTx.targetAccountOrPhone}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">Nominal Pokok:</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    Rp {liveTx.nominal.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">
                    {isDetailCard ? 'Biaya Admin EDC:' : 'Biaya Admin Transaksi / App:'}
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    Rp {liveTx.adminEdcFee.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-slate-100">
                  <span className="text-emerald-700 font-bold">Laba Jasa Konter:</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-800">
                    +Rp {liveTx.counterFee.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between pt-1 font-bold text-sm text-slate-900">
                  <span>
                    {liveTx.type === 'tarik_tunai_atm' &&
                    liveTx.adminDeductionType === 'tunai_konter'
                      ? 'Debet / Transfer Pokok:'
                      : 'Total Ditransfer / Didebet:'}
                  </span>
                  <span className="font-mono tabular-nums font-black text-emerald-800">
                    Rp {liveTx.totalDebited.toLocaleString('id-ID')}
                  </span>
                </div>
                {liveTx.type === 'tarik_tunai_atm' &&
                  (liveTx.adminDeductionType === 'tunai_konter' ? (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-1 mt-1">
                      <div className="flex items-center justify-between font-bold text-amber-950">
                        <span>Uang Tarikan Diserahkan (Laci Keluar):</span>
                        <span className="font-mono tabular-nums text-rose-700 font-black">
                          -Rp {liveTx.cashHandedOrReceived.toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-bold text-emerald-800">
                        <span>Admin Bayar Tunai (Masuk Uang Laci):</span>
                        <span className="font-mono tabular-nums font-black">
                          +Rp{' '}
                          {(liveTx.isPartialPayment
                            ? liveTx.paidAmount || 0
                            : liveTx.paymentMethod === 'hutang'
                            ? 0
                            : liveTx.adminEdcFee + liveTx.counterFee
                          ).toLocaleString('id-ID')}
                        </span>
                      </div>
                      {liveTx.remainingDebt && liveTx.remainingDebt > 0 ? (
                        <div className="flex items-center justify-between text-[11px] font-bold text-rose-700 pt-1 border-t border-emerald-200">
                          <span>Sisa Kasbon Admin:</span>
                          <span className="font-mono tabular-nums">
                            Rp {liveTx.remainingDebt.toLocaleString('id-ID')}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between p-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-bold text-amber-950 mt-1">
                      <span>Uang Fisik Diserahkan (Laci):</span>
                      <span className="font-mono tabular-nums text-rose-700 font-black">
                        -Rp {liveTx.cashHandedOrReceived.toLocaleString('id-ID')}
                        {liveTx.adminDeductionType === 'potong_tunai' && (
                          <span className="text-[10px] text-amber-800 font-normal ml-1">
                            (Potong Admin)
                          </span>
                        )}
                      </span>
                    </div>
                  ))}

                {/* Automatic Background Activity Timeline */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-teal-600" />
                      <span>Histori Log Aktivitas Otomatis</span>
                    </h4>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {(liveTx.activityLogs || []).length} entri
                    </span>
                  </div>
                  <TransactionTimelineList
                    logs={liveTx.activityLogs || []}
                    fallbackCreatedDate={liveTx.date}
                    fallbackSummary={`${liveTx.bankName} · ${liveTx.customerName} · Nominal Rp ${liveTx.nominal.toLocaleString('id-ID')}`}
                  />
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedTxDetail(null)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tx = liveTx;
                    setSelectedTxDetail(null);
                    openEditAtmModal(tx);
                  }}
                  className="flex-1 py-2 px-3 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Edit2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Ubah Status / Nominal</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tx = liveTx;
                    setSelectedTxDetail(null);
                    openReceipt(tx);
                  }}
                  className="flex-1 py-2 px-3 text-xs font-bold text-white bg-teal-700 hover:bg-teal-600 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Ulang Struk</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* 3. DIALOG EDIT STATUS & NOMINAL TRANSAKSI ATM MINI                        */}
      {/* ========================================================================= */}
      {editingAtmTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden my-auto animate-scale-up">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Ubah Status &amp; Nominal ATM Mini</h3>
                <p className="text-[11px] text-slate-300 font-mono">
                  #{editingAtmTx.traceNo} · {editingAtmTx.bankName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAtmTx(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAtmEdit} className="p-4 space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Status Transaksi</label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                  {[
                    { id: 'sukses', label: 'Sukses' },
                    { id: 'gagal', label: 'Gagal' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditStatus(opt.id as 'sukses' | 'gagal')}
                      className={`py-2 px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
                        editStatus === opt.id
                          ? 'bg-white text-slate-900 shadow-2xs font-bold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nama Nasabah *</label>
                  <input
                    type="text"
                    required
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">No Tujuan / Ref</label>
                  <input
                    type="text"
                    value={editTargetAccount}
                    onChange={(e) => setEditTargetAccount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nominal Pokok</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={editNominalInput}
                    onChange={(e) => setEditNominalInput(sanitizeRupiahInput(e.target.value))}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-right font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Admin EDC</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editAdminEdcInput}
                    onChange={(e) => setEditAdminEdcInput(sanitizeRupiahInput(e.target.value))}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Laba Konter</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editCounterFeeInput}
                    onChange={(e) => setEditCounterFeeInput(sanitizeRupiahInput(e.target.value))}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-emerald-300 rounded-lg font-mono text-right font-bold text-emerald-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan (Opsional)</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Keterangan perubahan atau koreksi..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingAtmTx(null)}
                  className="px-3.5 py-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-lg font-bold shadow-xs cursor-pointer"
                >
                  Simpan &amp; Rekam Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
