import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { RawNotificationInput } from './autoTransactionDetector';

const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

// Reuse single Firebase App instance
const firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);

// Strictly cache OAuth access tokens in JS memory only, keyed by lowercase email (never localStorage / sessionStorage)
const inMemoryTokensByEmail = new Map<string, string>();
let isSigningIn = false;

export const getInMemoryGmailToken = (email?: string): string | null => {
  if (email) {
    return inMemoryTokensByEmail.get(email.toLowerCase()) || null;
  }
  const first = inMemoryTokensByEmail.values().next();
  return first.done ? null : first.value;
};

export const hasLiveGmailToken = (email?: string): boolean => {
  if (email) {
    return inMemoryTokensByEmail.has(email.toLowerCase());
  }
  return inMemoryTokensByEmail.size > 0;
};

export const getConnectedLiveEmails = (): string[] => Array.from(inMemoryTokensByEmail.keys());

export const getCurrentGoogleUser = (): User | null => auth.currentUser;

export const subscribeGmailAuthState = (
  onChange: (user: User | null, liveEmails: string[]) => void
) => {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn && inMemoryTokensByEmail.size === 0) {
      onChange(null, []);
      return;
    }
    onChange(user, getConnectedLiveEmails());
  });
};

export const signInForGmailAutoCapture = async (
  loginHintEmail?: string
): Promise<{
  user: User;
  email: string;
  accessToken: string;
}> => {
  isSigningIn = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope(GMAIL_READONLY_SCOPE);
    if (loginHintEmail) {
      provider.setCustomParameters({
        login_hint: loginHintEmail,
        prompt: 'select_account',
      });
    } else {
      provider.setCustomParameters({ prompt: 'select_account' });
    }

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token akses Gmail belum diterima. Silakan coba masuk kembali.');
    }
    const resolvedEmail = (result.user.email || loginHintEmail || '').trim().toLowerCase();
    if (!resolvedEmail) {
      throw new Error('Alamat email Google tidak terbaca.');
    }
    inMemoryTokensByEmail.set(resolvedEmail, credential.accessToken);
    return {
      user: result.user,
      email: resolvedEmail,
      accessToken: credential.accessToken,
    };
  } catch (err: any) {
    const code = err?.code || '';
    const msg = String(err?.message || '');
    const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
    if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
      throw new Error(
        `UNAUTHORIZED_DOMAIN:${host}`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Jendela login Google diblokir oleh browser. Izinkan pop-up lalu coba lagi.');
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Login Google dibatalkan sebelum selesai.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const signOutGmailAccount = async (email: string): Promise<void> => {
  const normalized = email.trim().toLowerCase();
  inMemoryTokensByEmail.delete(normalized);
  const currentEmail = auth.currentUser?.email?.trim().toLowerCase();
  if (inMemoryTokensByEmail.size === 0 || currentEmail === normalized) {
    try {
      await auth.signOut();
    } catch {
      // ignore signOut errors
    }
  }
};

export const signOutGmailAutoCapture = async (): Promise<void> => {
  inMemoryTokensByEmail.clear();
  try {
    await auth.signOut();
  } catch {
    // ignore signOut errors
  }
};

function decodeBase64UrlUtf8(data?: string): string {
  if (!data) return '';
  try {
    const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const binaryStr = atob(base64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function extractBodyFromPayload(payload: any): { plain: string; html: string } {
  if (!payload) return { plain: '', html: '' };

  let plain = '';
  let html = '';

  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    plain += decodeBase64UrlUtf8(payload.body.data) + '\n';
  } else if (payload.mimeType === 'text/html' && payload.body?.data) {
    html += decodeBase64UrlUtf8(payload.body.data) + '\n';
  } else if (!payload.parts && payload.body?.data) {
    plain += decodeBase64UrlUtf8(payload.body.data) + '\n';
  }

  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const sub = extractBodyFromPayload(part);
      if (sub.plain) plain += sub.plain + '\n';
      if (sub.html) html += sub.html + '\n';
    }
  }

  return { plain: plain.trim(), html: html.trim() };
}

function getHeaderValue(
  headers: Array<{ name: string; value: string }> | undefined,
  key: string
): string {
  if (!Array.isArray(headers)) return '';
  const found = headers.find((h) => h.name?.toLowerCase() === key.toLowerCase());
  return found?.value || '';
}

function buildTransactionSearchQuery(extraKeywords?: string): string {
  const baseTerms = [
    'seabank',
    'qris',
    'dana',
    'gopay',
    'gobiz',
    'ovo',
    'shopeepay',
    'linkaja',
    'isaku',
    'orderkuota',
    'digipos',
    'bukalapak',
    'payfazz',
    'fastpay',
    'kiosbank',
    '"token listrik"',
    '"pulsa"',
    'brimo',
    'livin',
    'mybca',
    '"bca merchant"',
    'bsi',
    'jago',
  ];

  if (extraKeywords && extraKeywords.trim()) {
    const extras = extraKeywords
      .split(/[,\n]+/)
      .map((s) => s.replace(/["()]/g, '').trim())
      .filter((s) => s.length >= 2)
      .slice(0, 12);
    for (const term of extras) {
      baseTerms.push(term.includes(' ') ? `"${term}"` : term);
    }
  }

  return encodeURIComponent(`newer_than:3d (${baseTerms.join(' OR ')})`);
}

export interface GmailFetchResult {
  messages: RawNotificationInput[];
  scannedCount: number;
  tokenExpired?: boolean;
}

async function fetchRecentTransactionEmailsForAccount(
  email: string,
  token: string,
  maxResults: number,
  extraKeywords?: string
): Promise<GmailFetchResult> {
  const query = buildTransactionSearchQuery(extraKeywords);

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${query}&maxResults=${maxResults}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (listRes.status === 401 || listRes.status === 403) {
    inMemoryTokensByEmail.delete(email.toLowerCase());
    return { messages: [], scannedCount: 0, tokenExpired: true };
  }

  if (!listRes.ok) {
    throw new Error(`Gagal memeriksa Gmail ${email} (HTTP ${listRes.status})`);
  }

  const listJson = await listRes.json();
  const messageRefs: Array<{ id: string }> = Array.isArray(listJson?.messages)
    ? listJson.messages
    : [];

  if (messageRefs.length === 0) {
    return { messages: [], scannedCount: 0 };
  }

  const detailedMessages = await Promise.all(
    messageRefs.slice(0, maxResults).map(async (ref) => {
      try {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!msgRes.ok) return null;
        return await msgRes.json();
      } catch {
        return null;
      }
    })
  );

  const results: RawNotificationInput[] = [];
  for (const msg of detailedMessages) {
    if (!msg) continue;
    const headers = msg.payload?.headers;
    const from = getHeaderValue(headers, 'From');
    const subject = getHeaderValue(headers, 'Subject');
    const extracted = extractBodyFromPayload(msg.payload);
    const bodyText = extracted.plain || extracted.html || msg.snippet || '';
    const internalDateMs = Number(msg.internalDate);
    const receivedAtIso = Number.isFinite(internalDateMs)
      ? new Date(internalDateMs).toISOString()
      : new Date().toISOString();

    results.push({
      sourceChannel: 'gmail',
      sourceMessageId: `${email.toLowerCase()}:${msg.id}`,
      inboxEmail: email,
      senderOrApp: from,
      subjectOrTitle: subject,
      bodyText,
      receivedAtIso,
    });
  }

  return {
    messages: results,
    scannedCount: messageRefs.length,
  };
}

export interface MultiGmailFetchResult {
  messages: RawNotificationInput[];
  scannedByEmail: Record<string, number>;
  expiredEmails: string[];
  errorsByEmail: Record<string, string>;
}

/**
 * Poll ALL connected Gmail accounts in parallel (read-only, tokens strictly in JS memory).
 */
export async function fetchRecentTransactionEmailsForAllAccounts(
  maxPerAccount = 15,
  extraKeywords?: string
): Promise<MultiGmailFetchResult> {
  const entries = Array.from(inMemoryTokensByEmail.entries());
  const messages: RawNotificationInput[] = [];
  const scannedByEmail: Record<string, number> = {};
  const expiredEmails: string[] = [];
  const errorsByEmail: Record<string, string> = {};

  if (entries.length === 0) {
    return { messages, scannedByEmail, expiredEmails, errorsByEmail };
  }

  await Promise.all(
    entries.map(async ([email, token]) => {
      try {
        const res = await fetchRecentTransactionEmailsForAccount(
          email,
          token,
          maxPerAccount,
          extraKeywords
        );
        if (res.tokenExpired) {
          expiredEmails.push(email);
        } else {
          scannedByEmail[email] = res.scannedCount;
          messages.push(...res.messages);
        }
      } catch (err: any) {
        errorsByEmail[email] = err?.message || `Gagal memeriksa ${email}`;
      }
    })
  );

  return { messages, scannedByEmail, expiredEmails, errorsByEmail };
}
