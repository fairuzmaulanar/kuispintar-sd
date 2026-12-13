# Panduan Memasang Database KuisPintar SD (Google Sheets)

Waktu pemasangan: ±10 menit. Cukup dilakukan **satu kali** oleh guru/admin sekolah.

Setelah terpasang:

- **Progres siswa tidak hilang.** Poin, level, lencana, dan riwayat kuis tersimpan di spreadsheet Google Anda, walau browser dibersihkan atau siswa ganti HP.
- **Kode Siswa.** Setiap siswa otomatis mendapat kode (contoh `ABCD-2345`) untuk masuk lagi di HP lain.
- **Nilai kuis pasti terkirim.** Kalau sinyal putus, nilai disimpan dulu di HP lalu dikirim otomatis saat online.
- **Soal guru dibagikan.** Soal yang dibuat di Studio Guru otomatis muncul di HP semua siswa.
- **Peringkat sungguhan.** Papan peringkat diisi siswa asli, bukan nama contoh.

---

## Langkah 1: Buat spreadsheet & tempel kode

1. Buka [sheets.new](https://sheets.new) (spreadsheet kosong baru), beri nama misalnya **Database KuisPintar SD**.
   Bila sudah pernah memakai versi lama, buka spreadsheet lama Anda saja: data lama tetap aman dan kolom baru ditambahkan otomatis.
2. Klik menu **Ekstensi → Apps Script**.
3. Hapus semua isi `Code.gs` di editor, lalu tempel **seluruh isi file `Code.gs`** dari folder aplikasi ini.
4. Klik ikon 💾 **Simpan**.

## Langkah 2: Jalankan setup (sekali saja)

1. Di bagian atas editor, pilih fungsi **`setupAppEnvironment`** lalu klik **▶ Jalankan**.
2. Google meminta izin. Klik **Tinjau izin**, pilih akun Anda, klik **Lanjutan → Buka (tidak aman)**, lalu **Izinkan**.
   (Peringatan ini normal untuk skrip buatan sendiri.)
3. Buka **Log eksekusi** di bawah editor. Catat baris:

   ```
   🔑 KUNCI GURU: GURU-XXXXXXXXXXXX
   ```

   **Simpan Kunci Guru ini baik-baik dan jangan dibagikan ke siswa.** Kunci ini dipakai agar soal buatan guru bisa disimpan ke server.

Sheet berikut akan muncul di spreadsheet:

| Sheet | Isi |
| --- | --- |
| `Siswa` | Satu baris per siswa: kode, nama, kelas, poin, lencana, terakhir aktif |
| `HasilKuis` | Satu baris per kuis: skor, benar/salah, durasi, mata pelajaran |
| `RekapPeringkat` | Total poin, jumlah kuis, rata-rata & skor terbaik **per siswa per mata pelajaran**. Diperbarui otomatis, dan inilah dasar papan peringkat |
| `DetailJawaban` | Isi soal & jawaban tiap kuis (untuk pembahasan saat siswa pindah HP). Tidak perlu dibuka guru |
| `BankSoalKustom` | Soal buatan guru |
| `AppConfig` | Informasi pemasangan |

Kolom berisi tulisan JSON (`Data Profil`, `Riwayat Terakhir`, `Detail Jawaban`) dipakai aplikasi. Biarkan saja.

## Langkah 3: Terbitkan sebagai Aplikasi Web

1. Klik **Terapkan → Deployment baru**.
2. Klik ikon ⚙️ di samping "Pilih jenis", lalu pilih **Aplikasi web**.
3. Isi:
   - **Jalankan sebagai:** Saya
   - **Yang memiliki akses:** **Siapa saja** ← wajib, kalau tidak, HP siswa tidak bisa menyimpan data
4. Klik **Terapkan**, lalu salin **URL aplikasi web** (berakhiran `/exec`).

## Langkah 4: Sambungkan aplikasi

1. Buka file **`config.js`** di folder aplikasi, lalu isi URL tadi:

   ```js
   window.KUISPINTAR_CONFIG = {
     GAS_URL: 'https://script.google.com/macros/s/AKfycb.../exec'
   };
   ```

2. Deploy ulang aplikasi ke Vercel. Mulai saat itu **semua HP siswa otomatis tersambung**, tanpa perlu diatur satu per satu.
3. Di HP guru: buka **Mode Guru → Studio Guru → tab 🌐 Database Cloud**, isi **Kunci Guru**, lalu klik **Simpan & Tes Koneksi**.
   Kalau muncul tulisan "Server terhubung … Kunci Guru valid", berarti semuanya beres.
4. Punya soal buatan sendiri sebelum database dipasang? Klik **📤 Kirim Semua Soal Saya**.

---

## Penggunaan sehari-hari

### Untuk siswa

- Isi nama di profil lalu main 1 kuis. **Kode Siswa** akan muncul di jendela profil (ketuk avatar di kanan atas).
- **Ganti HP?** Buka profil, ketik kode di kolom "Pindah HP? Masuk dengan kode siswamu", ketuk **Cari**, lalu **Ya, Masuk**.
- Profil "Teman Belajar" (tamu) tidak dikirim ke server. Siswa perlu mengisi namanya dulu.
- Riwayat kuis lama yang sudah ada di HP (sebelum database dipasang) ikut terkirim otomatis.

### Untuk guru

- **Melihat nilai:** buka spreadsheet → sheet **RekapPeringkat** (rekap per siswa per mata pelajaran, siap difilter per kelas), **HasilKuis** (satu baris per kuis), dan **Siswa**.
- **Menghapus/mengubah baris nilai:** setelah mengedit `HasilKuis`, jalankan fungsi `hitungUlangPeringkat` di editor Apps Script agar rekap & peringkat ikut menyesuaikan.
- **Membuat soal langsung di spreadsheet:** isi baris baru di sheet **BankSoalKustom**. Kolom wajib: `Kelas`, `Mata Pelajaran`, `Judul Materi`, `Teks Pertanyaan`, `Pilihan A`, `Pilihan B` (C dan D boleh kosong untuk kelas 1–2), dan `Kunci Jawaban` (huruf A/B/C/D). Kolom `ID Soal` dibiarkan kosong: akan terisi sendiri.
  Soal baru muncul di HP siswa dalam ±5 menit.
- **Menyembunyikan soal:** ubah kolom `Status` menjadi `dihapus`. Jangan menghapus barisnya kalau soal itu sudah pernah tersebar ke HP siswa.
- **Lupa Kunci Guru:** di editor Apps Script, jalankan fungsi `tampilkanKunciGuru`.
- **Kunci Guru bocor:** jalankan `gantiKunciGuru` (kunci lama langsung tidak berlaku), lalu isi kunci baru di Studio Guru.

---

## Bila memperbarui `Code.gs` di kemudian hari

1. Tempel isi `Code.gs` yang baru di editor Apps Script, lalu 💾 Simpan.
2. Jalankan **`setupAppEnvironment`** sekali lagi. Aman: data dan Kunci Guru tidak berubah, hanya sheet/kolom baru yang ditambahkan.
3. Supaya **URL tidak berubah**, jangan membuat deployment baru. Lakukan:
   **Terapkan → Kelola deployment → ✏️ Edit → Versi: Versi baru → Terapkan.**

### Dari versi 3.0.0 ke 3.1.0 (lebih cepat)

Versi 3.1.0 membuat aplikasi jauh lebih ringan saat dibuka:

- **1 permintaan saat aplikasi dibuka** (sebelumnya 2). Kalau soal dan peringkat tidak berubah, server hanya menjawab "tidak berubah" (±0,2 KB).
- **Peringkat tidak lagi menjumlah ulang seluruh nilai.** Server cukup membaca `RekapPeringkat` yang kecil.
- **Isi soal & jawaban dipindah ke sheet `DetailJawaban`.** `HasilKuis` jadi ringan dan cepat dibuka guru.
- **Peringkat akurat untuk semua kelas.** Siswa kelas rendah tidak lagi tersisih dari daftar.

Uji pada data tiruan 300 siswa / 12.000 hasil kuis (diukur pada tiruan server, bukan Google asli):

| Saat… | v3.0.0: data dibaca server | v3.1.0 |
| --- | --- | --- |
| Aplikasi dibuka | ±54 MB (setiap kali, karena peringkat terlalu besar untuk di-cache) | ±0,3 MB pertama kali, lalu 0 (dari cache) |
| Siswa menyimpan nilai | ±390 KB | ±11 KB |
| Masuk dengan kode siswa | ±54 MB | ±54 KB |

Urutan pembaruan bebas: aplikasi baru tetap bisa bekerja dengan `Code.gs` lama, dan sebaliknya. Data lama tetap terbaca. Untuk kuis dari versi 3.0.0, rincian soalnya tetap di kolom lama `HasilKuis` dan masih dipakai.

## Mengatasi masalah

| Gejala | Penyebab & solusi |
| --- | --- |
| "Server tidak mengembalikan JSON" | Akses deployment belum **Siapa saja**. Edit deployment lalu ubah aksesnya. |
| "Kunci Guru salah" | Salin ulang dari Log (`tampilkanKunciGuru`), tanpa spasi. |
| Status "📦 N data menunggu dikirim" | HP sedang offline atau server sibuk. Data aman dan akan terkirim otomatis. Bisa juga klik **Sinkron Sekarang**. |
| Siswa tidak melihat soal guru | Pastikan `GAS_URL` sudah diisi di `config.js` dan aplikasi sudah di-deploy ulang. Soal yang diketik langsung di spreadsheet muncul dalam ±5 menit. |
| Peringkat belum berubah | Peringkat berubah begitu nilai terkirim ke server. Kalau HP sedang offline, nilai menunggu di antrean dulu. |
| Peringkat tidak sesuai setelah baris nilai dihapus | Jalankan `hitungUlangPeringkat` di editor Apps Script. |
| Pembahasan kuis lama kosong setelah pindah HP | Normal: pembahasan lengkap ikut pindah untuk 10 kuis terakhir. Nilainya tetap tersimpan. |

## Batasan yang perlu diketahui

- Google Sheets cocok untuk **satu sekolah** (ratusan siswa). Sampai 500 siswa, seluruh peringkat dikirim lengkap. Di atas itu, yang dikirim adalah 40 terbaik tiap kelas dan 15 terbaik tiap kelas + mapel. Untuk banyak sekolah sekaligus, pertimbangkan database khusus seperti Supabase.
- Kode siswa berfungsi seperti kartu pelajar: siapa pun yang tahu kodenya bisa memakai progres itu. Minta siswa menyimpannya baik-baik.
- Setiap simpan butuh beberapa detik di server Google. Karena dikirim di latar belakang, anak tidak perlu menunggu.
- Saat aplikasi dibuka, layar langsung tampil dari data di HP. Data server menyusul di latar belakang, jadi sinyal lemah tidak membuat anak menunggu.
