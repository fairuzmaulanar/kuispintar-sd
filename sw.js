/**
 * KuisPintar SD — Service Worker Engine
 * Versi: v2.7.0
 * Strategi Caching: Stale-While-Revalidate untuk aset lokal, Network-Only untuk Cloud API
 */

const CACHE_NAME = 'kuispintar-v3.2.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './pwa.js',
  './config.js',
  './cloud.js',
  './data-soal.js',
  './bank-soal/kelas-1.js',
  './bank-soal/kelas-2.js',
  './bank-soal/kelas-3.js',
  './bank-soal/kelas-4.js',
  './bank-soal/kelas-5.js',
  './bank-soal/kelas-6.js',
  './manifest.webmanifest',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon.svg'
];

// 1. Install Event: Cache seluruh berkas inti aplikasi
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[ServiceWorker] Pre-caching aset aplikasi inti...');
      return cache.addAll(CORE_ASSETS);
    }).then(() => {
      return self.skipWaiting();
    }).catch((err) => {
      console.warn('[ServiceWorker] Gagal pre-cache beberapa aset:', err);
    })
  );
});

// 2. Activate Event: Bersihkan cache versi lama
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keyList) => {
      return Promise.all(
        keyList.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[ServiceWorker] Menghapus cache usang:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// 3. Fetch Event: Stale-While-Revalidate
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Jangan sentuh request non-GET (seperti POST Google Apps Script)
  if (req.method !== 'GET') {
    return;
  }

  // Hanya tangani berkas aplikasi sendiri. Permintaan lintas domain (server database
  // Apps Script & pengalihannya, CDN, font) langsung ke jaringan tanpa dicegat.
  if (url.origin !== self.location.origin) {
    return;
  }

  // config.js (URL server database): coba jaringan dulu agar perubahan URL cepat berlaku,
  // tetapi paling lama 2,5 detik. Sinyal lemah tidak boleh menahan aplikasi terbuka.
  if (url.pathname.endsWith('/config.js')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const network = fetch(req).then((res) => {
        if (res && res.status === 200) cache.put(req, res.clone());
        return res;
      });
      const cached = await cache.match(req);
      if (!cached) return network;
      const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), 2500));
      return Promise.race([network.catch(() => cached), timeout]);
    })());
    return;
  }

  event.respondWith(
    caches.match(req).then((cachedResponse) => {
      // Background fetch untuk memperbarui cache (Stale-While-Revalidate)
      const fetchPromise = fetch(req).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, responseToCache);
          });
        }
        return networkResponse;
      }).catch((err) => {
        // Mode offline tanpa jaringan
        console.log('[ServiceWorker] Offline - Menyajikan dari cache:', req.url);
      });

      // Kembalikan versi cache jika ada, atau tunggu hasil network
      return cachedResponse || fetchPromise || caches.match('./index.html');
    })
  );
});

