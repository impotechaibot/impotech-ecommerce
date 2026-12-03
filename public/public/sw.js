/* ==========================================================
   sw.js — ইম্পোটেক অ্যাডমিন সার্ভিস ওয়ার্কার
   ----------------------------------------------------------
   কাজ:
     ১. ইনস্টল করা অ্যাপ (PWA) থেকে নোটিফিকেশন দেখানো
     ২. নোটিফিকেশনে ট্যাপ করলে /admin খোলা বা ফোকাস করা
     ৩. অ্যাপ শেল ক্যাশ করা যাতে ইনস্টল করা অ্যাপ দ্রুত খোলে

   ⚠️ এখানে কোনো push সার্ভার নেই — নোটিফিকেশন পেজ/অ্যাপ থেকে
   registration.showNotification() দিয়ে আসে। অ্যাপ পুরো বন্ধ থাকলে
   নোটিফিকেশন আসবে না (web-push + VAPID লাগবে)।
   ========================================================== */

const CACHE = 'impotech-admin-v1';
const SHELL = ['/', '/index.html', '/favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

/* নেটওয়ার্ক আগে, ব্যর্থ হলে ক্যাশ — যাতে অ্যাডমিন সবসময় তাজা ডেটা পায় */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Supabase / API কলে হস্তক্ষেপ করি না
  if (url.pathname.startsWith('/api')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('/index.html')))
  );
});

/* নোটিফিকেশনে ক্লিক → অ্যাডমিন খুলুন বা ফোকাস করুন */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification?.data?.url || '/admin';

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of all) {
        if (client.url.includes(self.location.origin)) {
          await client.focus();
          if ('navigate' in client) {
            try {
              await client.navigate(target);
            } catch {
              /* ignore */
            }
          }
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(target);
    })()
  );
});

/* push সার্ভার যোগ করলে এখানে হ্যান্ডলার বসবে (এখন নিষ্ক্রিয়) */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'ইম্পোটেক', body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'ইম্পোটেক', {
      body: payload.body || '',
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      data: { url: payload.url || '/admin' },
    })
  );
});
