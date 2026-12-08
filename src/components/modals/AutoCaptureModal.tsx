import React, { useState, useEffect } from 'react';
import {
  X,
  Zap,
  Mail,
  Smartphone,
  FlaskConical,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Copy,
  Check,
  Receipt,
  Trash2,
  SlidersHorizontal,
  Link2,
  Unlink,
  ArrowRight,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { usePOS } from '../../context/POSContext';
import {
  AUTO_CAPTURE_TEST_SAMPLES,
  RawNotificationInput,
} from '../../utils/autoTransactionDetector';
import { AutoCaptureCapturedRecord } from '../../types/pos';

type ModalTab = 'gmail_feed' | 'hp_webhook' | 'test_sim';
type FeedFilter = 'all' | 'pending_review' | 'recorded' | 'ignored';

export const AutoCaptureModal: React.FC = () => {
  const {
    isAutoCaptureModalOpen,
    setIsAutoCaptureModalOpen,
    autoCaptureSettings,
    updateAutoCaptureSettings,
    autoCaptureRecords,
    pendingAutoCaptureCount,
    gmailAccounts,
    isGmailConnected,
    isCheckingAutoCapture,
    lastAutoCaptureCheck,
    autoCaptureError,
    webhookChannelInfo,
    latestWebhookSecretOnce,
    connectGmailAutoCapture,
    disconnectGmailAccount,
    createHpWebhookChannel,
    unlockHpWebhookChannel,
    disconnectHpWebhookChannel,
    syncAutoCaptureNow,
    testAutoCaptureNotification,
    confirmPendingAutoCapture,
    ignoreAutoCaptureRecord,
    clearAutoCaptureRecords,
    atmMiniTransactions,
    ppobTransactions,
    openReceipt,
  } = usePOS();

  const [activeTab, setActiveTab] = useState<ModalTab>('gmail_feed');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [showSettings, setShowSettings] = useState(false);

  // Webhook setup states
  const [deviceLabel, setDeviceLabel] = useState('HP Owner Konter');
  const [unlockChannelId, setUnlockChannelId] = useState('');
  const [unlockSecret, setUnlockSecret] = useState('');
  const [showUnlockForm, setShowUnlockForm] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [webhookFeedback, setWebhookFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Pending edit override state
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editAmountStr, setEditAmountStr] = useState('');
  const [editFeeStr, setEditFeeStr] = useState('');

  // Custom simulation tester state
  const [simSender, setSimSender] = useState('SeaBank <notification@seabank.co.id>');
  const [simTitle, setSimTitle] = useState('Notifikasi Transaksi SeaBank Berhasil');
  const [simBody, setSimBody] = useState(
    'Transfer ke BCA 1234567890 a.n. Andi Wijaya Rp 300.000 Berhasil. Ref: SB889912'
  );
  const [simFeedback, setSimFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isAutoCaptureModalOpen) {
      setWebhookFeedback(null);
      setSimFeedback(null);
    }
  }, [isAutoCaptureModalOpen]);

  if (!isAutoCaptureModalOpen) return null;

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => {
      setCopiedField((prev) => (prev === key ? null : prev));
    }, 2200);
  };

  const webhookPushUrl = webhookChannelInfo?.channelId
    ? `${window.location.origin}/api/auto-capture/push/${webhookChannelInfo.channelId}`
    : '';

  const macroDroidJsonTemplate = `{
  "appName": "{not_app_name}",
  "title": "{not_title}",
  "text": "{notification}"
}`;

  const handleCreateChannel = async () => {
    setWebhookBusy(true);
    setWebhookFeedback(null);
    const res = await createHpWebhookChannel(deviceLabel.trim() || 'HP Owner Konter');
    setWebhookBusy(false);
    if (res.success) {
      setWebhookFeedback({
        type: 'success',
        text: 'Kanal Notifikasi HP berhasil dibuat! Salin URL dan Secret di bawah (Secret hanya tampil sekali).',
      });
    } else {
      setWebhookFeedback({
        type: 'error',
        text: res.message || 'Gagal membuat kanal notifikasi HP.',
      });
    }
  };

  const handleUnlockChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockChannelId.trim() || !unlockSecret.trim()) {
      setWebhookFeedback({
        type: 'error',
        text: 'Masukkan Channel ID dan Webhook Secret.',
      });
      return;
    }
    setWebhookBusy(true);
    setWebhookFeedback(null);
    const res = await unlockHpWebhookChannel(unlockChannelId.trim(), unlockSecret.trim());
    setWebhookBusy(false);
    if (res.success) {
      setShowUnlockForm(false);
      setUnlockSecret('');
      setWebhookFeedback({
        type: 'success',
        text: 'Kanal HP berhasil terhubung ke perangkat ini.',
      });
    } else {
      setWebhookFeedback({
        type: 'error',
        text: res.message || 'Channel ID atau Secret tidak cocok.',
      });
    }
  };

  const handleRunSampleTest = (sample: (typeof AUTO_CAPTURE_TEST_SAMPLES)[number]) => {
    setSimFeedback(null);
    const result = testAutoCaptureNotification({
      sourceChannel: 'manual_test',
      senderOrApp: sample.senderOrApp,
      subjectOrTitle: sample.subjectOrTitle,
      bodyText: sample.bodyText,
      receivedAtIso: new Date().toISOString(),
    });
    if (result) {
      setSimFeedback({
        type: 'success',
        text:
          result.status === 'recorded'
            ? `Berhasil dideteksi & langsung tercatat: ${result.title} (Rp ${result.amount.toLocaleString('id-ID')})`
            : `Berhasil dideteksi ke antrean tinjau: ${result.title} (Rp ${result.amount.toLocaleString('id-ID')})`,
      });
    } else {
      setSimFeedback({
        type: 'error',
        text: 'Teks notifikasi tidak dikenali sebagai transaksi yang valid.',
      });
    }
  };

  const handleRunCustomTest = (e: React.FormEvent) => {
    e.preventDefault();
    setSimFeedback(null);
    const input: RawNotificationInput = {
      sourceChannel: 'manual_test',
      senderOrApp: simSender.trim(),
      subjectOrTitle: simTitle.trim(),
      bodyText: simBody.trim(),
      receivedAtIso: new Date().toISOString(),
    };
    const result = testAutoCaptureNotification(input);
    if (result) {
      setSimFeedback({
        type: 'success',
        text:
          result.status === 'recorded'
            ? `Otomatis Tercatat: ${result.title} — Rp ${result.amount.toLocaleString('id-ID')}`
            : `Masuk Antrean Tinjau: ${result.title} — Rp ${result.amount.toLocaleString('id-ID')}`,
      });
    } else {
      setSimFeedback({
        type: 'error',
        text: 'Format pesan belum memiliki nominal atau kata kunci transaksi SeaBank / QRIS / E-Wallet / PPOB.',
      });
    }
  };

  const handleOpenRecordedReceipt = (rec: AutoCaptureCapturedRecord) => {
    if (!rec.recordedTxId) return;
    if (rec.domain === 'atm_mini') {
      const tx = atmMiniTransactions.find((t) => t.id === rec.recordedTxId);
      if (tx) {
        setIsAutoCaptureModalOpen(false);
        openReceipt(tx);
      }
    } else if (rec.domain === 'ppob') {
      const tx = ppobTransactions.find((t) => t.id === rec.recordedTxId);
      if (tx) {
        setIsAutoCaptureModalOpen(false);
        openReceipt(tx);
      }
    }
  };

  const startEditPending = (rec: AutoCaptureCapturedRecord) => {
    setEditingRecordId(rec.id);
    setEditAmountStr(String(rec.amount));
    setEditFeeStr(String(rec.feeOrProfit));
  };

  const commitEditPending = (recId: string) => {
    const amountNum = parseInt(editAmountStr.replace(/\D/g, ''), 10);
    const feeNum = parseInt(editFeeStr.replace(/\D/g, ''), 10);
    confirmPendingAutoCapture(recId, {
      amount: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : undefined,
      feeOrProfit: Number.isFinite(feeNum) && feeNum >= 0 ? feeNum : undefined,
    });
    setEditingRecordId(null);
  };

  const filteredRecords = autoCaptureRecords.filter((rec) =>
    feedFilter === 'all' ? true : rec.status === feedFilter
  );

  const anyLiveChannel = isGmailConnected || Boolean(webhookChannelInfo?.connected);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold leading-tight truncate">
                Catat Transaksi Otomatis
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                SeaBank · Tarik Tunai QRIS · E-Wallet · PPOB — Gmail &amp; Notifikasi HP
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsAutoCaptureModalOpen(false)}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Navigation Tabs */}
        <div className="px-3 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="inline-flex max-w-full overflow-x-auto bg-slate-200/80 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('gmail_feed')}
              className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'gmail_feed'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span>Pantau &amp; Gmail</span>
              {pendingAutoCaptureCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-black font-mono tabular-nums rounded bg-amber-400 text-slate-950">
                  {pendingAutoCaptureCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('hp_webhook')}
              className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'hp_webhook'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <span>Notifikasi HP</span>
              {webhookChannelInfo?.connected && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('test_sim')}
              className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'test_sim'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 text-violet-700 shrink-0" />
              <span>Uji Otomatis</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                anyLiveChannel ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            />
            <span>
              {anyLiveChannel
                ? lastAutoCaptureCheck
                  ? `Aktif · Cek ${lastAutoCaptureCheck}`
                  : 'Pemantauan Aktif'
                : 'Belum Ada Kanal Aktif'}
            </span>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {activeTab === 'gmail_feed' && (
            <>
              {/* Gmail Connection Card */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                        Pemantau Email Gmail (Baca-Saja)
                      </span>
                      {isGmailConnected && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Terhubung
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Membaca email notifikasi transaksi dari SeaBank, QRIS Merchant (GoBiz, DANA Bisnis, BCA, BRI), E-Wallet, dan PPOB lalu mencatat otomatis ke Kas &amp; Riwayat.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSettings((s) => !s)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                      showSettings
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Aturan &amp; Jasa</span>
                  </button>
                </div>

                {autoCaptureError &&
                  (autoCaptureError.startsWith('UNAUTHORIZED_DOMAIN:') ||
                  autoCaptureError.includes('unauthorized-domain') ? (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 text-xs space-y-2">
                      <div className="flex items-start gap-2 font-bold text-rose-800">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>
                          Domain{' '}
                          <code className="px-1.5 py-0.5 rounded bg-white border border-rose-200 font-mono">
                            {autoCaptureError.startsWith('UNAUTHORIZED_DOMAIN:')
                              ? autoCaptureError.replace('UNAUTHORIZED_DOMAIN:', '')
                              : window.location.hostname}
                          </code>{' '}
                          belum diizinkan untuk login Google.
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-700 leading-relaxed">
                        Karena Anda membuka aplikasi lewat domain hosting custom (seperti Vercel), Google/Firebase memblokir pop-up login demi keamanan sampai domain tersebut didaftarkan.
                      </p>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              'domain',
                              autoCaptureError.startsWith('UNAUTHORIZED_DOMAIN:')
                                ? autoCaptureError.replace('UNAUTHORIZED_DOMAIN:', '')
                                : window.location.hostname
                            )
                          }
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-900 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedField === 'domain' ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>
                            {copiedField === 'domain' ? 'Domain Disalin' : 'Salin Nama Domain'}
                          </span>
                        </button>
                        <span className="text-[11px] text-slate-600">
                          Tambahkan di <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>, atau buka lewat link aplikasi utama AI Studio.
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{autoCaptureError}</span>
                    </div>
                  ))}

                {/* Connected Gmail Accounts List (Supports multiple different Gmail accounts simultaneously) */}
                {gmailAccounts.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200 overflow-hidden">
                    {gmailAccounts.map((acc) => (
                      <div
                        key={acc.email}
                        className="px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                acc.status === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                            />
                            <span className="text-xs font-extrabold text-slate-900 truncate">
                              {acc.email}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 pl-4 truncate">
                            {acc.error
                              ? acc.error
                              : acc.status === 'connected'
                              ? acc.lastSyncedAt
                                ? `Aktif · Terakhir cek ${acc.lastSyncedAt}`
                                : 'Aktif memantau kotak masuk'
                              : 'Halaman dimuat ulang · Ketuk Sambungkan Ulang 1x'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {acc.status === 'needs_reconnect' && (
                            <button
                              type="button"
                              onClick={() => connectGmailAutoCapture(acc.email)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              Sambungkan Ulang
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => disconnectGmailAccount(acc.email)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Unlink className="w-3 h-3 shrink-0" />
                            <span>Putuskan</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Action Bar: Add Gmail Account / Check Now */}
                <div className="flex items-center justify-between gap-2.5 pt-1 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Official Google Sign-In Button Styling */}
                    <button
                      type="button"
                      onClick={() => connectGmailAutoCapture()}
                      className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 active:bg-slate-100 border border-[#747775] rounded-[20px] flex items-center gap-2.5 text-[#1f1f1f] text-[13px] font-semibold shadow-2xs transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                      <span>
                        {gmailAccounts.length > 0
                          ? '+ Tambah Akun Gmail Lain'
                          : 'Hubungkan Gmail dengan Google'}
                      </span>
                    </button>

                    {isGmailConnected && (
                      <button
                        type="button"
                        disabled={isCheckingAutoCapture}
                        onClick={() => syncAutoCaptureNow()}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 shrink-0 ${isCheckingAutoCapture ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {isCheckingAutoCapture
                            ? 'Memeriksa...'
                            : gmailAccounts.length > 1
                            ? 'Periksa Semua Email'
                            : 'Periksa Sekarang'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Multi-email & non-Gmail tip */}
                <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                  <strong className="text-slate-900">Pakai email berbeda-beda?</strong>{' '}
                  Anda bisa menambah beberapa akun Gmail sekaligus (misal Gmail SeaBank + Gmail QRIS/PPOB). Jika memakai email non-Gmail (Yahoo, Outlook, atau email kantor), aktifkan{' '}
                  <strong className="text-slate-800">Auto-Forward (Teruskan Otomatis)</strong> ke salah satu Gmail di atas, atau gunakan tab{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('hp_webhook')}
                    className="text-sky-700 font-bold underline cursor-pointer"
                  >
                    Notifikasi HP
                  </button>{' '}
                  yang langsung membaca notifikasi aplikasi di HP tanpa bergantung alamat email.
                </div>

                {/* Collapsible Auto-Capture Rules & Default Fees */}
                {showSettings && (
                  <div className="pt-3 mt-2 border-t border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoCaptureSettings.autoRecordDirect}
                          onChange={(e) =>
                            updateAutoCaptureSettings({ autoRecordDirect: e.target.checked })
                          }
                          className="mt-0.5 rounded text-teal-700 focus:ring-teal-600"
                        />
                        <span className="text-xs">
                          <span className="font-bold text-slate-900 block">
                            Langsung Catat Otomatis
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Transaksi valid langsung masuk Kas Laci &amp; Riwayat tanpa konfirmasi manual.
                          </span>
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoCaptureSettings.treatIncomingQrisAsCashout}
                          onChange={(e) =>
                            updateAutoCaptureSettings({
                              treatIncomingQrisAsCashout: e.target.checked,
                            })
                          }
                          className="mt-0.5 rounded text-teal-700 focus:ring-teal-600"
                        />
                        <span className="text-xs">
                          <span className="font-bold text-slate-900 block">
                            QRIS Masuk = Tarik Tunai QRIS
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Otomatis catat scan QRIS toko sebagai Tarik Tunai (kurangi kas laci + tambah saldo digital).
                          </span>
                        </span>
                      </label>
                    </div>

                    <div>
                      <span className="text-[11px] font-bold text-slate-700 block mb-1.5">
                        Skema Admin Tarik Tunai QRIS Otomatis
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        {[
                          {
                            id: 'potong_tunai' as const,
                            label: 'Potong Uang Tarikan',
                            desc: 'Nasabah scan nominal penuh, kas keluar dikurangi jasa',
                          },
                          {
                            id: 'tunai_konter' as const,
                            label: 'Admin Tunai Terpisah',
                            desc: 'Kas keluar penuh, nasabah bayar jasa tunai',
                          },
                          {
                            id: 'tambah_transfer' as const,
                            label: 'Scan + Jasa di QRIS',
                            desc: 'Nominal + jasa dibayar lewat QRIS',
                          },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateAutoCaptureSettings({ qrisCashoutAdminScheme: opt.id })
                            }
                            className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                              autoCaptureSettings.qrisCashoutAdminScheme === opt.id
                                ? 'bg-teal-50 border-teal-500 text-teal-950'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="text-[11px] font-extrabold block">{opt.label}</span>
                            <span className="text-[10px] text-slate-500 leading-tight block mt-0.5">
                              {opt.desc}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        {
                          key: 'defaultSeabankCounterFee' as const,
                          label: 'Jasa Min SeaBank',
                          val: autoCaptureSettings.defaultSeabankCounterFee,
                        },
                        {
                          key: 'defaultQrisCounterFee' as const,
                          label: 'Jasa Min QRIS',
                          val: autoCaptureSettings.defaultQrisCounterFee,
                        },
                        {
                          key: 'defaultEwalletCounterFee' as const,
                          label: 'Jasa Min E-Wallet',
                          val: autoCaptureSettings.defaultEwalletCounterFee,
                        },
                        {
                          key: 'defaultPpobProfit' as const,
                          label: 'Laba Default PPOB',
                          val: autoCaptureSettings.defaultPpobProfit,
                        },
                      ].map((item) => (
                        <div key={item.key}>
                          <label className="text-[10px] font-bold text-slate-600 block mb-1">
                            {item.label} (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={item.val}
                            onChange={(e) =>
                              updateAutoCaptureSettings({
                                [item.key]: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono font-bold tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                          />
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-600 block mb-1">
                        Kata Kunci / Nama Aplikasi Email Tambahan (Opsional, pisahkan dengan koma)
                      </label>
                      <input
                        type="text"
                        value={autoCaptureSettings.extraKeywords || ''}
                        onChange={(e) =>
                          updateAutoCaptureSettings({ extraKeywords: e.target.value })
                        }
                        placeholder="Misal: permata, bni, chip sakti, nama-pengirim@domain.com"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Feed Filter & Clear Bar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { id: 'all' as const, label: `Semua (${autoCaptureRecords.length})` },
                    { id: 'pending_review' as const, label: `Perlu Tinjau (${pendingAutoCaptureCount})` },
                    {
                      id: 'recorded' as const,
                      label: `Tercatat (${autoCaptureRecords.filter((r) => r.status === 'recorded').length})`,
                    },
                    {
                      id: 'ignored' as const,
                      label: `Diabaikan (${autoCaptureRecords.filter((r) => r.status === 'ignored').length})`,
                    },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFeedFilter(f.id)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        feedFilter === f.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {autoCaptureRecords.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearAutoCaptureRecords()}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold text-slate-500 hover:text-rose-700 hover:bg-rose-50 flex items-center gap-1 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Bersihkan Daftar</span>
                  </button>
                )}
              </div>

              {/* Captured Transaction List */}
              {filteredRecords.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 space-y-2">
                  <p className="text-sm font-bold text-slate-700">
                    Belum ada transaksi otomatis di daftar ini
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Hubungkan Gmail atau Notifikasi HP untuk menangkap otomatis setiap transaksi SeaBank, Tarik Tunai QRIS, E-Wallet, dan PPOB — atau coba langsung di tab{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('test_sim')}
                      className="text-teal-700 font-bold underline cursor-pointer"
                    >
                      Uji Otomatis
                    </button>
                    .
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200 bg-white overflow-hidden">
                  {filteredRecords.map((rec) => {
                    const isEditing = editingRecordId === rec.id;
                    return (
                      <div key={rec.id} className="p-3.5 space-y-2 hover:bg-slate-50/70 transition">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 flex-wrap">
                              <span
                                className={
                                  rec.status === 'recorded'
                                    ? 'text-emerald-700'
                                    : rec.status === 'pending_review'
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                                }
                              >
                                {rec.status === 'recorded'
                                  ? 'Tercatat'
                                  : rec.status === 'pending_review'
                                  ? 'Perlu Tinjau'
                                  : 'Diabaikan'}
                              </span>
                              <span>·</span>
                              <span className="text-slate-800">{rec.categoryBadge}</span>
                              <span>·</span>
                              <span>{rec.sourceApp}</span>
                              <span>·</span>
                              <span>
                                {rec.sourceChannel === 'gmail'
                                  ? rec.sourceInboxEmail
                                    ? `Gmail · ${rec.sourceInboxEmail}`
                                    : 'Gmail'
                                  : rec.sourceChannel === 'webhook_hp'
                                  ? 'Notifikasi HP'
                                  : 'Uji Simulasi'}
                              </span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{rec.receivedAtLabel}</span>
                            </div>

                            <p className="text-sm font-extrabold text-slate-900 leading-snug">
                              {rec.title}
                            </p>
                            <p className="text-xs text-slate-600">{rec.summary}</p>
                            <p className="text-[11px] text-slate-400 font-mono truncate">
                              Ref: {rec.referenceNo} · {rec.rawSnippet}
                            </p>
                          </div>

                          <div className="text-right shrink-0">
                            <p className="text-sm font-black font-mono tabular-nums text-slate-900">
                              Rp {rec.amount.toLocaleString('id-ID')}
                            </p>
                            <p className="text-[11px] font-bold font-mono tabular-nums text-emerald-700">
                              +{rec.feeOrProfit.toLocaleString('id-ID')} jasa
                            </p>
                          </div>
                        </div>

                        {rec.status === 'pending_review' && (
                          <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                            {isEditing ? (
                              <div className="flex items-center gap-2 flex-wrap">
                                <input
                                  type="number"
                                  value={editAmountStr}
                                  onChange={(e) => setEditAmountStr(e.target.value)}
                                  placeholder="Nominal"
                                  className="w-28 px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                                />
                                <input
                                  type="number"
                                  value={editFeeStr}
                                  onChange={(e) => setEditFeeStr(e.target.value)}
                                  placeholder="Jasa/Laba"
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                                />
                                <button
                                  type="button"
                                  onClick={() => commitEditPending(rec.id)}
                                  className="min-h-[34px] px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold cursor-pointer"
                                >
                                  Simpan &amp; Catat
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingRecordId(null)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => confirmPendingAutoCapture(rec.id)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  <span>Catat Sekarang</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditPending(rec)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                                >
                                  Ubah Nominal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => ignoreAutoCaptureRecord(rec.id)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl text-slate-500 hover:text-rose-700 hover:bg-rose-50 text-xs font-bold transition cursor-pointer"
                                >
                                  Abaikan
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {rec.status === 'recorded' && rec.recordedTxId && (
                          <div className="pt-1 flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-slate-500">
                              No. Sistem: {rec.recordedRefNo || rec.recordedTxId}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenRecordedReceipt(rec)}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 text-slate-800 hover:text-teal-800 font-bold flex items-center gap-1 transition cursor-pointer"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Lihat Struk</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'hp_webhook' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0" />
                  <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                    Tangkap Notifikasi HP Langsung (Android Webhook)
                  </h4>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Untuk aplikasi di HP yang hanya mengirim notifikasi layar tanpa email (seperti notifikasi instan SeaBank, DANA, GoPay, GoBiz, BRImo, OrderKuota), teruskan notifikasi Android ke kanal webhook privat toko Anda agar langsung tercatat ke kasir.
                </p>
              </div>

              {webhookFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    webhookFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {webhookFeedback.type === 'success' ? (
                    <CheckCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{webhookFeedback.text}</span>
                </div>
              )}

              {!webhookChannelInfo?.connected ? (
                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 block">
                      Label Perangkat Kasir / HP
                    </label>
                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      <input
                        type="text"
                        value={deviceLabel}
                        onChange={(e) => setDeviceLabel(e.target.value)}
                        placeholder="Misal: HP Owner SeaBank"
                        className="flex-1 min-w-[200px] px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        disabled={webhookBusy}
                        onClick={handleCreateChannel}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      >
                        <Link2 className="w-4 h-4" />
                        <span>{webhookBusy ? 'Membuat...' : 'Buat Kanal Webhook HP'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowUnlockForm((v) => !v)}
                      className="text-xs font-bold text-sky-700 hover:text-sky-900 flex items-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>
                        {showUnlockForm
                          ? 'Tutup Form Hubungkan Kanal Lama'
                          : 'Sudah Punya Kanal? Hubungkan dari Perangkat Ini'}
                      </span>
                    </button>

                    {showUnlockForm && (
                      <form onSubmit={handleUnlockChannel} className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={unlockChannelId}
                          onChange={(e) => setUnlockChannelId(e.target.value)}
                          placeholder="Channel ID (ac_...)"
                          className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl"
                        />
                        <input
                          type="password"
                          value={unlockSecret}
                          onChange={(e) => setUnlockSecret(e.target.value)}
                          placeholder="Webhook Secret"
                          className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl"
                        />
                        <button
                          type="submit"
                          disabled={webhookBusy}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                        >
                          Hubungkan Kanal
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <p className="text-xs font-extrabold text-emerald-900">
                          Kanal Aktif: {webhookChannelInfo.deviceLabel || 'HP Kasir'}
                        </p>
                        <p className="text-[11px] text-slate-600 font-mono">
                          Channel ID: {webhookChannelInfo.channelId}
                          {webhookChannelInfo.lastPushAt
                            ? ` · Push terakhir ${new Date(webhookChannelInfo.lastPushAt).toLocaleTimeString('id-ID')}`
                            : ' · Menunggu notifikasi masuk pertama'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => syncAutoCaptureNow()}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isCheckingAutoCapture ? 'animate-spin' : ''}`} />
                          <span>Tarik Antrean</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => disconnectHpWebhookChannel()}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 text-rose-700 text-xs font-bold cursor-pointer"
                        >
                          Putuskan
                        </button>
                      </div>
                    </div>

                    {/* Webhook URL */}
                    <div>
                      <span className="text-[11px] font-bold text-slate-700 block mb-1">
                        1. URL Endpoint POST Webhook
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-[11px] font-mono text-slate-800 break-all">
                          {webhookPushUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText('url', webhookPushUrl)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedField === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedField === 'url' ? 'Disalin' : 'Salin'}</span>
                        </button>
                      </div>
                    </div>

                    {/* One-time Secret */}
                    {latestWebhookSecretOnce && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5">
                        <span className="text-[11px] font-extrabold text-amber-950 block">
                          2. Header Rahasia (x-webhook-secret) — Simpan sekarang, hanya tampil sekali
                        </span>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-amber-200 text-[11px] font-mono text-slate-900 break-all">
                            {latestWebhookSecretOnce}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyText('secret', latestWebhookSecretOnce)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {copiedField === 'secret' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedField === 'secret' ? 'Disalin' : 'Salin Secret'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* MacroDroid 4-step guide */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                    <h4 className="text-xs font-extrabold text-slate-900">
                      Panduan Pengaturan Cepat di HP Android (MacroDroid / Tasker)
                    </h4>
                    <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4">
                      <li>
                        Buat Macro baru, pilih <strong className="text-slate-900">Trigger → Notification → Notification Received</strong>.
                      </li>
                      <li>
                        Pilih aplikasi: <strong className="text-slate-900">SeaBank, DANA, GoPay / GoBiz, OVO, ShopeePay, BRImo, OrderKuota, Digipos</strong>.
                      </li>
                      <li>
                        Pilih <strong className="text-slate-900">Action → Web Interactions → HTTP Request (POST)</strong> ke URL Endpoint di atas.
                      </li>
                      <li>
                        Tambahkan Header <code className="px-1 py-0.5 bg-slate-100 rounded font-mono">x-webhook-secret</code> dengan Secret kanal Anda, lalu isi Request Body (Content Type: <code className="px-1 py-0.5 bg-slate-100 rounded font-mono">application/json</code>):
                      </li>
                    </ol>
                    <div className="relative">
                      <pre className="p-3 rounded-xl bg-slate-900 text-emerald-300 text-[11px] font-mono overflow-x-auto">
                        {macroDroidJsonTemplate}
                      </pre>
                      <button
                        type="button"
                        onClick={() => copyText('json', macroDroidJsonTemplate)}
                        className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {copiedField === 'json' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedField === 'json' ? 'Disalin' : 'Salin JSON'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'test_sim' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div>
                  <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                    Uji Cepat 1-Tap (Simulasi Notifikasi Masuk)
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Ketuk salah satu contoh di bawah untuk memastikan deteksi dan pencatatan otomatis ke Kas &amp; Riwayat berjalan sesuai pengaturan Anda.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {AUTO_CAPTURE_TEST_SAMPLES.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => handleRunSampleTest(sample)}
                      className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-300 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-extrabold text-slate-900 block">
                          {sample.label}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate block">
                          {sample.subjectOrTitle}
                        </span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-teal-700 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              {simFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                    simFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {simFeedback.type === 'success' ? (
                      <CheckCircle className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{simFeedback.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('gmail_feed')}
                    className="text-xs underline font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    Lihat Hasil
                  </button>
                </div>
              )}

              <form
                onSubmit={handleRunCustomTest}
                className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3"
              >
                <h4 className="text-xs font-extrabold text-slate-900">
                  Uji Teks Notifikasi / Email Bebas
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      Pengirim / Nama Aplikasi
                    </label>
                    <input
                      type="text"
                      value={simSender}
                      onChange={(e) => setSimSender(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      Subjek Email / Judul Notifikasi
                    </label>
                    <input
                      type="text"
                      value={simTitle}
                      onChange={(e) => setSimTitle(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    Isi Notifikasi / Email
                  </label>
                  <textarea
                    rows={3}
                    value={simBody}
                    onChange={(e) => setSimBody(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>Proses &amp; Uji Deteksi</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
