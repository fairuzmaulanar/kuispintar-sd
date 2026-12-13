/**
 * KuisPintar SD — Konfigurasi Server Database
 *
 * Isi GAS_URL dengan URL Web App Google Apps Script (berakhiran /exec)
 * lalu deploy ulang ke Vercel. Setelah itu SEMUA HP siswa otomatis
 * tersambung ke database tanpa perlu diatur satu per satu.
 *
 * Contoh:
 *   GAS_URL: 'https://script.google.com/macros/s/AKfycb.../exec'
 *
 * Biarkan kosong ('') bila belum memakai database: aplikasi tetap
 * berjalan dan menyimpan data di perangkat saja.
 */
window.KUISPINTAR_CONFIG = {
  GAS_URL: 'https://script.google.com/macros/s/AKfycbyDdFfNqFR9cjJBOgkRuw1o3MwxVTcKxuh64cShLhhRZXBSyANmWpBw3RiQKLS046lx/exec'
};
