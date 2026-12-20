# KuisPintar SD

Game kuis edukasi untuk siswa SD Kelas 1–6 berbasis **Kurikulum Merdeka** (Fase A–C).
Berjalan di browser HP maupun laptop, bisa dipasang sebagai aplikasi (PWA), dan tetap jalan tanpa internet.

Situs: https://kuispintar-sd.vercel.app

## Fitur utama

- 2.220 soal (111 paket) untuk 6 kelas dan semua mata pelajaran, 10 soal acak tiap main
- Soal dibacakan otomatis untuk Kelas 1–2, maskot penyemangat, bintang, combo, dan lencana
- Peringkat siswa, statistik belajar, dan laporan untuk Ayah/Bunda
- Mode Guru (ber-PIN): lihat soal & kunci, tambah soal, impor Word/PDF/Excel, unduh lembar kerja PDF
- Database Google Sheets lewat Google Apps Script (opsional), lihat `PANDUAN-DATABASE.md`

## Struktur berkas

| Berkas | Isi |
|---|---|
| `index.html` | Semua halaman dan jendela (modal) aplikasi |
| `style.css` | Tampilan. Bagian paling bawah (**v3.3.0 — UX REFRESH**) menimpa aturan lama |
| `app.js` | Logika aplikasi: beranda, kuis, hasil, peringkat, statistik, Mode Guru |
| `game.js` | Sistem game: bintang, poin adil, streak, misi harian, Latihan Ulang, jenis soal baru, tugas & tantangan lewat link, Mode Layar Kelas |
| `tools/audit-soal.js` | Pemeriksa bank soal (`node tools/audit-soal.js --detail`) |
| `tools/push-github.bat` | Kirim perubahan ke GitHub dari Windows (klik dua kali); Vercel lalu men-deploy otomatis |
| `cloud.js` | Sinkronisasi ke database Google Sheets |
| `pwa.js`, `sw.js`, `manifest.webmanifest` | Pemasangan aplikasi & mode offline |
| `config.js` | Alamat Web App Google Apps Script (`GAS_URL`) |
| `data-soal.js`, `bank-soal/kelas-*.js` | Kurikulum, lencana, dan bank soal |
| `Code.gs` | Server & database Google Apps Script v4 (dipasang di script.google.com) |
| `Migrasi.gs` | Pemindah data dari database versi lama (dipakai sekali saat pindah ke v4) |
| `prd.md`, `revisi.md`, `PANDUAN-DATABASE.md` | Dokumen perencanaan & panduan |
| `.vercelignore` | Daftar berkas yang tidak ikut tampil di situs |

## Menjalankan di komputer

```bash
python -m http.server 5510
```

Lalu buka `http://localhost:5510`.

## Deploy

Push ke cabang `main` di GitHub, Vercel akan men-deploy otomatis.
Di Windows cukup klik dua kali `tools\push-github.bat`.
Setiap kali mengubah berkas aplikasi, naikkan juga `CACHE_NAME` di `sw.js`
agar HP siswa langsung mendapat versi terbaru.

## Aturan main (v3.4.0)

| Hal | Aturan |
|---|---|
| Poin | 10 per jawaban benar; 5 bila memakai Bantuan 50:50 atau benar di percobaan kedua; 0 bila dijawab < 0,9 detik |
| Main ulang | Poin penuh hanya bila nilai terbaik naik; kalau tidak, 30% (poin latihan) |
| Bintang | Nilai 40 = ⭐, 70 = ⭐⭐, 90 = ⭐⭐⭐ (disimpan per materi) |
| Naik kelas | Kumpulkan 60% bintang di kelasmu, lalu lulus Ujian Naik Kelas (nilai ≥ 80, 1 kali sehari) |
| Streak | Bertambah hanya bila menyelesaikan minimal 1 kuis hari itu |
| Peringkat | "Minggu Ini" (direset tiap Senin) dan "Sepanjang Masa"; bonus misi/lencana tidak dihitung |
| Kelas 1–2 | 5 soal per kuis, soal & pilihan dibacakan, kesempatan kedua, 2x Bantuan 50:50 |
| Kelas 3–6 | 10 soal per kuis, 1x Bantuan 50:50 |

## Riwayat perubahan

### v4.0.0 — Database baru

- Database dibuat ulang di **spreadsheet baru** yang rapi: `Ringkasan` (rumus), `Siswa`, `Nilai`, `Rekap Mapel`, `Soal Guru`; data teknis di sheet tersembunyi `_Jawaban`, `_Profil`, `_Sistem`
- Tidak ada lagi kolom JSON di sheet guru; tanggal tersimpan sebagai tanggal; kolom teknis di kanan dengan judul abu-abu; dropdown di `Soal Guru`
- `Migrasi.gs`: pindai dulu, lalu pindahkan data lama (spreadsheet lama hanya dibaca, aman diulang, sinkron susulan setelah deployment baru); merapikan siswa ganda, nilai ganda/tanpa ID/tanpa kode, nama mapel, kelas, poin berlebih, dan pilihan seperti `1/2` yang berubah jadi tanggal
- Daftar ulang dari HP yang sama mengembalikan kode lama (tidak ada siswa ganda baru)
- Penulisan dikumpulkan dan ditulis sekaligus di akhir permintaan; simpan banyak soal tanpa pencarian satu per satu
- Perawatan otomatis tiap malam: hitung ulang rekap dari sheet `Nilai` dan simpan rincian jawaban 10 kuis terbaru per siswa
- Fungsi editor diberi nama berurutan (`langkah1_…`, `alat_…`); fungsi bagian dalam disembunyikan
- API tidak berubah: aplikasi di HP tidak perlu diubah, URL & Kunci Guru tetap
- Diuji dengan tiruan Google Sheets memakai data yang dibuat `Code.gs` v3.4 asli (89 pemeriksaan, termasuk 800 siswa / 24.000 nilai)

### v3.4.0 — Sistem game

**Ekonomi poin & kemajuan**
- Poin hanya untuk jawaban yang dipikirkan (menebak asal secara cepat tidak dapat poin); main ulang tanpa kemajuan hanya memberi poin latihan
- Bintang 0–3 per materi, tampil di kartu mapel, daftar materi, dan hero
- Ujian Naik Kelas kini butuh 60% bintang di kelasnya, nilai lulus 80, dan hanya 1 kali sehari (dulu: Level 5 permanen + bisa diulang tanpa batas, sehingga Kelas 1 bisa sampai Kelas 6 dalam satu sore)
- Streak hanya bertambah saat kuis selesai (dulu cukup membuka aplikasi)
- Peringkat mingguan yang direset setiap Senin, plus "Sepanjang Masa"
- Server (`Code.gs` v3.4.0) menghitung ulang poin, membatasi kiriman per jam, dan menolak poin kuis yang dikerjakan terlalu cepat

**Cara main**
- Jenis soal baru dari bank soal yang ada: **ketik angka** (Matematika, dengan tombol angka besar) dan **benar/salah**
- **Ronde perbaikan**: soal yang salah dicoba lagi di akhir kuis
- **Latihan Ulang**: soal yang pernah salah muncul lagi setelah 1, 3, 7, dan 14 hari sampai dikuasai
- Pemilihan soal menyesuaikan kemampuan (sudah 2–3 bintang → lebih banyak soal sedang/tantangan)
- **Bantuan 50:50** dan **kesempatan kedua** untuk Kelas 1–2

**Hadiah & alasan untuk kembali**
- **Misi harian** (3 misi + peti hadiah)
- Hadiah level kini nyata: bingkai avatar perunggu/perak/emas/galaksi dan mahkota 👑
- Lencana memberi bonus poin dan membuka avatar baru (🦄 5 lencana, 🐙 10, 🦖 15)
- **Tantang Teman**: bagikan link berisi nilaimu; temanmu melihat hasil menang/kalah

**Kelas 1–2**
- Sesi 5 soal, soal **dan pilihan jawaban** dibacakan, pujian bersuara
- Perkenalan pertama: anak diminta menulis nama sebelum bermain

**Untuk guru**
- **Link Tugas** dengan batas waktu (dibagikan lewat WhatsApp); tugas muncul di Beranda siswa
- **Mode Layar Kelas**: kuis tim di proyektor/TV dengan timer, tampilkan jawaban, dan papan skor 2–4 tim
- **Rekap Siswa** di Studio Guru (butuh `Code.gs` v3.4.0)

**Teknis**
- Library PDF/Word/Excel (±2 MB) tidak lagi diunduh semua siswa; dimuat saat fiturnya dipakai
- Musik latar lembut (pilihan di Pengaturan, bawaan mati)
- `tools/audit-soal.js` untuk memeriksa bank soal (saat ini 28% soal jawabannya paling panjang)


### v3.3.0 — Perbaikan UI/UX

**Bug tampilan**
- Header tidak lagi meluber: tombol profil yang dulu terpotong kini selalu terlihat (diuji di lebar 320–1920 px)
- Halaman Statistik di HP: kartu "Mapel Terfavorit" dan "Perlu Latihan" yang dulu keluar layar kini tampil 1 kolom
- Tombol di jendela "Kelas terkunci" yang dulu tanpa gaya (tinggi 21 px) kini tombol normal
- Zoom (cubit untuk memperbesar) tidak lagi diblokir
- Ikon bendera 🇮🇩 yang tampil sebagai huruf "ID" di Windows diganti Garuda 🦅
- Tombol jawaban kini memakai font aplikasi (dulu Arial)
- Notifikasi panjang tidak lagi terpotong di HP
- Pemberitahuan "Versi baru sudah siap" tidak lagi muncul di kunjungan pertama

**Beranda**
- Hero ringkas dengan satu tombol **▶ Main Sekarang** yang langsung memainkan kuis pilihan (materi yang belum dimainkan atau nilainya paling rendah)
- Mata pelajaran tampil tepat di bawah hero (di HP mulai di ±565 px, dulu ±1.890 px); panjang halaman kira-kira setengahnya
- Dua pemilih kelas digabung menjadi satu **Peta Petualangan** dengan penanda "Kamu di sini"
- Label "Kelas 1 (Terkunci)" diganti "Kelasku: Kelas 1"
- Lencana tampil sebagai cuplikan + tombol "Lihat semua"; lencana yang sudah didapat di depan
- Kartu mapel menampilkan kemajuan, misal "1/2 selesai ✓"

**Kuis & hasil**
- Tanda ✓ / ✗ pada jawaban (tidak hanya warna), jejak soal salah memakai ✗ (bukan awan)
- Pilihan yang dipilih dan jawaban benar selalu terlihat di atas lembar pembahasan
- Jam berhenti saat pembahasan tampil; jam disembunyikan untuk Kelas 1–2 di mode Santai
- Halaman hasil: satu tombol utama sesuai skor, PDF dan Peringkat menjadi tautan kecil

**Peringkat, statistik, Orang Tua**
- Kartu **Posisimu** di papan peringkat dan baris milikmu disorot
- Nama di peringkat diringkas ("Budi Santoso" → "Budi S.") demi privasi anak
- Statistik memberi penjelasan bila data belum cukup; materi yang sama tidak lagi muncul sebagai "tertinggi" sekaligus "perlu latihan"; grafik tajam di HP
- Gerbang Orang Tua memakai hitungan 2 digit (misal 23 × 7)

**Logika**
- Pemain baru tidak lagi otomatis punya lencana "Quiz Pertama"
- Streak kembali ke 1 bila ada hari terlewat (lencana "berturut-turut" jadi jujur)
- Mode Guru kini bisa melihat soal semua kelas (dulu ikut terkunci di kelas siswa)
- Simulasi "Masuk dengan Google" dihapus; simpan progres lintas HP memakai **Kode Siswa** di menu Profil

**Lainnya**
- Header cukup berisi Suara, Pengaturan, dan Profil; narator, tema, dan ganti pengguna pindah ke Pengaturan
- Semua tombol utama minimal 44 × 44 px, fokus keyboard terlihat, tombol Esc menutup jendela
- Teks lencana terkunci lebih mudah dibaca
- Bahasa lebih ramah anak ("kamu", "Peringkat", "10 soal • beda tiap main")
- `manifest.json` (duplikat `manifest.webmanifest`) dihapus; ditambah `.vercelignore`
