# Panduan Database KuisPintar SD (Google Sheets) — v4.0.0

Database KuisPintar memakai Google Sheets milik sekolah sendiri. Setelah terpasang:

- **Progres siswa tidak hilang.** Poin, level, lencana, dan riwayat kuis tersimpan di spreadsheet Google Anda, walau browser dibersihkan atau siswa ganti HP.
- **Kode Siswa.** Setiap siswa otomatis mendapat kode (contoh `ABCD-2345`) untuk masuk lagi di HP lain.
- **Nilai kuis pasti terkirim.** Kalau sinyal putus, nilai disimpan dulu di HP lalu dikirim otomatis saat online.
- **Soal guru dibagikan.** Soal yang dibuat di Studio Guru otomatis muncul di HP semua siswa.
- **Peringkat sungguhan**, termasuk peringkat mingguan yang kembali ke nol setiap Senin.

Ada dua jalan:

- **Sudah memakai KuisPintar sebelumnya** (punya spreadsheet berisi sheet `Siswa`, `HasilKuis`, dll.) → ikuti **Bagian A**.
- **Baru pertama kali** → langsung ke **Bagian B**.

---

## Isi spreadsheet database v4

| Sheet | Isi |
| --- | --- |
| **Ringkasan** | Angka penting (jumlah siswa, kuis hari ini & minggu ini, rata-rata nilai), rekap per kelas & per mata pelajaran, 10 siswa teratas, 10 kuis terakhir. Semuanya rumus, selalu terbaru. |
| **Siswa** | 1 baris = 1 siswa: kode, nama, sekolah, kelas, level, total poin, poin minggu ini, jumlah kuis, rata-rata nilai, bintang, streak, terakhir aktif. |
| **Nilai** | 1 baris = 1 kuis yang dikerjakan: waktu, siswa, mapel, materi, jenis kuis, nilai, benar/salah, durasi, poin. Nilai < 60 berwarna merah muda, ≥ 80 hijau. |
| **Rekap Mapel** | 1 baris = 1 siswa × 1 mata pelajaran: jumlah kuis, rata-rata, nilai terbaik, poin. Dihitung otomatis, inilah dasar papan peringkat. |
| **Soal Guru** | Soal buatan guru. Boleh juga diketik langsung di sheet ini (ada pilihan dropdown). |
| `_Jawaban`, `_Profil`, `_Sistem` | Sheet teknis, **disembunyikan**. Dipakai aplikasi, jangan diubah. |

Yang berbeda dari versi lama:

- Tidak ada lagi kolom berisi tulisan JSON di sheet yang dibaca guru.
- Tanggal tersimpan sebagai **tanggal sungguhan**, jadi bisa diurutkan dan difilter.
- Kolom teknis (judul abu-abu) dipindah ke paling kanan.
- Siswa yang mendaftar ulang dari HP yang sama tidak lagi tercatat dua kali.
- Setiap malam (±02.00) server merapikan sendiri: menghitung ulang rekap dan membuang rincian jawaban lama.

---

## Bagian A — Sudah memakai versi lama: pindah ke database baru (±15 menit)

Cara kerjanya:

- Database baru dibuat di **spreadsheet baru**. **Spreadsheet lama tidak diubah sama sekali** (hanya dibaca), jadi tetap menjadi cadangan.
- Data lama dipindahkan dan dirapikan. Proses ini **aman diulang**: menjalankannya dua kali tidak membuat data ganda.
- **URL server dan Kunci Guru tetap sama**, jadi `config.js` dan HP siswa tidak perlu diatur ulang.

> Lakukan saat siswa tidak sedang bermain (misalnya sore atau malam). Selama data dipindahkan, nilai yang dikirim siswa akan menunggu sebentar di HP lalu terkirim otomatis.

### A1. Tempel kode baru

1. Buka proyek Apps Script yang **sudah Anda pakai** sekarang:
   buka spreadsheet lama → **Ekstensi → Apps Script** (atau cari proyeknya di [script.google.com](https://script.google.com)).
2. Buka file `Code.gs`, hapus semua isinya, lalu tempel **seluruh isi file `Code.gs`** yang baru.
3. Tambahkan file kedua: klik **＋** di samping tulisan *File* → **Skrip** → beri nama `Migrasi` → tempel **seluruh isi file `Migrasi.gs`**.
4. Klik 💾 **Simpan**.

Aplikasi siswa masih memakai versi lama sampai langkah A5, jadi langkah ini aman.

### A2. Siapkan database baru

1. Di bagian atas editor, pilih fungsi **`langkah1_SiapkanDatabase`** lalu klik **▶ Jalankan**.
2. Bila Google meminta izin baru: **Tinjau izin** → pilih akun Anda → **Lanjutan → Buka (tidak aman)** → **Izinkan**.
   (Peringatan ini normal untuk skrip buatan sendiri. Izin baru diperlukan karena skrip membuat spreadsheet dan jadwal perawatan malam.)
3. Buka **Log eksekusi**. Di sana ada link spreadsheet database baru dan **Kunci Guru** (sama dengan yang lama).

### A3. Pindai data lama (belum ada yang dipindahkan)

1. Pilih fungsi **`langkah2_PindaiDataLama`** → **▶ Jalankan**.
2. Buka spreadsheet database baru → sheet **Laporan Migrasi**. Isinya antara lain:
   jumlah siswa & nilai yang akan dipindahkan, siswa ganda yang akan dibuang, nilai lama tanpa kode yang berhasil dicocokkan, poin yang dipotong, dan sebagainya.
3. Bila muncul pesan **"Spreadsheet lama tidak ditemukan"**: buka file `Migrasi.gs`, tempel URL spreadsheet lama di baris
   `var SPREADSHEET_LAMA = '...';` (di antara tanda kutip), simpan, lalu jalankan lagi.

### A4. Pindahkan data

1. Pilih fungsi **`langkah3_PindahkanDataLama`** → **▶ Jalankan**.
2. Laporan menulis **✅ SELESAI**.
   Bila tertulis **⏳ BELUM SELESAI** (data sangat banyak, waktu 6 menit dari Google habis), jalankan `langkah3_PindahkanDataLama` sekali lagi. Ia melanjutkan bagian yang belum pindah.

### A5. Alihkan aplikasi ke database baru

**Terapkan → Kelola deployment → ✏️ Edit → Versi: Versi baru → Terapkan.**

Jangan membuat *Deployment baru*, supaya URL tidak berubah. Mulai saat ini semua HP siswa memakai database baru.

### A6. Pindahkan nilai susulan

Pilih fungsi **`langkah5_SinkronSusulan`** → **▶ Jalankan** (sekali saja).
Ini memindahkan nilai yang sempat masuk ke spreadsheet lama di antara langkah A4 dan A5. Laporan menulis *"Migrasi selesai"*.

### Selesai

- File `Migrasi.gs` boleh dihapus dari proyek (tidak wajib).
- Sheet **Laporan Migrasi** boleh dihapus.
- **Simpan spreadsheet lama** sebagai cadangan, setidaknya satu bulan. Rincian jawaban kuis yang lebih lama dari 10 kuis terakhir per siswa hanya ada di sana.
- Unggah juga file aplikasi terbaru ke Vercel (`index.html`, `game.js`, `sw.js`): hanya mengganti tulisan nama sheet di Studio Guru.

### Yang dirapikan saat pindah

| Masalah di data lama | Yang dilakukan |
| --- | --- |
| Siswa tercatat dua kali karena daftar ulang dari HP yang sama (kode cadangan tanpa nilai) | Dibuang |
| Dua baris dengan kode siswa yang sama | Digabung (yang terakhir aktif dipakai) |
| Nilai yang kodenya ada, tetapi baris siswanya terhapus | Baris siswa dibuat lagi dari data nilai |
| Nilai versi lama tanpa kode siswa | Dicocokkan lewat nama + sekolah bila hanya ada satu siswa yang cocok. Bila tidak, tetap tampil tanpa kode. |
| Nilai yang tersalin dua kali (ID sama) | Disimpan satu |
| Nilai tanpa ID | Diberi ID tetap (dari isinya), jadi aman dipindahkan ulang |
| Poin lebih dari 200 untuk satu kuis | Dipotong menjadi 200 (batas sejak v3.4) |
| Nama mapel berbeda-beda (`matematika`, `MATEMATIKA`) | Disamakan dengan nama baku di aplikasi |
| Kelas di luar 1–6, spasi ganda di nama | Diperbaiki |
| Pilihan jawaban seperti `1/2` yang berubah jadi tanggal di spreadsheet lama | Dikembalikan sebagai teks |
| Kunci jawaban huruf kecil, tingkat "sulit" | Menjadi huruf besar dan "tantangan" |
| Rincian jawaban semua kuis | Hanya 10 kuis terbaru per siswa yang dipindah (cukup untuk pembahasan saat pindah HP) |

Data yang **sudah ada** di database baru tidak pernah ditimpa oleh data lama.

---

## Bagian B — Pemasangan baru (±10 menit)

### B1. Buat proyek & tempel kode

1. Buka [script.google.com](https://script.google.com) → **Proyek baru**. Beri nama, misalnya *Server KuisPintar SD*.
2. Hapus isi `Code.gs`, lalu tempel **seluruh isi file `Code.gs`**. (`Migrasi.gs` tidak diperlukan.)
3. Klik 💾 **Simpan**.

### B2. Siapkan database

1. Pilih fungsi **`langkah1_SiapkanDatabase`** → **▶ Jalankan**.
2. Berikan izin: **Tinjau izin** → pilih akun → **Lanjutan → Buka (tidak aman)** → **Izinkan**.
3. Buka **Log eksekusi**. Catat baris:

   ```
   🔑 KUNCI GURU: GURU-XXXXXXXXXXXX
   ```

   **Simpan Kunci Guru ini baik-baik dan jangan dibagikan ke siswa.**
   Spreadsheet database baru bernama *KuisPintar SD — Database* ada di Google Drive Anda (link-nya juga ada di Log).

### B3. Terbitkan sebagai Aplikasi Web

1. Klik **Terapkan → Deployment baru**.
2. Klik ikon ⚙️ di samping "Pilih jenis", lalu pilih **Aplikasi web**.
3. Isi:
   - **Jalankan sebagai:** Saya
   - **Yang memiliki akses:** **Siapa saja** ← wajib, kalau tidak, HP siswa tidak bisa menyimpan data
4. Klik **Terapkan**, lalu salin **URL aplikasi web** (berakhiran `/exec`).

### B4. Sambungkan aplikasi

1. Buka file **`config.js`** di folder aplikasi, lalu isi URL tadi:

   ```js
   window.KUISPINTAR_CONFIG = {
     GAS_URL: 'https://script.google.com/macros/s/AKfycb.../exec'
   };
   ```

2. Deploy ulang aplikasi ke Vercel. Mulai saat itu **semua HP siswa otomatis tersambung**.
3. Di HP guru: buka **Mode Guru → Studio Guru → tab 🌐 Database Cloud**, isi **Kunci Guru**, lalu klik **Simpan & Tes Koneksi**.
   Kalau muncul "Server terhubung (versi 4.0.0) … Kunci Guru valid", semuanya beres.
4. Punya soal buatan sendiri sebelum database dipasang? Klik **📤 Kirim Semua Soal Saya**.

---

## Penggunaan sehari-hari

### Untuk siswa

- Isi nama di profil lalu main 1 kuis. **Kode Siswa** muncul di jendela profil (ketuk avatar di kanan atas).
- **Ganti HP?** Buka profil, ketik kode di kolom "Pindah HP? Masuk dengan kode siswamu", ketuk **Cari**, lalu **Ya, Masuk**.
- Profil "Teman Belajar" (tamu) tidak dikirim ke server. Siswa perlu mengisi namanya dulu.

### Untuk guru

- **Melihat ringkasan:** buka sheet **Ringkasan**.
- **Melihat nilai:** sheet **Nilai** (satu baris per kuis) atau **Rekap Mapel** (per siswa per mapel). Untuk memilih satu kelas: **Data → Buat filter**, lalu filter kolom `Kelas`.
- **Menghapus/mengubah baris nilai:** setelah mengedit sheet `Nilai`, jalankan **`alat_HitungUlang`** di editor Apps Script. (Bila tidak, angka di `Siswa` dan `Rekap Mapel` ikut menyesuaikan sendiri malam harinya.)
- **Membuat soal langsung di spreadsheet:** isi baris baru di sheet **Soal Guru**: `Kelas`, `Mata Pelajaran`, `Judul Materi`, `Pertanyaan`, `Pilihan A`, `Pilihan B` (C dan D boleh kosong untuk kelas 1–2), dan `Kunci` (A/B/C/D). Kolom lain terisi sendiri. Soal baru muncul di HP siswa dalam ±5 menit.
- **Menyembunyikan soal:** ubah kolom `Status` menjadi `nonaktif` (bisa diaktifkan lagi) atau `dihapus`. Jangan menghapus barisnya kalau soal itu sudah pernah tersebar ke HP siswa.
- **Lupa link database:** jalankan **`alat_LinkDatabase`**.
- **Lupa Kunci Guru:** jalankan **`alat_TampilkanKunciGuru`**.
- **Kunci Guru bocor:** jalankan **`alat_GantiKunciGuru`** (kunci lama langsung tidak berlaku), lalu isi kunci baru di Studio Guru.
- **Cek kesehatan server:** jalankan **`alat_CekServer`** (hanya membaca, tidak mengubah data).

Yang sebaiknya **tidak** diubah: judul kolom (baris 1), nama sheet, dan sheet yang diawali garis bawah (`_Jawaban`, `_Profil`, `_Sistem`). Menambah kolom catatan sendiri di sebelah kanan boleh.

---

## Bila memperbarui `Code.gs` di kemudian hari

1. Tempel isi `Code.gs` yang baru di editor Apps Script, lalu 💾 Simpan.
2. Jalankan **`langkah1_SiapkanDatabase`** sekali lagi. Aman: data dan Kunci Guru tidak berubah, hanya kolom/format baru yang ditambahkan.
3. **Terapkan → Kelola deployment → ✏️ Edit → Versi: Versi baru → Terapkan** (URL tetap sama).

### Riwayat versi server

- **v4.0.0** — database baru yang rapi (bagian di atas), pindah data dari versi lama, daftar ulang tidak lagi membuat siswa ganda, penulisan dikumpulkan sekali per permintaan, perawatan otomatis tiap malam.
- **v3.4.0** — poin dihitung ulang oleh server (maks. 10 per jawaban benar, 20 di Golden Challenge, 0 bila terlalu cepat), batas 30 hasil berpoin per jam, peringkat mingguan, Rekap Siswa di Studio Guru.
- **v3.1.0** — 1 permintaan saat aplikasi dibuka, peringkat dari rekap (tidak menjumlah ulang semua nilai), rincian jawaban dipisah.

Aplikasi di HP tidak perlu diubah saat server diperbarui: cara bicara aplikasi dengan server (API) sama sejak v3.

---

## Mengatasi masalah

| Gejala | Penyebab & solusi |
| --- | --- |
| "Database belum disiapkan…" | Jalankan `langkah1_SiapkanDatabase`, lalu Kelola deployment → Edit → Versi baru. |
| "Spreadsheet lama tidak ditemukan" saat pindah data | Tempel URL spreadsheet lama di `var SPREADSHEET_LAMA = '...'` pada `Migrasi.gs`, simpan, jalankan lagi. |
| Laporan migrasi "BELUM SELESAI" | Jalankan langkah yang sama sekali lagi. Data yang sudah pindah dilewati. |
| "Server tidak mengembalikan JSON" | Akses deployment belum **Siapa saja**. Edit deployment lalu ubah aksesnya. |
| "Kunci Guru salah" | Salin ulang dari Log (`alat_TampilkanKunciGuru`), tanpa spasi. |
| Status "📦 N data menunggu dikirim" | HP sedang offline atau server sibuk. Data aman dan akan terkirim otomatis. Bisa juga klik **Sinkron Sekarang**. |
| Siswa tidak melihat soal guru | Pastikan `GAS_URL` sudah diisi di `config.js` dan aplikasi sudah di-deploy ulang. Soal yang diketik langsung di spreadsheet muncul dalam ±5 menit. |
| Angka di Siswa/Rekap tidak sesuai setelah baris nilai dihapus | Jalankan `alat_HitungUlang`. |
| Sheet terhapus tidak sengaja | Jalankan `langkah1_SiapkanDatabase`: sheet dibuat lagi (isinya tidak kembali; ambil dari cadangan *File → Histori versi*). |
| Pembahasan kuis lama kosong setelah pindah HP | Normal: pembahasan lengkap tersimpan untuk 10 kuis terakhir. Nilainya tetap tersimpan. |

## Batasan yang perlu diketahui

- Google Sheets cocok untuk **satu sekolah** (ratusan siswa). Sampai 500 siswa, seluruh peringkat dikirim lengkap. Di atas itu, yang dikirim adalah 40 terbaik tiap kelas dan 15 terbaik tiap kelas + mapel. Untuk banyak sekolah sekaligus, pertimbangkan database khusus seperti Supabase.
- Kode siswa berfungsi seperti kartu pelajar: siapa pun yang tahu kodenya bisa memakai progres itu. Minta siswa menyimpannya baik-baik.
- Setiap simpan butuh beberapa detik di server Google. Karena dikirim di latar belakang, anak tidak perlu menunggu.
- Masuk dengan kode di HP lain butuh 2–4 detik untuk sekolah besar (riwayat dicari langsung di sheet `Nilai`).
