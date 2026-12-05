/* Service worker RAM Rotary.
   - Halaman (HTML): ambil dari jaringan dulu, pakai salinan tersimpan kalau offline.
   - File statis (logo, ikon, lib, font, supabase-js): pakai salinan tersimpan lalu perbarui di belakang.
   - Data Supabase TIDAK disimpan di cache ini: salinan offline disimpan halaman di IndexedDB 'ram-off'.
   - Background Sync 'ram-sync': perubahan yang dibuat saat offline diunggah begitu HP online,
     walau aplikasi tertutup (Android/Chrome). Di iPhone diunggah saat aplikasi dibuka lagi.
   Naikkan VERSI kalau ingin memaksa semua HP membuang cache lama. */
const VERSI = 'ram-rotary-v4';
const INTI = [
  './',
  'config.js',
  'manifest.webmanifest',
  'logo.png',
  'favicon.png',
  'icon-192.png',
  'apple-touch-icon.png',
  'phr-logo.png',
  'phr-logo-t.png',
  'fonts/pjs-400.woff2',
  'fonts/pjs-500.woff2',
  'fonts/pjs-600.woff2',
  'fonts/pjs-700.woff2',
  'fonts/pjs-800.woff2'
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

/* Unggah antrean offline (IndexedDB 'ram-off' / 'outbox') saat HP kembali online. */
function idb() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('ram-off', 1);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
function req(store, mode, fn) {
  return idb().then(d => new Promise((ok, no) => {
    const t = d.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error);
  }));
}
async function unggah() {
  const auth = await req('kv', 'readonly', o => o.get('auth'));
  const items = await req('outbox', 'readonly', o => o.getAll());
  if (!items || !items.length) return;
  // Token login hanya dipakai selama masih berlaku; kalau sudah kedaluwarsa, unggah saat aplikasi dibuka.
  if (!auth || !auth.at || (auth.exp || 0) * 1000 < Date.now() + 60000) return;
  const h = { apikey: auth.key, Authorization: 'Bearer ' + auth.at, 'Content-Type': 'application/json' };
  let n = 0;
  for (const it of items) {
    const empty = !it.d || !Object.keys(it.d).length;
    const url = auth.url + '/rest/v1/edits' + (empty ? '?key=eq.' + encodeURIComponent(it.k) : '?on_conflict=key');
    const res = empty
      ? await fetch(url, { method: 'DELETE', headers: h })
      : await fetch(url, { method: 'POST', headers: { ...h, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: it.k, data: it.d, updated_at: new Date(it.t).toISOString() }) });
    if (!res.ok) { if (res.status >= 500) throw new Error('server ' + res.status); continue; }
    await req('outbox', 'readwrite', o => o.delete(it.k)); n++;
  }
  if (n) (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach(c => c.postMessage({ type: 'ram-synced', n }));
}
self.addEventListener('sync', e => { if (e.tag === 'ram-sync') e.waitUntil(unggah()); });
