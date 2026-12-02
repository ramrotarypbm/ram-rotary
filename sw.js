/* Service worker RAM Rotary.
   - Halaman (HTML): ambil dari jaringan dulu, pakai salinan tersimpan kalau offline.
   - File statis (logo, ikon, lib, font, supabase-js): pakai salinan tersimpan lalu perbarui di belakang.
   - Data Supabase TIDAK pernah disimpan di sini: selalu langsung ke server (login + RLS tetap berlaku).
   Naikkan VERSI kalau ingin memaksa semua HP membuang cache lama. */
const VERSI = 'ram-rotary-v1';
const INTI = [
  './',
  'config.js',
  'manifest.webmanifest',
  'logo.png',
  'favicon.png',
  'phr-logo.png',
  'phr-logo-t.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => c.addAll(INTI)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSI).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !CDN.includes(url.hostname)) return; // Supabase dan lainnya: langsung ke jaringan

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok && !res.redirected) caches.open(VERSI).then(c => c.put('./', res.clone()));
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true }))
    );
    return;
  }

  e.respondWith(
    caches.open(VERSI).then(c =>
      c.match(req).then(hit => {
        const net = fetch(req)
          .then(res => {
            if (res.ok || res.type === 'opaque') c.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || net;
      })
    )
  );
});

/* Klik notifikasi pengingat: buka aplikasi lalu tampilkan daftar notifikasi. */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const w of list) {
        if ('focus' in w) { w.postMessage({ type: 'buka-notif' }); return w.focus(); }
      }
      return self.clients.openWindow('./#dasbor');
    })
  );
});
