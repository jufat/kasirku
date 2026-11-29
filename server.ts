import express from 'express';
import http from 'http';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const SYNC_FILE = path.join(DATA_DIR, 'sync-store.json');
const AUTO_CAPTURE_FILE = path.join(DATA_DIR, 'auto-capture-store.json');
const SESSION_SIGNING_KEY = process.env.AUTO_CAPTURE_SESSION_KEY || crypto.randomBytes(32).toString('hex');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// In-memory cache loaded from file
let syncDatabase: Record<
  string,
  {
    code: string;
    deviceName: string;
    lastUpdated: string;
    timestamp: number;
    data: any;
    version: number;
  }
> = {};

if (fs.existsSync(SYNC_FILE)) {
  try {
    const raw = fs.readFileSync(SYNC_FILE, 'utf-8');
    syncDatabase = JSON.parse(raw);
  } catch (err) {
    console.error('Failed to load sync-store.json', err);
    syncDatabase = {};
  }
}

function persistSyncDatabase() {
  try {
    fs.writeFileSync(SYNC_FILE, JSON.stringify(syncDatabase, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist sync-store.json', err);
  }
}

interface WebhookEventItem {
  id: string;
  appName: string;
  title: string;
  text: string;
  receivedAtIso: string;
}

interface AutoCaptureChannelRecord {
  channelId: string;
  secretHash: string;
  deviceLabel: string;
  createdAt: string;
  lastPushAt?: string;
  events: WebhookEventItem[];
}

let autoCaptureChannels: Record<string, AutoCaptureChannelRecord> = {};

if (fs.existsSync(AUTO_CAPTURE_FILE)) {
  try {
    autoCaptureChannels = JSON.parse(fs.readFileSync(AUTO_CAPTURE_FILE, 'utf-8')) || {};
  } catch (err) {
    console.error('Failed to load auto-capture-store.json', err);
    autoCaptureChannels = {};
  }
}

function persistAutoCaptureStore() {
  try {
    fs.writeFileSync(AUTO_CAPTURE_FILE, JSON.stringify(autoCaptureChannels, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist auto-capture-store.json', err);
  }
}

function hashSecretSha256(secret: string): string {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signChannelSessionToken(channelId: string): string {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payload = `${channelId}.${exp}`;
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

function verifyChannelSessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [channelId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!channelId || !Number.isFinite(exp) || Date.now() > exp) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(`${channelId}.${expStr}`)
    .digest('hex');
  if (!timingSafeMatch(sig, expectedSig)) return null;
  return channelId;
}

function parseCookies(req: express.Request): Record<string, string> {
  const raw = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!raw) return result;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      result[k] = decodeURIComponent(v);
    } catch {
      result[k] = v;
    }
  }
  return result;
}

function setAutoCaptureSessionCookie(req: express.Request, res: express.Response, channelId: string) {
  const token = signChannelSessionToken(channelId);
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
  const attrs = [
    `jufat_ac_sess=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=2592000',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearAutoCaptureSessionCookie(req: express.Request, res: express.Response) {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
  const attrs = [
    'jufat_ac_sess=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function verifySameOriginOrRequestedWith(req: express.Request): boolean {
  const origin = req.headers.origin;
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const expectedHost = forwardedHost || String(req.headers.host || '').trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === expectedHost) return true;
    } catch {
      return false;
    }
    return false;
  }
  return Boolean(req.headers['x-requested-with']);
}

const pushRateWindow: Record<string, { windowStart: number; count: number }> = {};

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const PORT = Number(process.env.PORT) || 3000;

  app.use('/api', express.json({ limit: '50mb' }));
  app.use('/api', express.urlencoded({ extended: true, limit: '50mb' }));

  // Scoped CORS: never apply wildcard * to authenticated /api/auto-capture browser routes
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/auto-capture')) {
      const origin = req.headers.origin;
      const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
      const expectedHost = forwardedHost || String(req.headers.host || '').trim();
      if (origin) {
        try {
          if (new URL(origin).host === expectedHost) {
            res.header('Access-Control-Allow-Origin', origin);
            res.header('Access-Control-Allow-Credentials', 'true');
            res.header('Vary', 'Origin');
          }
        } catch {
          // Ignore malformed Origin
        }
      }
      res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.header(
        'Access-Control-Allow-Headers',
        'Content-Type, X-Requested-With, X-Webhook-Secret'
      );
      if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
      }
      return next();
    }

    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header(
      'Access-Control-Allow-Headers',
      'Origin, X-Requested-With, Content-Type, Accept, Authorization'
    );
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Health / ping route
  app.get('/api/sync/ping', (req, res) => {
    res.json({ ok: true, timestamp: Date.now(), service: 'Ju-Fat Sync Engine' });
  });

  // Generate a new sync code (e.g. JF-4829)
  app.post('/api/sync/generate-code', (req, res) => {
    const { deviceName = 'PC Kasir', data } = req.body;
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const code = `JF-${randomDigits}`;
    const nowStr = new Date().toLocaleString('id-ID');

    syncDatabase[code] = {
      code,
      deviceName,
      lastUpdated: nowStr,
      timestamp: Date.now(),
      data: data || null,
      version: 1,
    };
    persistSyncDatabase();

    res.json({
      success: true,
      code,
      message: `Kode sinkronisasi ${code} berhasil dibuat!`,
      lastUpdated: nowStr,
      version: 1,
    });
  });

  // Push / Upload data to sync code
  app.post('/api/sync/push', (req, res) => {
    const { code, deviceName = 'Perangkat', data } = req.body;
    if (!code) {
      return res.status(400).json({ success: false, message: 'Kode sinkronisasi wajib diisi!' });
    }

    const cleanCode = code.trim().toUpperCase();
    const existing = syncDatabase[cleanCode];
    const nowStr = new Date().toLocaleString('id-ID');
    const version = existing ? (existing.version || 1) + 1 : 1;

    syncDatabase[cleanCode] = {
      code: cleanCode,
      deviceName,
      lastUpdated: nowStr,
      timestamp: Date.now(),
      data,
      version,
    };
    persistSyncDatabase();

    res.json({
      success: true,
      code: cleanCode,
      lastUpdated: nowStr,
      version,
      message: `Data berhasil disinkronkan ke kode ${cleanCode}!`,
    });
  });

  // Pull / Download data by sync code
  app.get('/api/sync/pull/:code', (req, res) => {
    const code = req.params.code?.trim().toUpperCase();
    const room = syncDatabase[code];

    if (!room || !room.data) {
      return res.status(404).json({
        success: false,
        message: `Kode ${code} belum ditemukan atau belum ada data yang diunggah.`,
      });
    }

    res.json({
      success: true,
      code,
      deviceName: room.deviceName,
      lastUpdated: room.lastUpdated,
      timestamp: room.timestamp,
      version: room.version,
      data: room.data,
    });
  });

  // Check sync code status (lightweight)
  app.get('/api/sync/status/:code', (req, res) => {
    const code = req.params.code?.trim().toUpperCase();
    const room = syncDatabase[code];

    if (!room) {
      return res.status(404).json({
        success: false,
        exists: false,
        message: `Kode ${code} tidak aktif.`,
      });
    }

    res.json({
      success: true,
      exists: true,
      code,
      deviceName: room.deviceName,
      lastUpdated: room.lastUpdated,
      timestamp: room.timestamp,
      version: room.version,
      dataSummary: {
        productCount: room.data?.products?.length || 0,
        transactionCount: room.data?.transactions?.length || 0,
        storeName: room.data?.storeProfile?.name || 'Ju-Fat Cell',
      },
    });
  });

  // ===========================================================================
  // AUTO-CAPTURE PUSH WEBHOOK ROUTES (HP Notification Forwarder -> POS Server)
  // ===========================================================================

  // Get current authenticated webhook channel info from HttpOnly session cookie
  app.get('/api/auto-capture/session', (req, res) => {
    const cookies = parseCookies(req);
    const channelId = verifyChannelSessionToken(cookies.jufat_ac_sess);
    if (!channelId || !autoCaptureChannels[channelId]) {
      return res.json({ connected: false, channelId: null });
    }
    const ch = autoCaptureChannels[channelId];
    return res.json({
      connected: true,
      channelId: ch.channelId,
      deviceLabel: ch.deviceLabel,
      createdAt: ch.createdAt,
      lastPushAt: ch.lastPushAt || null,
      queuedCount: ch.events.length,
    });
  });

  // Create (or rotate) a dedicated HP Push Webhook channel
  app.post('/api/auto-capture/channels', (req, res) => {
    if (!verifySameOriginOrRequestedWith(req)) {
      return res.status(403).json({ success: false, message: 'Permintaan lintas origin ditolak.' });
    }
    const deviceLabel = String(req.body?.deviceLabel || 'HP Owner').slice(0, 60).trim() || 'HP Owner';
    const channelId = `JFH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const webhookSecret = `jfs_${crypto.randomBytes(18).toString('hex')}`;

    autoCaptureChannels[channelId] = {
      channelId,
      secretHash: hashSecretSha256(webhookSecret),
      deviceLabel,
      createdAt: new Date().toISOString(),
      events: [],
    };
    persistAutoCaptureStore();
    setAutoCaptureSessionCookie(req, res, channelId);

    return res.json({
      success: true,
      channelId,
      webhookSecret, // Shown once to paste into MacroDroid / Tasker
      deviceLabel,
    });
  });

  // Unlock an existing channel from another browser/PC using Channel ID + Webhook Secret
  app.post('/api/auto-capture/channels/unlock', (req, res) => {
    if (!verifySameOriginOrRequestedWith(req)) {
      return res.status(403).json({ success: false, message: 'Permintaan lintas origin ditolak.' });
    }
    const channelId = String(req.body?.channelId || '').trim().toUpperCase();
    const secret = String(req.body?.secret || '').trim();
    const ch = autoCaptureChannels[channelId];
    if (!ch || !secret || !timingSafeMatch(hashSecretSha256(secret), ch.secretHash)) {
      return res.status(401).json({
        success: false,
        message: 'ID Kanal atau Kunci Rahasia Webhook tidak cocok.',
      });
    }
    setAutoCaptureSessionCookie(req, res, ch.channelId);
    return res.json({
      success: true,
      channelId: ch.channelId,
      deviceLabel: ch.deviceLabel,
      lastPushAt: ch.lastPushAt || null,
      queuedCount: ch.events.length,
    });
  });

  // Disconnect / clear cookie session
  app.post('/api/auto-capture/disconnect', (req, res) => {
    if (!verifySameOriginOrRequestedWith(req)) {
      return res.status(403).json({ success: false, message: 'Permintaan lintas origin ditolak.' });
    }
    clearAutoCaptureSessionCookie(req, res);
    return res.json({ success: true });
  });

  // External HTTP push endpoint called by Android MacroDroid / Tasker / Notisave
  app.post('/api/auto-capture/push/:channelId', (req, res) => {
    const channelId = String(req.params.channelId || '').trim().toUpperCase();
    const ch = autoCaptureChannels[channelId];
    if (!ch) {
      return res.status(404).json({ success: false, message: 'Kanal tidak ditemukan.' });
    }

    const rawSecret = String(
      req.headers['x-webhook-secret'] || req.body?.secret || ''
    ).trim();
    if (!rawSecret || !timingSafeMatch(hashSecretSha256(rawSecret), ch.secretHash)) {
      return res.status(401).json({ success: false, message: 'Kunci webhook tidak valid.' });
    }

    // Per-channel rate limiting (max 60 events per 60s)
    const nowMs = Date.now();
    const rw = pushRateWindow[channelId] || { windowStart: nowMs, count: 0 };
    if (nowMs - rw.windowStart > 60_000) {
      rw.windowStart = nowMs;
      rw.count = 0;
    }
    rw.count += 1;
    pushRateWindow[channelId] = rw;
    if (rw.count > 60) {
      return res.status(429).json({ success: false, message: 'Terlalu banyak permintaan.' });
    }

    const cleanField = (val: unknown, maxLen: number) =>
      String(val ?? '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
        .trim()
        .slice(0, maxLen);

    const appName = cleanField(req.body?.appName || req.body?.app || req.body?.source, 120);
    const title = cleanField(req.body?.title || req.body?.subject, 240);
    const text = cleanField(req.body?.text || req.body?.body || req.body?.message, 2500);

    if (!title && !text) {
      return res.status(400).json({
        success: false,
        message: 'Isi notifikasi (title atau text) tidak boleh kosong.',
      });
    }

    const evt: WebhookEventItem = {
      id: `wh-${nowMs}-${crypto.randomBytes(3).toString('hex')}`,
      appName: appName || 'Notifikasi HP',
      title,
      text,
      receivedAtIso: new Date(nowMs).toISOString(),
    };

    ch.events = [evt, ...ch.events].slice(0, 100);
    ch.lastPushAt = evt.receivedAtIso;
    persistAutoCaptureStore();

    return res.json({
      success: true,
      eventId: evt.id,
      queuedCount: ch.events.length,
    });
  });

  // Poll pending events for authenticated browser session
  app.get('/api/auto-capture/pull', (req, res) => {
    const cookies = parseCookies(req);
    const channelId = verifyChannelSessionToken(cookies.jufat_ac_sess);
    if (!channelId || !autoCaptureChannels[channelId]) {
      return res.status(401).json({ success: false, message: 'Sesi kanal HP belum aktif.' });
    }
    const ch = autoCaptureChannels[channelId];
    return res.json({
      success: true,
      channelId: ch.channelId,
      lastPushAt: ch.lastPushAt || null,
      events: ch.events,
    });
  });

  // Acknowledge/remove consumed events
  app.post('/api/auto-capture/ack', (req, res) => {
    if (!verifySameOriginOrRequestedWith(req)) {
      return res.status(403).json({ success: false, message: 'Permintaan lintas origin ditolak.' });
    }
    const cookies = parseCookies(req);
    const channelId = verifyChannelSessionToken(cookies.jufat_ac_sess);
    if (!channelId || !autoCaptureChannels[channelId]) {
      return res.status(401).json({ success: false, message: 'Sesi kanal HP belum aktif.' });
    }
    const ackIds = Array.isArray(req.body?.eventIds)
      ? req.body.eventIds.map((x: unknown) => String(x))
      : [];
    if (ackIds.length > 0) {
      const idSet = new Set(ackIds);
      autoCaptureChannels[channelId].events = autoCaptureChannels[channelId].events.filter(
        (e) => !idSet.has(e.id)
      );
      persistAutoCaptureStore();
    }
    return res.json({
      success: true,
      remaining: autoCaptureChannels[channelId].events.length,
    });
  });

  // Vite middleware in dev or static files in prod
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  VITE v6.1.1  ready in 200 ms\n\n  ➜  Local:   http://localhost:${PORT}/\n  ➜  Network: http://0.0.0.0:${PORT}/\n`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
