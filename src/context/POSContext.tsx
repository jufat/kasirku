import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  Product,
  CartItem,
  CartItemType,
  CartItemMetadata,
  POSTransaction,
  AgencyTransaction,
  AtmMiniTransaction,
  AtmMiniType,
  PPOBTransaction,
  PPOBCategory,
  ServiceTicket,
  CashMutation,
  DebtRecord,
  ReturnRecord,
  ShiftState,
  ProductCategory,
  PaymentMethod,
  PPOBPackage,
  StoreProfile,
  PrintOrder,
  PrintOrderItem,
  PrintOrderStatus,
  PrintServiceItem,
  SyncTransactionEvent,
  CashierSlot,
  CashierProfile,
  ShiftRecord,
  TransactionActivityLogEntry,
  AutoCaptureSettings,
  AutoCaptureCapturedRecord,
  ConnectedGmailAccountInfo,
  ReportSectionId,
  PawnRecord,
  PawnFundingChannel,
  PawnPaymentEntry,
  PawnStatus,
  ShiftCashDenominations,
  ShiftDigitalBalanceEntry,
} from '../types/pos';
import * as XLSX from 'xlsx';
import {
  INITIAL_PRODUCTS,
  INITIAL_MUTATIONS,
  INITIAL_AGENCY_TXS,
  INITIAL_ATM_MINI_TXS,
  INITIAL_SERVICES,
  INITIAL_DEBTS,
  INITIAL_RETURNS,
  INITIAL_SHIFT,
  INITIAL_SHIFT_HISTORY,
  INITIAL_CATEGORIES,
  INITIAL_PPOB_PACKAGES,
  INITIAL_STORE_PROFILE,
  INITIAL_PRINT_ORDERS,
  PRINT_PRICE_LIST,
  DEFAULT_CASHIER_PROFILES,
} from '../data/initialData';
import {
  normalizeProductRecord,
  computeStockValuation,
  StockValuationAudit,
  findMatchingProductIndex,
  mergeProductRecords,
  deduplicateProducts,
} from '../utils/stockValuation';
import {
  calculateTieredPricing,
  serializePriceTiersText,
} from '../utils/tieredPricing';
import { ThemeAccentId, isThemeAccentId } from '../utils/themePresets';
import {
  buildAtmMiniCreatedLog,
  buildPpobCreatedLog,
  diffAtmMiniTransactionLogs,
  diffPpobTransactionLogs,
  buildDebtPaymentActivityLog,
  buildTransactionDeletedActivityLog,
} from '../utils/activityLogger';
import {
  DEFAULT_AUTO_CAPTURE_SETTINGS,
  RawNotificationInput,
  detectAutoTransactionFromNotification,
} from '../utils/autoTransactionDetector';
import {
  subscribeGmailAuthState,
  signInForGmailAutoCapture,
  signOutGmailAutoCapture,
  signOutGmailAccount,
  fetchRecentTransactionEmailsForAllAccounts,
  hasLiveGmailToken,
  getConnectedLiveEmails,
} from '../utils/gmailAutoCapture';
import { partitionDebtsForAutoArchive } from '../utils/debtArchive';

interface POSContextType {
  // Navigation & Role
  activeTab: string;
  setActiveTab: (tab: string) => void;
  shift: ShiftState;
  setShift: React.Dispatch<React.SetStateAction<ShiftState>>;
  cashierProfiles: Record<CashierSlot, CashierProfile>;
  updateCashierProfile: (slot: CashierSlot, name: string) => void;
  switchCashierRole: (slot: CashierSlot, customName?: string, isSwapped?: boolean) => void;
  toggleRole: () => void;

  // Store Profile, Logo & Production / Demo Mode
  storeProfile: StoreProfile;
  updateStoreProfile: (profile: Partial<StoreProfile>) => void;
  exitDemoMode: (option: 'keep_products' | 'clear_all') => void;
  enterDemoMode: () => void;
  lastSavedTime: string;

  // Products & Cart
  products: Product[];
  transactions: POSTransaction[];
  selectedCategory: ProductCategory;
  setSelectedCategory: (cat: ProductCategory) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  cart: CartItem[];
  addToCart: (product: Product, addQty?: number) => void;
  addPPOBToCart: (
    pkg: { name: string; price: number; hpp: number; category: PPOBCategory; provider: string; desc?: string },
    targetNumber: string,
    customerName?: string,
    period?: string,
    adminFee?: number
  ) => void;
  addPrintItemToCart: (
    item: PrintOrderItem,
    customerName?: string,
    customerPhone?: string,
    fileOrNote?: string
  ) => void;
  addPrintOrderToCart: (
    items: PrintOrderItem[],
    customerName?: string,
    customerPhone?: string,
    fileOrNote?: string
  ) => void;
  addServiceToCart: (ticket: ServiceTicket, overrideRemaining?: number) => boolean;
  addAtmMiniToCart: (payload: {
    type: AtmMiniType;
    bankName: string;
    cardType: AtmMiniTransaction['cardType'];
    cardNumberMasked: string;
    customerName: string;
    nominal: number;
    adminEdcFee: number;
    counterFee: number;
    targetAccountOrPhone?: string;
    note?: string;
  }) => void;
  addCustomCartItem: (item: {
    name: string;
    price: number;
    hpp: number;
    quantity?: number;
    categoryName?: string;
    itemType?: CartItemType;
    metadata?: CartItemMetadata;
  }) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  cartSubtotal: number;
  cartTotalCount: number;
  isMasterCartModalOpen: boolean;
  setIsMasterCartModalOpen: (open: boolean) => void;

  // Checkout & Auto-Journaling
  checkoutPOS: (
    paymentMethod: PaymentMethod,
    cashTendered: number,
    customerName: string,
    discountAmount: number,
    taxPercent: number,
    note?: string,
    customerPhone?: string,
    dueDate?: string,
    isPartialPayment?: boolean,
    paidAmount?: number
  ) => POSTransaction;

  // Agency
  agencyTransactions: AgencyTransaction[];
  recordAgencyTransaction: (
    type: AgencyTransaction['type'],
    provider: string,
    targetNumber: string,
    customerName: string,
    nominal: number,
    bankAdminFee: number,
    counterFee: number,
    note?: string
  ) => AgencyTransaction;

  // ATM Mini (EDC)
  atmMiniTransactions: AtmMiniTransaction[];
  recordAtmMiniTransaction: (
    type: AtmMiniTransaction['type'],
    bankName: string,
    cardType: AtmMiniTransaction['cardType'],
    cardNumberMasked: string,
    customerName: string,
    nominal: number,
    adminEdcFee: number,
    counterFee: number,
    targetAccountOrPhone?: string,
    note?: string,
    paymentMethod?: 'tunai' | 'qris' | 'hutang',
    customerPhone?: string,
    dueDate?: string,
    adminDeductionType?: 'tambah_transfer' | 'potong_tunai' | 'tunai_konter',
    discount?: number,
    paidAmount?: number,
    options?: { suppressReceiptModal?: boolean; cashBalanceOffset?: number }
  ) => AtmMiniTransaction;
  updateAtmMiniTransaction: (tx: AtmMiniTransaction) => void;

  // PPOB
  ppobPackages: PPOBPackage[];
  addPPOBPackage: (pkg: Omit<PPOBPackage, 'id'>) => PPOBPackage;
  updatePPOBPackage: (pkg: PPOBPackage) => void;
  deletePPOBPackage: (id: string) => void;
  ppobTransactions: PPOBTransaction[];
  recordPPOBTransaction: (
    category: PPOBTransaction['category'],
    provider: string,
    targetNumber: string,
    packageName: string,
    hpp: number,
    sellingPrice: number,
    customerName: string,
    paymentMethod?: 'tunai' | 'qris' | 'hutang',
    customerPhone?: string,
    dueDate?: string,
    note?: string,
    discount?: number,
    options?: { suppressReceiptModal?: boolean; cashBalanceOffset?: number }
  ) => PPOBTransaction;
  updatePPOBTransaction: (tx: PPOBTransaction) => void;
  deletePPOBTransaction: (id: string) => void;
  revertAtmMiniTransaction: (id: string) => boolean;
  revertPPOBTransaction: (id: string) => boolean;
  txActivityLogs: TransactionActivityLogEntry[];

  // Service HP
  services: ServiceTicket[];
  addServiceTicket: (
    ticket: Omit<ServiceTicket, 'id' | 'dateIn'>,
    paymentMethod?: 'tunai' | 'qris' | 'hutang',
    dueDate?: string
  ) => ServiceTicket;
  updateServiceStatus: (
    id: string,
    newStatus: ServiceTicket['status'],
    paymentMethod?: 'tunai' | 'qris' | 'hutang',
    dueDate?: string,
    customerPhone?: string,
    note?: string,
    partialPaidAmount?: number
  ) => void;
  updateServiceTicket: (
    id: string,
    updates: {
      problemDescription?: string;
      sparepartCost: number;
      laborFee: number;
      discount?: number;
      technicianNote?: string;
      warrantyDays?: number;
      revisionReason?: string;
    }
  ) => ServiceTicket | null;
  deleteServiceTicket: (id: string) => void;

  // Percetakan & Fotokopi
  printOrders: PrintOrder[];
  addPrintOrder: (order: Omit<PrintOrder, 'id' | 'date'>, dueDate?: string) => PrintOrder;
  updatePrintOrderStatus: (
    id: string,
    newStatus: PrintOrderStatus,
    paymentMethod?: 'tunai' | 'qris' | 'hutang',
    dueDate?: string,
    customerPhone?: string,
    note?: string,
    partialPaidAmount?: number
  ) => void;
  deletePrintOrder: (id: string) => void;
  printServices: PrintServiceItem[];
  addPrintService: (service: Omit<PrintServiceItem, 'id'>) => PrintServiceItem;
  updatePrintService: (service: PrintServiceItem) => void;
  deletePrintService: (id: string) => void;
  resetPrintServices: () => void;

  // Cash Ledger & Auto-Journal
  mutations: CashMutation[];
  addCashMutation: (
    type: 'masuk' | 'keluar',
    category: CashMutation['category'],
    description: string,
    amount: number,
    paymentMethod?: 'tunai' | 'non_tunai'
  ) => void;
  drawerCashBalance: number;
  updateStartingCash: (amount: number) => void;
  adjustDrawerCash: (targetBalance: number, note?: string) => void;
  exportCashMutationCSV: () => void;

  // Digital Operational Balance (Bank & E-Wallet) & Real-Time Sync Event
  digitalBalance: number;
  updateDigitalBalance: (amount: number) => void;
  lastSyncEvent: SyncTransactionEvent | null;
  clearLastSyncEvent: () => void;

  // Debts & Returns
  debts: DebtRecord[];
  archivedDebts: DebtRecord[];
  payDebt: (debtId: string, payAmount: number, discountAmount?: number) => void;
  addDebt: (debt: Omit<DebtRecord, 'id' | 'remainingAmount' | 'status'>) => void;
  returns: ReturnRecord[];
  updateReturnStatus: (id: string, newStatus: ReturnRecord['status']) => void;
  addReturnRecord: (ret: Omit<ReturnRecord, 'id' | 'returNo' | 'date'>) => void;

  // Gadai Barang (Pawn / Collateral Loan — bebas nominal tanpa batas)
  pawns: PawnRecord[];
  addPawnRecord: (input: {
    pawnCode?: string;
    date?: string;
    dueDate: string;
    customerName: string;
    customerPhone?: string;
    customerIdNumber?: string;
    itemName: string;
    itemCategory: string;
    itemSpecOrImei?: string;
    itemConditionNote?: string;
    estimatedValue?: number;
    loanAmount: number;
    serviceFee: number;
    initialPaid?: number;
    disbursementChannel: PawnFundingChannel;
    note?: string;
  }) => PawnRecord;
  payPawnRecord: (
    pawnId: string,
    options: {
      payAmount: number;
      extraFeeAmount?: number;
      discountAmount?: number;
      channel: PawnFundingChannel;
      mode: 'cicilan' | 'tebus_lunas';
      note?: string;
    }
  ) => void;
  extendPawnRecord: (
    pawnId: string,
    options: {
      newDueDate: string;
      extensionFee: number;
      payFeeNow: boolean;
      channel: PawnFundingChannel;
      note?: string;
    }
  ) => void;
  updatePawnRecord: (pawnId: string, patch: Partial<PawnRecord>) => void;
  deletePawnRecord: (pawnId: string) => void;

  // Product Catalog Management
  addProduct: (
    newProd: Omit<Product, 'id'>,
    options?: { hppMode?: 'weighted' | 'latest' }
  ) => {
    product: Product;
    merged: boolean;
    addedStock: number;
    assetHppDelta: number;
    revenueDelta: number;
    nextTotalAssetHpp: number;
    nextTotalRevenue: number;
  };
  updateProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  restockProduct: (
    id: string,
    addQty: number,
    newHpp?: number,
    options?: { newPrice?: number; hppMode?: 'weighted' | 'latest' }
  ) => void;
  recalculateProductCatalog: () => StockValuationAudit;
  deduplicateTwinProducts: () => { removedDuplicateCount: number; mergedNames: string[] };

  // Categories & Excel Operations
  categories: string[];
  addCategory: (categoryName: string) => boolean;
  deleteCategory: (categoryName: string) => void;
  importProductsFromExcel: (newProds: Omit<Product, 'id'>[]) => {
    totalRows: number;
    addedCount: number;
    mergedCount: number;
    totalUnitsAdded: number;
    assetHppDelta: number;
    revenueDelta: number;
  };
  exportProductsToExcel: () => void;
  downloadExcelTemplate: () => void;

  // Receipts & Modals
  receiptData:
    | POSTransaction
    | AgencyTransaction
    | ServiceTicket
    | AtmMiniTransaction
    | PPOBTransaction
    | PrintOrder
    | PawnRecord
    | null;
  isReceiptModalOpen: boolean;
  openReceipt: (
    data:
      | POSTransaction
      | AgencyTransaction
      | ServiceTicket
      | AtmMiniTransaction
      | PPOBTransaction
      | PrintOrder
      | PawnRecord
  ) => void;
  closeReceipt: () => void;
  isShiftModalOpen: boolean;
  setIsShiftModalOpen: (open: boolean) => void;
  isCashMutationModalOpen: boolean;
  setIsCashMutationModalOpen: (open: boolean) => void;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (open: boolean) => void;
  isBottomNavVisible: boolean;
  setIsBottomNavVisible: React.Dispatch<React.SetStateAction<boolean>>;
  toggleBottomNav: () => void;

  // Shift Drawer Closing, History & Standard Drawer Cash Setting
  standardDrawerCash: number;
  setStandardDrawerCash: (amount: number) => void;
  shiftHistory: ShiftRecord[];
  closeShiftDrawer: (
    actualCash: number,
    note?: string,
    depositOptions?: {
      depositAmount: number;
      depositRecipient: string;
      remainingCashForDrawer: number;
    },
    closeType?: 'tutup_toko' | 'serah_terima',
    closingBreakdown?: {
      cashDenominations?: ShiftCashDenominations;
      digitalBalances?: ShiftDigitalBalanceEntry[];
      totalDigitalBalance?: number;
      syncSystemDigitalBalance?: boolean;
    }
  ) => {
    systemCash: number;
    actualCash: number;
    difference: number;
    depositAmount?: number;
    remainingCash?: number;
    totalDigitalBalance?: number;
  };
  openNewShift: (
    startingCash: number,
    cashierName: string,
    slot?: CashierSlot,
    shiftTitle?: string,
    isSwapped?: boolean,
    customStartTime?: string
  ) => void;

  // System Database
  exportBackupJSON: () => void;
  importBackupJSON: (jsonStr: string) => boolean;
  resetAllDemoData: () => void;

  // PC & HP Data Sync
  syncCode: string;
  setSyncCode: (code: string) => void;
  isSyncModalOpen: boolean;
  setIsSyncModalOpen: (open: boolean) => void;
  isSyncing: boolean;
  lastSyncTime: string;
  syncStatus: 'idle' | 'syncing' | 'success' | 'error';
  syncMessage: string;
  isAutoSyncEnabled: boolean;
  generateNewSyncCode: () => Promise<{ success: boolean; code?: string; message?: string }>;
  pushDataToCloud: (targetCode?: string) => Promise<{ success: boolean; message: string }>;
  pullDataFromCloud: (targetCode: string) => Promise<{ success: boolean; message: string; data?: any }>;
  disconnectSync: () => void;
  toggleAutoSync: (enabled: boolean) => void;

  // Automatic Transaction Capture (SeaBank, QRIS Tarik Tunai, E-Wallet, PPOB)
  isAutoCaptureModalOpen: boolean;
  setIsAutoCaptureModalOpen: (open: boolean) => void;
  autoCaptureSettings: AutoCaptureSettings;
  updateAutoCaptureSettings: (patch: Partial<AutoCaptureSettings>) => void;
  autoCaptureRecords: AutoCaptureCapturedRecord[];
  pendingAutoCaptureCount: number;
  gmailAccounts: ConnectedGmailAccountInfo[];
  gmailUserEmail: string | null;
  isGmailConnected: boolean;
  isGmailNeedsReconnect: boolean;
  isCheckingAutoCapture: boolean;
  lastAutoCaptureCheck: string | null;
  autoCaptureError: string | null;
  autoCaptureBannerMessage: string | null;
  clearAutoCaptureBanner: () => void;
  webhookChannelInfo: {
    connected: boolean;
    channelId: string | null;
    deviceLabel?: string;
    lastPushAt?: string | null;
  } | null;
  latestWebhookSecretOnce: string | null;
  connectGmailAutoCapture: (hintEmail?: string) => Promise<boolean>;
  disconnectGmailAccount: (email: string) => Promise<void>;
  disconnectGmailAutoCapture: () => Promise<void>;
  createHpWebhookChannel: (deviceLabel?: string) => Promise<{ success: boolean; message?: string }>;
  unlockHpWebhookChannel: (channelId: string, secret: string) => Promise<{ success: boolean; message?: string }>;
  disconnectHpWebhookChannel: () => Promise<void>;
  syncAutoCaptureNow: () => Promise<{ capturedCount: number; recordedCount: number }>;
  testAutoCaptureNotification: (input: RawNotificationInput) => AutoCaptureCapturedRecord | null;
  confirmPendingAutoCapture: (
    recordId: string,
    overrides?: { amount?: number; feeOrProfit?: number }
  ) => boolean;
  ignoreAutoCaptureRecord: (recordId: string) => void;
  clearAutoCaptureRecords: () => void;

  // Unified PDF & A4 Report Center
  isReportModalOpen: boolean;
  setIsReportModalOpen: (open: boolean) => void;
  reportInitialSections: ReportSectionId[] | null;
  openReportCenter: (sections?: ReportSectionId[]) => void;

  // UI Theme Accent & Storage Safety Notice
  themeAccent: ThemeAccentId;
  setThemeAccent: (accent: ThemeAccentId) => void;
  storageWarning: string;
  clearStorageWarning: () => void;
}

const POSContext = createContext<POSContextType | undefined>(undefined);

function safeReadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

export const POSProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Load states with safe localStorage caching
  const [activeTab, setActiveTab] = useState<string>('kasir');
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [storageWarning, setStorageWarning] = useState<string>('');
  const clearStorageWarning = () => setStorageWarning('');

  const safeWriteJSON = useCallback((key: string, value: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.error(`Gagal menyimpan ${key}:`, err);
      setStorageWarning(
        'Penyimpanan browser hampir penuh! Segera unduh Backup JSON di menu Sistem & Database agar transaksi tidak terlewat.'
      );
    }
  }, []);

  const [themeAccent, setThemeAccentState] = useState<ThemeAccentId>(() => {
    try {
      const saved = localStorage.getItem('jufat_theme_accent');
      if (isThemeAccentId(saved)) return saved;
    } catch {
      // ignore
    }
    return 'emerald';
  });

  const setThemeAccent = useCallback((accent: ThemeAccentId) => {
    setThemeAccentState(accent);
    try {
      localStorage.setItem('jufat_theme_accent', accent);
    } catch {
      // ignore
    }
  }, []);

  const [categories, setCategories] = useState<string[]>(() => {
    const saved = localStorage.getItem('jufat_categories');
    return saved ? JSON.parse(saved) : INITIAL_CATEGORIES;
  });

  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_products');
      if (saved) {
        const parsed: Product[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const deduped = deduplicateProducts(parsed);
          if (deduped.removedDuplicateCount > 0) {
            try {
              localStorage.setItem('jufat_products', JSON.stringify(deduped.products));
            } catch {
              // ignore storage errors
            }
          }
          return deduped.products;
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return INITIAL_PRODUCTS;
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = safeReadJSON<CartItem[]>('jufat_cart', []);
    return Array.isArray(saved) ? saved : [];
  });

  const [transactions, setTransactions] = useState<POSTransaction[]>(() => {
    const saved = safeReadJSON<POSTransaction[]>('jufat_transactions', []);
    return Array.isArray(saved) ? saved : [];
  });

  const [agencyTransactions, setAgencyTransactions] = useState<AgencyTransaction[]>(() => {
    const saved = safeReadJSON<AgencyTransaction[]>('jufat_agency_txs', INITIAL_AGENCY_TXS);
    return Array.isArray(saved) ? saved : INITIAL_AGENCY_TXS;
  });

  const [atmMiniTransactions, setAtmMiniTransactions] = useState<AtmMiniTransaction[]>(() => {
    const saved = safeReadJSON<AtmMiniTransaction[]>('jufat_atm_mini_txs', INITIAL_ATM_MINI_TXS);
    return Array.isArray(saved) ? saved : INITIAL_ATM_MINI_TXS;
  });

  const [ppobPackages, setPpobPackages] = useState<PPOBPackage[]>(() => {
    const saved = localStorage.getItem('jufat_ppob_packages');
    if (!saved) return INITIAL_PPOB_PACKAGES;
    try {
      const parsed: PPOBPackage[] = JSON.parse(saved);
      let merged = [...parsed];
      let needsSave = false;

      const hasGame = merged.some((p) => p.category === 'game');
      if (!hasGame) {
        const gamePackages = INITIAL_PPOB_PACKAGES.filter((p) => p.category === 'game');
        merged = [...merged, ...gamePackages];
        needsSave = true;
      }

      const hasPlnBulanan = merged.some((p) => p.category === 'pln_bulanan');
      if (!hasPlnBulanan) {
        const plnBulananPackages = INITIAL_PPOB_PACKAGES.filter((p) => p.category === 'pln_bulanan');
        merged = [...merged, ...plnBulananPackages];
        needsSave = true;
      }

      const hasWifi = merged.some((p) => p.category === 'wifi');
      if (!hasWifi) {
        const wifiPackages = INITIAL_PPOB_PACKAGES.filter((p) => p.category === 'wifi');
        merged = [...merged, ...wifiPackages];
        needsSave = true;
      }

      if (needsSave) {
        try {
          localStorage.setItem('jufat_ppob_packages', JSON.stringify(merged));
        } catch {
          // ignore
        }
      }
      return merged;
    } catch {
      return INITIAL_PPOB_PACKAGES;
    }
  });

  const [ppobTransactions, setPpobTransactions] = useState<PPOBTransaction[]>(() => {
    const saved = localStorage.getItem('jufat_ppob_txs');
    return saved ? JSON.parse(saved) : [];
  });

  const [txActivityLogs, setTxActivityLogs] = useState<TransactionActivityLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_tx_activity_logs');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [services, setServices] = useState<ServiceTicket[]>(() => {
    const saved = safeReadJSON<ServiceTicket[]>('jufat_services', INITIAL_SERVICES);
    return Array.isArray(saved) ? saved : INITIAL_SERVICES;
  });

  const [printOrders, setPrintOrders] = useState<PrintOrder[]>(() => {
    const saved = safeReadJSON<PrintOrder[]>('jufat_print_orders', INITIAL_PRINT_ORDERS);
    return Array.isArray(saved) ? saved : INITIAL_PRINT_ORDERS;
  });

  const [printServices, setPrintServices] = useState<PrintServiceItem[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_print_services');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error(e);
    }
    return PRINT_PRICE_LIST;
  });

  const [mutations, setMutations] = useState<CashMutation[]>(() => {
    const saved = localStorage.getItem('jufat_mutations');
    if (saved) {
      try {
        const parsed: CashMutation[] = JSON.parse(saved);
        // Migrasi data warisan: pastikan uang transfer tunai dicatat penuh (pokok + admin) bukan hanya adminnya
        const upgraded = parsed.map((m) => {
          if (m.id === 'mut-003' && m.amount === 5000) {
            return {
              ...m,
              description: 'Terima Tunai Transfer BRI [TRX-AG-8801] (Bpk. Sugeng) - Nominal Rp 1.500.000 + Admin/Jasa Rp 7.500',
              amount: 1507500,
              runningCashBalance: 2052500,
            };
          }
          return m;
        });
        return upgraded;
      } catch {
        return INITIAL_MUTATIONS;
      }
    }
    return INITIAL_MUTATIONS;
  });

  const [debts, setDebts] = useState<DebtRecord[]>(() => {
    const saved = safeReadJSON<DebtRecord[]>('jufat_debts', INITIAL_DEBTS);
    return Array.isArray(saved) ? saved : INITIAL_DEBTS;
  });

  const [archivedDebts, setArchivedDebts] = useState<DebtRecord[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_debts_archive');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [returns, setReturns] = useState<ReturnRecord[]>(() => {
    const saved = localStorage.getItem('jufat_returns');
    return saved ? JSON.parse(saved) : INITIAL_RETURNS;
  });

  const [pawns, setPawns] = useState<PawnRecord[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_pawns');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [cashierProfiles, setCashierProfiles] = useState<Record<CashierSlot, CashierProfile>>(() => {
    try {
      const saved = localStorage.getItem('jufat_cashier_profiles');
      if (saved) {
        return { ...DEFAULT_CASHIER_PROFILES, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.error(e);
    }
    return DEFAULT_CASHIER_PROFILES;
  });

  useEffect(() => {
    try {
      localStorage.setItem('jufat_cashier_profiles', JSON.stringify(cashierProfiles));
    } catch (e) {
      console.error(e);
    }
  }, [cashierProfiles]);

  const [shift, setShift] = useState<ShiftState>(() => {
    try {
      const saved = localStorage.getItem('jufat_shift');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed.cashierSlot) {
          parsed.cashierSlot = parsed.role === 'owner' ? 'owner' : 'kasir_1';
        }
        return parsed;
      }
    } catch (e) {
      console.error(e);
    }
    return INITIAL_SHIFT;
  });

  const [shiftHistory, setShiftHistory] = useState<ShiftRecord[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_shift_history');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return INITIAL_SHIFT_HISTORY;
  });

  useEffect(() => {
    try {
      localStorage.setItem('jufat_shift_history', JSON.stringify(shiftHistory));
    } catch {
      // ignore
    }
  }, [shiftHistory]);

  // Uang Laci yang Telah Ditentukan (Standard Drawer Cash - Default Rp 500.000)
  const [standardDrawerCash, setStandardDrawerCashState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('jufat_standard_drawer_cash');
      if (saved) {
        const val = Number(saved);
        if (!isNaN(val) && val >= 0) return val;
      }
    } catch {
      // ignore
    }
    return 500000;
  });

  const setStandardDrawerCash = (amount: number) => {
    const val = Math.max(0, amount);
    setStandardDrawerCashState(val);
    try {
      localStorage.setItem('jufat_standard_drawer_cash', val.toString());
    } catch {
      // ignore
    }
  };

  const [storeProfile, setStoreProfile] = useState<StoreProfile>(() => {
    try {
      const saved = localStorage.getItem('jufat_store_profile');
      if (saved) {
        const parsed: StoreProfile = JSON.parse(saved);
        if (!parsed.logo || parsed.logo === '') {
          parsed.logo = '/assets/aistudio/logo_f5879a0f.png';
          try {
            localStorage.setItem('jufat_store_profile', JSON.stringify(parsed));
          } catch {
            // ignore
          }
        }
        return parsed;
      }
      return INITIAL_STORE_PROFILE;
    } catch {
      return INITIAL_STORE_PROFILE;
    }
  });

  const [lastSavedTime, setLastSavedTime] = useState<string>('Tersimpan Aman');

  // Modal triggers
  const [receiptData, setReceiptData] = useState<
    | POSTransaction
    | AgencyTransaction
    | ServiceTicket
    | AtmMiniTransaction
    | PPOBTransaction
    | PrintOrder
    | PawnRecord
    | null
  >(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [isCashMutationModalOpen, setIsCashMutationModalOpen] = useState(false);
  const [isMasterCartModalOpen, setIsMasterCartModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isBottomNavVisible, setIsBottomNavVisible] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('jufat_bottom_nav_visible');
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('jufat_bottom_nav_visible', JSON.stringify(isBottomNavVisible));
    } catch (e) {
      console.error(e);
    }
  }, [isBottomNavVisible]);

  const toggleBottomNav = () => setIsBottomNavVisible((prev) => !prev);

  // Data Sync State (PC & HP Sync)
  const [syncCode, setSyncCode] = useState<string>(() => {
    return localStorage.getItem('jufat_sync_code') || '';
  });
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>(() => {
    return localStorage.getItem('jufat_last_sync_time') || '';
  });
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'success' | 'error'>('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [isAutoSyncEnabled, setIsAutoSyncEnabled] = useState<boolean>(() => {
    return localStorage.getItem('jufat_auto_sync') === 'true';
  });

  // Sync back to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('jufat_store_profile', JSON.stringify(storeProfile));
      const now = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      setLastSavedTime(now);
    } catch (err) {
      console.error('Error saving store profile:', err);
    }
  }, [storeProfile]);
  useEffect(() => {
    safeWriteJSON('jufat_products', products);
  }, [products, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_cart', cart);
  }, [cart, safeWriteJSON]);

  // Warn before closing/reloading browser tab if unpaid items remain in cart
  useEffect(() => {
    if (cart.length === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = 'Masih ada item di keranjang kasir yang belum dibayar.';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [cart.length]);

  useEffect(() => {
    safeWriteJSON('jufat_categories', categories);
  }, [categories, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_transactions', transactions);
  }, [transactions, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_agency_txs', agencyTransactions);
  }, [agencyTransactions, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_atm_mini_txs', atmMiniTransactions);
  }, [atmMiniTransactions, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_ppob_packages', ppobPackages);
  }, [ppobPackages, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_ppob_txs', ppobTransactions);
  }, [ppobTransactions, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_tx_activity_logs', txActivityLogs.slice(0, 1000));
  }, [txActivityLogs, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_services', services);
  }, [services, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_print_orders', printOrders);
  }, [printOrders, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_print_services', printServices);
  }, [printServices, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_mutations', mutations);
  }, [mutations, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_debts', debts);
  }, [debts, safeWriteJSON]);

  useEffect(() => {
    try {
      localStorage.setItem('jufat_debts_archive', JSON.stringify(archivedDebts));
    } catch (e) {
      console.error(e);
    }
  }, [archivedDebts]);

  const runPaidDebtAutoArchive = useCallback(() => {
    const result = partitionDebtsForAutoArchive(debts, archivedDebts, Date.now());
    if (result.didChangeArchive) {
      setArchivedDebts(result.archivedDebts);
    }
    if (result.didChangeActive) {
      setDebts(result.activeDebts);
    }
  }, [debts, archivedDebts]);

  useEffect(() => {
    runPaidDebtAutoArchive();
  }, [runPaidDebtAutoArchive]);

  useEffect(() => {
    const interval = setInterval(() => {
      runPaidDebtAutoArchive();
    }, 60 * 1000);
    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        runPaidDebtAutoArchive();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [runPaidDebtAutoArchive]);

  useEffect(() => {
    safeWriteJSON('jufat_returns', returns);
  }, [returns, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_pawns', pawns);
  }, [pawns, safeWriteJSON]);

  useEffect(() => {
    safeWriteJSON('jufat_shift', shift);
  }, [shift, safeWriteJSON]);

  // =========================================================================
  // AUTOMATIC TRANSACTION CAPTURE STATE (SeaBank, QRIS, E-Wallet, PPOB)
  // =========================================================================
  const [isAutoCaptureModalOpen, setIsAutoCaptureModalOpen] = useState(false);
  const [autoCaptureSettings, setAutoCaptureSettings] = useState<AutoCaptureSettings>(() => {
    try {
      const saved = localStorage.getItem('jufat_auto_capture_settings');
      return saved ? { ...DEFAULT_AUTO_CAPTURE_SETTINGS, ...JSON.parse(saved) } : DEFAULT_AUTO_CAPTURE_SETTINGS;
    } catch {
      return DEFAULT_AUTO_CAPTURE_SETTINGS;
    }
  });
  const [autoCaptureRecords, setAutoCaptureRecords] = useState<AutoCaptureCapturedRecord[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_auto_capture_records');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [processedAutoFingerprints, setProcessedAutoFingerprints] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_auto_capture_fingerprints');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const processedFingerprintSetRef = useRef<Set<string>>(new Set(processedAutoFingerprints));

  // Persisted list of Gmail addresses (never tokens) so multiple email inboxes can be reconnected easily
  const [gmailAccountEmails, setGmailAccountEmails] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('jufat_gmail_account_emails');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [gmailSyncMetaByEmail, setGmailSyncMetaByEmail] = useState<
    Record<string, { lastSyncedAt?: string | null; error?: string | null }>
  >({});
  const [, setLiveEmailTick] = useState(0);
  const [isCheckingAutoCapture, setIsCheckingAutoCapture] = useState(false);
  const [lastAutoCaptureCheck, setLastAutoCaptureCheck] = useState<string | null>(null);
  const [autoCaptureError, setAutoCaptureError] = useState<string | null>(null);
  const [autoCaptureBannerMessage, setAutoCaptureBannerMessage] = useState<string | null>(null);
  const [webhookChannelInfo, setWebhookChannelInfo] = useState<{
    connected: boolean;
    channelId: string | null;
    deviceLabel?: string;
    lastPushAt?: string | null;
  } | null>(null);
  const [latestWebhookSecretOnce, setLatestWebhookSecretOnce] = useState<string | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportInitialSections, setReportInitialSections] = useState<ReportSectionId[] | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('jufat_gmail_account_emails', JSON.stringify(gmailAccountEmails));
    } catch {
      // ignore
    }
  }, [gmailAccountEmails]);

  const gmailAccounts: ConnectedGmailAccountInfo[] = gmailAccountEmails.map((email) => {
    const meta = gmailSyncMetaByEmail[email] || {};
    return {
      email,
      status: hasLiveGmailToken(email) ? 'connected' : 'needs_reconnect',
      lastSyncedAt: meta.lastSyncedAt || null,
      error: meta.error || null,
    };
  });

  const liveGmailEmails = gmailAccounts
    .filter((a) => a.status === 'connected')
    .map((a) => a.email);
  const isGmailConnected = liveGmailEmails.length > 0;
  const isGmailNeedsReconnect =
    !isGmailConnected && gmailAccounts.some((a) => a.status === 'needs_reconnect');
  const gmailUserEmail =
    liveGmailEmails[0] || gmailAccounts[0]?.email || null;

  useEffect(() => {
    try {
      localStorage.setItem('jufat_auto_capture_settings', JSON.stringify(autoCaptureSettings));
    } catch {
      // ignore
    }
  }, [autoCaptureSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'jufat_auto_capture_records',
        JSON.stringify(autoCaptureRecords.slice(0, 250))
      );
    } catch {
      // ignore
    }
  }, [autoCaptureRecords]);

  useEffect(() => {
    processedFingerprintSetRef.current = new Set(processedAutoFingerprints);
    try {
      localStorage.setItem(
        'jufat_auto_capture_fingerprints',
        JSON.stringify(processedAutoFingerprints.slice(-1000))
      );
    } catch {
      // ignore
    }
  }, [processedAutoFingerprints]);

  // Current physical cash drawer balance derived from cash mutations
  const drawerCashBalance = mutations.reduce((acc, curr) => {
    if (curr.paymentMethod === 'tunai') {
      return curr.type === 'masuk' ? acc + curr.amount : acc - curr.amount;
    }
    return acc;
  }, 0);

  // Digital Operational Balance (Bank & E-Wallet)
  const [digitalBalance, setDigitalBalance] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('jufat_digital_operational_balance');
      return saved ? Number(saved) : 8750000;
    } catch {
      return 8750000;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('jufat_digital_operational_balance', digitalBalance.toString());
    } catch (e) {
      console.error(e);
    }
  }, [digitalBalance]);

  const updateDigitalBalance = (newAmount: number) => {
    const valid = Math.max(0, newAmount);
    setDigitalBalance(valid);
  };

  // Inter-Module Real-Time Sync Event State
  const [lastSyncEvent, setLastSyncEvent] = useState<SyncTransactionEvent | null>(() => {
    try {
      const saved = localStorage.getItem('jufat_last_sync_event');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (lastSyncEvent) {
      try {
        localStorage.setItem('jufat_last_sync_event', JSON.stringify(lastSyncEvent));
      } catch (e) {
        console.error(e);
      }
    }
  }, [lastSyncEvent]);

  const clearLastSyncEvent = () => setLastSyncEvent(null);

  // Cart helper calculations
  const cartSubtotal = cart.reduce((acc, item) => acc + item.subtotal, 0);
  const cartTotalCount = cart.reduce((acc, item) => acc + item.quantity, 0);

  const addToCart = (product: Product, addQty: number = 1) => {
    if (product.stock <= 0) return;
    const cleanAdd = Math.max(1, Math.round(Number(addQty) || 1));

    setCart((prev) => {
      const existing = prev.find(
        (item) => (!item.itemType || item.itemType === 'produk') && item.product.id === product.id
      );
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        const nextQty = Math.min(product.stock, existing.quantity + cleanAdd);
        const pricing = calculateTieredPricing(product, nextQty);
        return prev.map((item) =>
          (!item.itemType || item.itemType === 'produk') && item.product.id === product.id
            ? {
                ...item,
                product,
                quantity: nextQty,
                subtotal: Math.max(0, pricing.totalPrice - item.discount),
                metadata: {
                  ...item.metadata,
                  pricingSummary: pricing.hasWholesaleApplied ? pricing.summaryLabel : undefined,
                  pricingSavings: pricing.savings > 0 ? pricing.savings : undefined,
                  retailSubtotal: pricing.retailTotal,
                },
              }
            : item
        );
      }

      const initialQty = Math.min(product.stock, cleanAdd);
      const pricing = calculateTieredPricing(product, initialQty);
      return [
        ...prev,
        {
          id: product.id,
          itemType: 'produk',
          product,
          quantity: initialQty,
          discount: 0,
          subtotal: pricing.totalPrice,
          metadata: pricing.hasWholesaleApplied || pricing.savings > 0
            ? {
                pricingSummary: pricing.hasWholesaleApplied ? pricing.summaryLabel : undefined,
                pricingSavings: pricing.savings > 0 ? pricing.savings : undefined,
                retailSubtotal: pricing.retailTotal,
              }
            : undefined,
        },
      ];
    });
  };

  const addPPOBToCart = (
    pkg: { name: string; price: number; hpp: number; category: PPOBCategory; provider: string; desc?: string },
    targetNumber: string,
    customerName?: string,
    period?: string,
    adminFee?: number
  ) => {
    const itemId = `ppob-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const categoryLabel =
      pkg.category === 'pln_bulanan'
        ? 'Listrik Bulanan (PLN)'
        : pkg.category === 'wifi'
        ? 'Tagihan Wifi / Net'
        : pkg.category === 'pln'
        ? 'Token PLN'
        : pkg.category === 'game'
        ? 'Top Up Game'
        : `PPOB ${pkg.category.toUpperCase()}`;

    const virtualProduct: Product = {
      id: itemId,
      sku: `PPOB-${pkg.provider.slice(0, 4).toUpperCase().replace(/\s+/g, '')}`,
      name: `${pkg.name} (${targetNumber})`,
      category: categoryLabel,
      hpp: pkg.hpp,
      price: pkg.price,
      stock: 9999,
      minStock: 0,
      unit: 'trx',
    };

    const cartItem: CartItem = {
      id: itemId,
      itemType: 'ppob',
      product: virtualProduct,
      quantity: 1,
      discount: 0,
      subtotal: pkg.price,
      metadata: {
        ppobCategory: pkg.category,
        targetNumber,
        provider: pkg.provider,
        packageName: pkg.name,
        period,
        adminFee,
        rawPrice: pkg.price,
        customerName: customerName?.trim() || undefined,
      },
    };

    setCart((prev) => [...prev, cartItem]);
  };

  const addPrintItemToCart = (
    item: PrintOrderItem,
    customerName?: string,
    customerPhone?: string,
    fileOrNote?: string
  ) => {
    const itemId = `prn-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const virtualProduct: Product = {
      id: itemId,
      sku: `PRN-${item.category.slice(0, 4).toUpperCase()}`,
      name: `${item.serviceName}${item.specNote ? ` [${item.specNote}]` : ''}`,
      category: 'Percetakan & Copy',
      hpp: Math.round(item.pricePerUnit * 0.4), // estimasi hpp bahan 40%
      price: item.pricePerUnit,
      stock: 9999,
      minStock: 0,
      unit: item.unit || 'lbr',
    };

    const cartItem: CartItem = {
      id: itemId,
      itemType: 'percetakan',
      product: virtualProduct,
      quantity: item.quantity,
      discount: 0,
      subtotal: item.subtotal,
      metadata: {
        printCategory: item.category,
        specNote: item.specNote,
        unit: item.unit,
        customerName: customerName?.trim() || undefined,
        customerPhone: customerPhone?.trim() || undefined,
        fileOrNote: fileOrNote?.trim() || undefined,
      },
    };

    setCart((prev) => [...prev, cartItem]);
  };

  const addPrintOrderToCart = (
    items: PrintOrderItem[],
    customerName?: string,
    customerPhone?: string,
    fileOrNote?: string
  ) => {
    items.forEach((item, idx) => {
      const itemId = `prn-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`;
      const virtualProduct: Product = {
        id: itemId,
        sku: `PRN-${item.category.slice(0, 4).toUpperCase()}`,
        name: `${item.serviceName}${item.specNote ? ` [${item.specNote}]` : ''}`,
        category: 'Percetakan & Copy',
        hpp: Math.round(item.pricePerUnit * 0.4),
        price: item.pricePerUnit,
        stock: 9999,
        minStock: 0,
        unit: item.unit || 'lbr',
      };

      const cartItem: CartItem = {
        id: itemId,
        itemType: 'percetakan',
        product: virtualProduct,
        quantity: item.quantity,
        discount: 0,
        subtotal: item.subtotal,
        metadata: {
          printCategory: item.category,
          specNote: item.specNote,
          unit: item.unit,
          customerName: customerName?.trim() || undefined,
          customerPhone: customerPhone?.trim() || undefined,
          fileOrNote: fileOrNote?.trim() || undefined,
        },
      };

      setCart((prev) => [...prev, cartItem]);
    });
  };

  const addServiceToCart = (ticket: ServiceTicket, overrideRemaining?: number): boolean => {
    const alreadyInCart = cart.some(
      (c) => c.itemType === 'service' && c.metadata?.serviceTicketId === ticket.id
    );
    if (alreadyInCart) return false;

    const remaining =
      overrideRemaining !== undefined
        ? Math.max(0, overrideRemaining)
        : Math.max(0, ticket.totalCost - ticket.downPayment);

    const itemId = `srv-${ticket.id}`;
    const virtualProduct: Product = {
      id: itemId,
      sku: ticket.id,
      name: `Pelunasan Servis ${ticket.deviceModel} (${ticket.id})`,
      category: 'Service HP',
      hpp: Math.max(0, ticket.sparepartCost - ticket.downPayment),
      price: remaining,
      stock: 1,
      minStock: 0,
      unit: 'unit',
    };

    const cartItem: CartItem = {
      id: itemId,
      itemType: 'service',
      product: virtualProduct,
      quantity: 1,
      discount: 0,
      subtotal: remaining,
      metadata: {
        serviceTicketId: ticket.id,
        deviceModel: ticket.deviceModel,
        technicianName: ticket.technicianName,
        problemDescription: ticket.problemDescription,
        originalTotalCost: ticket.totalCost,
        downPaymentPaid: ticket.downPayment,
        customerName: ticket.customerName,
        customerPhone: ticket.customerPhone,
      },
    };

    setCart((prev) => [...prev, cartItem]);
    return true;
  };

  const addAtmMiniToCart = (payload: {
    type: AtmMiniType;
    bankName: string;
    cardType: AtmMiniTransaction['cardType'];
    cardNumberMasked: string;
    customerName: string;
    nominal: number;
    adminEdcFee: number;
    counterFee: number;
    targetAccountOrPhone?: string;
    note?: string;
  }) => {
    const itemId = `atm-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const totalDebited = payload.nominal + payload.adminEdcFee + payload.counterFee;
    const typeLabel =
      payload.type === 'transfer_atm'
        ? payload.cardType === 'QRIS' || payload.cardType === 'M-Banking'
          ? 'Transfer Bank'
          : 'Transfer EDC'
        : payload.type === 'topup_ewallet_atm'
        ? 'Top Up E-Wallet'
        : payload.type === 'mbanking_atm'
        ? 'Mobile Banking'
        : payload.type === 'qris_atm'
        ? 'Pembayaran QRIS'
        : 'Layanan ATM Mini';

    const virtualProduct: Product = {
      id: itemId,
      sku: `ATM-${payload.cardType.slice(0, 4).toUpperCase()}`,
      name: `${typeLabel} ${payload.bankName}${
        payload.targetAccountOrPhone ? ` (${payload.targetAccountOrPhone})` : ''
      }`,
      category: 'ATM Mini & Transfer',
      hpp: payload.nominal + payload.adminEdcFee,
      price: totalDebited,
      stock: 1,
      minStock: 0,
      unit: 'trx',
    };

    const cartItem: CartItem = {
      id: itemId,
      itemType: 'atm_mini',
      product: virtualProduct,
      quantity: 1,
      discount: 0,
      subtotal: totalDebited,
      metadata: {
        atmType: payload.type,
        bankName: payload.bankName,
        cardType: payload.cardType,
        cardNumberMasked: payload.cardNumberMasked,
        customerName: payload.customerName?.trim() || undefined,
        nominal: payload.nominal,
        adminEdcFee: payload.adminEdcFee,
        counterFee: payload.counterFee,
        targetAccountOrPhone: payload.targetAccountOrPhone,
        note: payload.note,
      },
    };

    setCart((prev) => [...prev, cartItem]);
  };

  const addCustomCartItem = (item: {
    name: string;
    price: number;
    hpp: number;
    quantity?: number;
    categoryName?: string;
    itemType?: CartItemType;
    metadata?: CartItemMetadata;
  }) => {
    const itemId = `cst-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const qty = item.quantity || 1;
    const virtualProduct: Product = {
      id: itemId,
      sku: `ITEM-${Math.floor(100 + Math.random() * 900)}`,
      name: item.name,
      category: item.categoryName || 'Item Tambahan',
      hpp: item.hpp,
      price: item.price,
      stock: 9999,
      minStock: 0,
      unit: 'item',
    };

    const cartItem: CartItem = {
      id: itemId,
      itemType: item.itemType || 'produk',
      product: virtualProduct,
      quantity: qty,
      discount: 0,
      subtotal: item.price * qty,
      metadata: item.metadata,
    };

    setCart((prev) => [...prev, cartItem]);
  };

  const updateCartQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    const cleanQty = Math.max(1, Math.round(Number(quantity) || 1));
    setCart((prev) =>
      prev.map((item) => {
        const matches = (item.id && item.id === productId) || item.product.id === productId;
        if (!matches) return item;

        const isRetailProduct = !item.itemType || item.itemType === 'produk';
        const latestProduct = isRetailProduct
          ? products.find((p) => p.id === item.product.id) || item.product
          : item.product;
        const maxStock = isRetailProduct ? latestProduct.stock : 9999;
        const clampedQty = Math.min(cleanQty, maxStock);

        if (isRetailProduct) {
          const pricing = calculateTieredPricing(latestProduct, clampedQty);
          return {
            ...item,
            product: latestProduct,
            quantity: clampedQty,
            subtotal: Math.max(0, pricing.totalPrice - item.discount),
            metadata: {
              ...item.metadata,
              pricingSummary: pricing.hasWholesaleApplied ? pricing.summaryLabel : undefined,
              pricingSavings: pricing.savings > 0 ? pricing.savings : undefined,
              retailSubtotal: pricing.retailTotal,
            },
          };
        }

        return {
          ...item,
          quantity: clampedQty,
          subtotal: Math.max(0, clampedQty * item.product.price - item.discount),
        };
      })
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) =>
      prev.filter((item) => {
        const matches = (item.id && item.id === productId) || item.product.id === productId;
        return !matches;
      })
    );
  };

  const clearCart = () => setCart([]);

  // Auto-Journaling Function for Cashier POS / Master Cart
  const checkoutPOS = (
    paymentMethod: PaymentMethod,
    cashTendered: number,
    customerName: string,
    discountAmount: number,
    taxPercent: number,
    note?: string,
    customerPhone?: string,
    dueDate?: string,
    isPartialPayment?: boolean,
    paidAmount?: number
  ): POSTransaction => {
    const subtotal = cartSubtotal;
    const taxAmount = Math.round((subtotal - discountAmount) * (taxPercent / 100));
    const finalTotal = Math.max(0, subtotal - discountAmount + taxAmount);
    const invoiceNo = `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    // Deteksi Pembayaran Parsial / Bayar Sebagian (Sisa Masuk Kasbon)
    const isPartial = Boolean(
      isPartialPayment ||
      (paymentMethod === 'tunai' && cashTendered > 0 && cashTendered < finalTotal) ||
      (paymentMethod === 'hutang' && paidAmount !== undefined && paidAmount > 0)
    );

    const actualPaid = isPartial
      ? (paidAmount !== undefined ? Math.min(paidAmount, finalTotal) : Math.min(cashTendered, finalTotal))
      : (paymentMethod === 'hutang' ? 0 : finalTotal);

    const remainingDebt = isPartial
      ? Math.max(0, finalTotal - actualPaid)
      : (paymentMethod === 'hutang' ? finalTotal : 0);

    const changeAmount = (!isPartial && paymentMethod === 'tunai')
      ? Math.max(0, cashTendered - finalTotal)
      : 0;

    const resolvedPaymentMethod: PaymentMethod = isPartial ? 'hutang' : paymentMethod;
    const isMasterCart = cart.some((c) => c.itemType && c.itemType !== 'produk');

    const newTx: POSTransaction = {
      id: `tx-${Date.now()}`,
      invoiceNo,
      date: new Date().toLocaleString('id-ID'),
      cashier: shift.cashierName,
      customerName: customerName.trim() || (remainingDebt > 0 ? 'Pelanggan Kasbon' : 'Pelanggan Umum'),
      items: [...cart],
      subtotal,
      discount: discountAmount,
      tax: taxAmount,
      total: finalTotal,
      paymentMethod: resolvedPaymentMethod,
      cashTendered: isPartial ? actualPaid : (paymentMethod === 'tunai' ? cashTendered : finalTotal),
      changeAmount,
      paidAmount: isPartial ? actualPaid : undefined,
      remainingDebt: remainingDebt > 0 ? remainingDebt : undefined,
      isPartialPayment: isPartial && remainingDebt > 0,
      dueDate: remainingDebt > 0 ? (dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)) : undefined,
      type: 'pos_penjualan',
      note,
      isMasterCart,
    };

    // 1. Reduce Stock for regular retail products only (aggregate qty across cart lines)
    setProducts((prev) =>
      prev.map((p) => {
        const totalBoughtQty = cart
          .filter((c) => c.product.id === p.id && (!c.itemType || c.itemType === 'produk'))
          .reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
        if (totalBoughtQty > 0) {
          return { ...p, stock: Math.max(0, (Number(p.stock) || 0) - totalBoughtQty) };
        }
        return p;
      })
    );

    const netRatio = subtotal > 0 ? Math.max(0, subtotal - discountAmount) / subtotal : 1;

    // 1b. Auto-journal PPOB items to PPOB transactions log
    const ppobItems = cart.filter((c) => c.itemType === 'ppob');
    if (ppobItems.length > 0) {
      const createdPpobLogs: TransactionActivityLogEntry[] = [];
      const newPpobTxs: PPOBTransaction[] = ppobItems.map((c, idx) => {
        const netSelling = finalTotal === 0 ? 0 : Math.round(c.subtotal * netRatio);
        const hppTotal = c.product.hpp * c.quantity;
        const baseTx: PPOBTransaction = {
          id: `ppob-cart-${Date.now()}-${idx}`,
          refNo: `PPOB-${invoiceNo.replace('INV-', '')}-${idx + 1}`,
          date: new Date().toLocaleString('id-ID'),
          category: c.metadata?.ppobCategory || 'tagihan',
          provider: c.metadata?.provider || 'PPOB',
          targetNumber: c.metadata?.targetNumber || '-',
          packageName: c.metadata?.packageName || c.product.name,
          hpp: hppTotal,
          sellingPrice: netSelling,
          profit: netSelling - hppTotal,
          customerName: customerName.trim() || c.metadata?.customerName || 'Pelanggan PPOB',
          paymentMethod: (resolvedPaymentMethod === 'hutang' ? 'hutang' : resolvedPaymentMethod === 'qris' ? 'qris' : 'tunai'),
          status: 'sukses',
          discount: Math.max(0, c.subtotal - netSelling) || c.discount,
          masterCartInvoiceNo: invoiceNo,
        };
        const createdLog = buildPpobCreatedLog(
          baseTx,
          shift.cashierName,
          `Via Keranjang Besar ${invoiceNo}`
        );
        createdPpobLogs.push(createdLog);
        return { ...baseTx, activityLogs: [createdLog] };
      });
      setPpobTransactions((prev) => [...newPpobTxs, ...prev]);
      if (createdPpobLogs.length > 0) {
        setTxActivityLogs((prev) => [...createdPpobLogs, ...prev].slice(0, 1000));
      }
    }

    // 1c. Auto-journal Percetakan items to Print Orders log
    const printItems = cart.filter((c) => c.itemType === 'percetakan');
    if (printItems.length > 0) {
      const printRawSum = printItems.reduce((acc, c) => acc + c.subtotal, 0);
      const printNetTotal = finalTotal === 0 ? 0 : Math.round(printRawSum * netRatio);
      const printFileNote =
        printItems.find((p) => p.metadata?.fileOrNote)?.metadata?.fileOrNote ||
        note ||
        `Order via Keranjang Besar (${invoiceNo})`;
      const newPrintOrder: PrintOrder = {
        id: `PRT-${Date.now().toString().slice(-6)}`,
        date: new Date().toLocaleString('id-ID'),
        customerName: customerName.trim() || printItems.find((p) => p.metadata?.customerName)?.metadata?.customerName || 'Pelanggan Umum',
        customerPhone: customerPhone?.trim() || printItems.find((p) => p.metadata?.customerPhone)?.metadata?.customerPhone || '-',
        items: printItems.map((c) => ({
          id: c.product.id,
          serviceName: c.product.name,
          category: (c.metadata?.printCategory as any) || 'print_dokumen',
          quantity: c.quantity,
          unit: c.metadata?.unit || c.product.unit || 'pcs',
          pricePerUnit: c.product.price,
          subtotal: c.subtotal,
          specNote: c.metadata?.specNote,
        })),
        totalAmount: printNetTotal,
        discount: Math.max(0, printRawSum - printNetTotal) || undefined,
        downPayment: resolvedPaymentMethod === 'hutang' ? 0 : printNetTotal,
        remainingAmount: resolvedPaymentMethod === 'hutang' ? printNetTotal : 0,
        paymentMethod: resolvedPaymentMethod,
        status: 'selesai',
        fileOrNote: printFileNote,
        dueDate: dueDate,
        masterCartInvoiceNo: invoiceNo,
      };
      setPrintOrders((prev) => [newPrintOrder, ...prev]);
    }

    // 1d. Auto-journal Service HP items (mark ticket as 'diambil')
    const serviceItems = cart.filter((c) => c.itemType === 'service' && c.metadata?.serviceTicketId);
    if (serviceItems.length > 0) {
      const serviceTicketIds = new Set(serviceItems.map((s) => s.metadata?.serviceTicketId));
      setServices((prev) =>
        prev.map((s) => {
          if (!serviceTicketIds.has(s.id)) return s;
          const matchingCart = serviceItems.find((ci) => ci.metadata?.serviceTicketId === s.id);
          const origRemaining = Math.max(0, s.totalCost - s.downPayment);
          const itemNet =
            finalTotal === 0
              ? 0
              : Math.round((matchingCart?.subtotal ?? origRemaining) * netRatio);
          const extraDiscount = Math.max(0, origRemaining - itemNet);
          return {
            ...s,
            status: 'diambil',
            dateCompleted: new Date().toLocaleString('id-ID'),
            discount: extraDiscount > 0 ? (s.discount || 0) + extraDiscount : s.discount,
            totalCost: s.downPayment + itemNet,
            downPayment: s.downPayment + itemNet,
            remainingDebt: 0,
            masterCartInvoiceNo: invoiceNo,
            technicianNote: `${s.technicianNote ? s.technicianNote + ' · ' : ''}Diambil via Keranjang Besar ${invoiceNo}`.trim(),
          };
        })
      );
    }

    // 1e. Auto-journal ATM Mini items & deduct digital bank balance for outbound transfers
    const atmItems = cart.filter((c) => c.itemType === 'atm_mini' && c.metadata);
    if (atmItems.length > 0) {
      const createdAtmLogs: TransactionActivityLogEntry[] = [];
      const newAtmTxs: AtmMiniTransaction[] = atmItems.map((c, idx) => {
        const m = c.metadata!;
        const nominalVal = m.nominal || 0;
        const adminVal = m.adminEdcFee || 0;
        const itemNet = finalTotal === 0 ? 0 : Math.round(c.subtotal * netRatio);
        const effCounter = finalTotal === 0 ? 0 : Math.max(0, itemNet - nominalVal - adminVal);
        const traceNo = `TRC-${Math.floor(100000 + Math.random() * 900000)}`;
        const baseAtmTx: AtmMiniTransaction = {
          id: `atm-cart-${Date.now()}-${idx}`,
          terminalId:
            m.cardType === 'M-Banking' || m.cardType === 'E-Wallet' || m.cardType === 'QRIS'
              ? 'DIGI-JUFAT-01'
              : 'EDC-JUFAT-01',
          traceNo,
          approvalCode: `AP${Math.floor(100000 + Math.random() * 900000)}`,
          date: new Date().toLocaleString('id-ID'),
          type: m.atmType || 'transfer_atm',
          bankName: m.bankName || 'BRI',
          cardType: m.cardType || 'GPN',
          cardNumberMasked: m.cardNumberMasked || '-',
          customerName: customerName.trim() || m.customerName || 'Nasabah',
          targetAccountOrPhone: m.targetAccountOrPhone,
          nominal: nominalVal,
          adminEdcFee: adminVal,
          counterFee: effCounter,
          totalDebited: itemNet,
          cashHandedOrReceived: itemNet,
          paymentMethod: resolvedPaymentMethod === 'hutang' ? 'hutang' : resolvedPaymentMethod === 'qris' ? 'qris' : 'tunai',
          discount: Math.max(0, (m.counterFee || 0) - effCounter) || undefined,
          status: 'sukses',
          note: `${m.note ? m.note + ' · ' : ''}Via Keranjang Besar ${invoiceNo}`.trim(),
          masterCartInvoiceNo: invoiceNo,
        };
        const createdLog = buildAtmMiniCreatedLog(
          baseAtmTx,
          shift.cashierName,
          `Via Keranjang Besar ${invoiceNo}`
        );
        createdAtmLogs.push(createdLog);
        return { ...baseAtmTx, activityLogs: [createdLog] };
      });
      setAtmMiniTransactions((prev) => [...newAtmTxs, ...prev]);
      if (createdAtmLogs.length > 0) {
        setTxActivityLogs((prev) => [...createdAtmLogs, ...prev].slice(0, 1000));
      }

      // Outbound transfer/topup reduces store's digital bank operational balance by nominal + bank admin
      const totalDigitalOut = atmItems.reduce(
        (sum, c) => sum + (c.metadata?.nominal || 0) + (c.metadata?.adminEdcFee || 0),
        0
      );
      if (totalDigitalOut > 0) {
        setDigitalBalance((prev) => Math.max(0, prev - totalDigitalOut));
      }
    }

    // 2. Auto-journal to Cash Ledger & Real-Time Sync
    const txPrefix = isMasterCart ? 'Penjualan Keranjang Besar' : 'Penjualan Kasir';
    const txSyncTitle = isMasterCart
      ? (isPartial ? 'Keranjang Besar (Bayar Sebagian DP)' : `Keranjang Besar (${cart.length} item)`)
      : (isPartial ? 'Kasir (Bayar Sebagian DP)' : `Penjualan Kasir (${cart.length} item)`);

    if (actualPaid > 0) {
      if (paymentMethod === 'tunai' || isPartial) {
        const newRunning = drawerCashBalance + actualPaid;
        const newMutation: CashMutation = {
          id: `mut-${Date.now()}`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'penjualan_pos',
          description: isPartial
            ? `${txPrefix} (Bayar Sebagian) ${invoiceNo} (${cart.length} item) - Diterima Rp ${actualPaid.toLocaleString('id-ID')}, Sisa Kasbon Rp ${remainingDebt.toLocaleString('id-ID')}`
            : `${txPrefix} ${invoiceNo} (${cart.length} item: ${cart
                .map((i) => `${i.product.name.slice(0, 15)}..x${i.quantity}`)
                .join(', ')})`,
          amount: actualPaid,
          paymentMethod: 'tunai',
          runningCashBalance: newRunning,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [newMutation, ...prev]);

        setLastSyncEvent({
          id: `sync-${Date.now()}`,
          timestamp: nowTime,
          source: 'kasir',
          actionTitle: txSyncTitle,
          customerName: customerName.trim() || 'Pelanggan',
          drawerCashDelta: actualPaid,
          digitalBalanceDelta: 0,
          note: `Struk ${invoiceNo} · Masuk Kas Fisik Laci +Rp ${actualPaid.toLocaleString('id-ID')}${remainingDebt > 0 ? ` (Sisa Kasbon Rp ${remainingDebt.toLocaleString('id-ID')})` : ''}`,
        });
      } else if (paymentMethod === 'qris' || paymentMethod === 'transfer') {
        const methodUpper = paymentMethod === 'qris' ? 'QRIS' : 'Transfer Bank';
        const newMutation: CashMutation = {
          id: `mut-${Date.now()}`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'penjualan_pos',
          description: `${txPrefix} ${methodUpper} ${invoiceNo} (${cart.length} item)`,
          amount: actualPaid,
          paymentMethod: 'non_tunai',
          runningCashBalance: drawerCashBalance,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [newMutation, ...prev]);
        setDigitalBalance((prev) => prev + actualPaid);

        setLastSyncEvent({
          id: `sync-${Date.now()}`,
          timestamp: nowTime,
          source: 'kasir',
          actionTitle: `${txPrefix} ${methodUpper} (${cart.length} item)`,
          customerName: customerName.trim() || 'Pelanggan Umum',
          drawerCashDelta: 0,
          digitalBalanceDelta: actualPaid,
          note: `Struk ${invoiceNo} · Masuk Saldo Digital ${methodUpper} +Rp ${actualPaid.toLocaleString('id-ID')}`,
        });
      }
    }

    // 3. If there is remaining debt (Kasbon / Hutang), record directly into Debt Ledger
    if (remainingDebt > 0) {
      const newDebt: DebtRecord = {
        id: `dbt-${Date.now()}`,
        invoiceOrRef: invoiceNo,
        date: new Date().toISOString().slice(0, 10),
        customerName: customerName.trim() || 'Pelanggan Kasbon',
        customerPhone: customerPhone?.trim() || '-',
        totalAmount: finalTotal,
        paidAmount: actualPaid,
        remainingAmount: remainingDebt,
        dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), // default 7 days
        status: actualPaid > 0 ? 'cicilan' : 'belum_lunas',
        note: note?.trim() || (actualPaid > 0
          ? `Kasbon Sisa ${txPrefix} ${invoiceNo} (Sudah bayar Rp ${actualPaid.toLocaleString('id-ID')})`
          : `Kasbon ${txPrefix} ${invoiceNo}`),
      };
      setDebts((prev) => [newDebt, ...prev]);

      if (actualPaid === 0) {
        setLastSyncEvent({
          id: `sync-${Date.now()}`,
          timestamp: nowTime,
          source: 'kasir',
          actionTitle: `Kasbon Penuh ${txPrefix} (${cart.length} item)`,
          customerName: customerName.trim() || 'Pelanggan Kasbon',
          drawerCashDelta: 0,
          digitalBalanceDelta: 0,
          note: `Struk ${invoiceNo} · Kasbon Rp ${finalTotal.toLocaleString('id-ID')} dicatat ke Buku Piutang`,
        });
      }
    }

    // 4. Save transaction
    setTransactions((prev) => [newTx, ...prev]);
    clearCart();

    // 5. Open thermal receipt modal
    setReceiptData(newTx);
    setIsReceiptModalOpen(true);

    return newTx;
  };

  // Agency Transfer auto-journaling
  const recordAgencyTransaction = (
    type: AgencyTransaction['type'],
    provider: string,
    targetNumber: string,
    customerName: string,
    nominal: number,
    bankAdminFee: number,
    counterFee: number,
    note?: string
  ): AgencyTransaction => {
    const refNo = `AG-${Date.now().toString().slice(-6)}`;
    const totalPaid = nominal + bankAdminFee + counterFee;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const newAgTx: AgencyTransaction = {
      id: `ag-${Date.now()}`,
      refNo,
      date: new Date().toLocaleString('id-ID'),
      type,
      provider,
      targetNumber,
      customerName: customerName.trim() || 'Pelanggan Agen',
      nominal,
      bankAdminFee,
      counterFee,
      totalCustomerPaid: totalPaid,
      paymentMethod: 'tunai',
      status: 'sukses',
      note,
    };

    setAgencyTransactions((prev) => [newAgTx, ...prev]);

    // Uang masuk fisik ke laci kasir: catat seluruh nominal uang tunai yang diterima (pokok + admin/jasa)
    const newRunning = drawerCashBalance + totalPaid;
    const mutation: CashMutation = {
      id: `mut-${Date.now()}`,
      timestamp: nowTime,
      type: 'masuk',
      category: 'jasa_transfer',
      description: `Terima Tunai Agen ${type.replace('_', ' ').toUpperCase()} ${provider} [${refNo}] (${customerName}) - Nominal Rp ${nominal.toLocaleString('id-ID')} + Admin/Jasa Rp ${(bankAdminFee + counterFee).toLocaleString('id-ID')}`,
      amount: totalPaid,
      paymentMethod: 'tunai',
      runningCashBalance: newRunning,
      recordedBy: shift.cashierName,
    };
    setMutations((prev) => [mutation, ...prev]);

    // Real-Time Inter-Module Sync for Agency Transaction
    const digitalOut = nominal + bankAdminFee;
    setDigitalBalance((prev) => Math.max(0, prev - digitalOut));
    setLastSyncEvent({
      id: `sync-${Date.now()}`,
      timestamp: nowTime,
      source: 'atm_mini',
      actionTitle: `Agen ${type.replace('_', ' ').toUpperCase()} ${provider}`,
      customerName: customerName.trim() || 'Pelanggan Agen',
      drawerCashDelta: totalPaid,
      digitalBalanceDelta: -digitalOut,
      note: `Ref: ${refNo} · Terima Fisik Kas: +Rp ${totalPaid.toLocaleString('id-ID')} | Saldo Bank Berkurang: -Rp ${digitalOut.toLocaleString('id-ID')}`,
    });

    setReceiptData(newAgTx);
    setIsReceiptModalOpen(true);

    return newAgTx;
  };

  // Sequence counter for collision-free batch IDs
  const batchSeqRef = React.useRef(0);
  const nextSeq = () => {
    batchSeqRef.current = (batchSeqRef.current + 1) % 10000;
    return batchSeqRef.current;
  };

  // ATM Mini (EDC) auto-journaling
  const recordAtmMiniTransaction = (
    type: AtmMiniTransaction['type'],
    bankName: string,
    cardType: AtmMiniTransaction['cardType'],
    cardNumberMasked: string,
    customerName: string,
    nominal: number,
    adminEdcFee: number,
    counterFee: number,
    targetAccountOrPhone?: string,
    note?: string,
    paymentMethod: 'tunai' | 'qris' | 'hutang' = 'tunai',
    customerPhone?: string,
    dueDate?: string,
    adminDeductionType: 'tambah_transfer' | 'potong_tunai' | 'tunai_konter' = 'tambah_transfer',
    discount?: number,
    paidAmount?: number,
    options?: { suppressReceiptModal?: boolean; cashBalanceOffset?: number }
  ): AtmMiniTransaction => {
    const seq = nextSeq();
    const baseDrawerCash = drawerCashBalance + (options?.cashBalanceOffset ?? 0);
    const traceNo = Math.floor(100000 + Math.random() * 900000).toString();
    const approvalCode = `APPR-${Math.floor(100000 + Math.random() * 900000)}`;
    const totalAdmin = adminEdcFee + counterFee;
    const isPotongTunai = type === 'tarik_tunai_atm' && adminDeductionType === 'potong_tunai';
    const isTunaiKonter = type === 'tarik_tunai_atm' && adminDeductionType === 'tunai_konter';

    const totalDebited = isPotongTunai || isTunaiKonter ? nominal : nominal + totalAdmin;
    const cashHandedOrReceived =
      type === 'tarik_tunai_atm'
        ? (isPotongTunai ? Math.max(0, nominal - totalAdmin) : nominal)
        : totalDebited;

    const counterCollectionTarget = isTunaiKonter ? totalAdmin : totalDebited;
    const isPartial =
      paidAmount !== undefined && paidAmount > 0 && paidAmount < counterCollectionTarget;
    const actualPaid = isPartial
      ? paidAmount
      : paymentMethod === 'hutang'
      ? 0
      : counterCollectionTarget;
    const remainingDebt = isPartial
      ? Math.max(0, counterCollectionTarget - actualPaid)
      : paymentMethod === 'hutang'
      ? counterCollectionTarget
      : 0;

    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const newTx: AtmMiniTransaction = {
      id: `atm-${Date.now()}-${seq}`,
      terminalId: 'EDC-JUFAT-01',
      traceNo,
      approvalCode,
      date: new Date().toLocaleString('id-ID'),
      type,
      bankName,
      cardType,
      cardNumberMasked,
      customerName: customerName.trim() || 'Nasabah EDC',
      targetAccountOrPhone,
      nominal,
      adminEdcFee,
      counterFee,
      totalDebited,
      cashHandedOrReceived,
      paymentMethod: isPartial ? 'hutang' : paymentMethod,
      paidAmount: isPartial ? actualPaid : undefined,
      remainingDebt: remainingDebt > 0 ? remainingDebt : undefined,
      isPartialPayment: isPartial && remainingDebt > 0,
      dueDate: remainingDebt > 0 ? (dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)) : undefined,
      adminDeductionType: type === 'tarik_tunai_atm' ? adminDeductionType : undefined,
      discount: discount && discount > 0 ? discount : undefined,
      status: 'sukses',
      note,
    };

    const createdAtmLog = buildAtmMiniCreatedLog(newTx, shift.cashierName);
    newTx.activityLogs = [createdAtmLog];

    setAtmMiniTransactions((prev) => [newTx, ...prev]);
    setTxActivityLogs((prev) => [createdAtmLog, ...prev].slice(0, 1000));

    // 1. If Kasbon (Hutang) or Partial Payment, record into Debt Ledger
    if (remainingDebt > 0) {
      const newDebt: DebtRecord = {
        id: `dbt-${Date.now()}-${seq}`,
        invoiceOrRef: `EDC-${traceNo}`,
        date: new Date().toISOString().slice(0, 10),
        customerName: customerName.trim() || 'Nasabah EDC',
        customerPhone: customerPhone?.trim() || targetAccountOrPhone || '-',
        totalAmount: counterCollectionTarget,
        paidAmount: actualPaid,
        remainingAmount: remainingDebt,
        dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        status: actualPaid > 0 ? 'cicilan' : 'belum_lunas',
        note: isTunaiKonter
          ? isPartial
            ? `Kasbon Sisa Admin Tarik Tunai [${bankName}] Ref:${traceNo} (Bayar Admin Tunai Rp ${actualPaid.toLocaleString('id-ID')})${note ? ' - ' + note : ''}`
            : `Kasbon Admin Tarik Tunai [${bankName}] Ref:${traceNo}${note ? ' - ' + note : ''}`
          : isPartial
          ? `Kasbon Sisa Mini ATM ${type.replace(/_/g, ' ').toUpperCase()} [${bankName}] Ref:${traceNo} (DP Rp ${actualPaid.toLocaleString('id-ID')})${note ? ' - ' + note : ''}`
          : `Kasbon Mini ATM ${type.replace(/_/g, ' ').toUpperCase()} [${bankName}] Ref:${traceNo}${note ? ' - ' + note : ''}`,
      };
      setDebts((prev) => [newDebt, ...prev]);
    }

    // 2. Auto-Journaling Kas Laci & Inter-Module Synchronization:
    if (type === 'tarik_tunai_atm') {
      const cashOutFromDrawer = cashHandedOrReceived;
      const channelLabel =
        cardType === 'E-Wallet' || cardType === 'M-Banking' || cardType === 'QRIS'
          ? cardType
          : 'EDC';

      const mutationKeluar: CashMutation = {
        id: `mut-${Date.now()}-${seq}-out`,
        timestamp: nowTime,
        type: 'keluar',
        category: 'jasa_transfer',
        description: isTunaiKonter
          ? `Tarik Tunai ${channelLabel} ${bankName} [${traceNo}] (${customerName}) - Diserahkan pokok Rp ${cashOutFromDrawer.toLocaleString('id-ID')} (Admin Rp ${totalAdmin.toLocaleString('id-ID')} bayar tunai di konter)`
          : isPotongTunai
          ? `Tarik Tunai ${channelLabel} ${bankName} [${traceNo}] (${customerName}) - Admin Rp ${totalAdmin.toLocaleString('id-ID')} dipotong tunai (Diserahkan Rp ${cashOutFromDrawer.toLocaleString('id-ID')})`
          : `Tarik Tunai ${channelLabel} ${bankName} [${traceNo}] (${customerName}) - Nasabah kirim Rp ${totalDebited.toLocaleString('id-ID')} (Diserahkan Rp ${cashOutFromDrawer.toLocaleString('id-ID')})`,
        amount: cashOutFromDrawer,
        paymentMethod: 'tunai',
        runningCashBalance: baseDrawerCash - cashOutFromDrawer,
        recordedBy: shift.cashierName,
      };

      if (isTunaiKonter) {
        if (paymentMethod === 'qris') {
          const mutationAdminNonTunai: CashMutation = {
            id: `mut-${Date.now()}-${seq}-fee`,
            timestamp: nowTime,
            type: 'masuk',
            category: 'jasa_transfer',
            description: `Admin Tarik Tunai ${channelLabel} ${bankName} [${traceNo}] via QRIS (${customerName})`,
            amount: totalAdmin,
            paymentMethod: 'non_tunai',
            runningCashBalance: baseDrawerCash - cashOutFromDrawer,
            recordedBy: shift.cashierName,
          };
          setMutations((prev) => [mutationKeluar, mutationAdminNonTunai, ...prev]);
          setDigitalBalance((prev) => prev + totalDebited + totalAdmin);

          setLastSyncEvent({
            id: `sync-${Date.now()}-${seq}`,
            timestamp: nowTime,
            source: 'atm_mini',
            actionTitle: `Tarik Tunai ${channelLabel} ${bankName} (Admin QRIS)`,
            customerName: customerName.trim() || 'Nasabah',
            drawerCashDelta: -cashOutFromDrawer,
            digitalBalanceDelta: totalDebited + totalAdmin,
            note: `Ref: ${traceNo} · Kas Laci: -Rp ${cashOutFromDrawer.toLocaleString('id-ID')} | Saldo Digital Bank: +Rp ${(totalDebited + totalAdmin).toLocaleString('id-ID')}`,
          });
        } else {
          const cashAdminMasukLaci = actualPaid;
          const mutationsToAdd: CashMutation[] = [];

          if (cashAdminMasukLaci > 0) {
            const mutationAdminTunaiMasuk: CashMutation = {
              id: `mut-${Date.now()}-${seq}-adm`,
              timestamp: nowTime,
              type: 'masuk',
              category: 'jasa_transfer',
              description: isPartial
                ? `Admin Tunai (Bayar Sebagian) Tarik Tunai ${channelLabel} ${bankName} [${traceNo}] (${customerName}) - Masuk Uang Laci Rp ${cashAdminMasukLaci.toLocaleString('id-ID')}, Sisa Kasbon Rp ${remainingDebt.toLocaleString('id-ID')}`
                : `Bayar Admin Tunai Tarik Tunai ${channelLabel} ${bankName} [${traceNo}] (${customerName}) - Masuk Uang Laci (EDC/App Rp ${adminEdcFee.toLocaleString('id-ID')} + Jasa Rp ${counterFee.toLocaleString('id-ID')})`,
              amount: cashAdminMasukLaci,
              paymentMethod: 'tunai',
              runningCashBalance: baseDrawerCash - cashOutFromDrawer + cashAdminMasukLaci,
              recordedBy: shift.cashierName,
            };
            mutationsToAdd.push(mutationAdminTunaiMasuk);
          }

          mutationsToAdd.push(mutationKeluar);
          setMutations((prev) => [...mutationsToAdd, ...prev]);
          setDigitalBalance((prev) => prev + totalDebited);

          const netDrawerDelta = cashAdminMasukLaci - cashOutFromDrawer;
          setLastSyncEvent({
            id: `sync-${Date.now()}-${seq}`,
            timestamp: nowTime,
            source: 'atm_mini',
            actionTitle: `Tarik Tunai ${channelLabel} ${bankName} (Admin Tunai Konter)`,
            customerName: customerName.trim() || 'Nasabah',
            drawerCashDelta: netDrawerDelta,
            digitalBalanceDelta: totalDebited,
            note:
              cashAdminMasukLaci > 0
                ? `Ref: ${traceNo} · Uang Tarikan: -Rp ${cashOutFromDrawer.toLocaleString('id-ID')} & Admin Masuk Laci: +Rp ${cashAdminMasukLaci.toLocaleString('id-ID')} (Net Laci ${netDrawerDelta >= 0 ? '+' : '-'}Rp ${Math.abs(netDrawerDelta).toLocaleString('id-ID')}) | Digital: +Rp ${totalDebited.toLocaleString('id-ID')}`
                : `Ref: ${traceNo} · Uang Tarikan: -Rp ${cashOutFromDrawer.toLocaleString('id-ID')} (Admin Kasbon Rp ${remainingDebt.toLocaleString('id-ID')}) | Digital: +Rp ${totalDebited.toLocaleString('id-ID')}`,
          });
        }
      } else {
        const mutationLaba: CashMutation = {
          id: `mut-${Date.now()}-${seq}-fee`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'jasa_transfer',
          description: `Laba Jasa Tarik Tunai ${channelLabel} ${bankName} [${traceNo}] (${customerName})`,
          amount: counterFee,
          paymentMethod: 'non_tunai',
          runningCashBalance: baseDrawerCash - cashOutFromDrawer,
          recordedBy: shift.cashierName,
        };

        setMutations((prev) => [mutationKeluar, mutationLaba, ...prev]);
        setDigitalBalance((prev) => prev + totalDebited);

        setLastSyncEvent({
          id: `sync-${Date.now()}-${seq}`,
          timestamp: nowTime,
          source: 'atm_mini',
          actionTitle: `Tarik Tunai ${channelLabel} ${bankName}`,
          customerName: customerName.trim() || 'Nasabah EDC',
          drawerCashDelta: -cashOutFromDrawer,
          digitalBalanceDelta: totalDebited,
          note: `Ref: ${traceNo} · Kas Laci: -Rp ${cashOutFromDrawer.toLocaleString('id-ID')} | Saldo Digital Bank: +Rp ${totalDebited.toLocaleString('id-ID')}`,
        });
      }
    } else {
      const serviceName =
        type === 'transfer_atm'
          ? 'Transfer EDC'
          : type === 'topup_ewallet_atm'
          ? 'Top Up E-Wallet'
          : type === 'mbanking_atm'
          ? 'Mobile Banking'
          : type === 'qris_atm'
          ? 'Sistem QRIS'
          : 'Layanan EDC';

      if (paymentMethod === 'tunai' || (isPartial && actualPaid > 0)) {
        const fullCashReceived = actualPaid;
        const newRunning = baseDrawerCash + fullCashReceived;
        const mutation: CashMutation = {
          id: `mut-${Date.now()}-${seq}`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'jasa_transfer',
          description: isPartial
            ? `Terima Tunai (Bayar Sebagian) ${serviceName} ${bankName} [${traceNo}] (${customerName}) - Diterima Rp ${actualPaid.toLocaleString('id-ID')}, Sisa Kasbon Rp ${remainingDebt.toLocaleString('id-ID')}`
            : `Terima Tunai ${serviceName} ${bankName} [${traceNo}] (${customerName}) - Nominal Rp ${nominal.toLocaleString('id-ID')} + Admin/Jasa Rp ${(adminEdcFee + counterFee).toLocaleString('id-ID')}`,
          amount: fullCashReceived,
          paymentMethod: 'tunai',
          runningCashBalance: newRunning,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mutation, ...prev]);

        const digitalOut = nominal + adminEdcFee;
        setDigitalBalance((prev) => Math.max(0, prev - digitalOut));

        setLastSyncEvent({
          id: `sync-${Date.now()}-${seq}`,
          timestamp: nowTime,
          source: 'atm_mini',
          actionTitle: `${serviceName} ${bankName}`,
          customerName: customerName.trim() || 'Nasabah EDC',
          drawerCashDelta: fullCashReceived,
          digitalBalanceDelta: -digitalOut,
          note: `Ref: ${traceNo} · Terima Tunai Laci: +Rp ${fullCashReceived.toLocaleString('id-ID')} | Saldo Bank Berkurang: -Rp ${digitalOut.toLocaleString('id-ID')}`,
        });
      } else if (paymentMethod === 'qris') {
        const mutation: CashMutation = {
          id: `mut-${Date.now()}-${seq}`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'jasa_transfer',
          description: `Laba Jasa Mini ATM via QRIS ${serviceName} ${bankName} [${traceNo}] (${customerName})`,
          amount: counterFee,
          paymentMethod: 'non_tunai',
          runningCashBalance: baseDrawerCash,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mutation, ...prev]);
        setDigitalBalance((prev) => prev + counterFee);

        setLastSyncEvent({
          id: `sync-${Date.now()}-${seq}`,
          timestamp: nowTime,
          source: 'atm_mini',
          actionTitle: `${serviceName} ${bankName} (QRIS)`,
          customerName: customerName.trim() || 'Nasabah EDC',
          drawerCashDelta: 0,
          digitalBalanceDelta: counterFee,
          note: `Ref: ${traceNo} · Laba Jasa Non-Tunai Masuk Digital +Rp ${counterFee.toLocaleString('id-ID')}`,
        });
      }
    }

    if (!options?.suppressReceiptModal) {
      setReceiptData(newTx);
      setIsReceiptModalOpen(true);
    }

    return newTx;
  };

  // PPOB auto-journaling
  const recordPPOBTransaction = (
    category: PPOBTransaction['category'],
    provider: string,
    targetNumber: string,
    packageName: string,
    hpp: number,
    sellingPrice: number,
    customerName: string,
    paymentMethod: 'tunai' | 'qris' | 'hutang' = 'tunai',
    customerPhone?: string,
    dueDate?: string,
    note?: string,
    discount?: number,
    options?: { suppressReceiptModal?: boolean; cashBalanceOffset?: number }
  ): PPOBTransaction => {
    const seq = nextSeq();
    const baseDrawerCash = drawerCashBalance + (options?.cashBalanceOffset ?? 0);
    const refNo = `PPOB-${Date.now().toString().slice(-4)}${String(seq).padStart(2, '0')}`;
    const profit = sellingPrice - hpp;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const newTx: PPOBTransaction = {
      id: `ppob-${Date.now()}-${seq}`,
      refNo,
      date: new Date().toLocaleString('id-ID'),
      category,
      provider,
      targetNumber,
      packageName,
      hpp,
      sellingPrice,
      discount: discount && discount > 0 ? discount : undefined,
      profit,
      customerName: customerName || 'Pelanggan PPOB',
      paymentMethod,
      remainingDebt: paymentMethod === 'hutang' ? sellingPrice : undefined,
      paidAmount: paymentMethod === 'hutang' ? 0 : undefined,
      dueDate:
        paymentMethod === 'hutang'
          ? dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
          : undefined,
      status: 'sukses',
    };

    const createdPpobLog = buildPpobCreatedLog(newTx, shift.cashierName);
    newTx.activityLogs = [createdPpobLog];

    setPpobTransactions((prev) => [newTx, ...prev]);
    setTxActivityLogs((prev) => [createdPpobLog, ...prev].slice(0, 1000));

    // 1. If Kasbon (Hutang), immediately add to Debt Ledger
    if (paymentMethod === 'hutang') {
      const newDebt: DebtRecord = {
        id: `dbt-${Date.now()}-${seq}`,
        invoiceOrRef: refNo,
        date: new Date().toISOString().slice(0, 10),
        customerName: customerName.trim() || 'Pelanggan PPOB',
        customerPhone: customerPhone?.trim() || targetNumber || '-',
        totalAmount: sellingPrice,
        paidAmount: 0,
        remainingAmount: sellingPrice,
        dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        status: 'belum_lunas',
        note: note?.trim() || `Kasbon PPOB ${category.toUpperCase()} ${provider} ${packageName} (${targetNumber})`,
      };
      setDebts((prev) => [newDebt, ...prev]);
    } else if (paymentMethod === 'tunai' && sellingPrice > 0) {
      // Auto-journal into Cash Harian
      const mutation: CashMutation = {
        id: `mut-${Date.now()}-${seq}`,
        timestamp: nowTime,
        type: 'masuk',
        category: 'pulsa_ppob',
        description: `Penjualan ${category.toUpperCase()} ${provider} ${packageName} [${refNo}] (${targetNumber})`,
        amount: sellingPrice,
        paymentMethod: 'tunai',
        runningCashBalance: baseDrawerCash + sellingPrice,
        recordedBy: shift.cashierName,
      };
      setMutations((prev) => [mutation, ...prev]);
    } else if (paymentMethod === 'qris' && sellingPrice > 0) {
      // QRIS
      const mutation: CashMutation = {
        id: `mut-${Date.now()}-${seq}`,
        timestamp: nowTime,
        type: 'masuk',
        category: 'pulsa_ppob',
        description: `Penjualan QRIS ${category.toUpperCase()} ${provider} ${packageName} [${refNo}] (${targetNumber})`,
        amount: sellingPrice,
        paymentMethod: 'non_tunai',
        runningCashBalance: baseDrawerCash,
        recordedBy: shift.cashierName,
      };
      setMutations((prev) => [mutation, ...prev]);
    }

    if (!options?.suppressReceiptModal) {
      setReceiptData(newTx);
      setIsReceiptModalOpen(true);
    }

    return newTx;
  };

  // PPOB Package Management
  const addPPOBPackage = (pkgData: Omit<PPOBPackage, 'id'>): PPOBPackage => {
    const newPkg: PPOBPackage = {
      ...pkgData,
      id: `pkg-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    };
    setPpobPackages((prev) => [...prev, newPkg]);
    return newPkg;
  };

  const updatePPOBPackage = (updatedPkg: PPOBPackage) => {
    setPpobPackages((prev) =>
      prev.map((p) => (p.id === updatedPkg.id ? updatedPkg : p))
    );
  };

  const deletePPOBPackage = (id: string) => {
    setPpobPackages((prev) => prev.filter((p) => p.id !== id));
  };

  const updatePPOBTransaction = (updatedTx: PPOBTransaction) => {
    const existing = ppobTransactions.find((t) => t.id === updatedTx.id);
    if (!existing) return;

    const normalizedNext: PPOBTransaction = {
      ...updatedTx,
      profit: updatedTx.sellingPrice - updatedTx.hpp,
    };
    const newLogs = diffPpobTransactionLogs(existing, normalizedNext, shift.cashierName);
    const mergedTx: PPOBTransaction = {
      ...normalizedNext,
      activityLogs:
        newLogs.length > 0
          ? [...newLogs, ...(existing.activityLogs || [])]
          : existing.activityLogs,
    };

    setPpobTransactions((prev) => prev.map((t) => (t.id === updatedTx.id ? mergedTx : t)));
    if (newLogs.length > 0) {
      setTxActivityLogs((prev) => [...newLogs, ...prev].slice(0, 1000));
    }
  };

  const updateAtmMiniTransaction = (updatedTx: AtmMiniTransaction) => {
    const existing = atmMiniTransactions.find((t) => t.id === updatedTx.id);
    if (!existing) return;

    const totalAdmin = updatedTx.adminEdcFee + updatedTx.counterFee;
    const isPotong =
      updatedTx.type === 'tarik_tunai_atm' && updatedTx.adminDeductionType === 'potong_tunai';
    const isTunaiKonter =
      updatedTx.type === 'tarik_tunai_atm' && updatedTx.adminDeductionType === 'tunai_konter';
    const recalculatedTotalDebited =
      isPotong || isTunaiKonter ? updatedTx.nominal : updatedTx.nominal + totalAdmin;
    const recalculatedCash =
      updatedTx.type === 'tarik_tunai_atm'
        ? isPotong
          ? Math.max(0, updatedTx.nominal - totalAdmin)
          : updatedTx.nominal
        : recalculatedTotalDebited;

    const normalizedNext: AtmMiniTransaction = {
      ...updatedTx,
      totalDebited: recalculatedTotalDebited,
      cashHandedOrReceived: recalculatedCash,
    };

    const newLogs = diffAtmMiniTransactionLogs(existing, normalizedNext, shift.cashierName);
    const mergedTx: AtmMiniTransaction = {
      ...normalizedNext,
      activityLogs:
        newLogs.length > 0
          ? [...newLogs, ...(existing.activityLogs || [])]
          : existing.activityLogs,
    };

    setAtmMiniTransactions((prev) => prev.map((t) => (t.id === updatedTx.id ? mergedTx : t)));
    if (newLogs.length > 0) {
      setTxActivityLogs((prev) => [...newLogs, ...prev].slice(0, 1000));
    }
  };

  const deletePPOBTransaction = (id: string) => {
    const target = ppobTransactions.find((t) => t.id === id);
    if (target) {
      const delLog = buildTransactionDeletedActivityLog({
        txId: target.id,
        refNo: target.refNo,
        domain: 'ppob',
        label: `${target.packageName} (${target.targetNumber})`,
        amount: target.sellingPrice,
        actor: shift.cashierName,
        reason: 'Dihapus dari riwayat PPOB',
      });
      setTxActivityLogs((prev) => [delLog, ...prev].slice(0, 1000));
    }
    setPpobTransactions((prev) => prev.filter((t) => t.id !== id));
  };

  const revertPPOBTransaction = (id: string): boolean => {
    const target = ppobTransactions.find((t) => t.id === id);
    if (!target) return false;

    const delLog = buildTransactionDeletedActivityLog({
      txId: target.id,
      refNo: target.refNo,
      domain: 'ppob',
      label: `${target.packageName} (${target.targetNumber})`,
      amount: target.sellingPrice,
      actor: shift.cashierName,
      reason: 'Dibatalkan & mutasi kas/kasbon dikembalikan',
    });
    setTxActivityLogs((prev) => [delLog, ...prev].slice(0, 1000));

    setPpobTransactions((prev) => prev.filter((t) => t.id !== id));
    setDebts((prev) => prev.filter((d) => d.invoiceOrRef !== target.refNo));
    setMutations((prev) =>
      prev.filter((m) => {
        if (m.category !== 'pulsa_ppob') return true;
        if (m.description.includes(`[${target.refNo}]`)) return false;
        // Fallback match for legacy PPOB records without [refNo]
        if (
          target.targetNumber &&
          m.description.includes(`(${target.targetNumber})`) &&
          m.amount === target.sellingPrice &&
          m.description.includes(target.packageName)
        ) {
          return false;
        }
        return true;
      })
    );
    return true;
  };

  const revertAtmMiniTransaction = (id: string): boolean => {
    const target = atmMiniTransactions.find((t) => t.id === id);
    if (!target) return false;

    const delLog = buildTransactionDeletedActivityLog({
      txId: target.id,
      refNo: `EDC-${target.traceNo}`,
      domain: 'atm_mini',
      label: `${target.bankName} (${target.customerName})`,
      amount: target.nominal,
      actor: shift.cashierName,
      reason: 'Dibatalkan & mutasi kas/saldo digital dikembalikan',
    });
    setTxActivityLogs((prev) => [delLog, ...prev].slice(0, 1000));

    setAtmMiniTransactions((prev) => prev.filter((t) => t.id !== id));
    setDebts((prev) => prev.filter((d) => d.invoiceOrRef !== `EDC-${target.traceNo}`));
    setMutations((prev) =>
      prev.filter((m) => !(m.category === 'jasa_transfer' && m.description.includes(`[${target.traceNo}]`)))
    );

    const totalAdmin = target.adminEdcFee + target.counterFee;
    const isTunaiKonter =
      target.type === 'tarik_tunai_atm' && target.adminDeductionType === 'tunai_konter';

    if (target.type === 'tarik_tunai_atm') {
      const revertDigital =
        target.totalDebited + (isTunaiKonter && target.paymentMethod === 'qris' ? totalAdmin : 0);
      setDigitalBalance((prev) => Math.max(0, prev - revertDigital));
    } else if (
      target.paymentMethod === 'tunai' ||
      (target.isPartialPayment && (target.paidAmount || 0) > 0)
    ) {
      const digitalOut = target.nominal + target.adminEdcFee;
      setDigitalBalance((prev) => prev + digitalOut);
    } else if (target.paymentMethod === 'qris') {
      setDigitalBalance((prev) => Math.max(0, prev - target.counterFee));
    }

    return true;
  };

  // Service HP Management
  const addServiceTicket = (
    ticketData: Omit<ServiceTicket, 'id' | 'dateIn'>,
    paymentMethod: 'tunai' | 'qris' | 'hutang' = 'tunai',
    dueDate?: string
  ): ServiceTicket => {
    const id = `SRV-2026-${Math.floor(100 + Math.random() * 900)}`;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const newTicket: ServiceTicket = {
      ...ticketData,
      id,
      dateIn: new Date().toLocaleString('id-ID'),
    };

    setServices((prev) => [newTicket, ...prev]);

    // 1. If Kasbon from start, immediately record to Debt Ledger!
    if (paymentMethod === 'hutang') {
      const debtAmount = newTicket.totalCost - newTicket.downPayment;
      const newDebt: DebtRecord = {
        id: `dbt-${Date.now()}`,
        invoiceOrRef: id,
        date: new Date().toISOString().slice(0, 10),
        customerName: newTicket.customerName.trim() || 'Pelanggan Servis',
        customerPhone: newTicket.customerPhone || '-',
        totalAmount: newTicket.totalCost,
        paidAmount: newTicket.downPayment,
        remainingAmount: debtAmount,
        dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        status: newTicket.downPayment > 0 ? 'cicilan' : 'belum_lunas',
        note: `Kasbon Servis HP ${id} (${newTicket.deviceModel} - ${newTicket.problemDescription})`,
      };
      setDebts((prev) => [newDebt, ...prev]);
    }

    // 2. If down payment is given and not hutang, auto journal to Cash or Non-tunai
    if (newTicket.downPayment > 0 && paymentMethod !== 'hutang') {
      const mutation: CashMutation = {
        id: `mut-${Date.now()}`,
        timestamp: nowTime,
        type: 'masuk',
        category: 'service_hp',
        description: `DP Service ${id} (${newTicket.deviceModel} - ${newTicket.customerName})`,
        amount: newTicket.downPayment,
        paymentMethod: paymentMethod === 'tunai' ? 'tunai' : 'non_tunai',
        runningCashBalance:
          paymentMethod === 'tunai'
            ? drawerCashBalance + newTicket.downPayment
            : drawerCashBalance,
        recordedBy: shift.cashierName,
      };
      setMutations((prev) => [mutation, ...prev]);
    }

    setReceiptData(newTicket);
    setIsReceiptModalOpen(true);

    return newTicket;
  };

  const updateServiceStatus = (
    id: string,
    newStatus: ServiceTicket['status'],
    paymentMethod: 'tunai' | 'qris' | 'hutang' = 'tunai',
    dueDate?: string,
    customerPhone?: string,
    note?: string,
    partialPaidAmount?: number
  ) => {
    setServices((prev) =>
      prev.map((s) => {
        if (s.id === id) {
          const wasNotDiambil = s.status !== 'diambil';
          const isNowDiambil = newStatus === 'diambil';

          if (wasNotDiambil && isNowDiambil) {
            const remaining = Math.max(0, s.totalCost - s.downPayment);
            if (remaining > 0) {
              const nowTime = new Date().toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              });

              const isPartial = partialPaidAmount !== undefined && partialPaidAmount < remaining && partialPaidAmount >= 0;
              const actualPaid = isPartial ? partialPaidAmount : (paymentMethod === 'hutang' ? 0 : remaining);
              const debtRemaining = Math.max(0, remaining - actualPaid);

              // 1. Catat kas masuk jika ada nominal yang dibayar
              if (actualPaid > 0) {
                if (paymentMethod === 'tunai' || isPartial) {
                  const mutation: CashMutation = {
                    id: `mut-${Date.now()}`,
                    timestamp: nowTime,
                    type: 'masuk',
                    category: 'service_hp',
                    description: isPartial
                      ? `Pelunasan Servis Sebagian ${s.id} (${s.deviceModel} - ${s.customerName}) - Diterima Rp ${actualPaid.toLocaleString('id-ID')}, Sisa Kasbon Rp ${debtRemaining.toLocaleString('id-ID')}`
                      : `Pelunasan Service ${s.id} (${s.deviceModel} - ${s.customerName})`,
                    amount: actualPaid,
                    paymentMethod: 'tunai',
                    runningCashBalance: drawerCashBalance + actualPaid,
                    recordedBy: shift.cashierName,
                  };
                  setMutations((prevMut) => [mutation, ...prevMut]);
                } else {
                  // QRIS
                  const mutation: CashMutation = {
                    id: `mut-${Date.now()}`,
                    timestamp: nowTime,
                    type: 'masuk',
                    category: 'service_hp',
                    description: `Pelunasan QRIS Service ${s.id} (${s.deviceModel} - ${s.customerName})`,
                    amount: actualPaid,
                    paymentMethod: 'non_tunai',
                    runningCashBalance: drawerCashBalance,
                    recordedBy: shift.cashierName,
                  };
                  setMutations((prevMut) => [mutation, ...prevMut]);
                  setDigitalBalance((p) => p + actualPaid);
                }
              }

              // 2. Jika ada sisa belum lunas, otomatis masuk kasbon / hutang
              if (debtRemaining > 0) {
                const newDebt: DebtRecord = {
                  id: `dbt-${Date.now()}`,
                  invoiceOrRef: s.id,
                  date: new Date().toISOString().slice(0, 10),
                  customerName: s.customerName.trim() || 'Pelanggan Servis',
                  customerPhone: customerPhone?.trim() || s.customerPhone || '-',
                  totalAmount: s.totalCost,
                  paidAmount: s.downPayment + actualPaid,
                  remainingAmount: debtRemaining,
                  dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
                  status: (s.downPayment + actualPaid) > 0 ? 'cicilan' : 'belum_lunas',
                  note: isPartial
                    ? `Kasbon Sisa Pelunasan Servis ${s.id} (${s.deviceModel})${note ? ' - ' + note : ''}`
                    : `Kasbon Pelunasan Servis HP ${s.id} (${s.deviceModel} - ${s.problemDescription})${note ? ' - ' + note : ''}`,
                };
                setDebts((prevDebts) => [newDebt, ...prevDebts]);
              }

              return {
                ...s,
                status: newStatus,
                downPayment: s.downPayment + actualPaid,
                remainingDebt: debtRemaining > 0 ? debtRemaining : undefined,
                isPartialPayment: debtRemaining > 0 && (s.downPayment + actualPaid) > 0,
                dueDate: debtRemaining > 0 ? (dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)) : undefined,
                dateCompleted: new Date().toLocaleString('id-ID'),
              };
            }
          }

          return {
            ...s,
            status: newStatus,
            dateCompleted:
              newStatus === 'selesai' || newStatus === 'diambil'
                ? new Date().toLocaleString('id-ID')
                : s.dateCompleted,
          };
        }
        return s;
      })
    );
  };

  const updateServiceTicket = (
    id: string,
    updates: {
      problemDescription?: string;
      sparepartCost: number;
      laborFee: number;
      discount?: number;
      technicianNote?: string;
      warrantyDays?: number;
      revisionReason?: string;
    }
  ): ServiceTicket | null => {
    const target = services.find((s) => s.id === id);
    if (!target) return null;

    const cleanSparepart = Math.max(0, Math.round(Number(updates.sparepartCost) || 0));
    const cleanLabor = Math.max(0, Math.round(Number(updates.laborFee) || 0));
    const cleanDiscount = Math.max(0, Math.round(Number(updates.discount) || 0));
    const nextTotal = Math.max(0, cleanSparepart + cleanLabor - cleanDiscount);
    const nextProblem =
      updates.problemDescription !== undefined
        ? updates.problemDescription.trim() || target.problemDescription
        : target.problemDescription;
    const nextNote =
      updates.technicianNote !== undefined ? updates.technicianNote.trim() : target.technicianNote;
    const nextWarranty =
      updates.warrantyDays !== undefined
        ? Math.max(0, Math.round(Number(updates.warrantyDays) || 0))
        : target.warrantyDays;

    const costChanged = nextTotal !== target.totalCost;
    const initialEstimatedCost =
      target.initialEstimatedCost !== undefined
        ? target.initialEstimatedCost
        : costChanged
        ? target.totalCost
        : undefined;

    const existingHistory = target.costRevisionHistory || [];
    const nextHistory =
      costChanged || (updates.revisionReason && updates.revisionReason.trim().length > 0)
        ? [
            ...existingHistory,
            {
              date: new Date().toLocaleString('id-ID'),
              reason:
                updates.revisionReason?.trim() ||
                'Penyesuaian estimasi biaya setelah pemeriksaan teknisi',
              prevTotal: target.totalCost,
              newTotal: nextTotal,
              addedAmount: nextTotal - target.totalCost,
            },
          ]
        : existingHistory;

    const nextRemainingDebt =
      target.remainingDebt !== undefined
        ? Math.max(0, nextTotal - target.downPayment)
        : undefined;

    const updatedTicket: ServiceTicket = {
      ...target,
      problemDescription: nextProblem,
      sparepartCost: cleanSparepart,
      laborFee: cleanLabor,
      discount: cleanDiscount > 0 ? cleanDiscount : undefined,
      totalCost: nextTotal,
      technicianNote: nextNote || undefined,
      warrantyDays: nextWarranty,
      initialEstimatedCost,
      costRevisionHistory: nextHistory.length > 0 ? nextHistory : undefined,
      remainingDebt: nextRemainingDebt && nextRemainingDebt > 0 ? nextRemainingDebt : undefined,
    };

    setServices((prev) => prev.map((s) => (s.id === id ? updatedTicket : s)));

    // Sync unpaid DebtRecord if any exists for this service ticket
    setDebts((prevDebts) =>
      prevDebts.map((d) => {
        if (d.invoiceOrRef === id && d.status !== 'lunas') {
          const rem = Math.max(0, nextTotal - d.paidAmount);
          const nextStatus = rem === 0 ? 'lunas' : d.paidAmount > 0 ? 'cicilan' : 'belum_lunas';
          return {
            ...d,
            totalAmount: nextTotal,
            remainingAmount: rem,
            status: nextStatus,
            paidOffAt: nextStatus === 'lunas' ? d.paidOffAt || new Date().toISOString() : undefined,
            note: updates.revisionReason?.trim()
              ? `${d.note} [Revisi: ${updates.revisionReason.trim()}]`
              : d.note,
          };
        }
        return d;
      })
    );

    // Sync matching item in Keranjang Besar if present
    setCart((prevCart) =>
      prevCart.map((item) => {
        if (item.itemType === 'service' && item.metadata?.serviceTicketId === id) {
          const rem = Math.max(0, nextTotal - updatedTicket.downPayment);
          return {
            ...item,
            product: {
              ...item.product,
              hpp: Math.max(0, cleanSparepart - updatedTicket.downPayment),
              price: rem,
            },
            subtotal: Math.max(0, rem - item.discount),
            metadata: {
              ...item.metadata,
              problemDescription: nextProblem,
              originalTotalCost: nextTotal,
            },
          };
        }
        return item;
      })
    );

    return updatedTicket;
  };

  const deleteServiceTicket = (id: string) => {
    setServices((prev) => prev.filter((s) => s.id !== id));
  };

  // Percetakan & Fotokopi Management
  const addPrintOrder = (
    orderData: Omit<PrintOrder, 'id' | 'date'>,
    dueDate?: string
  ): PrintOrder => {
    const id = `PRT-2026-${Math.floor(100 + Math.random() * 900)}`;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const newOrder: PrintOrder = {
      ...orderData,
      id,
      date: new Date().toLocaleString('id-ID'),
    };

    setPrintOrders((prev) => [newOrder, ...prev]);

    // 1. If payment method is hutang / kasbon, record debt directly
    const unpaidAmount =
      newOrder.paymentMethod === 'hutang'
        ? newOrder.totalAmount - newOrder.downPayment
        : newOrder.remainingAmount;

    if (newOrder.paymentMethod === 'hutang' || unpaidAmount > 0) {
      if (newOrder.paymentMethod === 'hutang') {
        const newDebt: DebtRecord = {
          id: `dbt-${Date.now()}`,
          invoiceOrRef: id,
          date: new Date().toISOString().slice(0, 10),
          customerName: newOrder.customerName.trim() || 'Pelanggan Percetakan',
          customerPhone: newOrder.customerPhone || '-',
          totalAmount: newOrder.totalAmount,
          paidAmount: newOrder.downPayment,
          remainingAmount: unpaidAmount,
          dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
          status: newOrder.downPayment > 0 ? 'cicilan' : 'belum_lunas',
          note: `Kasbon Percetakan Order ${id} (${newOrder.items
            .map((i) => `${i.serviceName} x${i.quantity}`)
            .join(', ')})`,
        };
        setDebts((prev) => [newDebt, ...prev]);
      }
    }

    // 2. If down payment is paid in cash, auto-journal to Cash Drawer
    if (newOrder.downPayment > 0) {
      const mutation: CashMutation = {
        id: `mut-${Date.now()}`,
        timestamp: nowTime,
        type: 'masuk',
        category: 'percetakan',
        description: `DP Order Percetakan ${id} (${newOrder.customerName})`,
        amount: newOrder.downPayment,
        paymentMethod: newOrder.paymentMethod === 'tunai' ? 'tunai' : 'non_tunai',
        runningCashBalance:
          newOrder.paymentMethod === 'tunai'
            ? drawerCashBalance + newOrder.downPayment
            : drawerCashBalance,
        recordedBy: shift.cashierName,
      };
      setMutations((prev) => [mutation, ...prev]);
    }

    setReceiptData(newOrder);
    setIsReceiptModalOpen(true);

    return newOrder;
  };

  const updatePrintOrderStatus = (
    id: string,
    newStatus: PrintOrderStatus,
    paymentMethod: 'tunai' | 'qris' | 'hutang' = 'tunai',
    dueDate?: string,
    customerPhone?: string,
    note?: string,
    partialPaidAmount?: number
  ) => {
    setPrintOrders((prev) =>
      prev.map((o) => {
        if (o.id === id) {
          const wasNotDiambil = o.status !== 'diambil';
          const isNowDiambil = newStatus === 'diambil';

          if (wasNotDiambil && isNowDiambil) {
            const remaining = Math.max(0, o.totalAmount - o.downPayment);
            if (remaining > 0) {
              const nowTime = new Date().toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              });

              const isPartial = partialPaidAmount !== undefined && partialPaidAmount < remaining && partialPaidAmount >= 0;
              const actualPaid = isPartial ? partialPaidAmount : (paymentMethod === 'hutang' ? 0 : remaining);
              const debtRemaining = Math.max(0, remaining - actualPaid);

              // 1. Catat kas masuk jika ada nominal dibayar
              if (actualPaid > 0) {
                if (paymentMethod === 'tunai' || isPartial) {
                  const mutation: CashMutation = {
                    id: `mut-${Date.now()}`,
                    timestamp: nowTime,
                    type: 'masuk',
                    category: 'percetakan',
                    description: isPartial
                      ? `Pelunasan Percetakan Sebagian ${o.id} (${o.customerName}) - Diterima Rp ${actualPaid.toLocaleString('id-ID')}, Sisa Kasbon Rp ${debtRemaining.toLocaleString('id-ID')}`
                      : `Pelunasan Percetakan ${o.id} (${o.customerName})`,
                    amount: actualPaid,
                    paymentMethod: 'tunai',
                    runningCashBalance: drawerCashBalance + actualPaid,
                    recordedBy: shift.cashierName,
                  };
                  setMutations((prevMut) => [mutation, ...prevMut]);
                } else {
                  const mutation: CashMutation = {
                    id: `mut-${Date.now()}`,
                    timestamp: nowTime,
                    type: 'masuk',
                    category: 'percetakan',
                    description: `Pelunasan QRIS Percetakan ${o.id} (${o.customerName})`,
                    amount: actualPaid,
                    paymentMethod: 'non_tunai',
                    runningCashBalance: drawerCashBalance,
                    recordedBy: shift.cashierName,
                  };
                  setMutations((prevMut) => [mutation, ...prevMut]);
                  setDigitalBalance((p) => p + actualPaid);
                }
              }

              // 2. Jika ada sisa belum lunas, otomatis masuk kasbon / hutang
              if (debtRemaining > 0) {
                const newDebt: DebtRecord = {
                  id: `dbt-${Date.now()}`,
                  invoiceOrRef: o.id,
                  date: new Date().toISOString().slice(0, 10),
                  customerName: o.customerName.trim() || 'Pelanggan Percetakan',
                  customerPhone: customerPhone?.trim() || o.customerPhone || '-',
                  totalAmount: o.totalAmount,
                  paidAmount: o.downPayment + actualPaid,
                  remainingAmount: debtRemaining,
                  dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
                  status: (o.downPayment + actualPaid) > 0 ? 'cicilan' : 'belum_lunas',
                  note: isPartial
                    ? `Kasbon Sisa Pelunasan Percetakan ${o.id} (${o.items.map((i) => i.serviceName).join(', ')})${note ? ' - ' + note : ''}`
                    : `Kasbon Pelunasan Percetakan ${o.id} (${o.items.map((i) => i.serviceName).join(', ')})${note ? ' - ' + note : ''}`,
                };
                setDebts((prevDebts) => [newDebt, ...prevDebts]);
              }

              return {
                ...o,
                status: newStatus,
                downPayment: o.downPayment + actualPaid,
                remainingAmount: debtRemaining,
                isPartialPayment: debtRemaining > 0 && (o.downPayment + actualPaid) > 0,
                dueDate: debtRemaining > 0 ? (dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)) : undefined,
                dateCompleted: new Date().toLocaleString('id-ID'),
              };
            }
          }

          return {
            ...o,
            status: newStatus,
            dateCompleted:
              newStatus === 'selesai' || newStatus === 'diambil'
                ? new Date().toLocaleString('id-ID')
                : o.dateCompleted,
          };
        }
        return o;
      })
    );
  };

  const deletePrintOrder = (id: string) => {
    setPrintOrders((prev) => prev.filter((o) => o.id !== id));
  };

  const addPrintService = (
    srvData: Omit<PrintServiceItem, 'id'>
  ): PrintServiceItem => {
    const newSrv: PrintServiceItem = {
      ...srvData,
      id: `srv-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    };
    setPrintServices((prev) => [...prev, newSrv]);
    return newSrv;
  };

  const updatePrintService = (updatedSrv: PrintServiceItem) => {
    setPrintServices((prev) =>
      prev.map((s) => (s.id === updatedSrv.id ? updatedSrv : s))
    );
  };

  const deletePrintService = (id: string) => {
    setPrintServices((prev) => prev.filter((s) => s.id !== id));
  };

  const resetPrintServices = () => {
    setPrintServices(PRINT_PRICE_LIST);
    try {
      localStorage.setItem('jufat_print_services', JSON.stringify(PRINT_PRICE_LIST));
    } catch (e) {
      console.error(e);
    }
  };

  // Manual cash mutation (e.g., Pengeluaran operasional / Kas Masuk modal)
  const addCashMutation = (
    type: 'masuk' | 'keluar',
    category: CashMutation['category'],
    description: string,
    amount: number,
    paymentMethod: 'tunai' | 'non_tunai' = 'tunai'
  ) => {
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const newRunning =
      paymentMethod === 'tunai'
        ? type === 'masuk'
          ? drawerCashBalance + amount
          : drawerCashBalance - amount
        : drawerCashBalance;

    const newMutation: CashMutation = {
      id: `mut-${Date.now()}`,
      timestamp: nowTime,
      type,
      category,
      description,
      amount,
      paymentMethod,
      runningCashBalance: newRunning,
      recordedBy: shift.cashierName,
    };
    setMutations((prev) => [newMutation, ...prev]);

    // Closed-loop accounting for Bank Deposits / Cash injection
    if (category === 'setor_bank' && type === 'keluar') {
      setDigitalBalance((prev) => prev + amount);
      setLastSyncEvent({
        id: `sync-${Date.now()}`,
        timestamp: nowTime,
        source: 'manual',
        actionTitle: 'Setor Kas Laci ke Rekening Bank',
        customerName: shift.cashierName,
        drawerCashDelta: -amount,
        digitalBalanceDelta: amount,
        note: `Setor Bank: Kas fisik keluar -Rp ${amount.toLocaleString('id-ID')} | Saldo rekening bertambah +Rp ${amount.toLocaleString('id-ID')}`,
      });
    } else {
      setLastSyncEvent({
        id: `sync-${Date.now()}`,
        timestamp: nowTime,
        source: 'manual',
        actionTitle: `Mutasi Kas ${type === 'masuk' ? 'Masuk (+)' : 'Keluar (-)'}`,
        customerName: shift.cashierName,
        drawerCashDelta: type === 'masuk' ? amount : -amount,
        digitalBalanceDelta: 0,
        note: description || `Mutasi kas laci: ${type === 'masuk' ? '+' : '-'}Rp ${amount.toLocaleString('id-ID')}`,
      });
    }
  };

  // Update Starting Cash dynamically (Modal Awal Laci)
  const updateStartingCash = (amount: number) => {
    const validAmount = Math.max(0, amount);
    setShift((prev) => ({
      ...prev,
      startingCash: validAmount,
    }));
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    setMutations((prev) => {
      const filtered = prev.filter((m) => m.category !== 'modal_shift');
      const newModalMutation: CashMutation = {
        id: `mut-modal-${Date.now()}`,
        timestamp: nowTime,
        type: 'masuk',
        category: 'modal_shift',
        description: `Modal Kas Awal Laci (${validAmount.toLocaleString('id-ID')})`,
        amount: validAmount,
        paymentMethod: 'tunai',
        runningCashBalance: validAmount,
        recordedBy: shift.cashierName,
      };
      return [newModalMutation, ...filtered];
    });
  };

  // Direct Drawer Cash Physical Adjustment (Sesuaikan Saldo Kas Laci ke Angka Berapa Saja)
  const adjustDrawerCash = (targetBalance: number, note?: string) => {
    const validTarget = Math.max(0, targetBalance);
    const diff = validTarget - drawerCashBalance;
    if (diff === 0) return;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const isMasuk = diff > 0;
    const absDiff = Math.abs(diff);
    const newMutation: CashMutation = {
      id: `mut-adj-${Date.now()}`,
      timestamp: nowTime,
      type: isMasuk ? 'masuk' : 'keluar',
      category: 'lain_lain',
      description: note?.trim() || `Penyesuaian Fisik Saldo Laci (${validTarget.toLocaleString('id-ID')})`,
      amount: absDiff,
      paymentMethod: 'tunai',
      runningCashBalance: validTarget,
      recordedBy: shift.cashierName,
    };
    setMutations((prev) => [newMutation, ...prev]);
  };

  // Pay Debt (Pelunasan Piutang)
  const payDebt = (debtId: string, payAmount: number, discountAmount = 0) => {
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const targetDebt = debts.find((d) => d.id === debtId);

    setDebts((prev) =>
      prev.map((d) => {
        if (d.id === debtId) {
          const newDiscount = (d.discount || 0) + discountAmount;
          const newPaid = d.paidAmount + payAmount;
          const effectiveTotal = Math.max(0, d.totalAmount - newDiscount);
          const newRemain = Math.max(0, effectiveTotal - newPaid);
          const newStatus = newRemain === 0 ? 'lunas' : 'cicilan';

          // Auto-journal into Cash Harian ONLY if actual money paid > 0
          if (payAmount > 0) {
            const mutation: CashMutation = {
              id: `mut-${Date.now()}`,
              timestamp: nowTime,
              type: 'masuk',
              category: 'piutang_masuk',
              description: `Pembayaran Piutang ${d.customerName} (${d.invoiceOrRef})${
                discountAmount > 0 ? ` [Diskon Rp ${discountAmount.toLocaleString('id-ID')}]` : ''
              }`,
              amount: payAmount,
              paymentMethod: 'tunai',
              runningCashBalance: drawerCashBalance + payAmount,
              recordedBy: shift.cashierName,
            };
            setMutations((prevMut) => [mutation, ...prevMut]);
          }

          return {
            ...d,
            discount: newDiscount > 0 ? newDiscount : undefined,
            paidAmount: newPaid,
            remainingAmount: newRemain,
            status: newStatus,
            paidOffAt: newStatus === 'lunas' ? d.paidOffAt || new Date().toISOString() : undefined,
          };
        }
        return d;
      })
    );

    if (targetDebt) {
      const newDiscount = (targetDebt.discount || 0) + discountAmount;
      const newPaid = targetDebt.paidAmount + payAmount;
      const effectiveTotal = Math.max(0, targetDebt.totalAmount - newDiscount);
      const newRemain = Math.max(0, effectiveTotal - newPaid);
      const prevRemain = targetDebt.remainingAmount;

      const matchingPpob = ppobTransactions.find((tx) => tx.refNo === targetDebt.invoiceOrRef);
      if (matchingPpob) {
        const logEntry = buildDebtPaymentActivityLog({
          txId: matchingPpob.id,
          refNo: matchingPpob.refNo,
          domain: 'ppob',
          customerName: targetDebt.customerName,
          payAmount,
          discountAmount,
          prevRemain,
          newRemain,
          actor: shift.cashierName,
        });
        setPpobTransactions((prev) =>
          prev.map((tx) =>
            tx.id === matchingPpob.id
              ? {
                  ...tx,
                  paidAmount: newPaid,
                  remainingDebt: newRemain,
                  isPartialPayment: newRemain > 0 && newPaid > 0,
                  paymentMethod: newRemain === 0 ? 'tunai' : 'hutang',
                  activityLogs: [logEntry, ...(tx.activityLogs || [])],
                }
              : tx
          )
        );
        setTxActivityLogs((prev) => [logEntry, ...prev].slice(0, 1000));
      }

      const matchingAtm = atmMiniTransactions.find(
        (tx) => `EDC-${tx.traceNo}` === targetDebt.invoiceOrRef
      );
      if (matchingAtm) {
        const logEntry = buildDebtPaymentActivityLog({
          txId: matchingAtm.id,
          refNo: `EDC-${matchingAtm.traceNo}`,
          domain: 'atm_mini',
          customerName: targetDebt.customerName,
          payAmount,
          discountAmount,
          prevRemain,
          newRemain,
          actor: shift.cashierName,
        });
        setAtmMiniTransactions((prev) =>
          prev.map((tx) =>
            tx.id === matchingAtm.id
              ? {
                  ...tx,
                  paidAmount: newPaid,
                  remainingDebt: newRemain,
                  isPartialPayment: newRemain > 0 && newPaid > 0,
                  paymentMethod: newRemain === 0 ? 'tunai' : 'hutang',
                  activityLogs: [logEntry, ...(tx.activityLogs || [])],
                }
              : tx
          )
        );
        setTxActivityLogs((prev) => [logEntry, ...prev].slice(0, 1000));
      }
    }
  };

  const addDebt = (debt: Omit<DebtRecord, 'id' | 'remainingAmount' | 'status'>) => {
    const isPaid = debt.paidAmount >= debt.totalAmount;
    const newDebt: DebtRecord = {
      ...debt,
      id: `dbt-${Date.now()}`,
      remainingAmount: Math.max(0, debt.totalAmount - debt.paidAmount),
      status: isPaid ? 'lunas' : debt.paidAmount > 0 ? 'cicilan' : 'belum_lunas',
      paidOffAt: isPaid ? debt.paidOffAt || new Date().toISOString() : undefined,
    };
    setDebts((prev) => [newDebt, ...prev]);
  };

  // Return items
  const updateReturnStatus = (id: string, newStatus: ReturnRecord['status']) => {
    setReturns((prev) => prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r)));
  };

  const addReturnRecord = (ret: Omit<ReturnRecord, 'id' | 'returNo' | 'date'>) => {
    const newRecord: ReturnRecord = {
      ...ret,
      id: `ret-${Date.now()}`,
      returNo: `RET-${Date.now().toString().slice(-5)}`,
      date: new Date().toISOString().slice(0, 10),
    };
    setReturns((prev) => [newRecord, ...prev]);
  };

  // Gadai Barang (Pawn / Collateral Loan — tanpa batas nominal)
  const addPawnRecord = (input: {
    pawnCode?: string;
    date?: string;
    dueDate: string;
    customerName: string;
    customerPhone?: string;
    customerIdNumber?: string;
    itemName: string;
    itemCategory: string;
    itemSpecOrImei?: string;
    itemConditionNote?: string;
    estimatedValue?: number;
    loanAmount: number;
    serviceFee: number;
    initialPaid?: number;
    disbursementChannel: PawnFundingChannel;
    note?: string;
  }): PawnRecord => {
    const now = new Date();
    const nowTime = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const todayStr = now.toISOString().slice(0, 10);
    const safeEstimate = Number.isFinite(input.estimatedValue) ? Math.max(0, input.estimatedValue || 0) : 0;
    const safeLoan = Number.isFinite(input.loanAmount) ? Math.max(0, input.loanAmount) : 0;
    const safeFee = Number.isFinite(input.serviceFee) ? Math.max(0, input.serviceFee) : 0;
    const safeInitialPaid = Number.isFinite(input.initialPaid) ? Math.max(0, input.initialPaid || 0) : 0;
    const totalRepayable = safeLoan + safeFee;
    const remainingAmount = Math.max(0, totalRepayable - safeInitialPaid);
    const code =
      input.pawnCode?.trim() ||
      `GD-${todayStr.replace(/-/g, '').slice(2)}-${Date.now().toString().slice(-4)}`;

    const initialHistory: PawnPaymentEntry[] =
      safeInitialPaid > 0
        ? [
            {
              id: `pw-pay-${Date.now()}`,
              date: input.date || todayStr,
              timestamp: nowTime,
              type: remainingAmount === 0 ? 'tebus_lunas' : 'cicilan',
              principalPaid: safeInitialPaid,
              feePaid: 0,
              totalPaid: safeInitialPaid,
              channel: input.disbursementChannel,
              recordedBy: shift.cashierName,
              note: 'Pembayaran awal saat pencairan gadai',
            },
          ]
        : [];

    const newPawn: PawnRecord = {
      id: `pawn-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      pawnCode: code,
      date: input.date || todayStr,
      dueDate: input.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      customerName: input.customerName.trim() || 'Nasabah Umum',
      customerPhone: input.customerPhone?.trim() || '-',
      customerIdNumber: input.customerIdNumber?.trim() || undefined,
      itemName: input.itemName.trim(),
      itemCategory: input.itemCategory.trim() || 'HP / Gadget',
      itemSpecOrImei: input.itemSpecOrImei?.trim() || undefined,
      itemConditionNote: input.itemConditionNote?.trim() || undefined,
      estimatedValue: safeEstimate,
      loanAmount: safeLoan,
      serviceFee: safeFee,
      totalRepayable,
      paidAmount: safeInitialPaid,
      remainingAmount,
      disbursementChannel: input.disbursementChannel,
      status: remainingAmount === 0 && totalRepayable > 0 ? 'lunas' : 'aktif',
      paymentHistory: initialHistory,
      recordedBy: shift.cashierName,
      note: input.note?.trim() || undefined,
    };

    setPawns((prev) => [newPawn, ...prev]);

    if (safeLoan > 0 && input.disbursementChannel !== 'tanpa_mutasi') {
      if (input.disbursementChannel === 'tunai') {
        const mut: CashMutation = {
          id: `mut-${Date.now()}-gd`,
          timestamp: nowTime,
          type: 'keluar',
          category: 'gadai_cair',
          description: `Pencairan Gadai [${code}] ${newPawn.customerName} · ${newPawn.itemName} (Pinjaman Rp ${safeLoan.toLocaleString('id-ID')})`,
          amount: safeLoan,
          paymentMethod: 'tunai',
          runningCashBalance: drawerCashBalance - safeLoan,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mut, ...prev]);
      } else if (input.disbursementChannel === 'transfer') {
        setDigitalBalance((prev) => prev - safeLoan);
        const mut: CashMutation = {
          id: `mut-${Date.now()}-gd`,
          timestamp: nowTime,
          type: 'keluar',
          category: 'gadai_cair',
          description: `Transfer Pencairan Gadai [${code}] ${newPawn.customerName} · ${newPawn.itemName} (Rp ${safeLoan.toLocaleString('id-ID')})`,
          amount: safeLoan,
          paymentMethod: 'non_tunai',
          runningCashBalance: drawerCashBalance,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mut, ...prev]);
      }
    }

    return newPawn;
  };

  const payPawnRecord = (
    pawnId: string,
    options: {
      payAmount: number;
      extraFeeAmount?: number;
      discountAmount?: number;
      channel: PawnFundingChannel;
      mode: 'cicilan' | 'tebus_lunas';
      note?: string;
    }
  ) => {
    const now = new Date();
    const nowTime = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const todayStr = now.toISOString().slice(0, 10);
    const safePay = Number.isFinite(options.payAmount) ? Math.max(0, options.payAmount) : 0;
    const safeExtraFee = Number.isFinite(options.extraFeeAmount)
      ? Math.max(0, options.extraFeeAmount || 0)
      : 0;
    const safeDiscount = Number.isFinite(options.discountAmount)
      ? Math.max(0, options.discountAmount || 0)
      : 0;

    const target = pawns.find((p) => p.id === pawnId);
    if (!target) return;

    setPawns((prev) =>
      prev.map((p) => {
        if (p.id !== pawnId) return p;
        const nextServiceFee = p.serviceFee + safeExtraFee;
        const nextTotalRepayable = p.loanAmount + nextServiceFee;
        const nextDiscount = (p.discount || 0) + safeDiscount;
        const nextPaid = p.paidAmount + safePay;
        const nextRemaining = Math.max(0, nextTotalRepayable - nextDiscount - nextPaid);
        const nextStatus: PawnStatus =
          nextRemaining === 0 || options.mode === 'tebus_lunas'
            ? nextRemaining === 0
              ? 'lunas'
              : p.status === 'lunas'
              ? 'lunas'
              : p.status
            : p.status === 'lunas'
            ? 'lunas'
            : p.status;

        const entry: PawnPaymentEntry = {
          id: `pw-pay-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`,
          date: todayStr,
          timestamp: nowTime,
          type: nextRemaining === 0 ? 'tebus_lunas' : 'cicilan',
          principalPaid: safePay,
          feePaid: safeExtraFee,
          discountAmount: safeDiscount > 0 ? safeDiscount : undefined,
          totalPaid: safePay,
          channel: options.channel,
          recordedBy: shift.cashierName,
          note: options.note?.trim() || (nextRemaining === 0 ? 'Pelunasan / Tebus Barang Gadai' : 'Cicilan Gadai'),
        };

        return {
          ...p,
          serviceFee: nextServiceFee,
          totalRepayable: nextTotalRepayable,
          discount: nextDiscount > 0 ? nextDiscount : undefined,
          paidAmount: nextPaid,
          remainingAmount: nextRemaining,
          status: nextStatus,
          paymentHistory: [entry, ...(p.paymentHistory || [])],
        };
      })
    );

    if (safePay > 0 && options.channel !== 'tanpa_mutasi') {
      const labelMode = options.mode === 'tebus_lunas' ? 'Tebus Gadai' : 'Cicilan Gadai';
      if (options.channel === 'tunai') {
        const mut: CashMutation = {
          id: `mut-${Date.now()}-gdin`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'gadai_tebus',
          description: `${labelMode} [${target.pawnCode}] ${target.customerName} · ${target.itemName}`,
          amount: safePay,
          paymentMethod: 'tunai',
          runningCashBalance: drawerCashBalance + safePay,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mut, ...prev]);
      } else if (options.channel === 'transfer') {
        setDigitalBalance((prev) => prev + safePay);
        const mut: CashMutation = {
          id: `mut-${Date.now()}-gdin`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'gadai_tebus',
          description: `Transfer ${labelMode} [${target.pawnCode}] ${target.customerName} · ${target.itemName}`,
          amount: safePay,
          paymentMethod: 'non_tunai',
          runningCashBalance: drawerCashBalance,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mut, ...prev]);
      }
    }
  };

  const extendPawnRecord = (
    pawnId: string,
    options: {
      newDueDate: string;
      extensionFee: number;
      payFeeNow: boolean;
      channel: PawnFundingChannel;
      note?: string;
    }
  ) => {
    const now = new Date();
    const nowTime = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const todayStr = now.toISOString().slice(0, 10);
    const safeExtFee = Number.isFinite(options.extensionFee) ? Math.max(0, options.extensionFee) : 0;

    const target = pawns.find((p) => p.id === pawnId);
    if (!target) return;

    setPawns((prev) =>
      prev.map((p) => {
        if (p.id !== pawnId) return p;
        const nextServiceFee = p.serviceFee + safeExtFee;
        const nextTotalRepayable = p.loanAmount + nextServiceFee;
        const feePaidNow = options.payFeeNow ? safeExtFee : 0;
        const nextPaid = p.paidAmount + feePaidNow;
        const nextRemaining = Math.max(0, nextTotalRepayable - (p.discount || 0) - nextPaid);

        const entry: PawnPaymentEntry = {
          id: `pw-ext-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`,
          date: todayStr,
          timestamp: nowTime,
          type: 'perpanjang',
          principalPaid: 0,
          feePaid: safeExtFee,
          totalPaid: feePaidNow,
          channel: options.channel,
          recordedBy: shift.cashierName,
          note:
            options.note?.trim() ||
            `Perpanjang jatuh tempo ke ${options.newDueDate}${options.payFeeNow ? ' (Jasa dibayar)' : ' (Masuk tagihan)'}`,
        };

        return {
          ...p,
          dueDate: options.newDueDate || p.dueDate,
          serviceFee: nextServiceFee,
          totalRepayable: nextTotalRepayable,
          paidAmount: nextPaid,
          remainingAmount: nextRemaining,
          status: p.status === 'lunas' ? 'lunas' : 'diperpanjang',
          paymentHistory: [entry, ...(p.paymentHistory || [])],
        };
      })
    );

    if (options.payFeeNow && safeExtFee > 0 && options.channel !== 'tanpa_mutasi') {
      if (options.channel === 'tunai') {
        const mut: CashMutation = {
          id: `mut-${Date.now()}-gdext`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'gadai_tebus',
          description: `Jasa Perpanjang Gadai [${target.pawnCode}] ${target.customerName} (JT baru: ${options.newDueDate})`,
          amount: safeExtFee,
          paymentMethod: 'tunai',
          runningCashBalance: drawerCashBalance + safeExtFee,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mut, ...prev]);
      } else if (options.channel === 'transfer') {
        setDigitalBalance((prev) => prev + safeExtFee);
        const mut: CashMutation = {
          id: `mut-${Date.now()}-gdext`,
          timestamp: nowTime,
          type: 'masuk',
          category: 'gadai_tebus',
          description: `Transfer Jasa Perpanjang Gadai [${target.pawnCode}] ${target.customerName}`,
          amount: safeExtFee,
          paymentMethod: 'non_tunai',
          runningCashBalance: drawerCashBalance,
          recordedBy: shift.cashierName,
        };
        setMutations((prev) => [mut, ...prev]);
      }
    }
  };

  const updatePawnRecord = (pawnId: string, patch: Partial<PawnRecord>) => {
    setPawns((prev) =>
      prev.map((p) => {
        if (p.id !== pawnId) return p;
        const merged = { ...p, ...patch };
        const loan = Number.isFinite(merged.loanAmount) ? Math.max(0, merged.loanAmount) : 0;
        const fee = Number.isFinite(merged.serviceFee) ? Math.max(0, merged.serviceFee) : 0;
        const paid = Number.isFinite(merged.paidAmount) ? Math.max(0, merged.paidAmount) : 0;
        const disc = Number.isFinite(merged.discount) ? Math.max(0, merged.discount || 0) : 0;
        const totalRepayable =
          patch.totalRepayable !== undefined && Number.isFinite(patch.totalRepayable)
            ? Math.max(0, patch.totalRepayable)
            : loan + fee;
        const remainingAmount =
          patch.remainingAmount !== undefined && Number.isFinite(patch.remainingAmount)
            ? Math.max(0, patch.remainingAmount)
            : Math.max(0, totalRepayable - disc - paid);
        return {
          ...merged,
          loanAmount: loan,
          serviceFee: fee,
          paidAmount: paid,
          totalRepayable,
          remainingAmount,
        };
      })
    );
  };

  const deletePawnRecord = (pawnId: string) => {
    setPawns((prev) => prev.filter((p) => p.id !== pawnId));
  };

  const syncProductInCart = (updatedProd: Product) => {
    setCart((prev) =>
      prev.map((item) => {
        if ((!item.itemType || item.itemType === 'produk') && item.product.id === updatedProd.id) {
          const clampedQty = Math.min(item.quantity, Math.max(0, updatedProd.stock));
          const pricing = calculateTieredPricing(updatedProd, clampedQty);
          return {
            ...item,
            product: updatedProd,
            quantity: clampedQty,
            subtotal: Math.max(0, pricing.totalPrice - item.discount),
            metadata: {
              ...item.metadata,
              pricingSummary: pricing.hasWholesaleApplied ? pricing.summaryLabel : undefined,
              pricingSavings: pricing.savings > 0 ? pricing.savings : undefined,
              retailSubtotal: pricing.retailTotal,
            },
          };
        }
        return item;
      })
    );
  };

  // Product Catalog
  const addProduct = (
    newProd: Omit<Product, 'id'>,
    options?: { hppMode?: 'weighted' | 'latest' }
  ) => {
    const { product: incoming } = normalizeProductRecord({
      ...newProd,
      id: `prod-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    });

    if (
      incoming.category &&
      !categories.some((c) => c.toLowerCase() === incoming.category.toLowerCase())
    ) {
      setCategories((prev) => [...prev, incoming.category]);
    }

    const prevValuation = computeStockValuation(products);
    const matchIdx = findMatchingProductIndex(products, incoming);

    if (matchIdx >= 0) {
      const existing = products[matchIdx];
      const mergedProduct = mergeProductRecords(existing, incoming, {
        hppMode: options?.hppMode ?? 'weighted',
        preferIncomingPrice: true,
      });
      const nextList = products.map((p, idx) => (idx === matchIdx ? mergedProduct : p));
      setProducts(nextList);
      syncProductInCart(mergedProduct);

      const nextValuation = computeStockValuation(nextList);
      return {
        product: mergedProduct,
        merged: true,
        addedStock: incoming.stock,
        assetHppDelta: nextValuation.totalAssetHpp - prevValuation.totalAssetHpp,
        revenueDelta: nextValuation.totalPotentialRevenue - prevValuation.totalPotentialRevenue,
        nextTotalAssetHpp: nextValuation.totalAssetHpp,
        nextTotalRevenue: nextValuation.totalPotentialRevenue,
      };
    }

    const nextList = [incoming, ...products];
    setProducts(nextList);
    const nextValuation = computeStockValuation(nextList);
    return {
      product: incoming,
      merged: false,
      addedStock: incoming.stock,
      assetHppDelta: nextValuation.totalAssetHpp - prevValuation.totalAssetHpp,
      revenueDelta: nextValuation.totalPotentialRevenue - prevValuation.totalPotentialRevenue,
      nextTotalAssetHpp: nextValuation.totalAssetHpp,
      nextTotalRevenue: nextValuation.totalPotentialRevenue,
    };
  };

  const updateProduct = (updated: Product) => {
    const { product } = normalizeProductRecord(updated);
    const others = products.filter((p) => p.id !== product.id);
    const matchingDuplicates = others.filter(
      (item) => findMatchingProductIndex([item], product) >= 0
    );

    if (matchingDuplicates.length > 0) {
      let merged = product;
      for (const dup of matchingDuplicates) {
        merged = mergeProductRecords(dup, merged, {
          hppMode: 'weighted',
          preferIncomingPrice: true,
        });
      }
      const preferred: Product = {
        ...merged,
        id: product.id,
        name: product.name,
        category: product.category,
        unit: product.unit,
        minStock: product.minStock,
      };
      const dupIds = new Set(matchingDuplicates.map((d) => d.id));
      const nextRaw = products
        .filter((p) => !dupIds.has(p.id))
        .map((p) => (p.id === product.id ? preferred : p));
      const deduped = deduplicateProducts(nextRaw);
      setProducts(deduped.products);
      try {
        localStorage.setItem('jufat_products', JSON.stringify(deduped.products));
      } catch {
        // ignore storage errors
      }
      const syncedTarget = deduped.products.find((p) => p.id === preferred.id) || preferred;
      syncProductInCart(syncedTarget);
      return;
    }

    const nextRaw = products.map((p) => (p.id === product.id ? product : p));
    const deduped = deduplicateProducts(nextRaw);
    setProducts(deduped.products);
    syncProductInCart(product);
  };

  const deleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const restockProduct = (
    id: string,
    addQty: number,
    newHpp?: number,
    options?: { newPrice?: number; hppMode?: 'weighted' | 'latest' }
  ) => {
    const cleanQty = Math.max(0, Math.round(Number(addQty) || 0));
    const cleanNewHpp =
      newHpp !== undefined && Number.isFinite(newHpp) && newHpp > 0
        ? Math.round(newHpp)
        : undefined;
    const cleanNewPrice =
      options?.newPrice !== undefined && Number.isFinite(options.newPrice) && options.newPrice > 0
        ? Math.round(options.newPrice)
        : undefined;
    const hppMode = options?.hppMode ?? 'weighted';

    let updatedTarget: Product | null = null;
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const baseStock = Math.max(0, Math.round(Number(p.stock) || 0));
          const oldHpp = Math.max(0, Math.round(Number(p.hpp) || 0));
          const nextStock = Math.max(0, baseStock + cleanQty);

          let nextHpp = oldHpp;
          if (cleanNewHpp !== undefined) {
            if (hppMode === 'latest' || baseStock <= 0 || oldHpp <= 0) {
              nextHpp = cleanNewHpp;
            } else {
              nextHpp = Math.round(
                (baseStock * oldHpp + cleanQty * cleanNewHpp) / Math.max(1, nextStock)
              );
            }
          }

          updatedTarget = {
            ...p,
            stock: nextStock,
            hpp: nextHpp,
            ...(cleanNewPrice !== undefined ? { price: cleanNewPrice } : {}),
          };
          return updatedTarget;
        }
        return p;
      })
    );

    if (updatedTarget) {
      syncProductInCart(updatedTarget);
    }
  };

  const deduplicateTwinProducts = () => {
    const deduped = deduplicateProducts(products);
    if (deduped.removedDuplicateCount > 0) {
      setProducts(deduped.products);
      try {
        localStorage.setItem('jufat_products', JSON.stringify(deduped.products));
      } catch {
        // ignore storage errors
      }
    }
    return {
      removedDuplicateCount: deduped.removedDuplicateCount,
      mergedNames: deduped.mergedNames,
    };
  };

  const recalculateProductCatalog = (): StockValuationAudit => {
    const prevRawHpp = products.reduce(
      (acc, p) => acc + (Number(p.stock) || 0) * (Number(p.hpp) || 0),
      0
    );
    const prevRawRev = products.reduce(
      (acc, p) => acc + (Number(p.stock) || 0) * (Number(p.price) || 0),
      0
    );

    let fixedCount = 0;
    const normalizedList: Product[] = products.map((p) => {
      const res = normalizeProductRecord(p);
      if (res.wasFixed) fixedCount += 1;
      return res.product;
    });

    const deduped = deduplicateProducts(normalizedList);
    setProducts(deduped.products);
    try {
      localStorage.setItem('jufat_products', JSON.stringify(deduped.products));
    } catch {
      // ignore storage errors
    }

    const valuation = computeStockValuation(deduped.products);
    return {
      ...valuation,
      auditedAt: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      fixedCount,
      mergedDuplicateCount: deduped.removedDuplicateCount,
      mergedNames: deduped.mergedNames,
      previousAssetHpp: Number.isFinite(prevRawHpp) ? Math.round(prevRawHpp) : 0,
      previousPotentialRevenue: Number.isFinite(prevRawRev) ? Math.round(prevRawRev) : 0,
      assetDiff:
        valuation.totalAssetHpp - (Number.isFinite(prevRawHpp) ? Math.round(prevRawHpp) : 0),
      revenueDiff:
        valuation.totalPotentialRevenue -
        (Number.isFinite(prevRawRev) ? Math.round(prevRawRev) : 0),
    };
  };

  // Category Management
  const addCategory = (categoryName: string): boolean => {
    const trimmed = categoryName.trim();
    if (!trimmed) return false;
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      return false; // Already exists
    }
    setCategories((prev) => [...prev, trimmed]);
    return true;
  };

  const deleteCategory = (categoryName: string) => {
    setCategories((prev) => prev.filter((c) => c !== categoryName));
  };

  // Excel Product Operations
  const importProductsFromExcel = (newProds: Omit<Product, 'id'>[]) => {
    if (newProds.length === 0) {
      return {
        totalRows: 0,
        addedCount: 0,
        mergedCount: 0,
        totalUnitsAdded: 0,
        assetHppDelta: 0,
        revenueDelta: 0,
      };
    }

    // Automatically register any new categories found in the Excel import
    const newCatNames: string[] = [];
    newProds.forEach((p) => {
      if (
        p.category &&
        !categories.some((c) => c.toLowerCase() === p.category.toLowerCase()) &&
        !newCatNames.includes(p.category)
      ) {
        newCatNames.push(p.category);
      }
    });

    if (newCatNames.length > 0) {
      setCategories((prev) => [...prev, ...newCatNames]);
    }

    const prevValuation = computeStockValuation(products);
    const workingList = [...products];
    const newlyAdded: Product[] = [];
    let addedCount = 0;
    let mergedCount = 0;
    let totalUnitsAdded = 0;

    newProds.forEach((p, idx) => {
      const normalized = normalizeProductRecord({
        ...p,
        id: `prod-${Date.now()}-${idx}-${Math.floor(100 + Math.random() * 900)}`,
      }).product;
      totalUnitsAdded += normalized.stock;

      const matchInNew = findMatchingProductIndex(newlyAdded, normalized);
      if (matchInNew >= 0) {
        newlyAdded[matchInNew] = mergeProductRecords(newlyAdded[matchInNew], normalized, {
          hppMode: 'weighted',
          preferIncomingPrice: true,
        });
        mergedCount += 1;
        return;
      }

      const matchInExisting = findMatchingProductIndex(workingList, normalized);
      if (matchInExisting >= 0) {
        workingList[matchInExisting] = mergeProductRecords(
          workingList[matchInExisting],
          normalized,
          {
            hppMode: 'weighted',
            preferIncomingPrice: true,
          }
        );
        mergedCount += 1;
      } else {
        newlyAdded.push(normalized);
        addedCount += 1;
      }
    });

    const finalProducts = [...newlyAdded, ...workingList];
    setProducts(finalProducts);

    const nextValuation = computeStockValuation(finalProducts);
    return {
      totalRows: newProds.length,
      addedCount,
      mergedCount,
      totalUnitsAdded,
      assetHppDelta: nextValuation.totalAssetHpp - prevValuation.totalAssetHpp,
      revenueDelta: nextValuation.totalPotentialRevenue - prevValuation.totalPotentialRevenue,
    };
  };

  const exportProductsToExcel = () => {
    const data = products.map((p) => ({
      'Kode SKU': p.sku,
      'Nama Produk': p.name,
      'Kategori': p.category,
      'HPP (Modal)': p.hpp,
      'Harga Jual': p.price,
      'Harga Grosir / Paket': serializePriceTiersText(p.priceTiers),
      'Laba Satuan': p.price - p.hpp,
      'Stok (Pcs)': p.stock,
      'Batas Minimum Stok': p.minStock,
      'Satuan': p.unit,
      'Barcode': p.barcode || '',
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Katalog Produk');
    XLSX.writeFile(
      workbook,
      `JuFatCell_KatalogStok_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const downloadExcelTemplate = () => {
    const templateData = [
      {
        'Kode SKU': 'MIN-ES-01',
        'Nama Produk': 'Es Minuman Segar (Ecer & Paket 3)',
        'Kategori': 'Minuman & Es',
        'HPP (Modal)': 1000,
        'Harga Jual': 2000,
        'Harga Grosir / Paket': '3=5000 (Paket 3)',
        'Stok': 60,
        'Batas Minimum Stok': 12,
        'Satuan': 'pcs',
        'Barcode': '89910012399',
      },
      {
        'Kode SKU': 'ATK-HVS-A4',
        'Nama Produk': 'Kertas HVS A4 75gr (Ecer / Per 4 Lbr / 1 Rim)',
        'Kategori': 'ATK & Kertas',
        'HPP (Modal)': 95,
        'Harga Jual': 500,
        'Harga Grosir / Paket': '4=1000 (Per 4 Lbr); 500=55000 (1 Rim)',
        'Stok': 1500,
        'Batas Minimum Stok': 250,
        'Satuan': 'lembar',
        'Barcode': '89910012398',
      },
      {
        'Kode SKU': 'ACC-CASE-CLR',
        'Nama Produk': 'Case Silikon Bening Anti Crack All Tipe',
        'Kategori': 'Case & Pelindung',
        'HPP (Modal)': 7000,
        'Harga Jual': 15000,
        'Harga Grosir / Paket': '',
        'Stok': 30,
        'Batas Minimum Stok': 10,
        'Satuan': 'pcs',
        'Barcode': '',
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(templateData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Tambah Produk');
    XLSX.writeFile(workbook, 'Template_Tambah_Produk_JuFatCell.xlsx');
  };

  // Manage Cashier Profiles (2 Kasir & 1 Owner)
  const updateCashierProfile = (slot: CashierSlot, name: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    setCashierProfiles((prev) => ({
      ...prev,
      [slot]: {
        ...prev[slot],
        name: cleanName,
      },
    }));
    setShift((prev) => {
      if (prev.cashierSlot === slot && !prev.isSwappedShift) {
        return { ...prev, cashierName: cleanName };
      }
      return prev;
    });
  };

  const switchCashierRole = (slot: CashierSlot, customName?: string, isSwapped: boolean = false) => {
    const profile = cashierProfiles[slot] || DEFAULT_CASHIER_PROFILES[slot];
    const finalName = customName?.trim() || profile.name;
    setShift((prev) => ({
      ...prev,
      role: profile.role,
      cashierSlot: slot,
      cashierName: finalName,
      cashierEmail: profile.email,
      isSwappedShift: isSwapped,
      originalCashierName: profile.name,
      shiftName: prev.shiftName || profile.defaultShiftName,
    }));
  };

  // Toggle role between Kasir 1, Kasir 2, and Owner
  const toggleRole = () => {
    setShift((prev) => {
      const nextSlot: CashierSlot =
        prev.cashierSlot === 'kasir_1'
          ? 'kasir_2'
          : prev.cashierSlot === 'kasir_2'
          ? 'owner'
          : 'kasir_1';
      const profile = cashierProfiles[nextSlot] || DEFAULT_CASHIER_PROFILES[nextSlot];
      return {
        ...prev,
        role: profile.role,
        cashierSlot: nextSlot,
        cashierName: profile.name,
        cashierEmail: profile.email,
        isSwappedShift: false,
        originalCashierName: undefined,
      };
    });
  };

  // Receipt Modal actions
  const openReceipt = (
    data:
      | POSTransaction
      | AgencyTransaction
      | ServiceTicket
      | AtmMiniTransaction
      | PPOBTransaction
      | PrintOrder
      | PawnRecord
  ) => {
    setReceiptData(data);
    setIsReceiptModalOpen(true);
  };

  const closeReceipt = () => {
    setReceiptData(null);
    setIsReceiptModalOpen(false);
  };

  // Shift Drawer Closing & Reconciliation (Dukungan Setoran Kasir, Pecahan Uang, & Saldo Digital)
  const closeShiftDrawer = (
    actualCash: number,
    note?: string,
    depositOptions?: {
      depositAmount: number;
      depositRecipient: string;
      remainingCashForDrawer: number;
    },
    closeType: 'tutup_toko' | 'serah_terima' = 'tutup_toko',
    closingBreakdown?: {
      cashDenominations?: ShiftCashDenominations;
      digitalBalances?: ShiftDigitalBalanceEntry[];
      totalDigitalBalance?: number;
      syncSystemDigitalBalance?: boolean;
    }
  ) => {
    const diff = actualCash - drawerCashBalance;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const nowDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    const fullTimeStr = `${nowTime} WIB · ${nowDate}`;

    // 1. Catat rekonsiliasi selisih kas fisik jika ada selisih
    if (diff !== 0) {
      const mutation: CashMutation = {
        id: `mut-${Date.now()}`,
        timestamp: nowTime,
        type: diff >= 0 ? 'masuk' : 'keluar',
        category: 'modal_shift',
        description: `Rekonsiliasi Tutup Shift ${shift.shiftName} (${shift.cashierName}) - Kas Fisik Rp ${actualCash.toLocaleString(
          'id-ID'
        )} (Selisih: Rp ${diff.toLocaleString('id-ID')}) ${note ? `[${note}]` : ''}`,
        amount: Math.abs(diff),
        paymentMethod: 'tunai',
        runningCashBalance: actualCash,
        recordedBy: shift.cashierName,
      };
      setMutations((prev) => [mutation, ...prev]);
    }

    // 2. Jika ada opsi setoran (misal Shift 2 closing akhir hari atau Shift 1 diserahkan ke Owner)
    let finalRemainingCash = actualCash;
    if (depositOptions && depositOptions.depositAmount > 0) {
      finalRemainingCash = depositOptions.remainingCashForDrawer;
      const depositMutation: CashMutation = {
        id: `mut-dep-${Date.now()}`,
        timestamp: nowTime,
        type: 'keluar',
        category: 'setor_bank',
        description: `Setoran Kas Tutup ${shift.shiftName} (${shift.cashierName}) ke ${depositOptions.depositRecipient}: Rp ${depositOptions.depositAmount.toLocaleString(
          'id-ID'
        )} · Sisa Modal Laci Tetap: Rp ${depositOptions.remainingCashForDrawer.toLocaleString('id-ID')}`,
        amount: depositOptions.depositAmount,
        paymentMethod: 'tunai',
        runningCashBalance: finalRemainingCash,
        recordedBy: shift.cashierName,
      };
      setMutations((prev) => [depositMutation, ...prev]);
    }

    const cleanDigitalBalances = (closingBreakdown?.digitalBalances || []).filter(
      (entry) => entry.label.trim() !== '' && (entry.amount > 0 || ['DANA', 'OVO', 'GoPay', 'SeaBank', 'BSI', 'Gong'].includes(entry.label))
    );
    const hasDigitalBreakdown = closingBreakdown?.totalDigitalBalance !== undefined;
    const totalDigitalBalance = hasDigitalBreakdown
      ? Math.max(0, closingBreakdown?.totalDigitalBalance || 0)
      : undefined;
    const prevSystemDigital = digitalBalance;
    const digitalDiff =
      totalDigitalBalance !== undefined ? totalDigitalBalance - prevSystemDigital : undefined;

    if (
      closingBreakdown?.syncSystemDigitalBalance &&
      totalDigitalBalance !== undefined &&
      totalDigitalBalance !== prevSystemDigital
    ) {
      updateDigitalBalance(totalDigitalBalance);
    }

    // 3. Catat Riwayat Shift (Shift Record)
    const newRecord: ShiftRecord = {
      id: `shift-rec-${Date.now()}`,
      shiftNumber: shift.shiftNumber,
      shiftName: shift.shiftName,
      cashierName: shift.cashierName,
      cashierSlot: shift.cashierSlot,
      role: shift.role,
      startTime: shift.startTime,
      endTime: fullTimeStr,
      duration: `${shift.startTime} s/d ${nowTime} WIB`,
      startingCash: shift.startingCash,
      systemCash: drawerCashBalance,
      actualCash,
      difference: diff,
      depositAmount: depositOptions?.depositAmount,
      depositRecipient: depositOptions?.depositRecipient,
      remainingCashInDrawer: finalRemainingCash,
      cashDenominations: closingBreakdown?.cashDenominations,
      digitalBalances: cleanDigitalBalances.length > 0 ? cleanDigitalBalances : undefined,
      totalDigitalBalance,
      systemDigitalBalance: hasDigitalBreakdown ? prevSystemDigital : undefined,
      digitalDifference: digitalDiff,
      note: note || (closeType === 'tutup_toko' ? 'Tutup kasir malam (Toko Tutup)' : 'Serah terima pergantian shift'),
      closeType,
    };
    setShiftHistory((prev) => [newRecord, ...prev]);

    // 4. Update Shift State: Register menjadi TUTUP (isOpen = false)
    setShift((prev) => ({
      ...prev,
      isOpen: false,
      closedAt: fullTimeStr,
      closedBy: shift.cashierName,
      closingCash: finalRemainingCash,
      closingNotes: note,
    }));

    return {
      systemCash: drawerCashBalance,
      actualCash,
      difference: diff,
      depositAmount: depositOptions?.depositAmount,
      remainingCash: finalRemainingCash,
      totalDigitalBalance,
    };
  };

  const openNewShift = (
    startingCash: number,
    cashierName: string,
    slot: CashierSlot = 'kasir_1',
    shiftTitle?: string,
    isSwapped: boolean = false,
    customStartTime?: string
  ) => {
    const nextShiftNum = shift.shiftNumber + 1;
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const nowDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    const fullStartTime = customStartTime || `${nowTime} WIB · ${nowDate}`;
    const profile = cashierProfiles[slot] || DEFAULT_CASHIER_PROFILES[slot];
    const finalName = cashierName.trim() || profile.name;

    const defaultTitle =
      slot === 'owner'
        ? `Shift ${nextShiftNum} (Owner)`
        : slot === 'kasir_1'
        ? `Shift ${nextShiftNum} (Pagi)`
        : `Shift ${nextShiftNum} (Sore)`;

    const newShiftState: ShiftState = {
      shiftNumber: nextShiftNum,
      shiftName: shiftTitle?.trim() || defaultTitle,
      cashierName: finalName,
      cashierEmail: profile.email,
      role: profile.role,
      cashierSlot: slot,
      isSwappedShift: isSwapped,
      originalCashierName: profile.name,
      startTime: fullStartTime,
      startingCash,
      isOpen: true,
      closedAt: shift.closedAt,
      closedBy: shift.closedBy,
      closingCash: shift.closingCash,
    };

    setShift(newShiftState);

    // Record starting cash mutation
    const mutation: CashMutation = {
      id: `mut-${Date.now()}`,
      timestamp: nowTime,
      type: 'masuk',
      category: 'modal_shift',
      description: `Buka Kas Awal Laci ${newShiftState.shiftName} (${finalName}${isSwapped ? ' - Tukar Shift' : ''}) - Modal: Rp ${startingCash.toLocaleString('id-ID')}`,
      amount: startingCash,
      paymentMethod: 'tunai',
      runningCashBalance: startingCash,
      recordedBy: finalName,
    };
    setMutations((prev) => [mutation, ...prev]);
  };

  // Export mutations as clean CSV file
  const exportCashMutationCSV = () => {
    const headers = ['ID', 'Waktu', 'Tipe', 'Kategori', 'Deskripsi', 'Metode', 'Nominal (Rp)', 'Saldo Kas Laci (Rp)', 'Petugas'];
    const rows = mutations.map((m) => [
      m.id,
      m.timestamp,
      m.type.toUpperCase(),
      m.category,
      `"${m.description.replace(/"/g, '""')}"`,
      m.paymentMethod,
      m.amount,
      m.runningCashBalance,
      m.recordedBy,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `JuFatCell_KasHarian_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Store Profile, Logo & Production / Demo Mode Management
  const updateStoreProfile = (newProfile: Partial<StoreProfile>) => {
    setStoreProfile((prev) => {
      const updated = { ...prev, ...newProfile };
      try {
        localStorage.setItem('jufat_store_profile', JSON.stringify(updated));
        const now = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        setLastSavedTime(now);
      } catch (err) {
        console.error('Gagal menyimpan profil:', err);
      }
      return updated;
    });
  };

  const exitDemoMode = (option: 'keep_products' | 'clear_all') => {
    // 1. Bersihkan transaksi demo kasir, agen, edc, ppob, servis, hutang & retur
    setCart([]);
    setTransactions([]);
    setAgencyTransactions([]);
    setAtmMiniTransactions([]);
    setPpobTransactions([]);
    setTxActivityLogs([]);
    setServices([]);
    setDebts([]);
    setArchivedDebts([]);
    setReturns([]);
    setPawns([]);

    // 2. Buat mutasi modal kas awal yang bersih
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const cleanMutation: CashMutation = {
      id: `mut-${Date.now()}`,
      timestamp: nowTime,
      type: 'masuk',
      category: 'modal_shift',
      description: 'Modal Awal Kas Laci Toko Nyata (Mode Produksi)',
      amount: shift.startingCash,
      paymentMethod: 'tunai',
      runningCashBalance: shift.startingCash,
      recordedBy: shift.cashierName,
    };
    setMutations([cleanMutation]);

    // 3. Jika pengguna memilih bersih total (tanpa produk contoh)
    if (option === 'clear_all') {
      setProducts([]);
    }

    // 4. Update status isDemoMode ke false
    setStoreProfile((prev) => {
      const updated: StoreProfile = { ...prev, isDemoMode: false };
      try {
        localStorage.setItem('jufat_store_profile', JSON.stringify(updated));
      } catch (err) {
        console.error(err);
      }
      return updated;
    });

    // 5. Simpan langsung ke localStorage untuk memastikan data aman dan tidak hilang
    try {
      localStorage.setItem('jufat_transactions', JSON.stringify([]));
      localStorage.setItem('jufat_agency_txs', JSON.stringify([]));
      localStorage.setItem('jufat_atm_mini_txs', JSON.stringify([]));
      localStorage.setItem('jufat_ppob_txs', JSON.stringify([]));
      localStorage.setItem('jufat_tx_activity_logs', JSON.stringify([]));
      localStorage.setItem('jufat_services', JSON.stringify([]));
      localStorage.setItem('jufat_print_orders', JSON.stringify([]));
      localStorage.setItem('jufat_debts', JSON.stringify([]));
      localStorage.setItem('jufat_debts_archive', JSON.stringify([]));
      localStorage.setItem('jufat_returns', JSON.stringify([]));
      localStorage.setItem('jufat_pawns', JSON.stringify([]));
      localStorage.setItem('jufat_mutations', JSON.stringify([cleanMutation]));
      setPrintOrders([]);
      if (option === 'clear_all') {
        localStorage.setItem('jufat_products', JSON.stringify([]));
      }
      const now = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      setLastSavedTime(now);
    } catch (err) {
      console.error(err);
    }
  };

  const enterDemoMode = () => {
    setProducts(INITIAL_PRODUCTS);
    setCategories(INITIAL_CATEGORIES);
    setCart([]);
    setTransactions([]);
    setAgencyTransactions(INITIAL_AGENCY_TXS);
    setAtmMiniTransactions(INITIAL_ATM_MINI_TXS);
    setPpobPackages(INITIAL_PPOB_PACKAGES);
    setPpobTransactions([]);
    setTxActivityLogs([]);
    setServices(INITIAL_SERVICES);
    setPrintOrders(INITIAL_PRINT_ORDERS);
    setMutations(INITIAL_MUTATIONS);
    setDebts(INITIAL_DEBTS);
    setArchivedDebts([]);
    setReturns(INITIAL_RETURNS);
    setPawns([]);
    setShift(INITIAL_SHIFT);
    setStoreProfile((prev) => {
      const updated: StoreProfile = { ...prev, isDemoMode: true };
      localStorage.setItem('jufat_store_profile', JSON.stringify(updated));
      return updated;
    });
  };

  // Backup & Restore System
  const exportBackupJSON = () => {
    const backup = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      storeProfile,
      products,
      categories,
      transactions,
      agencyTransactions,
      atmMiniTransactions,
      ppobPackages,
      ppobTransactions,
      txActivityLogs,
      services,
      printOrders,
      printServices,
      mutations,
      debts,
      archivedDebts,
      returns,
      pawns,
      shift,
      shiftHistory,
      digitalBalance,
      cashierProfiles,
      standardDrawerCash,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `JuFatCell_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackupJSON = (jsonStr: string): boolean => {
    try {
      const data = JSON.parse(jsonStr);
      if (data.storeProfile) setStoreProfile(data.storeProfile);
      if (data.products && Array.isArray(data.products)) {
        const normalized = data.products.map((p: Product) => normalizeProductRecord(p).product);
        setProducts(deduplicateProducts(normalized).products);
      }
      if (data.categories) setCategories(data.categories);
      if (data.transactions) setTransactions(data.transactions);
      if (data.agencyTransactions) setAgencyTransactions(data.agencyTransactions);
      if (data.atmMiniTransactions) setAtmMiniTransactions(data.atmMiniTransactions);
      if (data.ppobPackages) setPpobPackages(data.ppobPackages);
      if (data.ppobTransactions) setPpobTransactions(data.ppobTransactions);
      if (data.txActivityLogs) setTxActivityLogs(data.txActivityLogs);
      if (data.services) setServices(data.services);
      if (data.printOrders) setPrintOrders(data.printOrders);
      if (data.printServices) setPrintServices(data.printServices);
      if (data.mutations) setMutations(data.mutations);
      if (data.debts) setDebts(data.debts);
      if (data.archivedDebts) setArchivedDebts(data.archivedDebts);
      if (data.returns) setReturns(data.returns);
      if (data.pawns) setPawns(data.pawns);
      if (data.shift) setShift(data.shift);
      if (data.shiftHistory) setShiftHistory(data.shiftHistory);
      if (typeof data.digitalBalance === 'number' && Number.isFinite(data.digitalBalance)) {
        setDigitalBalance(Math.max(0, Math.round(data.digitalBalance)));
      }
      if (data.cashierProfiles) setCashierProfiles(data.cashierProfiles);
      if (typeof data.standardDrawerCash === 'number' && Number.isFinite(data.standardDrawerCash)) {
        setStandardDrawerCashState(Math.max(0, Math.round(data.standardDrawerCash)));
      }
      return true;
    } catch {
      return false;
    }
  };

  const resetAllDemoData = () => {
    localStorage.clear();
    setProducts(INITIAL_PRODUCTS);
    setCategories(INITIAL_CATEGORIES);
    setCart([]);
    setTransactions([]);
    setAgencyTransactions(INITIAL_AGENCY_TXS);
    setAtmMiniTransactions(INITIAL_ATM_MINI_TXS);
    setPpobPackages(INITIAL_PPOB_PACKAGES);
    setPpobTransactions([]);
    setTxActivityLogs([]);
    setServices(INITIAL_SERVICES);
    setPrintOrders(INITIAL_PRINT_ORDERS);
    setPrintServices(PRINT_PRICE_LIST);
    setMutations(INITIAL_MUTATIONS);
    setDebts(INITIAL_DEBTS);
    setArchivedDebts([]);
    setReturns(INITIAL_RETURNS);
    setPawns([]);
    setTxActivityLogs([]);
    setShift(INITIAL_SHIFT);
    setShiftHistory(INITIAL_SHIFT_HISTORY);
    setDigitalBalance(0);
    setStoreProfile(INITIAL_STORE_PROFILE);
  };

  // Helper to gather all store state into payload
  const getFullStatePayload = () => {
    return {
      version: '1.0',
      syncedAt: new Date().toISOString(),
      storeProfile,
      products,
      categories,
      transactions,
      agencyTransactions,
      atmMiniTransactions,
      ppobPackages,
      ppobTransactions,
      txActivityLogs,
      services,
      printOrders,
      printServices,
      mutations,
      debts,
      archivedDebts,
      returns,
      pawns,
      shift,
      shiftHistory,
      digitalBalance,
      cashierProfiles,
      standardDrawerCash,
    };
  };

  const applySyncedDataObject = (data: any): boolean => {
    try {
      if (data.storeProfile) {
        setStoreProfile(data.storeProfile);
        localStorage.setItem('jufat_store_profile', JSON.stringify(data.storeProfile));
      }
      if (data.products && Array.isArray(data.products)) {
        const normalized = data.products.map((p: Product) => normalizeProductRecord(p).product);
        const cleanProducts = deduplicateProducts(normalized).products;
        setProducts(cleanProducts);
        localStorage.setItem('jufat_products', JSON.stringify(cleanProducts));
      }
      if (data.categories) {
        setCategories(data.categories);
        localStorage.setItem('jufat_categories', JSON.stringify(data.categories));
      }
      if (data.transactions) {
        setTransactions(data.transactions);
        localStorage.setItem('jufat_transactions', JSON.stringify(data.transactions));
      }
      if (data.agencyTransactions) {
        setAgencyTransactions(data.agencyTransactions);
        localStorage.setItem('jufat_agency_txs', JSON.stringify(data.agencyTransactions));
      }
      if (data.atmMiniTransactions) {
        setAtmMiniTransactions(data.atmMiniTransactions);
        localStorage.setItem('jufat_atm_mini_txs', JSON.stringify(data.atmMiniTransactions));
      }
      if (data.ppobPackages) {
        setPpobPackages(data.ppobPackages);
        localStorage.setItem('jufat_ppob_packages', JSON.stringify(data.ppobPackages));
      }
      if (data.ppobTransactions) {
        setPpobTransactions(data.ppobTransactions);
        localStorage.setItem('jufat_ppob_txs', JSON.stringify(data.ppobTransactions));
      }
      if (data.txActivityLogs) {
        setTxActivityLogs(data.txActivityLogs);
        localStorage.setItem('jufat_tx_activity_logs', JSON.stringify(data.txActivityLogs));
      }
      if (data.services) {
        setServices(data.services);
        localStorage.setItem('jufat_services', JSON.stringify(data.services));
      }
      if (data.printOrders) {
        setPrintOrders(data.printOrders);
        localStorage.setItem('jufat_print_orders', JSON.stringify(data.printOrders));
      }
      if (data.printServices) {
        setPrintServices(data.printServices);
        localStorage.setItem('jufat_print_services', JSON.stringify(data.printServices));
      }
      if (data.mutations) {
        setMutations(data.mutations);
        localStorage.setItem('jufat_mutations', JSON.stringify(data.mutations));
      }
      if (data.debts) {
        setDebts(data.debts);
        localStorage.setItem('jufat_debts', JSON.stringify(data.debts));
      }
      if (data.archivedDebts) {
        setArchivedDebts(data.archivedDebts);
        localStorage.setItem('jufat_debts_archive', JSON.stringify(data.archivedDebts));
      }
      if (data.returns) {
        setReturns(data.returns);
        localStorage.setItem('jufat_returns', JSON.stringify(data.returns));
      }
      if (data.pawns) {
        setPawns(data.pawns);
        localStorage.setItem('jufat_pawns', JSON.stringify(data.pawns));
      }
      if (data.shift) {
        setShift(data.shift);
        localStorage.setItem('jufat_shift', JSON.stringify(data.shift));
      }
      if (data.shiftHistory) {
        setShiftHistory(data.shiftHistory);
        safeWriteJSON('jufat_shift_history', data.shiftHistory);
      }
      if (typeof data.digitalBalance === 'number' && Number.isFinite(data.digitalBalance)) {
        const cleanBal = Math.max(0, Math.round(data.digitalBalance));
        setDigitalBalance(cleanBal);
        try {
          localStorage.setItem('jufat_digital_operational_balance', cleanBal.toString());
        } catch {
          // ignore
        }
      }
      if (data.cashierProfiles) {
        setCashierProfiles(data.cashierProfiles);
        safeWriteJSON('jufat_cashier_profiles', data.cashierProfiles);
      }
      if (typeof data.standardDrawerCash === 'number' && Number.isFinite(data.standardDrawerCash)) {
        const cleanStd = Math.max(0, Math.round(data.standardDrawerCash));
        setStandardDrawerCashState(cleanStd);
        try {
          localStorage.setItem('jufat_standard_drawer_cash', cleanStd.toString());
        } catch {
          // ignore
        }
      }
      const now = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      setLastSavedTime(now);
      return true;
    } catch (err) {
      console.error('Error applying synced data:', err);
      return false;
    }
  };

  const pushDataToCloud = async (targetCode?: string): Promise<{ success: boolean; message: string }> => {
    const codeToUse = (targetCode || syncCode).trim().toUpperCase();
    if (!codeToUse) {
      return { success: false, message: 'Kode sinkronisasi belum dibuat atau kosong.' };
    }
    setIsSyncing(true);
    setSyncStatus('syncing');
    try {
      const payload = getFullStatePayload();
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      const deviceName = isMobile ? 'Smartphone (HP)' : 'Komputer (PC)';

      const res = await fetch('/api/sync/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeToUse, deviceName, data: payload }),
      });
      const result = await res.json();
      if (result.success) {
        setSyncStatus('success');
        setSyncCode(codeToUse);
        localStorage.setItem('jufat_sync_code', codeToUse);
        const timeNow = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        setLastSyncTime(timeNow);
        localStorage.setItem('jufat_last_sync_time', timeNow);
        setSyncMessage(`Data berhasil diunggah ke Kode ${codeToUse}`);
        setIsSyncing(false);
        return { success: true, message: result.message };
      } else {
        setSyncStatus('error');
        setSyncMessage(result.message || 'Gagal sinkron data');
        setIsSyncing(false);
        return { success: false, message: result.message };
      }
    } catch (err: any) {
      setSyncStatus('error');
      setSyncMessage(err?.message || 'Koneksi ke server gagal');
      setIsSyncing(false);
      return { success: false, message: err?.message || 'Gagal terhubung ke server' };
    }
  };

  const pullDataFromCloud = async (targetCode: string): Promise<{ success: boolean; message: string; data?: any }> => {
    const cleanCode = targetCode.trim().toUpperCase();
    if (!cleanCode) {
      return { success: false, message: 'Kode sinkronisasi tidak boleh kosong.' };
    }
    setIsSyncing(true);
    setSyncStatus('syncing');
    try {
      const res = await fetch(`/api/sync/pull/${encodeURIComponent(cleanCode)}`);
      const result = await res.json();
      if (result.success && result.data) {
        applySyncedDataObject(result.data);
        setSyncCode(cleanCode);
        localStorage.setItem('jufat_sync_code', cleanCode);
        const timeNow = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        setLastSyncTime(timeNow);
        localStorage.setItem('jufat_last_sync_time', timeNow);
        setSyncStatus('success');
        setSyncMessage(`Berhasil menyinkronkan data dari Kode ${cleanCode}`);
        setIsSyncing(false);
        return {
          success: true,
          message: `Data dari ${result.deviceName || 'PC'} berhasil diterapkan ke perangkat ini!`,
          data: result.data,
        };
      } else {
        setSyncStatus('error');
        setSyncMessage(result.message || 'Kode tidak ditemukan');
        setIsSyncing(false);
        return { success: false, message: result.message || 'Kode tidak ditemukan.' };
      }
    } catch (err: any) {
      setSyncStatus('error');
      setSyncMessage(err?.message || 'Gagal menarik data');
      setIsSyncing(false);
      return { success: false, message: err?.message || 'Gagal menghubungi server' };
    }
  };

  const generateNewSyncCode = async (): Promise<{ success: boolean; code?: string; message?: string }> => {
    setIsSyncing(true);
    try {
      const payload = getFullStatePayload();
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      const deviceName = isMobile ? 'Smartphone (HP)' : 'Komputer (PC)';

      const res = await fetch('/api/sync/generate-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceName, data: payload }),
      });
      const result = await res.json();
      if (result.success && result.code) {
        setSyncCode(result.code);
        localStorage.setItem('jufat_sync_code', result.code);
        const timeNow = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        setLastSyncTime(timeNow);
        localStorage.setItem('jufat_last_sync_time', timeNow);
        setSyncStatus('success');
        setSyncMessage(`Kode baru: ${result.code}`);
        setIsSyncing(false);
        return { success: true, code: result.code, message: result.message };
      } else {
        setIsSyncing(false);
        return { success: false, message: result.message || 'Gagal membuat kode' };
      }
    } catch (err: any) {
      setIsSyncing(false);
      return { success: false, message: err?.message || 'Gagal membuat kode' };
    }
  };

  const disconnectSync = () => {
    setSyncCode('');
    localStorage.removeItem('jufat_sync_code');
    setSyncStatus('idle');
    setSyncMessage('');
  };

  const toggleAutoSync = (enabled: boolean) => {
    setIsAutoSyncEnabled(enabled);
    localStorage.setItem('jufat_auto_sync', String(enabled));
  };

  // URL Query Sync Parameter Check (e.g. ?sync=JF-8468)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const syncParam = params.get('sync');
      if (syncParam) {
        const cleanParam = syncParam.trim().toUpperCase();
        setSyncCode(cleanParam);
        setIsSyncModalOpen(true);
      }
    }
  }, []);

  // Comprehensive Auto-Sync: debounced push whenever ANY division transaction changes + periodic safety sync + online/focus flush
  useEffect(() => {
    if (!isAutoSyncEnabled || !syncCode) return;
    const debounceTimer = setTimeout(() => {
      pushDataToCloud(syncCode).catch(() => {});
    }, 3000);
    return () => clearTimeout(debounceTimer);
  }, [
    isAutoSyncEnabled,
    syncCode,
    storeProfile,
    products,
    categories,
    transactions,
    agencyTransactions,
    atmMiniTransactions,
    ppobPackages,
    ppobTransactions,
    services,
    printOrders,
    printServices,
    mutations,
    debts,
    archivedDebts,
    returns,
    pawns,
    shift,
    shiftHistory,
    digitalBalance,
  ]);

  useEffect(() => {
    if (!isAutoSyncEnabled || !syncCode) return;
    const interval = setInterval(() => {
      pushDataToCloud(syncCode).catch(() => {});
    }, 45000);
    const flushSync = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        pushDataToCloud(syncCode).catch(() => {});
      }
    };
    window.addEventListener('online', flushSync);
    document.addEventListener('visibilitychange', flushSync);
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', flushSync);
      document.removeEventListener('visibilitychange', flushSync);
    };
  }, [isAutoSyncEnabled, syncCode]);

  // =========================================================================
  // AUTOMATIC TRANSACTION CAPTURE ENGINE (Gmail + HP Notification Webhook)
  // =========================================================================
  const updateAutoCaptureSettings = (patch: Partial<AutoCaptureSettings>) => {
    setAutoCaptureSettings((prev) => ({ ...prev, ...patch }));
  };

  const clearAutoCaptureBanner = () => setAutoCaptureBannerMessage(null);

  const commitDetectedRecordToStore = useCallback(
    (
      rec: AutoCaptureCapturedRecord,
      cashOffset: number
    ): {
      finalRecord: AutoCaptureCapturedRecord;
      drawerDelta: number;
    } => {
      if (rec.domain === 'atm_mini' && rec.atmPayload) {
        const p = rec.atmPayload;
        const createdTx = recordAtmMiniTransaction(
          p.atmType,
          p.bankName,
          p.cardType,
          p.cardNumberMasked,
          p.customerName,
          p.nominal,
          p.adminEdcFee,
          p.counterFee,
          p.targetAccountOrPhone || undefined,
          p.note,
          p.paymentMethod,
          undefined,
          undefined,
          p.adminDeductionType,
          undefined,
          undefined,
          { suppressReceiptModal: true, cashBalanceOffset: cashOffset }
        );
        const isPotong = p.atmType === 'tarik_tunai_atm' && p.adminDeductionType === 'potong_tunai';
        const isTunaiKonter =
          p.atmType === 'tarik_tunai_atm' && p.adminDeductionType === 'tunai_konter';
        const totalAdmin = p.adminEdcFee + p.counterFee;
        const drawerDelta =
          p.atmType === 'tarik_tunai_atm'
            ? isTunaiKonter
              ? totalAdmin - p.nominal
              : -(isPotong ? Math.max(0, p.nominal - totalAdmin) : p.nominal)
            : p.paymentMethod === 'tunai'
            ? p.nominal + totalAdmin
            : 0;

        return {
          finalRecord: {
            ...rec,
            status: 'recorded',
            recordedTxId: createdTx.id,
            recordedRefNo: createdTx.traceNo,
          },
          drawerDelta,
        };
      }

      if (rec.domain === 'ppob' && rec.ppobPayload) {
        const p = rec.ppobPayload;
        const createdTx = recordPPOBTransaction(
          p.category,
          p.provider,
          p.targetNumber,
          p.packageName,
          p.hpp,
          p.sellingPrice,
          p.customerName,
          p.paymentMethod,
          undefined,
          undefined,
          p.note,
          undefined,
          { suppressReceiptModal: true, cashBalanceOffset: cashOffset }
        );
        return {
          finalRecord: {
            ...rec,
            status: 'recorded',
            recordedTxId: createdTx.id,
            recordedRefNo: createdTx.refNo,
          },
          drawerDelta: p.paymentMethod === 'tunai' ? p.sellingPrice : 0,
        };
      }

      return { finalRecord: rec, drawerDelta: 0 };
    },
    [recordAtmMiniTransaction, recordPPOBTransaction]
  );

  const ingestRawNotifications = useCallback(
    (rawInputs: RawNotificationInput[]): { capturedCount: number; recordedCount: number } => {
      if (rawInputs.length === 0) return { capturedCount: 0, recordedCount: 0 };

      const newlyCaptured: AutoCaptureCapturedRecord[] = [];
      const newFingerprints: string[] = [];
      let runningCashOffset = 0;
      let recordedCount = 0;

      for (const raw of rawInputs) {
        const detected = detectAutoTransactionFromNotification(raw, autoCaptureSettings);
        if (!detected) continue;

        if (processedFingerprintSetRef.current.has(detected.fingerprint)) {
          continue;
        }
        processedFingerprintSetRef.current.add(detected.fingerprint);
        newFingerprints.push(detected.fingerprint);

        const shouldAutoRecord =
          autoCaptureSettings.autoRecordDirect &&
          detected.amount > 0 &&
          (detected.domain === 'atm_mini' ||
            (detected.domain === 'ppob' && Boolean(detected.ppobPayload?.targetNumber)));

        if (shouldAutoRecord) {
          const { finalRecord, drawerDelta } = commitDetectedRecordToStore(
            detected,
            runningCashOffset
          );
          runningCashOffset += drawerDelta;
          recordedCount += 1;
          newlyCaptured.push(finalRecord);
        } else {
          newlyCaptured.push(detected);
        }
      }

      if (newFingerprints.length > 0) {
        setProcessedAutoFingerprints((prev) => [...prev, ...newFingerprints].slice(-1000));
      }
      if (newlyCaptured.length > 0) {
        setAutoCaptureRecords((prev) => [...newlyCaptured, ...prev].slice(0, 250));
        if (recordedCount > 0) {
          const firstTitle = newlyCaptured[0].title;
          setAutoCaptureBannerMessage(
            recordedCount === 1
              ? `Otomatis Tercatat: ${firstTitle} (Rp ${newlyCaptured[0].amount.toLocaleString('id-ID')})`
              : `${recordedCount} transaksi baru (SeaBank / QRIS / E-Wallet / PPOB) otomatis tercatat ke Kas & Riwayat.`
          );
        }
      }

      return { capturedCount: newlyCaptured.length, recordedCount };
    },
    [autoCaptureSettings, commitDetectedRecordToStore]
  );

  const syncAutoCaptureNow = useCallback(async (): Promise<{
    capturedCount: number;
    recordedCount: number;
  }> => {
    const hasAnyGmail = hasLiveGmailToken();
    const hasWebhook = Boolean(webhookChannelInfo?.connected);

    if (!hasAnyGmail && !hasWebhook) {
      return { capturedCount: 0, recordedCount: 0 };
    }

    setIsCheckingAutoCapture(true);
    setAutoCaptureError(null);
    const collectedInputs: RawNotificationInput[] = [];
    const webhookEventIdsToAck: string[] = [];

    try {
      if (hasAnyGmail) {
        const gmailRes = await fetchRecentTransactionEmailsForAllAccounts(
          15,
          autoCaptureSettings.extraKeywords
        );
        if (gmailRes.messages.length > 0) {
          collectedInputs.push(...gmailRes.messages);
        }
        const nowLabel = new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setGmailSyncMetaByEmail((prev) => {
          const next = { ...prev };
          for (const email of Object.keys(gmailRes.scannedByEmail)) {
            next[email] = { lastSyncedAt: nowLabel, error: null };
          }
          for (const email of gmailRes.expiredEmails) {
            next[email] = {
              ...next[email],
              error: 'Sesi Gmail perlu disambung ulang 1-tap.',
            };
          }
          for (const [email, errMsg] of Object.entries(gmailRes.errorsByEmail)) {
            next[email] = { ...next[email], error: errMsg };
          }
          return next;
        });
        if (gmailRes.expiredEmails.length > 0) {
          setLiveEmailTick((t) => t + 1);
        }
      }

      if (hasWebhook) {
        try {
          const pullRes = await fetch('/api/auto-capture/pull', { credentials: 'include' });
          if (pullRes.ok) {
            const pullJson = await pullRes.json();
            if (Array.isArray(pullJson?.events) && pullJson.events.length > 0) {
              for (const ev of pullJson.events) {
                collectedInputs.push({
                  sourceChannel: 'webhook_hp',
                  sourceMessageId: ev.id,
                  senderOrApp: ev.appName,
                  subjectOrTitle: ev.title,
                  bodyText: ev.text,
                  receivedAtIso: ev.receivedAtIso,
                });
                webhookEventIdsToAck.push(ev.id);
              }
            }
          } else if (pullRes.status === 401) {
            setWebhookChannelInfo({ connected: false, channelId: null });
          }
        } catch {
          // Ignore transient network hiccup on poll
        }
      }

      const summary = ingestRawNotifications(collectedInputs);

      if (webhookEventIdsToAck.length > 0) {
        fetch('/api/auto-capture/ack', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ eventIds: webhookEventIdsToAck }),
        }).catch(() => {});
      }

      setLastAutoCaptureCheck(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      return summary;
    } catch (err: any) {
      setAutoCaptureError(err?.message || 'Gagal memeriksa transaksi otomatis.');
      return { capturedCount: 0, recordedCount: 0 };
    } finally {
      setIsCheckingAutoCapture(false);
    }
  }, [webhookChannelInfo, autoCaptureSettings.extraKeywords, ingestRawNotifications]);

  const syncAutoCaptureRef = useRef(syncAutoCaptureNow);
  useEffect(() => {
    syncAutoCaptureRef.current = syncAutoCaptureNow;
  }, [syncAutoCaptureNow]);

  // Subscribe to Firebase Google Auth state + initial HP Webhook session check
  useEffect(() => {
    const unsub = subscribeGmailAuthState((user) => {
      if (user?.email) {
        const lower = user.email.trim().toLowerCase();
        setGmailAccountEmails((prev) => (prev.includes(lower) ? prev : [...prev, lower]));
      }
      setLiveEmailTick((t) => t + 1);
    });

    fetch('/api/auto-capture/session', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (info && info.connected) {
          setWebhookChannelInfo({
            connected: true,
            channelId: info.channelId,
            deviceLabel: info.deviceLabel,
            lastPushAt: info.lastPushAt,
          });
        } else {
          setWebhookChannelInfo({ connected: false, channelId: null });
        }
      })
      .catch(() => {
        setWebhookChannelInfo({ connected: false, channelId: null });
      });

    return () => unsub();
  }, []);

  // Automatic background polling + instant check when returning from SeaBank / DANA / OrderKuota
  useEffect(() => {
    const isAnyLive = isGmailConnected || Boolean(webhookChannelInfo?.connected);
    if (!isAnyLive) return;

    syncAutoCaptureRef.current().catch(() => {});

    const intervalMs = Math.max(15, autoCaptureSettings.pollIntervalSeconds || 30) * 1000;
    const timer = setInterval(() => {
      syncAutoCaptureRef.current().catch(() => {});
    }, intervalMs);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        syncAutoCaptureRef.current().catch(() => {});
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [isGmailConnected, webhookChannelInfo?.connected, autoCaptureSettings.pollIntervalSeconds]);

  const connectGmailAutoCapture = async (hintEmail?: string): Promise<boolean> => {
    setAutoCaptureError(null);
    try {
      const { email } = await signInForGmailAutoCapture(hintEmail);
      setGmailAccountEmails((prev) => (prev.includes(email) ? prev : [...prev, email]));
      setGmailSyncMetaByEmail((prev) => ({
        ...prev,
        [email]: { ...prev[email], error: null },
      }));
      setLiveEmailTick((t) => t + 1);
      await syncAutoCaptureRef.current();
      return true;
    } catch (err: any) {
      setAutoCaptureError(err?.message || 'Gagal masuk dengan akun Google.');
      return false;
    }
  };

  const disconnectGmailAccount = async (email: string): Promise<void> => {
    const lower = email.trim().toLowerCase();
    await signOutGmailAccount(lower);
    setGmailAccountEmails((prev) => prev.filter((e) => e !== lower));
    setGmailSyncMetaByEmail((prev) => {
      const next = { ...prev };
      delete next[lower];
      return next;
    });
    setLiveEmailTick((t) => t + 1);
  };

  const disconnectGmailAutoCapture = async (): Promise<void> => {
    await signOutGmailAutoCapture();
    setGmailAccountEmails([]);
    setGmailSyncMetaByEmail({});
    setLiveEmailTick((t) => t + 1);
  };

  const createHpWebhookChannel = async (
    deviceLabel = 'HP Owner'
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch('/api/auto-capture/channels', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ deviceLabel }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          message:
            'Server API tidak aktif di domain statis ini (misal Vercel). Buka lewat link aplikasi utama AI Studio / Node server agar kanal webhook HP aktif.',
        };
      }
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, message: json?.message || 'Gagal membuat kanal notifikasi HP.' };
      }
      setWebhookChannelInfo({
        connected: true,
        channelId: json.channelId,
        deviceLabel: json.deviceLabel,
        lastPushAt: null,
      });
      setLatestWebhookSecretOnce(json.webhookSecret);
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal terhubung ke server.' };
    }
  };

  const unlockHpWebhookChannel = async (
    channelId: string,
    secret: string
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch('/api/auto-capture/channels/unlock', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ channelId, secret }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          message:
            'Server API tidak aktif di domain statis ini. Buka lewat link aplikasi utama AI Studio / Node server.',
        };
      }
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, message: json?.message || 'Gagal membuka kanal.' };
      }
      setWebhookChannelInfo({
        connected: true,
        channelId: json.channelId,
        deviceLabel: json.deviceLabel,
        lastPushAt: json.lastPushAt,
      });
      setLatestWebhookSecretOnce(null);
      await syncAutoCaptureRef.current();
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal menghubungi server.' };
    }
  };

  const disconnectHpWebhookChannel = async (): Promise<void> => {
    try {
      await fetch('/api/auto-capture/disconnect', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
    } catch {
      // ignore
    }
    setWebhookChannelInfo({ connected: false, channelId: null });
    setLatestWebhookSecretOnce(null);
  };

  const testAutoCaptureNotification = (
    input: RawNotificationInput
  ): AutoCaptureCapturedRecord | null => {
    const uniqueInput: RawNotificationInput = {
      ...input,
      sourceMessageId: `manual-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    };
    const detected = detectAutoTransactionFromNotification(uniqueInput, autoCaptureSettings);
    if (!detected) return null;

    if (autoCaptureSettings.autoRecordDirect && detected.amount > 0) {
      const { finalRecord } = commitDetectedRecordToStore(detected, 0);
      setAutoCaptureRecords((prev) => [finalRecord, ...prev].slice(0, 250));
      setAutoCaptureBannerMessage(
        `Otomatis Tercatat: ${finalRecord.title} (Rp ${finalRecord.amount.toLocaleString('id-ID')})`
      );
      return finalRecord;
    }

    setAutoCaptureRecords((prev) => [detected, ...prev].slice(0, 250));
    return detected;
  };

  const confirmPendingAutoCapture = (
    recordId: string,
    overrides?: { amount?: number; feeOrProfit?: number }
  ): boolean => {
    const target = autoCaptureRecords.find((r) => r.id === recordId);
    if (!target || target.status === 'recorded') return false;

    let patched = target;
    if (overrides) {
      if (target.domain === 'atm_mini' && target.atmPayload) {
        const nextNom = overrides.amount ?? target.atmPayload.nominal;
        const nextFee = overrides.feeOrProfit ?? target.atmPayload.counterFee;
        patched = {
          ...target,
          amount: nextNom,
          feeOrProfit: nextFee,
          atmPayload: { ...target.atmPayload, nominal: nextNom, counterFee: nextFee },
        };
      } else if (target.domain === 'ppob' && target.ppobPayload) {
        const nextSelling = overrides.amount ?? target.ppobPayload.sellingPrice;
        const nextHpp =
          overrides.feeOrProfit !== undefined
            ? Math.max(0, nextSelling - overrides.feeOrProfit)
            : target.ppobPayload.hpp;
        patched = {
          ...target,
          amount: nextSelling,
          feeOrProfit: nextSelling - nextHpp,
          ppobPayload: { ...target.ppobPayload, hpp: nextHpp, sellingPrice: nextSelling },
        };
      }
    }

    const { finalRecord } = commitDetectedRecordToStore(patched, 0);
    setAutoCaptureRecords((prev) => prev.map((r) => (r.id === recordId ? finalRecord : r)));
    return true;
  };

  const ignoreAutoCaptureRecord = (recordId: string) => {
    setAutoCaptureRecords((prev) =>
      prev.map((r) => (r.id === recordId ? { ...r, status: 'ignored' } : r))
    );
  };

  const clearAutoCaptureRecords = () => {
    setAutoCaptureRecords([]);
  };

  const openReportCenter = useCallback((sections?: ReportSectionId[]) => {
    setReportInitialSections(sections && sections.length > 0 ? sections : null);
    setIsReportModalOpen(true);
  }, []);

  const pendingAutoCaptureCount = autoCaptureRecords.filter(
    (r) => r.status === 'pending_review'
  ).length;

  return (
    <POSContext.Provider
      value={{
        activeTab,
        setActiveTab,
        shift,
        setShift,
        cashierProfiles,
        updateCashierProfile,
        switchCashierRole,
        toggleRole,
        storeProfile,
        updateStoreProfile,
        exitDemoMode,
        enterDemoMode,
        lastSavedTime,
        products,
        transactions,
        categories,
        addCategory,
        deleteCategory,
        importProductsFromExcel,
        exportProductsToExcel,
        downloadExcelTemplate,
        selectedCategory,
        setSelectedCategory,
        searchQuery,
        setSearchQuery,
        cart,
        addToCart,
        addPPOBToCart,
        addPrintItemToCart,
        addPrintOrderToCart,
        addServiceToCart,
        addAtmMiniToCart,
        addCustomCartItem,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        cartSubtotal,
        cartTotalCount,
        isMasterCartModalOpen,
        setIsMasterCartModalOpen,
        checkoutPOS,
        agencyTransactions,
        recordAgencyTransaction,
        atmMiniTransactions,
        recordAtmMiniTransaction,
        updateAtmMiniTransaction,
        ppobPackages,
        addPPOBPackage,
        updatePPOBPackage,
        deletePPOBPackage,
        ppobTransactions,
        recordPPOBTransaction,
        updatePPOBTransaction,
        deletePPOBTransaction,
        txActivityLogs,
        services,
        addServiceTicket,
        updateServiceStatus,
        updateServiceTicket,
        deleteServiceTicket,
        printOrders,
        addPrintOrder,
        updatePrintOrderStatus,
        deletePrintOrder,
        printServices,
        addPrintService,
        updatePrintService,
        deletePrintService,
        resetPrintServices,
        mutations,
        addCashMutation,
        drawerCashBalance,
        updateStartingCash,
        adjustDrawerCash,
        exportCashMutationCSV,
        digitalBalance,
        updateDigitalBalance,
        lastSyncEvent,
        clearLastSyncEvent,
        debts,
        archivedDebts,
        payDebt,
        addDebt,
        returns,
        updateReturnStatus,
        addReturnRecord,
        pawns,
        addPawnRecord,
        payPawnRecord,
        extendPawnRecord,
        updatePawnRecord,
        deletePawnRecord,
        addProduct,
        updateProduct,
        deleteProduct,
        restockProduct,
        recalculateProductCatalog,
        deduplicateTwinProducts,
        receiptData,
        isReceiptModalOpen,
        openReceipt,
        closeReceipt,
        isShiftModalOpen,
        setIsShiftModalOpen,
        isCashMutationModalOpen,
        setIsCashMutationModalOpen,
        isMobileSidebarOpen,
        setIsMobileSidebarOpen,
        isBottomNavVisible,
        setIsBottomNavVisible,
        toggleBottomNav,
        standardDrawerCash,
        setStandardDrawerCash,
        shiftHistory,
        closeShiftDrawer,
        openNewShift,
        exportBackupJSON,
        importBackupJSON,
        resetAllDemoData,
        syncCode,
        setSyncCode,
        isSyncModalOpen,
        setIsSyncModalOpen,
        isSyncing,
        lastSyncTime,
        syncStatus,
        syncMessage,
        isAutoSyncEnabled,
        generateNewSyncCode,
        pushDataToCloud,
        pullDataFromCloud,
        disconnectSync,
        toggleAutoSync,
        revertAtmMiniTransaction,
        revertPPOBTransaction,
        isAutoCaptureModalOpen,
        setIsAutoCaptureModalOpen,
        autoCaptureSettings,
        updateAutoCaptureSettings,
        autoCaptureRecords,
        pendingAutoCaptureCount,
        gmailAccounts,
        gmailUserEmail,
        isGmailConnected,
        isGmailNeedsReconnect,
        isCheckingAutoCapture,
        lastAutoCaptureCheck,
        autoCaptureError,
        autoCaptureBannerMessage,
        clearAutoCaptureBanner,
        webhookChannelInfo,
        latestWebhookSecretOnce,
        connectGmailAutoCapture,
        disconnectGmailAccount,
        disconnectGmailAutoCapture,
        createHpWebhookChannel,
        unlockHpWebhookChannel,
        disconnectHpWebhookChannel,
        syncAutoCaptureNow,
        testAutoCaptureNotification,
        confirmPendingAutoCapture,
        ignoreAutoCaptureRecord,
        clearAutoCaptureRecords,
        isReportModalOpen,
        setIsReportModalOpen,
        reportInitialSections,
        openReportCenter,
        themeAccent,
        setThemeAccent,
        storageWarning,
        clearStorageWarning,
      }}
    >
      {children}
    </POSContext.Provider>
  );
};

export const usePOS = () => {
  const context = useContext(POSContext);
  if (!context) throw new Error('usePOS must be used within a POSProvider');
  return context;
};
