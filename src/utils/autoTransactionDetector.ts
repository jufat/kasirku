import {
  AutoCaptureCategoryBadge,
  AutoCaptureCapturedRecord,
  AutoCaptureSettings,
  AutoCaptureSourceChannel,
} from '../types/pos';
import {
  parseAtmMiniReceipts,
  parsePPOBReceipts,
  parseFlexibleRupiah,
} from './receiptTextParser';

export const DEFAULT_AUTO_CAPTURE_SETTINGS: AutoCaptureSettings = {
  autoRecordDirect: true,
  treatIncomingQrisAsCashout: true,
  qrisCashoutAdminScheme: 'potong_tunai',
  defaultSeabankCounterFee: 3000,
  defaultQrisCounterFee: 3000,
  defaultEwalletCounterFee: 3000,
  defaultPpobProfit: 2000,
  pollIntervalSeconds: 30,
  extraKeywords: '',
};

/**
 * Safely convert HTML email bodies into clean plain text lines without DOM parsing or raw HTML injection.
 */
export function stripHtmlToPlainText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface RawNotificationInput {
  sourceChannel: AutoCaptureSourceChannel;
  sourceMessageId?: string;
  inboxEmail?: string;
  senderOrApp?: string;
  subjectOrTitle?: string;
  bodyText: string;
  receivedAtIso?: string;
}

const TRANSACTION_SUCCESS_SIGNAL =
  /\b(berhasil|sukses|success|selesai|diterima|terkirim|settlement|paid|lunas|cashout|tarik\s*tunai|transfer|top\s*up|topup|pembayaran|qris|token\s*listrik|pulsa|paket\s*data)\b/i;

const TRANSACTION_IGNORE_SIGNAL =
  /\b(otp|kode\s*verifikasi|verification\s*code|pin\s*reset|promo\s*khusus|diskon\s*hingga|voucher\s*belanja\s*gratis|newsletter|keamanan\s*akun|login\s*baru|perubahan\s*password|gagal|failed|expired|dibatalkan|kadaluarsa)\b/i;

const PPOB_SIGNAL =
  /\b(pulsa|paket\s*data|kuota|token\s*pln|token\s*listrik|stroom|pln\s*prabayar|pln\s*pascabayar|tagihan\s*listrik|id\s*pel|idpel|indihome|iconnet|biznet|myrepublic|first\s*media|bpjs|pdam|orderkuota|digipos|mitra\s*bukalapak|payfazz|fastpay|kiosbank|chip\s*sakti|diamond\s*ml|mobile\s*legends|free\s*fire|pubg|genshin|serial\s*number|\bsn\s*[:=])/i;

const SEABANK_SIGNAL = /\bseabank\b|notification@seabank\.co\.id|seabank\.co\.id/i;

const QRIS_SIGNAL =
  /\bqris\b|gobiz|dana\s*bisnis|shopeepay\s*merchant|bca\s*merchant|livin\s*merchant|brimo\s*qris/i;

const EWALLET_SIGNAL = /\b(dana|gopay|go-pay|ovo|shopeepay|linkaja|i\.?saku|isaku|astrapay)\b/i;

const BANK_TRANSFER_SIGNAL =
  /\b(brimo|bri|bca|mybca|livin|mandiri|bni|bsi|cimb|jago|danamon|bi-fast|bifast|transfer)\b/i;

function computeSeabankOrTransferFee(nominal: number, baseDefaultFee: number): number {
  if (nominal <= 0) return baseDefaultFee;
  if (nominal <= 500_000) return Math.max(baseDefaultFee, 3000);
  if (nominal <= 1_500_000) return Math.max(baseDefaultFee, 5000);
  if (nominal <= 3_000_000) return Math.max(baseDefaultFee, 10000);
  return Math.max(baseDefaultFee, 15000);
}

function extractSeabankSpecificFields(combined: string): {
  isIncoming: boolean;
  isQrisPayment: boolean;
  isEwalletTopup: boolean;
  targetBankOrWallet: string;
  targetAccount: string;
  counterpartyName: string;
  nominal: number;
  adminFee: number;
  refNo: string;
} {
  const lower = combined.toLowerCase();
  const isIncoming =
    /\b(dana\s*masuk|transfer\s*masuk|uang\s*masuk|kamu\s*menerima|menerima\s*transfer|penerimaan\s*dana|credit|masuk\s*sebesar)\b/i.test(
      lower
    );
  const isQrisPayment = /\bqris\b/i.test(lower);
  const ewalletHit = combined.match(/\b(DANA|GoPay|OVO|ShopeePay|LinkAja|i\.Saku)\b/i);
  const isEwalletTopup = Boolean(ewalletHit) && /\b(top\s*up|topup|isi\s*saldo)\b/i.test(lower);

  const bankMatch = combined.match(
    /(?:ke|tujuan|bank\s*penerima|dari)\s+(?:Bank\s+)?(BCA|BRI|BNI|Mandiri|BSI|CIMB|SeaBank|Jago|Danamon|Permata|DANA|GoPay|OVO|ShopeePay|LinkAja)/i
  );

  const targetBankOrWallet = ewalletHit
    ? ewalletHit[1]
    : bankMatch
    ? bankMatch[1]
    : 'SeaBank';

  const accountMatch = combined.match(
    /(?:rekening|rek|tujuan|no\.?\s*hp|nomor|id)\s*[:.#-]*\s*(\d[\d\s-]{5,18}\d)/i
  );
  const targetAccount = accountMatch ? accountMatch[1].replace(/\D/g, '') : '';

  const nameMatch = combined.match(
    /(?:a\.?\s*n\.?|atas\s*nama|penerima|pengirim|dari|kepada|merchant)\s*[:.\s-]+([A-Za-z][A-Za-z\s.'-]{2,35})/i
  );
  let counterpartyName = nameMatch ? nameMatch[1].split('\n')[0].trim() : '';
  counterpartyName = counterpartyName
    .replace(/\b(sebesar|rp|idr|nominal|berhasil|sukses|pada|tanggal)\b.*$/i, '')
    .trim();

  let nominal = 0;
  const nomMatch = combined.match(
    /(?:sebesar|nominal|jumlah|total(?:\s*transaksi)?)\s*[:=]?\s*(?:rp\.?|idr)?\s*(\d[\d.,]*(?:\s*(?:rb|ribu|k|jt|juta))?)/i
  );
  if (nomMatch) {
    nominal = parseFlexibleRupiah(nomMatch[1]);
  }
  if (!nominal) {
    const anyRp = combined.match(/(?:rp\.?|idr)\s*(\d[\d.,]*)/i);
    if (anyRp) nominal = parseFlexibleRupiah(anyRp[1]);
  }

  let adminFee = 0;
  const admMatch = combined.match(
    /(?:biaya\s*admin|admin)\s*[:=]?\s*(?:rp\.?|idr)?\s*(\d[\d.,]*)/i
  );
  if (admMatch) {
    const parsedAdm = parseFlexibleRupiah(admMatch[1]);
    if (parsedAdm <= 50_000) adminFee = parsedAdm;
  }

  const refMatch = combined.match(
    /(?:no\.?\s*ref(?:erensi)?|id\s*transaksi|trx\s*id|rrn|ref)\s*[:.#-]*\s*([A-Z0-9-]{4,32})/i
  );
  const refNo = refMatch ? refMatch[1] : '';

  return {
    isIncoming,
    isQrisPayment,
    isEwalletTopup,
    targetBankOrWallet,
    targetAccount,
    counterpartyName,
    nominal,
    adminFee,
    refNo,
  };
}

/**
 * Analyze an incoming Gmail notification or Mobile Push Notification
 * for SeaBank, QRIS Tarik Tunai, E-Wallet, and PPOB transactions.
 */
export function detectAutoTransactionFromNotification(
  input: RawNotificationInput,
  settings: AutoCaptureSettings = DEFAULT_AUTO_CAPTURE_SETTINGS
): AutoCaptureCapturedRecord | null {
  const cleanBody = stripHtmlToPlainText(input.bodyText || '');
  const title = (input.subjectOrTitle || '').trim();
  const sender = (input.senderOrApp || '').trim();
  const combined = [sender, title, cleanBody].filter(Boolean).join('\n').trim();

  if (!combined || combined.length < 8) return null;

  // Filter out OTPs, marketing promos, or failed notifications unless explicit manual test
  if (
    input.sourceChannel !== 'manual_test' &&
    TRANSACTION_IGNORE_SIGNAL.test(combined) &&
    !/\b(sn|no\.?\s*ref|rrn|berhasil|sukses)\b/i.test(combined)
  ) {
    return null;
  }

  const hasMoney =
    /(?:rp\.?\s*\d|idr\s*\d|\b\d+(?:[.,]\d+)?\s*(?:rb|ribu|k|jt|juta)\b|(?:nominal|sebesar|jumlah|tagihan|harga|modal|total)\s*[:=]?\s*\d)/i.test(
      combined
    );
  if (!hasMoney) return null;

  const isKnownSource =
    SEABANK_SIGNAL.test(combined) ||
    QRIS_SIGNAL.test(combined) ||
    EWALLET_SIGNAL.test(combined) ||
    PPOB_SIGNAL.test(combined) ||
    BANK_TRANSFER_SIGNAL.test(combined);

  if (!isKnownSource && !TRANSACTION_SUCCESS_SIGNAL.test(combined)) {
    return null;
  }

  const receivedIso = input.receivedAtIso || new Date().toISOString();
  const receivedLabel = new Date(receivedIso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  // 1. Prioritize explicit PPOB transactions (Pulsa, Data, Token PLN, Tagihan, Game)
  // Guard against e-wallet/bank topup notifications mentioning "transaksi"
  const isStrongPpob =
    PPOB_SIGNAL.test(combined) &&
    !/\b(qris\s*merchant|tarik\s*tunai\s*qris|transfer\s*keluar|transfer\s*masuk)\b/i.test(combined);

  if (isStrongPpob) {
    const parsedList = parsePPOBReceipts(combined);
    const first = parsedList[0];
    if (first && first.hpp > 0) {
      const margin = settings.defaultPpobProfit > 0 ? settings.defaultPpobProfit : first.loketProfit;
      const sellingPrice = first.hpp + margin;
      const refNo =
        first.referenceNo || `AUTO-PPOB-${stableHash(combined).toUpperCase().slice(0, 6)}`;
      const fingerprint = input.sourceMessageId
        ? `msg:${input.sourceMessageId}`
        : `ppob:${refNo}:${first.hpp}:${first.targetNumber || ''}:${receivedIso.slice(0, 13)}`;

      return {
        id: `ac-${Date.now()}-${stableHash(fingerprint)}`,
        fingerprint,
        sourceChannel: input.sourceChannel,
        sourceInboxEmail: input.inboxEmail,
        sourceApp: first.sourceApp === 'Struk / Catatan' ? sender || 'Aplikasi PPOB' : first.sourceApp,
        categoryBadge: 'PPOB',
        domain: 'ppob',
        status: 'pending_review',
        receivedAtIso: receivedIso,
        receivedAtLabel: receivedLabel,
        referenceNo: refNo,
        title: first.packageName,
        summary: `${first.provider} · ${first.targetNumber || 'Target Umum'} · Modal Rp ${first.hpp.toLocaleString('id-ID')} → Jual Rp ${sellingPrice.toLocaleString('id-ID')}`,
        rawSnippet: cleanBody.slice(0, 180) || title,
        amount: sellingPrice,
        feeOrProfit: margin,
        confidence: first.targetNumber ? 'tinggi' : 'sedang',
        ppobPayload: {
          category: first.category,
          provider: first.provider,
          targetNumber: first.targetNumber || '-',
          packageName: first.packageName,
          hpp: first.hpp,
          sellingPrice,
          customerName: first.customerName || 'Pelanggan PPOB',
          paymentMethod: 'tunai',
          note: `Auto-${input.sourceChannel === 'gmail' ? 'Gmail' : 'HP'} (${first.sourceApp}) · Ref: ${refNo}`,
        },
      };
    }
  }

  // 2. Check SeaBank notification specifically
  if (SEABANK_SIGNAL.test(combined)) {
    const sb = extractSeabankSpecificFields(combined);
    const parsedFallback = parseAtmMiniReceipts(combined)[0];
    const nominal = sb.nominal || parsedFallback?.nominal || 0;
    if (nominal <= 0) return null;

    const refNo =
      sb.refNo ||
      parsedFallback?.referenceNo ||
      `SB-${stableHash(combined).toUpperCase().slice(0, 6)}`;

    // Determine whether SeaBank notification is Tarik Tunai QRIS, E-Wallet TopUp, or Bank Transfer
    const isIncomingQrisCashout =
      (sb.isQrisPayment && sb.isIncoming && settings.treatIncomingQrisAsCashout) ||
      /\b(tarik\s*tunai|cashout|tarik\s*dana)\b/i.test(combined);

    const atmType = isIncomingQrisCashout
      ? 'tarik_tunai_atm'
      : sb.isEwalletTopup
      ? 'topup_ewallet_atm'
      : 'mbanking_atm';

    const channel = isIncomingQrisCashout
      ? 'qris'
      : sb.isEwalletTopup
      ? 'ewallet'
      : 'mbanking';

    const counterFee =
      atmType === 'tarik_tunai_atm'
        ? computeSeabankOrTransferFee(nominal, settings.defaultQrisCounterFee)
        : computeSeabankOrTransferFee(nominal, settings.defaultSeabankCounterFee);

    const cardType =
      channel === 'qris' ? 'QRIS' : channel === 'ewallet' ? 'E-Wallet' : 'M-Banking';

    const displayBank =
      channel === 'qris'
        ? 'QRIS SeaBank'
        : sb.isEwalletTopup
        ? `${sb.targetBankOrWallet} (via SeaBank)`
        : sb.targetBankOrWallet !== 'SeaBank'
        ? `SeaBank → ${sb.targetBankOrWallet}`
        : 'SeaBank App';

    const customerName =
      sb.counterpartyName ||
      parsedFallback?.customerName ||
      (sb.isIncoming ? 'Nasabah SeaBank' : 'Nasabah Transfer SeaBank');

    const targetAccount = sb.targetAccount || parsedFallback?.targetAccountOrPhone || '';
    const fingerprint = input.sourceMessageId
      ? `msg:${input.sourceMessageId}`
      : `seabank:${refNo}:${nominal}:${targetAccount}:${receivedIso.slice(0, 13)}`;

    const actionWord = isIncomingQrisCashout
      ? 'Tarik Tunai via SeaBank / QRIS'
      : sb.isEwalletTopup
      ? `Top Up ${sb.targetBankOrWallet} via SeaBank`
      : sb.isIncoming
      ? 'Dana Masuk / Tarik Tunai SeaBank'
      : `Transfer SeaBank → ${sb.targetBankOrWallet}`;

    return {
      id: `ac-${Date.now()}-${stableHash(fingerprint)}`,
      fingerprint,
      sourceChannel: input.sourceChannel,
      sourceInboxEmail: input.inboxEmail,
      sourceApp: 'SeaBank',
      categoryBadge: isIncomingQrisCashout ? 'Tarik Tunai QRIS' : 'SeaBank',
      domain: 'atm_mini',
      status: 'pending_review',
      receivedAtIso: receivedIso,
      receivedAtLabel: receivedLabel,
      referenceNo: refNo,
      title: actionWord,
      summary: `${displayBank} · ${customerName} · Nominal Rp ${nominal.toLocaleString('id-ID')} · Jasa +Rp ${counterFee.toLocaleString('id-ID')}`,
      rawSnippet: cleanBody.slice(0, 180) || title,
      amount: nominal,
      feeOrProfit: counterFee,
      confidence: nominal > 0 && (sb.refNo || targetAccount || sb.counterpartyName) ? 'tinggi' : 'sedang',
      atmPayload: {
        atmType,
        channel,
        bankName: displayBank,
        cardType,
        cardNumberMasked: `SB-${refNo}`,
        customerName,
        targetAccountOrPhone: targetAccount || `SeaBank (${refNo})`,
        nominal,
        adminEdcFee: sb.adminFee,
        counterFee,
        paymentMethod: 'tunai',
        adminDeductionType:
          atmType === 'tarik_tunai_atm' ? settings.qrisCashoutAdminScheme : 'tambah_transfer',
        note: `Auto-${input.sourceChannel === 'gmail' ? 'Gmail' : 'HP'} SeaBank · Ref: ${refNo}`,
      },
    };
  }

  // 3. Check QRIS (Tarik Tunai QRIS / Merchant QRIS Masuk / Pembayaran QRIS)
  if (QRIS_SIGNAL.test(combined)) {
    const parsed = parseAtmMiniReceipts(combined)[0];
    if (!parsed || parsed.nominal <= 0) return null;

    const isExplicitPayment =
      /\b(pembayaran\s*qris|scan\s*qr|diterima|masuk|berhasil|settlement|merchant|dana\s*bisnis|gobiz|shopeepay\s*merchant|bca\s*merchant|brimo\s*qris)\b/i.test(
        combined
      );
    const isExplicitCashout = /\b(tarik\s*tunai|cashout|penarikan|tarik\s*uang|wd)\b/i.test(combined);
    const isTarikTunaiQris =
      isExplicitCashout || (isExplicitPayment && settings.treatIncomingQrisAsCashout);

    const counterFee = computeSeabankOrTransferFee(
      parsed.nominal,
      settings.defaultQrisCounterFee
    );
    const refNo =
      parsed.referenceNo || `QR-${stableHash(combined).toUpperCase().slice(0, 6)}`;
    const fingerprint = input.sourceMessageId
      ? `msg:${input.sourceMessageId}`
      : `qris:${refNo}:${parsed.nominal}:${receivedIso.slice(0, 13)}`;

    return {
      id: `ac-${Date.now()}-${stableHash(fingerprint)}`,
      fingerprint,
      sourceChannel: input.sourceChannel,
      sourceInboxEmail: input.inboxEmail,
      sourceApp: parsed.sourceApp === 'Struk / Catatan' ? 'QRIS Merchant' : parsed.sourceApp,
      categoryBadge: isTarikTunaiQris ? 'Tarik Tunai QRIS' : 'QRIS',
      domain: 'atm_mini',
      status: 'pending_review',
      receivedAtIso: receivedIso,
      receivedAtLabel: receivedLabel,
      referenceNo: refNo,
      title: isTarikTunaiQris
        ? `Tarik Tunai QRIS (${parsed.bankName})`
        : `Transaksi QRIS (${parsed.bankName})`,
      summary: `${parsed.customerName || 'Nasabah QRIS'} · Nominal Rp ${parsed.nominal.toLocaleString('id-ID')} · Jasa +Rp ${counterFee.toLocaleString('id-ID')}`,
      rawSnippet: cleanBody.slice(0, 180) || title,
      amount: parsed.nominal,
      feeOrProfit: counterFee,
      confidence: parsed.nominal > 0 ? 'tinggi' : 'sedang',
      atmPayload: {
        atmType: isTarikTunaiQris ? 'tarik_tunai_atm' : 'qris_atm',
        channel: 'qris',
        bankName: parsed.bankName,
        cardType: 'QRIS',
        cardNumberMasked: refNo,
        customerName: parsed.customerName || 'Nasabah QRIS',
        targetAccountOrPhone: parsed.targetAccountOrPhone || `${parsed.bankName} · ${refNo}`,
        nominal: parsed.nominal,
        adminEdcFee: parsed.adminEdcFee,
        counterFee,
        paymentMethod: 'tunai',
        adminDeductionType: isTarikTunaiQris ? settings.qrisCashoutAdminScheme : 'tambah_transfer',
        note: `Auto-${input.sourceChannel === 'gmail' ? 'Gmail' : 'HP'} QRIS · Ref: ${refNo}`,
      },
    };
  }

  // 4. Check E-Wallet (DANA, GoPay, OVO, ShopeePay, LinkAja, i.Saku) & M-Banking Transfer
  const parsed = parseAtmMiniReceipts(combined)[0];
  if (!parsed || parsed.nominal <= 0) return null;

  const isEwallet = parsed.channel === 'ewallet' || EWALLET_SIGNAL.test(combined);
  const baseFee = isEwallet ? settings.defaultEwalletCounterFee : settings.defaultSeabankCounterFee;
  const counterFee = computeSeabankOrTransferFee(parsed.nominal, baseFee);
  const refNo =
    parsed.referenceNo || `ATM-${stableHash(combined).toUpperCase().slice(0, 6)}`;
  const fingerprint = input.sourceMessageId
    ? `msg:${input.sourceMessageId}`
    : `${isEwallet ? 'ew' : 'bank'}:${refNo}:${parsed.nominal}:${parsed.targetAccountOrPhone || ''}:${receivedIso.slice(0, 13)}`;

  const categoryBadge: AutoCaptureCategoryBadge = isEwallet
    ? 'E-Wallet'
    : parsed.channel === 'qris'
    ? 'QRIS'
    : 'SeaBank';

  const serviceTitle =
    parsed.atmType === 'tarik_tunai_atm'
      ? `Tarik Tunai ${parsed.bankName}`
      : isEwallet
      ? `Top Up E-Wallet ${parsed.bankName}`
      : `Transfer ${parsed.bankName}`;

  return {
    id: `ac-${Date.now()}-${stableHash(fingerprint)}`,
    fingerprint,
    sourceChannel: input.sourceChannel,
    sourceInboxEmail: input.inboxEmail,
    sourceApp: parsed.sourceApp === 'Struk / Catatan' ? parsed.bankName : parsed.sourceApp,
    categoryBadge,
    domain: 'atm_mini',
    status: 'pending_review',
    receivedAtIso: receivedIso,
    receivedAtLabel: receivedLabel,
    referenceNo: refNo,
    title: serviceTitle,
    summary: `${parsed.bankName} · ${parsed.customerName || parsed.targetAccountOrPhone || 'Nasabah'} · Nominal Rp ${parsed.nominal.toLocaleString('id-ID')}`,
    rawSnippet: cleanBody.slice(0, 180) || title,
    amount: parsed.nominal,
    feeOrProfit: counterFee,
    confidence: parsed.nominal > 0 && (parsed.targetAccountOrPhone || parsed.referenceNo) ? 'tinggi' : 'sedang',
    atmPayload: {
      atmType: parsed.atmType,
      channel: parsed.channel,
      bankName: parsed.bankName,
      cardType: parsed.cardType,
      cardNumberMasked:
        parsed.channel === 'ewallet'
          ? `EW-${parsed.bankName.toUpperCase()} · ${parsed.targetAccountOrPhone || refNo}`
          : refNo,
      customerName: parsed.customerName || `Nasabah ${parsed.bankName}`,
      targetAccountOrPhone: parsed.targetAccountOrPhone || '',
      nominal: parsed.nominal,
      adminEdcFee: parsed.adminEdcFee,
      counterFee,
      paymentMethod: 'tunai',
      adminDeductionType:
        parsed.atmType === 'tarik_tunai_atm' ? settings.qrisCashoutAdminScheme : 'tambah_transfer',
      note: `Auto-${input.sourceChannel === 'gmail' ? 'Gmail' : 'HP'} (${parsed.sourceApp}) · Ref: ${refNo}`,
    },
  };
}

export const AUTO_CAPTURE_TEST_SAMPLES: Array<{
  label: string;
  senderOrApp: string;
  subjectOrTitle: string;
  bodyText: string;
}> = [
  {
    label: 'SeaBank Transfer',
    senderOrApp: 'SeaBank <notification@seabank.co.id>',
    subjectOrTitle: 'Notifikasi Transaksi SeaBank Berhasil',
    bodyText:
      'Transaksi SeaBank Berhasil!\nTransfer ke Bank BCA No. Rekening 1234567890 a.n. Budi Santoso\nNominal: Rp 500.000\nBiaya Admin: Rp 0\nNo. Referensi: SB26112700192',
  },
  {
    label: 'Tarik Tunai QRIS',
    senderOrApp: 'QRIS Merchant <no-reply@qris-merchant.id>',
    subjectOrTitle: 'Pembayaran QRIS Masuk Rp 200.000',
    bodyText:
      'Pembayaran QRIS Berhasil Diterima\nMerchant: Ju-Fat Cell Konter\nPengirim: SITI AMINAH (DANA QRIS)\nNominal: Rp 200.000\nRRN: QR998127364',
  },
  {
    label: 'E-Wallet DANA',
    senderOrApp: 'DANA Indonesia',
    subjectOrTitle: 'Top Up Saldo DANA Berhasil',
    bodyText:
      'Kirim Saldo / Top Up DANA Berhasil\nNomor Tujuan: 081298765432 a.n. Rina Putri\nNominal: Rp 100.000\nAdmin: Rp 1.000\nRef: DN-881209',
  },
  {
    label: 'PPOB Token PLN',
    senderOrApp: 'OrderKuota',
    subjectOrTitle: 'Transaksi PPOB Sukses',
    bodyText:
      'TRX SUKSES OrderKuota\nToken Listrik PLN 50.000\nID Pel: 54210987654 a.n. Pak Hendra\nModal: Rp 50.250\nSN: 4819-2019-4812-1029',
  },
];
