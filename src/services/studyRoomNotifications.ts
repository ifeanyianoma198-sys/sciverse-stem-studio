export type NotificationEventType = 'group_chat' | 'dm' | 'voice_note' | 'quiz' | 'hand_raise';

export interface NotificationPrefs {
  enabled: boolean;
  groupChat: boolean;
  dms: boolean;
  quizBattles: boolean;
  handRaises: boolean;
  sound: boolean;
}

const PREFS_KEY = 'sciverse_notify_prefs_v1';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  groupChat: true,
  dms: true,
  quizBattles: true,
  handRaises: true,
  sound: true,
};

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      groupChat: typeof parsed.groupChat === 'boolean' ? parsed.groupChat : true,
      dms: typeof parsed.dms === 'boolean' ? parsed.dms : true,
      quizBattles: typeof parsed.quizBattles === 'boolean' ? parsed.quizBattles : true,
      handRaises: typeof parsed.handRaises === 'boolean' ? parsed.handRaises : true,
      sound: typeof parsed.sound === 'boolean' ? parsed.sound : true,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function isNotificationApiSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationApiSupported()) return 'unsupported';
  return Notification.permission;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isNotificationApiSupported()) return 'unsupported';
  try {
    if (Notification.permission === 'granted') return 'granted';
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

let sharedAudioCtx: AudioContext | null = null;

export function playNotificationChime(type: NotificationEventType): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'quiz') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.09); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.18); // G5
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now);
      osc.stop(now + 0.38);
    } else if (type === 'dm' || type === 'voice_note') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.26);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  } catch {
    // ignore autoplay blocks gracefully
  }
}

export interface DispatchNotificationOptions {
  title: string;
  body: string;
  tag: string;
  url: string;
  type: NotificationEventType;
  playSound?: boolean;
  onFallbackClick?: () => void;
}

export async function dispatchSystemNotification(
  opts: DispatchNotificationOptions
): Promise<boolean> {
  if (opts.playSound) {
    playNotificationChime(opts.type);
  }

  if (!isNotificationApiSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const safeBody = opts.body.slice(0, 140);
  const safeUrl = opts.url.startsWith('/') ? opts.url : '/';

  // Prefer Service Worker showNotification (required on Android Chrome & installed PWAs)
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(opts.title, {
          body: safeBody,
          icon: '/sciverse-192x192.png?v=3',
          badge: '/sciverse-192x192.png?v=3',
          tag: opts.tag,
          data: { url: safeUrl },
          renotify: true,
        } as NotificationOptions);
        return true;
      }
    } catch {
      // fall through to window Notification API
    }
  }

  // Fallback for desktop browsers and dev preview host where SW is unregistered
  try {
    const n = new Notification(opts.title, {
      body: safeBody,
      icon: '/sciverse-192x192.png?v=3',
      tag: opts.tag,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      opts.onFallbackClick?.();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isBackgroundPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isDevPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h.includes('ais-dev') || h === 'localhost' || h === '127.0.0.1';
}

export async function getActivePushRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isBackgroundPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !reg.pushManager) return null;
    return reg;
  } catch {
    return null;
  }
}

export async function getExistingPushSubscription(): Promise<PushSubscription | null> {
  const reg = await getActivePushRegistration();
  if (!reg) return null;
  try {
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function fetchPushPublicKey(
  apiBaseUrl: string
): Promise<{ publicKey: string; persistentKeysConfigured: boolean } | null> {
  try {
    const resp = await fetch(`${apiBaseUrl}/api/push/public-key`);
    if (!resp.ok) return null;
    const data = await resp.json();
    if (typeof data?.publicKey !== 'string' || !data.publicKey) return null;
    return {
      publicKey: data.publicKey,
      persistentKeysConfigured: Boolean(data.persistentKeysConfigured),
    };
  } catch {
    return null;
  }
}

export async function enableBackgroundWebPush(
  apiBaseUrl: string,
  idToken: string,
  roomId: string | null
): Promise<{ ok: boolean; error?: string; persistentKeysConfigured?: boolean }> {
  if (!isBackgroundPushSupported()) {
    return { ok: false, error: 'This browser does not support background Web Push.' };
  }
  if (isDevPreviewHost()) {
    return {
      ok: false,
      error: 'Open the shared/published app link to turn on closed-app push notifications.',
    };
  }

  const perm = await requestBrowserNotificationPermission();
  if (perm !== 'granted') {
    return { ok: false, error: 'Notification permission was not granted.' };
  }

  const reg = await getActivePushRegistration();
  if (!reg) {
    return {
      ok: false,
      error: 'Service worker is still starting. Refresh once on the shared app link and try again.',
    };
  }

  const keyInfo = await fetchPushPublicKey(apiBaseUrl);
  if (!keyInfo) {
    return { ok: false, error: 'Could not reach the push server. Please try again.' };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    const expectedKey = urlBase64ToUint8Array(keyInfo.publicKey);
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKey as BufferSource,
      });
    }

    const resp = await fetch(`${apiBaseUrl}/api/push/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        roomId: roomId || '',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: data?.error || 'Could not save push subscription.' };
    }
    return { ok: true, persistentKeysConfigured: Boolean(data?.persistentKeysConfigured) };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Unable to subscribe this device for background push.',
    };
  }
}

export async function syncBackgroundPushRoom(
  apiBaseUrl: string,
  idToken: string,
  roomId: string
): Promise<boolean> {
  if (!roomId || isDevPreviewHost()) return false;
  const sub = await getExistingPushSubscription();
  if (!sub) return false;
  try {
    const resp = await fetch(`${apiBaseUrl}/api/push/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        roomId,
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function disableBackgroundWebPush(
  apiBaseUrl: string,
  idToken: string
): Promise<void> {
  const sub = await getExistingPushSubscription();
  const endpoint = sub?.endpoint || '';
  try {
    if (sub) {
      await sub.unsubscribe();
    }
  } catch {
    // ignore
  }
  try {
    await fetch(`${apiBaseUrl}/api/push/unsubscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ endpoint }),
    });
  } catch {
    // ignore
  }
}

export async function sendBackgroundPushTest(
  apiBaseUrl: string,
  idToken: string,
  roomId: string | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch(`${apiBaseUrl}/api/push/test`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        url: roomId ? `/?tab=study_rooms&roomId=${encodeURIComponent(roomId)}` : '/?tab=study_rooms',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Could not deliver test push.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error sending test push.' };
  }
}

export function dispatchRoomBackgroundPush(
  apiBaseUrl: string,
  getIdToken: () => Promise<string | null>,
  payload: {
    roomId: string;
    recipientUids?: string[];
    title: string;
    body: string;
    tag: string;
  }
): void {
  void getIdToken()
    .then((token) => {
      if (!token) return;
      return fetch(`${apiBaseUrl}/api/push/notify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          roomId: payload.roomId,
          recipientUids: payload.recipientUids,
          title: payload.title.slice(0, 80),
          body: payload.body.slice(0, 160),
          tag: payload.tag.slice(0, 64),
          url: `/?tab=study_rooms&roomId=${encodeURIComponent(payload.roomId)}`,
        }),
      });
    })
    .catch(() => {
      // non-blocking best-effort push delivery
    });
}

