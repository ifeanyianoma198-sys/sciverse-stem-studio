import type { Request, Response } from 'express';
import crypto from 'crypto';
import * as webpush from 'web-push';
import { getSessionUserFromReq } from './auth';

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const BASE64URL_RE = /^[A-Za-z0-9\-_+=]{8,256}$/;
const ALLOWED_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
  'push.samsung.com',
];

interface StoredPushSubscription {
  id: string;
  uid: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  roomIds: Set<string>;
  updatedAtMs: number;
}

// In-memory subscription registry indexed by authenticated Firebase UID.
const subscriptionsByUid = new Map<string, StoredPushSubscription[]>();
const dispatchRateByUid = new Map<string, number[]>();

const MAX_SUBS_PER_USER = 5;
const MAX_ROOMS_PER_SUB = 20;
const RATE_WINDOW_MS = 60_000;
const MAX_DISPATCHES_PER_MIN = 25;

let cachedVapid: {
  publicKey: string;
  privateKey: string;
  subject: string;
  persistentKeysConfigured: boolean;
} | null = null;

function getVapidConfig() {
  if (cachedVapid) return cachedVapid;

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  const subject =
    rawSubject && (/^mailto:.+@.+\..+/.test(rawSubject) || rawSubject.startsWith('https://'))
      ? rawSubject
      : 'mailto:admin@sciverse.app';

  if (envPub && envPriv) {
    cachedVapid = {
      publicKey: envPub,
      privateKey: envPriv,
      subject,
      persistentKeysConfigured: true,
    };
  } else {
    const generated = webpush.generateVAPIDKeys();
    cachedVapid = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
      persistentKeysConfigured: false,
    };
  }

  webpush.setVapidDetails(cachedVapid.subject, cachedVapid.publicKey, cachedVapid.privateKey);
  return cachedVapid;
}

function isAllowedPushEndpoint(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length < 16 || raw.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
    return false;
  }
  return ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

function endpointHash(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24);
}

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const list = (dispatchRateByUid.get(uid) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (list.length >= MAX_DISPATCHES_PER_MIN) {
    dispatchRateByUid.set(uid, list);
    return false;
  }
  list.push(now);
  dispatchRateByUid.set(uid, list);
  return true;
}

function cleanSafePath(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 300);
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  return trimmed;
}

function removeDeadSubscription(uid: string, endpoint: string) {
  const existing = subscriptionsByUid.get(uid);
  if (!existing) return;
  const filtered = existing.filter((s) => s.endpoint !== endpoint);
  if (filtered.length === 0) {
    subscriptionsByUid.delete(uid);
  } else {
    subscriptionsByUid.set(uid, filtered);
  }
}

async function sendToSubscription(
  sub: StoredPushSubscription,
  payloadJson: string
): Promise<'sent' | 'gone' | 'failed'> {
  try {
    getVapidConfig();
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
      },
      payloadJson,
      { TTL: 3600 }
    );
    return 'sent';
  } catch (err: any) {
    const code = Number(err?.statusCode || 0);
    if (code === 404 || code === 410) {
      removeDeadSubscription(sub.uid, sub.endpoint);
      return 'gone';
    }
    return 'failed';
  }
}

function getActionFromReq(req: Request): string {
  const p = (req.path || '').replace(/^\/+/, '').toLowerCase();
  if (p === 'public-key' || p === 'api/push/public-key') return 'public-key';
  if (p === 'subscribe' || p === 'api/push/subscribe') return 'subscribe';
  if (p === 'unsubscribe' || p === 'api/push/unsubscribe') return 'unsubscribe';
  if (p === 'test' || p === 'api/push/test') return 'test';
  if (p === 'notify' || p === 'api/push/notify') return 'notify';
  if (p === 'status' || p === 'api/push/status') return 'status';
  const qAction = typeof req.query?.action === 'string' ? req.query.action.toLowerCase() : '';
  return qAction || p;
}

export default async function pushHandler(req: Request, res: Response) {
  const action = getActionFromReq(req);

  if (req.method === 'GET' && action === 'public-key') {
    const cfg = getVapidConfig();
    return res.status(200).json({
      publicKey: cfg.publicKey,
      persistentKeysConfigured: cfg.persistentKeysConfigured,
    });
  }

  // All remaining routes require a verified sign-in token or session.
  const user = await getSessionUserFromReq(req);
  if (!user) {
    return res.status(401).json({ error: 'Please sign in with Google to use push notifications.' });
  }

  if (req.method === 'GET' && action === 'status') {
    const cfg = getVapidConfig();
    const mine = subscriptionsByUid.get(user.uid) || [];
    return res.status(200).json({
      subscribedDevices: mine.length,
      persistentKeysConfigured: cfg.persistentKeysConfigured,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  if (action === 'subscribe') {
    const sub = req.body?.subscription;
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';

    if (!sub || typeof sub !== 'object') {
      return res.status(400).json({ error: 'Missing push subscription object.' });
    }
    if (!isAllowedPushEndpoint(sub.endpoint)) {
      return res.status(400).json({ error: 'Unsupported push endpoint.' });
    }
    const p256dh = typeof sub.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
    const auth = typeof sub.keys?.auth === 'string' ? sub.keys.auth.trim() : '';
    if (!BASE64URL_RE.test(p256dh) || !BASE64URL_RE.test(auth)) {
      return res.status(400).json({ error: 'Invalid push encryption keys.' });
    }

    const id = endpointHash(sub.endpoint);
    const list = [...(subscriptionsByUid.get(user.uid) || [])];
    const existingIdx = list.findIndex((item) => item.id === id);

    if (existingIdx >= 0) {
      const target = list[existingIdx];
      target.keys = { p256dh, auth };
      target.updatedAtMs = Date.now();
      if (roomId && ROOM_ID_RE.test(roomId)) {
        if (target.roomIds.size >= MAX_ROOMS_PER_SUB && !target.roomIds.has(roomId)) {
          const oldest = target.roomIds.values().next().value;
          if (oldest) target.roomIds.delete(oldest);
        }
        target.roomIds.add(roomId);
      }
    } else {
      const roomIds = new Set<string>();
      if (roomId && ROOM_ID_RE.test(roomId)) roomIds.add(roomId);
      list.unshift({
        id,
        uid: user.uid,
        endpoint: sub.endpoint,
        keys: { p256dh, auth },
        roomIds,
        updatedAtMs: Date.now(),
      });
    }

    subscriptionsByUid.set(user.uid, list.slice(0, MAX_SUBS_PER_USER));
    const cfg = getVapidConfig();
    return res.status(200).json({
      ok: true,
      subscribedDevices: Math.min(list.length, MAX_SUBS_PER_USER),
      persistentKeysConfigured: cfg.persistentKeysConfigured,
    });
  }

  if (action === 'unsubscribe') {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint && isAllowedPushEndpoint(endpoint)) {
      removeDeadSubscription(user.uid, endpoint);
    } else {
      subscriptionsByUid.delete(user.uid);
    }
    return res.status(200).json({ ok: true });
  }

  if (action === 'test') {
    if (!checkRateLimit(user.uid)) {
      return res.status(429).json({ error: 'Too many test notifications. Please wait a minute.' });
    }
    const mine = subscriptionsByUid.get(user.uid) || [];
    if (mine.length === 0) {
      return res.status(404).json({
        error: 'No device is subscribed yet. Tap Enable Background Push first.',
      });
    }
    const url = cleanSafePath(req.body?.url, '/?tab=study_rooms');
    const payload = JSON.stringify({
      title: 'SciVerse Background Push',
      body: 'Background alerts are active — you will get notified even when the app is closed.',
      url,
      tag: 'sciverse-push-test',
    });
    const results = await Promise.all(mine.map((sub) => sendToSubscription(sub, payload)));
    const delivered = results.filter((r) => r === 'sent').length;
    return res.status(200).json({ ok: delivered > 0, delivered, total: mine.length });
  }

  if (action === 'notify') {
    if (!checkRateLimit(user.uid)) {
      return res.status(429).json({ error: 'Rate limit reached.' });
    }
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';
    if (!roomId || !ROOM_ID_RE.test(roomId)) {
      return res.status(400).json({ error: 'Valid roomId is required.' });
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 80)
        : 'SciVerse Study Room';
    const body =
      typeof req.body?.body === 'string' && req.body.body.trim()
        ? req.body.body.trim().slice(0, 160)
        : 'You have a new update.';
    const tag =
      typeof req.body?.tag === 'string' && req.body.tag.trim()
        ? req.body.tag.trim().slice(0, 64)
        : `sciverse-${roomId}`;
    const url = cleanSafePath(
      req.body?.url,
      `/?tab=study_rooms&roomId=${encodeURIComponent(roomId)}`
    );

    const rawRecipients = Array.isArray(req.body?.recipientUids) ? req.body.recipientUids : null;
    const recipientAllowSet = rawRecipients
      ? new Set(
          rawRecipients
            .filter((x: unknown): x is string => typeof x === 'string' && ROOM_ID_RE.test(x))
            .slice(0, 25)
        )
      : null;

    const targets: StoredPushSubscription[] = [];
    for (const [uid, subs] of subscriptionsByUid.entries()) {
      if (uid === user.uid) continue; // never notify the sender themselves
      if (recipientAllowSet) {
        if (!recipientAllowSet.has(uid)) continue;
        subs.forEach((s) => targets.push(s));
      } else {
        subs.filter((s) => s.roomIds.has(roomId)).forEach((s) => targets.push(s));
      }
      if (targets.length >= 40) break;
    }

    if (targets.length === 0) {
      return res.status(200).json({ ok: true, delivered: 0 });
    }

    const payload = JSON.stringify({ title, body, url, tag });
    const results = await Promise.all(targets.map((sub) => sendToSubscription(sub, payload)));
    const delivered = results.filter((r) => r === 'sent').length;
    return res.status(200).json({ ok: true, delivered, attempted: targets.length });
  }

  return res.status(404).json({ error: 'Unknown push action.' });
}
