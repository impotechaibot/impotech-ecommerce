/**
 * notify.js — অ্যাডমিন পুশ নোটিফিকেশন
 * ------------------------------------------------------------
 * কী কাজ করে:
 *   ১. ব্রাউজার পারমিশন চাওয়া (Notification.requestPermission)
 *   ২. সার্ভিস ওয়ার্কার রেজিস্টার করা — ইনস্টল করা PWA-তেও নোটিফিকেশন
 *      দেখানোর জন্য এটাই দরকার (Android Chrome-এ পেজ থেকে new Notification()
 *      কাজ করে না, registration.showNotification() লাগে)
 *   ৩. নতুন অর্ডার পোল করে খুঁজে বের করা এবং নোটিফিকেশন দেখানো
 *   ৪. টেস্ট নোটিফিকেশন
 *
 * ⚠️ সীমা (সৎভাবে):
 *   এটা লোকাল নোটিফিকেশন — অ্যাডমিন অ্যাপ/ট্যাব খোলা বা ব্যাকগ্রাউন্ডে থাকলে
 *   কাজ করে। অ্যাপ পুরো বন্ধ থাকলে নোটিফিকেশন আসবে না, কারণ তখন পোলিং চলছে না।
 *   অ্যাপ বন্ধ থাকলেও নোটিফিকেশন চাইলে একটা push সার্ভার (web-push + VAPID)
 *   লাগবে — README-তে পথটা লেখা আছে।
 */

import { fetchOrders } from './db.js';

export const NOTIFY_KEY = 'impotech_notify';
export const NOTIFY_EVENT = 'impotech-notify-change';
export const SW_PATH = '/sw.js';

export const DEFAULT_NOTIFY = {
  enabled: false,
  sound: true,
  pollSeconds: 20,
  lastSeen: [],
  lastCheck: 0,
};

/* ---------------- config ---------------- */

export const readNotifyConfig = () => {
  try {
    const raw = localStorage.getItem(NOTIFY_KEY);
    if (!raw) return { ...DEFAULT_NOTIFY };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_NOTIFY };
    return { ...DEFAULT_NOTIFY, ...parsed };
  } catch {
    return { ...DEFAULT_NOTIFY };
  }
};

export const writeNotifyConfig = (patch) => {
  try {
    const next = { ...readNotifyConfig(), ...patch };
    localStorage.setItem(NOTIFY_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(NOTIFY_EVENT, { detail: next }));
    return next;
  } catch (err) {
    console.warn('[notify] সেভ করা যায়নি', err);
    return readNotifyConfig();
  }
};

/* ---------------- capability ---------------- */

export const isNotificationSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window;

export const isServiceWorkerSupported = () =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

export const permissionState = () => {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
};

export const isStandalone = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true
  );
};

/* ---------------- service worker ---------------- */

let swRegistration = null;
let swPromise = null;

export const registerServiceWorker = async () => {
  if (!isServiceWorkerSupported()) return null;
  if (swRegistration) return swRegistration;
  if (swPromise) return swPromise;

  swPromise = (async () => {
    try {
      const reg = await navigator.serviceWorker.register(SW_PATH, { scope: '/' });
      swRegistration = reg;
      return reg;
    } catch (err) {
      console.warn('[notify] সার্ভিস ওয়ার্কার রেজিস্টার ব্যর্থ', err);
      return null;
    } finally {
      swPromise = null;
    }
  })();

  return swPromise;
};

/* ---------------- permission ---------------- */

export const requestPermission = async () => {
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') {
    await registerServiceWorker();
    return 'granted';
  }
  if (Notification.permission === 'denied') return 'denied';
  try {
    const res = await Notification.requestPermission();
    if (res === 'granted') await registerServiceWorker();
    return res;
  } catch (err) {
    console.warn('[notify] পারমিশন চাওয়া যায়নি', err);
    return 'default';
  }
};

/* ---------------- show ---------------- */

/**
 * নোটিফিকেশন দেখায়। সার্ভিস ওয়ার্কার থাকলে সেটার মাধ্যমে (ইনস্টল করা
 * অ্যাপেও কাজ করে), না থাকলে পেজের Notification API দিয়ে।
 */
export const showNotification = async (title, body, opts = {}) => {
  if (!isNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;

  const cfg = readNotifyConfig();
  const payload = {
    body,
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: opts.tag || 'impotech-admin',
    renotify: true,
    requireInteraction: false,
    silent: opts.silent === true || cfg.sound === false,
    data: { url: opts.url || '/admin', ...(opts.data || {}) },
  };

  try {
    const reg = await registerServiceWorker();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, payload);
      return true;
    }
    // eslint-disable-next-line no-new
    new Notification(title, payload);
    return true;
  } catch (err) {
    console.warn('[notify] নোটিফিকেশন দেখানো যায়নি', err);
    return false;
  }
};

/* ---------------- content ---------------- */

const money = (n) => '৳' + Number(n || 0).toLocaleString('en-US');

/** নতুন অর্ডারের নোটিফিকেশনে ঠিক কী দেখাবে। */
export const orderNotification = (order) => {
  const code = order?.order_code || order?.id || '—';
  const name = order?.customer_name || 'কাস্টমার';
  const total = money(order?.total);
  const count = Array.isArray(order?.items) ? order.items.length : 0;
  return {
    title: `🛒 নতুন অর্ডার — ${code}`,
    body: `${name} · ${total} · ${count}টি পণ্য`,
    tag: `impotech-order-${code}`,
    url: '/admin',
  };
};

export const testNotification = async () => {
  const perm = await requestPermission();
  if (perm !== 'granted') return { ok: false, reason: perm };
  const ok = await showNotification(
    '🔔 ইম্পোটেক অ্যাডমিন',
    'টেস্ট নোটিফিকেশন ঠিকঠাক কাজ করছে। নতুন অর্ডার এলে এভাবেই দেখাবে।',
    { tag: 'impotech-test', url: '/admin' }
  );
  return { ok, reason: ok ? 'ok' : 'failed' };
};

/* ---------------- order watcher ---------------- */

const MAX_SEEN = 300;

const orderKey = (o) => String(o?.id || o?.order_code || '');

/**
 * নতুন অর্ডারের জন্য পোল করে। নতুন কিছু পেলে নোটিফিকেশন দেখায় এবং
 * onNew(freshOrders) কল করে।
 *
 * @returns {() => void} বন্ধ করার ফাংশন
 */
export const startOrderWatch = (handlers = {}) => {
  let stopped = false;
  let timer = null;
  let known = null; // Set of order keys
  let busy = false;

  const seed = () => {
    const cfg = readNotifyConfig();
    known = new Set(Array.isArray(cfg.lastSeen) ? cfg.lastSeen : []);
  };

  const remember = (keys) => {
    const cfg = readNotifyConfig();
    const merged = [...new Set([...(cfg.lastSeen || []), ...keys])].slice(-MAX_SEEN);
    writeNotifyConfig({ lastSeen: merged, lastCheck: Date.now() });
  };

  const tick = async () => {
    if (stopped || busy) return;
    const cfg = readNotifyConfig();
    if (!cfg.enabled) return;
    if (permissionState() !== 'granted') return;

    busy = true;
    try {
      const res = await fetchOrders();
      const list = Array.isArray(res?.data) ? res.data : [];
      const keys = list.map(orderKey).filter(Boolean);

      if (known === null) seed();

      // প্রথম রানে কিছুই নোটিফাই করি না — শুধু বর্তমান তালিকা মনে রাখি,
      // নাহলে প্যানেল খোলার সাথে সাথে পুরনো সব অর্ডারের নোটিফিকেশন আসবে।
      if (known.size === 0 && keys.length > 0) {
        known = new Set(keys);
        remember(keys);
        handlers.onReady?.(list);
        return;
      }

      const fresh = list.filter((o) => {
        const k = orderKey(o);
        return k && !known.has(k);
      });

      if (fresh.length > 0) {
        fresh.forEach((o) => {
          const k = orderKey(o);
          if (k) known.add(k);
        });
        remember(fresh.map(orderKey).filter(Boolean));

        // একসাথে অনেক অর্ডার এলে আলাদা আলাদা নোটিফিকেশন
        for (const o of fresh.slice(0, 5)) {
          const n = orderNotification(o);
          // eslint-disable-next-line no-await-in-loop
          await showNotification(n.title, n.body, { tag: n.tag, url: n.url });
        }
        if (fresh.length > 5) {
          await showNotification(
            `🛒 আরও ${fresh.length - 5}টি নতুন অর্ডার`,
            'অ্যাডমিন প্যানেলের অর্ডার তালিকা দেখুন।',
            { tag: 'impotech-order-more', url: '/admin' }
          );
        }

        handlers.onNew?.(fresh);
      } else {
        writeNotifyConfig({ lastCheck: Date.now() });
      }
    } catch (err) {
      console.warn('[notify] অর্ডার চেক ব্যর্থ', err);
      handlers.onError?.(err);
    } finally {
      busy = false;
    }
  };

  const loop = () => {
    if (stopped) return;
    const cfg = readNotifyConfig();
    const secs = Math.max(10, Number(cfg.pollSeconds) || 20);
    timer = setTimeout(async () => {
      await tick();
      loop();
    }, secs * 1000);
  };

  // শুরুতে একবার চেক, তারপর লুপ
  (async () => {
    await tick();
    loop();
  })();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
};

/** "সব অর্ডার দেখা হয়েছে" — বর্তমান তালিকা lastSeen-এ ঢুকিয়ে দেয়। */
export const markAllSeen = async () => {
  try {
    const res = await fetchOrders();
    const keys = (res?.data || []).map(orderKey).filter(Boolean);
    writeNotifyConfig({ lastSeen: keys.slice(-MAX_SEEN), lastCheck: Date.now() });
    return keys.length;
  } catch {
    return 0;
  }
};
