export type ProductCategory = string;

export interface ProductPriceTier {
  id?: string;
  qty: number; // Jumlah satuan dasar per paket grosir (misal: 3, 4, 500)
  price: number; // Total harga paket untuk qty tersebut (misal: 5000, 1000, 55000)
  label?: string; // Label opsional, misal: "Paket 3", "Per 4 Lembar", "1 Rim"
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  hpp: number; // Harga Pokok Penjualan (per satuan dasar)
  price: number; // Harga Jual Eceran (per satuan dasar)
  priceTiers?: ProductPriceTier[]; // Daftar harga grosir / paket kelipatan (opsional)
  stock: number; // Stok di gudang dalam satuan dasar (misal: lembar / pcs)
  minStock: number;
  unit: string;
  image?: string;
  barcode?: string;
}

export type CartItemType = 'produk' | 'ppob' | 'percetakan' | 'service' | 'atm_mini';

export interface CartItemMetadata {
  // Wholesale / Tiered Pricing specific
  pricingSummary?: string;
  pricingSavings?: number;
  retailSubtotal?: number;
  // PPOB specific
  ppobCategory?: PPOBCategory;
  targetNumber?: string;
  provider?: string;
  packageName?: string;
  period?: string;
  adminFee?: number;
  rawPrice?: number;
  // Percetakan specific
  printCategory?: string;
  specNote?: string;
  unit?: string;
  customerName?: string;
  customerPhone?: string;
  fileOrNote?: string;
  // Service specific
  serviceTicketId?: string;
  deviceModel?: string;
  technicianName?: string;
  problemDescription?: string;
  originalTotalCost?: number;
  downPaymentPaid?: number;
  // ATM Mini specific
  atmType?: AtmMiniType;
  bankName?: string;
  cardType?: AtmMiniTransaction['cardType'];
  cardNumberMasked?: string;
  nominal?: number;
  adminEdcFee?: number;
  counterFee?: number;
  targetAccountOrPhone?: string;
  note?: string;
}

export interface CartItem {
  id?: string;
  itemType?: CartItemType; // 'produk' | 'ppob' | 'percetakan' | 'service'
  product: Product;
  quantity: number;
  discount: number;
  subtotal: number;
  metadata?: CartItemMetadata;
}

export type PaymentMethod = 'tunai' | 'qris' | 'transfer' | 'hutang';

export interface POSTransaction {
  id: string;
  invoiceNo: string;
  date: string;
  cashier: string;
  customerName: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: PaymentMethod;
  cashTendered: number;
  changeAmount: number;
  paidAmount?: number;
  remainingDebt?: number;
  isPartialPayment?: boolean;
  dueDate?: string;
  type: 'pos_penjualan';
  note?: string;
  isMasterCart?: boolean;
}

export type AgencyType =
  | 'transfer_bank'
  | 'tarik_tunai'
  | 'setor_tunai'
  | 'ewallet'
  | 'briva_va';

export interface AgencyTransaction {
  id: string;
  refNo: string;
  date: string;
  type: AgencyType;
  provider: string; // BCA, BRI, Mandiri, BNI, DANA, GoPay, OVO, ShopeePay, etc.
  targetNumber: string; // No Rekening / No HP / No VA
  customerName: string;
  customerPhone?: string;
  nominal: number;
  bankAdminFee: number;
  counterFee: number; // Laba Jasa Konter Ju-Fat Cell
  totalCustomerPaid: number;
  paymentMethod: 'tunai' | 'transfer';
  status: 'sukses' | 'pending' | 'gagal';
  note?: string;
}

export type AtmMiniType =
  | 'tarik_tunai_atm'
  | 'transfer_atm'
  | 'topup_ewallet_atm'
  | 'mbanking_atm'
  | 'ewallet_mbanking_atm'
  | 'qris_atm'
  | 'cek_saldo_atm';

export type TransactionActivityAction =
  | 'dibuat'
  | 'nominal_diubah'
  | 'status_diubah'
  | 'pembayaran_hutang'
  | 'data_diubah'
  | 'dibatalkan';

export interface TransactionActivityChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface TransactionActivityLogEntry {
  id: string;
  txId: string;
  refNo: string;
  domain: 'ppob' | 'atm_mini';
  timestamp: string;
  isoTimestamp: string;
  action: TransactionActivityAction;
  title: string;
  summary: string;
  actor: string;
  changes?: TransactionActivityChange[];
}

export interface AtmMiniTransaction {
  id: string;
  terminalId: string;
  traceNo: string;
  approvalCode: string;
  date: string;
  type: AtmMiniType;
  bankName: string;
  cardType: 'GPN' | 'Mastercard' | 'Visa' | 'BCA Card' | 'QRIS' | 'M-Banking' | 'E-Wallet';
  cardNumberMasked: string;
  customerName: string;
  targetAccountOrPhone?: string;
  nominal: number;
  adminEdcFee: number;
  counterFee: number;
  totalDebited: number;
  cashHandedOrReceived: number;
  paymentMethod?: 'tunai' | 'qris' | 'hutang';
  paidAmount?: number;
  remainingDebt?: number;
  isPartialPayment?: boolean;
  dueDate?: string;
  adminDeductionType?: 'tambah_transfer' | 'potong_tunai' | 'tunai_konter';
  status: 'sukses' | 'gagal';
  discount?: number;
  note?: string;
  masterCartInvoiceNo?: string;
  activityLogs?: TransactionActivityLogEntry[];
}

export type PPOBCategory =
  | 'pulsa'
  | 'data'
  | 'pln'
  | 'pln_bulanan'
  | 'wifi'
  | 'game'
  | 'bpjs'
  | 'pdam'
  | 'tagihan';

export interface PPOBPackage {
  id: string;
  category: PPOBCategory;
  provider: string; // e.g. Telkomsel, Indosat, XL, Axis, Tri, Smartfren, PLN, Tagihan
  name: string;
  hpp: number;
  price: number;
  desc?: string;
}

export interface PPOBTransaction {
  id: string;
  refNo: string;
  date: string;
  category: PPOBCategory;
  provider: string;
  targetNumber: string;
  packageName: string;
  hpp: number;
  sellingPrice: number;
  profit: number;
  customerName: string;
  paymentMethod: 'tunai' | 'qris' | 'hutang';
  paidAmount?: number;
  remainingDebt?: number;
  isPartialPayment?: boolean;
  dueDate?: string;
  status: 'sukses' | 'proses' | 'gagal';
  discount?: number;
  masterCartInvoiceNo?: string;
  activityLogs?: TransactionActivityLogEntry[];
}

export type ServiceStatus = 'antrean' | 'proses' | 'selesai' | 'diambil';

export interface ServiceTicket {
  id: string; // e.g. SRV-2026-001
  dateIn: string;
  dateCompleted?: string;
  customerName: string;
  customerPhone: string;
  deviceModel: string;
  imeiOrSn?: string;
  problemDescription: string;
  status: ServiceStatus;
  sparepartCost: number;
  laborFee: number;
  downPayment: number;
  totalCost: number;
  technicianName: string;
  warrantyDays: number;
  technicianNote?: string;
  discount?: number;
  initialEstimatedCost?: number;
  costRevisionHistory?: {
    date: string;
    reason: string;
    prevTotal: number;
    newTotal: number;
    addedAmount: number;
  }[];
  remainingDebt?: number;
  isPartialPayment?: boolean;
  dueDate?: string;
  masterCartInvoiceNo?: string;
}

export type CashMutationCategory =
  | 'penjualan_pos'
  | 'jasa_transfer'
  | 'pulsa_ppob'
  | 'service_hp'
  | 'percetakan'
  | 'gadai_cair'
  | 'gadai_tebus'
  | 'operasional_keluar'
  | 'belanja_stok'
  | 'piutang_masuk'
  | 'setor_bank'
  | 'modal_shift'
  | 'lain_lain';

export interface CashMutation {
  id: string;
  timestamp: string;
  type: 'masuk' | 'keluar';
  category: CashMutationCategory;
  description: string;
  amount: number;
  paymentMethod: 'tunai' | 'non_tunai';
  runningCashBalance: number;
  recordedBy: string;
}

export interface DebtRecord {
  id: string;
  invoiceOrRef: string;
  date: string;
  customerName: string;
  customerPhone: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate: string;
  status: 'belum_lunas' | 'cicilan' | 'lunas';
  paidOffAt?: string;
  discount?: number;
  note?: string;
}

export interface ReturnRecord {
  id: string;
  returNo: string;
  date: string;
  productName: string;
  sku: string;
  supplierName: string;
  quantity: number;
  unitHpp: number;
  reason: string;
  status: 'menunggu_supplier' | 'diganti_unit' | 'refund_dana';
}

export type CashierSlot = 'owner' | 'kasir_1' | 'kasir_2';

export interface CashierProfile {
  slot: CashierSlot;
  name: string;
  defaultShiftName: string;
  role: 'owner' | 'kasir';
  email: string;
}

export interface ShiftCashDenominations {
  d100000: number;
  d50000: number;
  d20000: number;
  d10000: number;
  d5000: number;
  d2000: number;
  d1000: number;
  pecahCoins: number;
}

export interface ShiftDigitalBalanceEntry {
  id: string;
  label: string;
  amount: number;
}

export interface ShiftRecord {
  id: string;
  shiftNumber: number;
  shiftName: string;
  cashierName: string;
  cashierSlot: CashierSlot;
  role: 'owner' | 'kasir';
  startTime: string; // Jam buka (pagi/siang)
  endTime: string;   // Jam tutup (malam/pergantian)
  duration?: string; // Durasi shift
  startingCash: number;
  systemCash: number;
  actualCash: number;
  difference: number;
  depositAmount?: number;
  depositRecipient?: string;
  remainingCashInDrawer: number;
  cashDenominations?: ShiftCashDenominations;
  digitalBalances?: ShiftDigitalBalanceEntry[];
  totalDigitalBalance?: number;
  systemDigitalBalance?: number;
  digitalDifference?: number;
  note?: string;
  closeType: 'tutup_toko' | 'serah_terima';
}

export interface ShiftState {
  shiftNumber: number;
  shiftName: string;
  cashierName: string;
  cashierEmail: string;
  role: 'owner' | 'kasir';
  cashierSlot: CashierSlot;
  isSwappedShift?: boolean;
  originalCashierName?: string;
  startTime: string;
  startingCash: number; // Kas Awal di Laci
  isOpen: boolean; // TRUE: Register Buka / Shift Aktif. FALSE: Register Tutup / Toko Tutup
  closedAt?: string; // e.g. "22:15 WIB · 8 Nov 2026"
  closedBy?: string; // e.g. "Siti (Kasir Sore)"
  closingCash?: number; // e.g. 500000
  closingNotes?: string;
  lastShiftDuration?: string;
}

export interface StoreProfile {
  name: string;
  subtitle: string;
  address: string;
  phone: string;
  receiptFooter: string;
  logo?: string; // Base64 data URL or image URL
  isDemoMode: boolean; // true = Demo Mode with mock data, false = Live Production Mode
}

export type PrintServiceCategory =
  | 'print_dokumen'
  | 'fotokopi'
  | 'cetak_foto'
  | 'banner_spanduk'
  | 'stiker_label'
  | 'jilid_laminating'
  | 'undangan_nota'
  | 'kartu_nama_id';

export type PrintOrderStatus = 'antrean' | 'proses' | 'selesai' | 'diambil';

export interface PrintPriceTier {
  minQty: number;
  price: number;
  label?: string; // e.g. "1 - 20 lbr", "21 - 50 lbr", "51 - 100 lbr", "101+ lbr"
}

export interface PrintServiceItem {
  id: string;
  category: PrintServiceCategory;
  name: string;
  price: number; // default base unit price
  unit: string;
  desc?: string;
  tiers?: PrintPriceTier[];
}

export interface PrintOrderItem {
  id: string;
  serviceName: string;
  category: PrintServiceCategory;
  quantity: number;
  unit: string; // 'lembar' | 'meter' | 'pcs' | 'buku' | 'paket'
  pricePerUnit: number;
  subtotal: number;
  basePrice?: number;
  isCustomPrice?: boolean;
  specNote?: string;
}

export interface PrintOrder {
  id: string; // e.g. PRT-2026-001
  date: string;
  dateCompleted?: string;
  customerName: string;
  customerPhone: string;
  items: PrintOrderItem[];
  totalAmount: number;
  downPayment: number;
  remainingAmount: number;
  paymentMethod: PaymentMethod;
  status: PrintOrderStatus;
  deadline?: string;
  fileOrNote?: string;
  discount?: number;
  paidAmount?: number;
  isPartialPayment?: boolean;
  dueDate?: string;
  masterCartInvoiceNo?: string;
}

export interface SyncTransactionEvent {
  id: string;
  timestamp: string;
  source: 'kasir' | 'atm_mini' | 'manual';
  actionTitle: string;
  customerName: string;
  drawerCashDelta: number;
  digitalBalanceDelta: number;
  note?: string;
}

export type AutoCaptureSourceChannel = 'gmail' | 'webhook_hp' | 'manual_test';

export type AutoCaptureCategoryBadge =
  | 'SeaBank'
  | 'Tarik Tunai QRIS'
  | 'QRIS'
  | 'E-Wallet'
  | 'PPOB';

export interface ConnectedGmailAccountInfo {
  email: string;
  status: 'connected' | 'needs_reconnect';
  lastSyncedAt?: string | null;
  error?: string | null;
}

export interface AutoCaptureSettings {
  autoRecordDirect: boolean; // true = langsung catat ke Kas & Riwayat, false = masuk antrean review
  treatIncomingQrisAsCashout: boolean; // QRIS masuk otomatis dicatat sebagai Tarik Tunai QRIS
  qrisCashoutAdminScheme: 'potong_tunai' | 'tunai_konter' | 'tambah_transfer';
  defaultSeabankCounterFee: number;
  defaultQrisCounterFee: number;
  defaultEwalletCounterFee: number;
  defaultPpobProfit: number;
  pollIntervalSeconds: number;
  extraKeywords?: string; // Kata kunci tambahan dipisah koma untuk pencarian email berbeda
}

export interface AutoCaptureCapturedRecord {
  id: string;
  fingerprint: string;
  sourceChannel: AutoCaptureSourceChannel;
  sourceInboxEmail?: string;
  sourceApp: string;
  categoryBadge: AutoCaptureCategoryBadge;
  domain: 'atm_mini' | 'ppob';
  status: 'recorded' | 'pending_review' | 'ignored';
  receivedAtIso: string;
  receivedAtLabel: string;
  referenceNo: string;
  title: string;
  summary: string;
  rawSnippet: string;
  recordedTxId?: string;
  recordedRefNo?: string;
  amount: number;
  feeOrProfit: number;
  confidence: 'tinggi' | 'sedang' | 'perlu_cek';
  atmPayload?: {
    atmType: AtmMiniType;
    channel: 'kartu_debit' | 'ewallet' | 'mbanking' | 'qris';
    bankName: string;
    cardType: AtmMiniTransaction['cardType'];
    cardNumberMasked: string;
    customerName: string;
    targetAccountOrPhone: string;
    nominal: number;
    adminEdcFee: number;
    counterFee: number;
    paymentMethod: 'tunai' | 'qris';
    adminDeductionType: 'tambah_transfer' | 'potong_tunai' | 'tunai_konter';
    note: string;
  };
  ppobPayload?: {
    category: PPOBCategory;
    provider: string;
    targetNumber: string;
    packageName: string;
    hpp: number;
    sellingPrice: number;
    customerName: string;
    paymentMethod: 'tunai' | 'qris';
    note: string;
  };
}

export type ReportSectionId =
  | 'ringkasan'
  | 'kasir'
  | 'atm_mini'
  | 'ppob'
  | 'service'
  | 'percetakan'
  | 'gadai'
  | 'kas_harian'
  | 'stok'
  | 'hutang_retur'
  | 'shift';

export type ReportPeriodPreset =
  | 'hari_ini'
  | 'mingguan'
  | 'bulanan'
  | 'tahunan'
  | 'semua'
  | 'kustom';

export type ReportPaperOrientation = 'portrait' | 'landscape';

export type PawnStatus = 'aktif' | 'diperpanjang' | 'lunas' | 'gagal_tebus';

export type PawnFundingChannel = 'tunai' | 'transfer' | 'tanpa_mutasi';

export interface PawnPaymentEntry {
  id: string;
  date: string;
  timestamp: string;
  type: 'cicilan' | 'tebus_lunas' | 'perpanjang' | 'penyesuaian';
  principalPaid: number;
  feePaid: number;
  discountAmount?: number;
  totalPaid: number;
  channel: PawnFundingChannel;
  recordedBy: string;
  note?: string;
}

export interface PawnRecord {
  id: string;
  pawnCode: string;
  date: string;
  dueDate: string;
  customerName: string;
  customerPhone: string;
  customerIdNumber?: string;
  itemName: string;
  itemCategory: string;
  itemSpecOrImei?: string;
  itemConditionNote?: string;
  estimatedValue: number;
  loanAmount: number;
  serviceFee: number;
  totalRepayable: number;
  paidAmount: number;
  remainingAmount: number;
  discount?: number;
  disbursementChannel: PawnFundingChannel;
  status: PawnStatus;
  paymentHistory: PawnPaymentEntry[];
  recordedBy: string;
  note?: string;
}





