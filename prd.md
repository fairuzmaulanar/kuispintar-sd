# SPESIFIKASI KEBUTUHAN PRODUK (PRD) & BLUEPRINT SISTEM
================================================================================
NAMA PROJEK : KuisPintar SD — Game Quiz Edukasi Kurikulum Merdeka
VERSI DOKUMEN: 2.7.0 (PWA Native Install Experience bhs-inggris-anak Standard, manifest.webmanifest, Modular pwa.js & Teacher Studio Cloud Database Isolation)
AUTHOR      : ZettBOT by Zettbos (System Architect & Mentor)
TARGET AUDIENS: Siswa SD Kelas 1–6 (Fase A, B, C), Guru, & Orang Tua
STATUS      : TERTAPKAN & AKTIF (v2.7.0)
================================================================================

--------------------------------------------------------------------------------
ZONA ATAS: SPESIFIKASI KEBUTUHAN PRODUK (BLUEPRINT AWAL)
--------------------------------------------------------------------------------

### 1. NAMA PROJEK & PROBLEM STATEMENT
- **Nama Aplikasi:** KuisPintar SD (Petualangan Belajar Interaktif Kurikulum Merdeka)
- **Problem Statement:**
  Kegiatan belajar konvensional dan latihan soal seringkali terasa kaku, menakutkan, atau membosankan bagi siswa sekolah dasar (SD). Anak mudah terdistraksi jika materi disajikan dalam format teks monoton tanpa umpan balik interaktif.
- **Solusi Utama:**
  Membangun aplikasi web game edukasi berbasis Kurikulum Merdeka (Fase A: Kelas 1-2, Fase B: Kelas 3-4, Fase C: Kelas 5-6) dengan pendekatan "Belajar Sambil Bermain". Dilengkapi avatar hewan lucu, sistem poin, level, streak belajar, efek suara sintetis (Web Audio API), narasi suara (Text-to-Speech) untuk kelas rendah, pembahasan ramah anak, riwayat belajar, papan peringkat (leaderboard), ekspor lembar kerja PDF siap cetak A4, serta Mode Guru untuk manajemen materi mandiri.

---

### 2. PERAN PENGGUNA (USER ROLES)
1. **Siswa (Player / Learner):**
   - Memilih avatar hewan lucu (Kucing, Anjing, Panda, Kelinci, Beruang, Singa, Gajah, Rubah, Penguin, Koala).
   - Memilih Fase dan Kelas (1 s.d. 6).
   - Memilih mata pelajaran dan materi belajar.
   - Mengerjakan quiz 10 soal dengan efek suara ceria dan visual gamified.
   - Mendengarkan audio baca soal (Text-to-Speech) untuk mempermudah anak kelas 1-2.
   - Melihat skor, selebrasi badge, kunci jawaban, dan pembahasan mendalam.
   - Melihat papan peringkat (Leaderboard), grafik statistik, dan riwayat belajar.
2. **Guru / Orang Tua (Mentor / Admin):**
   - Mengunduh lembar kerja hasil quiz siswa dalam format PDF rapi A4 siap cetak.
   - Mengakses "Mode Guru" untuk menambah, mengedit, atau menghapus mata pelajaran, materi, dan 10 butir soal secara fleksibel.
   - Melakukan Ekspor & Impor Bank Soal dalam format JSON agar dapat bertukar soal antar guru/sekolah.
3. **Tamu (Guest Mode) & Akun Tersinkronisasi:**
   - Siswa dapat langsung bermain seketika tanpa registrasi rumit (Guest Mode).
   - Tersedia opsi Masuk Akun Google (simulasi client auth yang aman) untuk sinkronisasi profil antar perangkat.

---

### 3. ARSITEKTUR & LINGKUNGAN KERJA
- **Platform:** Web Application Standalone (Mobile-First, Responsive di Smartphone, Tablet, & Desktop).
- **Frontend Stack:**
  - Semantic HTML5, CSS3 Modern (Custom Properties, Flexbox, CSS Grid, Glassmorphism halus, Micro-animations, Soft Shadows, Clean Anti-AI Human-Crafted Aesthetic).
  - Vanilla JavaScript (ES6+ modular, reactive state store, zero-heavy-dependencies).
- **Efek Suara:** Web Audio API Synthesizer native (menghasilkan nada koin, nada jawaban benar ceria, nada salah yang bersahabat, nada selebrasi tanpa membebani kuota pengguna).
- **Aksesibilitas Kelas 1-2:** Web Speech API (SpeechSynthesis) untuk pembacaan soal otomatis / tombol speaker.
- **Ekspor Dokumen:** Integrasi library jsPDF native via CDN untuk pembuatan PDF A4 otomatis yang rapi dan terstruktur.
- **Penyimpanan Data (Persistence):** LocalStorage & IndexedDB browser klien dengan struktur skema JSON yang modular dan siap dihubungkan ke backend Google Sheets / Cloud Database.

---

### 4. ALUR KERJA APLIKASI (USER FLOW)
```
[1. Halaman Beranda]
   ├── Isi Nama & Pilih Avatar Hewan Lucu (Wajib sebelum main)
   ├── Opsi Masuk Akun Google / Lanjut Mode Tamu
   └── Cek Ringkasan: Level, Poin XP, Streak Harian, Badges
         │
[2. Pemilihan Fase & Kelas]
   ├── Fase A : Kelas 1 & 2
   ├── Fase B : Kelas 3 & 4
   └── Fase C : Kelas 5 & 6
         │
[3. Pemilihan Mata Pelajaran (Sesuai Kurikulum Merdeka)]
   ├── PAI & Budi Pekerti, Pendidikan Pancasila, Bahasa Indonesia, Matematika,
   │   PJOK, Seni Budaya, Bahasa Inggris, IPAS (Kelas 3-6), Koding & AI (Kelas 5-6), Muatan Lokal, P5
         │
[4. Pemilihan Materi / Topik]
   └── Contoh: Matematika Kelas 1 (Penjumlahan, Pengurangan, Bentuk, Pola)
         │
[5. Ruang Bermain Quiz (10 Soal)]
   ├── Pilihan Mode Timer: Santai (Tanpa batas), Tantangan (45 detik), Cepat (20 detik)
   ├── Tombol Dengar Soal (Text-to-Speech)
   ├── Pilihan Jawaban Besar & Nyaman Sentuh
   ├── Visual & Sound Feedback Instan (Animasi Ceria, Tanpa Mempermalukan Anak)
   └── Skor real-time (+10 poin per jawaban benar)
         │
[6. Halaman Hasil Quiz & Selebrasi]
   ├── Skor Akhir (0-100), Pesan Positif Penyemangat, Animasi Bintang/Badge Baru
   ├── Tombol:
         ├── [Lihat Pembahasan] -> Rincian 10 soal + penjelasan logika ramah anak
         ├── [Download PDF] -> Unduh berkas A4 rapi "Quiz_[Mapel]_[Kelas]_[Nama].pdf"
         ├── [Kerjakan Lagi] / [Pilih Materi Lain]
         ├── [Riwayat Belajar] -> Filter kelas, mapel, tanggal
         └── [Leaderboard] -> Papan juara harian, mingguan, bulanan, per-kelas
         │
[7. Fitur Khusus: Mode Guru / Pengaturan]
   ├── Manajemen Bank Soal (Tambah, Ubah, Hapus)
   └── Ekspor & Impor JSON Bank Soal
```

---

### 5. DESAIN BASIS DATA (DATA SCHEMA)

Semua entitas data disimpan dalam format JSON terstruktur yang aman dan konsisten:

#### A. Entitas User (Pengguna)
| Kolom | Tipe Data | Keterangan | Contoh |
| :--- | :--- | :--- | :--- |
| `id` | String | ID unik pengguna | `USR-2026-001` |
| `nama` | String | Nama lengkap anak | `Budi Santoso` |
| `avatar` | String | Nama hewan / kode avatar | `panda` |
| `kelas` | Number | Kelas saat ini (1-6) | `2` |
| `email` | String | Email Google (opsional) | `budi@gmail.com` |
| `isGuest` | Boolean | Status akun tamu | `false` |
| `totalPoin` | Number | Akumulasi skor seluruh quiz | `850` |
| `level` | Number | Level game (1-5) | `3` |
| `streakHari` | Number | Hari berturut-turut belajar | `4` |
| `terakhirAktif` | String | Format ISO Tanggal | `2026-10-06` |

#### B. Entitas MataPelajaran
| Kolom | Tipe Data | Keterangan | Contoh |
| :--- | :--- | :--- | :--- |
| `id` | String | ID Mata Pelajaran | `mapel-matematika` |
| `nama` | String | Nama Lengkap Pelajaran | `Matematika` |
| `fase` | Array | Fase yang memiliki mapel ini | `["A", "B", "C"]` |
| `icon` | String | Ikon representasi | `calculator` |
| `warna` | String | Kode aksen visual | `#4F46E5` |

#### C. Entitas Materi
| Kolom | Tipe Data | Keterangan | Contoh |
| :--- | :--- | :--- | :--- |
| `id` | String | ID Materi | `mat-k1-t1` |
| `mapelId` | String | Relasi ke MataPelajaran | `mapel-matematika` |
| `kelas` | Number | Tingkat Kelas (1-6) | `1` |
| `fase` | String | Fase Kurikulum ("A", "B", "C") | `A` |
| `judul` | String | Judul Materi Pokok | `Penjumlahan 1 sampai 10` |
| `deskripsi` | String | Ringkasan capaian | `Mengenal konsep hitung tambah` |

#### D. Entitas Soal
| Kolom | Tipe Data | Keterangan | Contoh |
| :--- | :--- | :--- | :--- |
| `id` | String | ID Soal unik | `QZ-MAT1-001` |
| `materiId` | String | Relasi ke Materi | `mat-k1-t1` |
| `kelas` | Number | Tingkatan Kelas | `1` |
| `pertanyaan`| String | Teks pertanyaan | `Ada 3 apel merah dan 2 apel hijau. Berapa jumlah apel semuanya?` |
| `tipe` | String | "pilihan-ganda", "benar-salah", dsb | `pilihan-ganda` |
| `pilihan` | Array | Opsi [A, B, C, D] | `["4 apel", "5 apel", "6 apel", "7 apel"]` |
| `jawabanBenar`| Number/String| Indeks atau teks kunci jawaban | `1` (5 apel) |
| `pembahasan`| String | Penjelasan ramah anak | `3 + 2 = 5. Jadi jumlah seluruh apel adalah 5 buah.` |
| `kesulitan` | String | "mudah", "sedang", "tantangan" | `mudah` |

#### E. Entitas QuizResult (Riwayat Hasil)
| Kolom | Tipe Data | Keterangan | Contoh |
| :--- | :--- | :--- | :--- |
| `id` | String | ID Transaksi Quiz | `RES-202610-001` |
| `userId` | String | Relasi ke Pengguna | `USR-2026-001` |
| `kelas` | Number | Kelas saat mengerjakan | `1` |
| `mapelNama` | String | Nama Mata Pelajaran | `Matematika` |
| `materiJudul`| String | Nama Topik | `Penjumlahan 1 sampai 10` |
| `skor` | Number | Skor akhir (0-100) | `100` |
| `jumlahBenar`| Number | Total jawaban benar | `10` |
| `jumlahSalah`| Number | Total jawaban salah | `0` |
| `durasiDetik`| Number | Waktu yang dihabiskan | `145` |
| `modeTimer` | String | "santai", "tantangan", "cepat" | `santai` |
| `tanggal` | String | Format ISO Tanggal | `2026-10-06T14:30:00Z` |
| `detailJawaban`| Array | Catatan jawaban per butir soal | `[{soalId, dipilih, status}]` |

#### F. Entitas Badge (Pencapaian Game)
| Kolom | Tipe Data | Keterangan | Contoh |
| :--- | :--- | :--- | :--- |
| `id` | String | Kode unik badge | `badge-perfect-100` |
| `nama` | String | Nama lencana | `Bintang Sempurna` |
| `icon` | String | Ikon visual badge | `⭐` |
| `deskripsi` | String | Syarat pembukaan | `Mendapatkan nilai 100 pada salah satu quiz` |
| `tercapai` | Boolean | Status kepemilikan | `true` |

---

### 6. ATURAN VALIDASI & LOGIKA KHUSUS
1. **Validasi Profil Awal:**
   - Input nama tidak boleh kosong (minimal 2 huruf, bebas karakter berbahaya).
   - Tombol "Mulai Bermain" dalam status disabled jika nama belum diisi.
   - Pilihan 1 dari 10 avatar hewan wajib aktif (default: Kucing ceria).
2. **Formula Hitung & Leveling Game:**
   - Setiap jawaban benar = +10 Poin.
   - Jawaban salah = 0 Poin (tanpa nilai minus).
   - Nilai Maksimal per Quiz = 100 Poin.
   - Kategori Pesan Edukatif:
     - 90–100: "Hebat! Kamu luar biasa! 🎉"
     - 70–89: "Bagus sekali! Terus berlatih ya! 🌟"
     - 50–69: "Lumayan! Yuk coba lagi dan tingkatkan skormu! 💪"
     - 0–49: "Jangan menyerah! Ayo belajar dan coba lagi! 🚀"
   - Formula Level:
     - Level 1 (Pemula): 0 - 190 XP
     - Level 2 (Penjelajah): 200 - 490 XP
     - Level 3 (Hebat): 500 - 990 XP
     - Level 4 (Juara Belajar): 1000 - 1990 XP
     - Level 5 (Master): 2000+ XP
3. **Pengaturan Timer:**
   - Mode Santai: Timer berjalan maju menghitung waktu tanpa batas waktu henti.
   - Mode Tantangan: Hitung mundur 45 detik per soal.
   - Mode Cepat: Hitung mundur 20 detik per soal.
   - Jika waktu habis di mode tantangan/cepat: otomatis terkunci sebagai tidak terjawab (0 poin) dan lanjut ke soal berikutnya secara ramah.
4. **Logika Leaderboard & Privasi Anak:**
   - Leaderboard menghitung akumulasi total poin.
   - Filter tersedia: Semua Waktu, Harian, Mingguan, Bulanan, dan Filter Berdasarkan Kelas (1 s.d. 6).
   - Data yang ditampilkan HANYA: Peringkat, Avatar Hewan, Nama Panggilan, Kelas, dan Total Poin. Email dan data pribadi disembunyikan 100%.

---

### 7. RENCANA ANTARMUKA PENGGUNA (UI PAGES & COMPONENTS)
1. **Header & Navigation Bar:**
   - Logo "KuisPintar SD" dengan maskot hewan ceria.
   - Kartu Profil Ringkas (Avatar + Nama + Level Badge + Total Poin).
   - Tombol Navigasi: Beranda, Riwayat, Leaderboard, Statistik, Mode Guru, Pengaturan (Audio On/Off).
   - Tombol Masuk Google / Profil Akun.
2. **Halaman Onboarding / Dashboard Utama:**
   - Banner Sambutan ramah: "Halo, [Nama]! Siap Petualangan Belajar Hari Ini? 🚀"
   - Widget Statistik Cepat (Total Quiz Selesai, Rata-rata Nilai, Streak Belajar, Koleksi Badge).
   - Kartu Pilihan Fase Kurikulum Merdeka (Fase A, Fase B, Fase C) dengan ilustrasi khas jenjang umur.
3. **Katalog Mata Pelajaran & Topik:**
   - Grid kartu mata pelajaran dengan ikon warna-warni yang kontras dan mudah dibaca.
   - Accordion/list materi topik dengan indikator status (Belum Dikerjakan / Selesai + Skor Terakhir).
4. **Arena Quiz Game (Single Question per Screen):**
   - Header Arena: Tombol Keluar (dengan konfirmasi), Progress Bar Soal ("Soal 3 dari 10 - 30%"), Badge Poin Sementara, Tombol Audio Text-to-Speech (Speaker).
   - Kartu Pertanyaan: Teks besar, font ramah anak, kontras tinggi.
   - Opsi Jawaban: 4 Tombol Kartu Pilihan Jawaban dengan ukuran sentuh jempol (minimal 48px tinggi), efek hover/active empuk.
   - Feedback Pop-up Halus: Nada ceria + penanda visual lembut + tombol "Lanjut ke Soal Berikutnya".
5. **Halaman Hasil & Selebrasi:**
   - Kartu Skor Utama dengan lingkaran persentase dan bintang prestasi.
   - Rincian: Jumlah Benar (hijau), Jumlah Salah (oranye lembut), Waktu Tempuh, Kenaikan XP.
   - Deretan Tombol Aksi:
     - 📥 [Download PDF] (Hasil siap cetak A4 otomatis)
     - 💡 [Lihat Pembahasan]
     - 🔄 [Kerjakan Lagi]
     - 🏆 [Lihat Leaderboard]
     - 🏠 [Kembali ke Beranda]
6. **Ruang Pembahasan Soal:**
   - Kartu per butir soal menampilkan: Teks Soal, Jawaban Siswa, Kunci Jawaban Benar, dan Kotak Penjelasan Logika / Pembahasan yang mudah dipahami anak.
7. **Halaman Riwayat Belajar & Statistik:**
   - Filter interaktif: Dropdown Kelas, Mata Pelajaran, dan Pencarian Topik.
   - Tabel/Card List riwayat lengkap dengan tanggal pengerjaan dan tombol cepat "Buka Pembahasan".
   - Grafik batang interaktif progres nilai anak.
8. **Halaman Leaderboard Interaktif:**
   - Podium Juara 1, 2, 3 dengan piala emas, perak, perunggu dan avatar hewan beranimasi.
   - Tabel peringkat lengkap dengan filter kelas & periode.
9. **Modal / Panel Mode Guru (Admin):**
   - Formulir Tambah/Edit Materi dan Soal (Pertanyaan, Pilihan A-D, Kunci, Pembahasan, Kesulitan).
   - Tombol Ekspor Bank Soal ke JSON & Impor Bank Soal dari JSON.

---

### 8. KRITERIA PENGUJIAN (ACCEPTANCE CRITERIA)
- [x] 1. Halaman awal memvalidasi nama pemain (tombol tidak bisa ditekan jika nama kosong).
- [x] 2. Pemilihan 10 avatar hewan lucu berfungsi lancar dan tersimpan ke profil.
- [x] 3. Pilihan Fase A (Kelas 1-2), Fase B (Kelas 3-4), dan Fase C (Kelas 5-6) menampilkan daftar mata pelajaran yang tepat sesuai Kurikulum Merdeka.
- [x] 4. Tersedia bank soal lengkap minimal 1 materi untuk setiap kelas (Kelas 1 s.d. 6) dengan 10 butir soal, kunci, dan pembahasan.
- [x] 5. Efek suara Web Audio API berbunyi saat memilih jawaban (benar, salah, selesai) dan dapat dimatikan via switch audio.
- [x] 6. Tombol Text-to-Speech berfungsi membacakan teks soal dengan suara bahasa Indonesia.
- [x] 7. Hasil quiz menghitung skor 0–100 secara akurat, menambah total XP, dan memperbarui badge.
- [x] 8. Tombol "Download PDF" berhasil menghasilkan file PDF A4 resmi yang rapi dengan nama `Quiz_[Mapel]_[Kelas]_[Nama].pdf`.
- [x] 9. Riwayat belajar tercatat di LocalStorage dan dapat difilter berdasarkan kelas/mapel.
- [x] 10. Mode Guru dapat menambah soal baru serta melakukan ekspor/impor file JSON bank soal.

================================================================================
ZONA BAWAH: MASTER CONTEXT & LOGIKA SISTEM TERKINI (LIVING CONTEXT)
================================================================================

### A. STATUS ARSITEKTUR & LINGKUNGAN AKTIF
- **Status Saat Ini:** Berhasil Diterapkan (v2.3.0 Siap Pakai). Standalone Web App (Client-Side SPA).
- **Teknologi Utama:** HTML5 + Vanilla CSS Modern + Vanilla JavaScript ES6 + Web Audio API + Web Speech API + jsPDF.
- **Lokasi Projek:** `c:\Users\lenovo\.gemini\antigravity-ide\KuisSD\`
- **Struktur Berkas Aktif:**
  - `ZettBOT.md`: File dongle & sistem instruksi aktif.
  - `prd.md`: Master Blueprint & Single Source of Truth (Status: Rilis v2.3.0).
  - `index.html`: Antarmuka SPA responsif, mobile-first, Kurikulum Merdeka, modal PIN Mode Guru & manajemen soal, dialog ganti kelas/reset riwayat orang tua ramah mobile.
  - `style.css`: Design system modern, ceria, ramah anak, anti-AI aesthetic, full contrast mode gelap.
  - `app.js`: Engine kuis, Web Audio synthesizer, TTS pembaca soal, Smart Anti-Duplicate Sampler, Dynamic Key Shuffler (Fisher-Yates), jsPDF generator responsif auto-wrap, local persistence dengan isolasi custom package, dan full CRUD Mode Guru.
  - `data-soal.js`: Bank soal masif (56 paket x 20 butir soal = 1.120 butir soal otentik unik) untuk Kelas 1 s.d. 6 (Fase A, B, C) termasuk Koding & AI Kelas 5 & 6 + 100% normalisasi karakter UTF-8 bersih dari mojibake.
  - `bank-soal/kelas-1.js` s.d. `kelas-6.js`: Bank soal tambahan (55 paket x 20 soal = 1.100 soal) yang didaftarkan lewat `tambahPaketSoal()` di akhir `data-soal.js`. Total kini 111 paket = 2.220 soal; setiap kelas × mapel punya minimal 1 paket (umumnya 2 topik).

### B. SKEMA DATA TERKINI YANG BERJALAN
- Data disimpan di `localStorage` dengan key:
  - `kuispintar_profile`: Data user aktif (id, nama, avatar, kelas, totalPoin, level, streak, badgesEarned, isGuest).
  - `kuispintar_results`: Array riwayat hasil kuis (id, quizPackageId, skor, jumlahBenar, jumlahSalah, durasiDetik, detailJawaban).
  - `kuispintar_seen_questions`: Objek pelacak ID butir soal yang telah dikerjakan anak per paket materi untuk anti-duplikasi saat bermain ulang.
  - `kuispintar_custom_quiz`: Data bank soal kustom hasil input Mode Guru.
  - `kuispintar_settings`: Pengaturan sound, TTS, dan mode timer (santai, tantangan, cepat).
  - `kuispintar_leaderboard`: Peringkat juara terintegrasi.

### C. LOGIKA BISNIS & FORMULA AKTIF
- Skor per soal: `10 poin` jika benar, `0 poin` jika salah (tanpa minus).
- Nilai akhir: `(jumlahBenar / totalSoal) * 100` (Maksimal 100).
- Level XP: Tangga Level 1–10 (Level 1: 0-199 XP, Level 2: 200-499 XP, Level 3: 500-999 XP, Level 4: 1000-1499 XP, Level 5: 1500-1999 XP, Level 6: 2000-2499 XP, Level 7: 2500-2999 XP, Level 8: 3000-3999 XP, Level 9: 4000-4999 XP, Level 10: 5000+ XP).
- Mode Timer: Santai (Stopwatch), Tantangan (45s per soal), Cepat (20s per soal), Golden Challenge (30s per soal).
- PDF Cetak: Lembar kerja resmi A4 kuis (`Quiz_[Mapel]_Kelas_[Kelas]_[NamaSiswa].pdf`) & Piagam Penghargaan Prestasi Belajar A4 landscape (`Piagam_Prestasi_Level_[Level]_[NamaSiswa].pdf`).

- **[2026-10-06] v1.0.0:** Implementasi lengkap antarmuka, audio synthesizer, TTS narrator, game engine, 10 soal per kelas 1-6, riwayat belajar, leaderboard, statistik, dan Mode Guru.
- **[2026-10-06] v1.1.0:** Penambahan fitur Impor Soal Massal dari Berkas Word (.docx) menggunakan Mammoth.js dan Adobe PDF (.pdf) menggunakan Mozilla PDF.js pada Mode Guru, dilengkapi Smart Question Parser, Pratinjau Interaktif (Live Preview & Correction), serta Unduh Format Template Standar.
- **[2026-10-06] v1.2.0:** Penambahan fitur Impor Bank Soal Excel Multi-Sheet (.xlsx / .xls) menggunakan SheetJS, deteksi tab kelas otomatis (Sheet Kelas 1 s.d. 6), Pratinjau Tab per-Sheet, serta Generator Otomatis Template Excel Multi-Sheet (.xlsx) siap pakai.
- **[2026-10-06] v1.3.0:** Ekspansi Komprehensif Bank Soal Otentik untuk Seluruh Jenjang Kelas 1 s.d. 6 dan Seluruh Mata Pelajaran Kurikulum Merdeka (34 paket kuis, 340+ soal berbobot dengan kunci & pembahasan edukatif ramah anak) serta implementasi Smart Dynamic Question & Option Shuffler (Fisher-Yates) agar urutan soal dan pilihan jawaban diacak dinamis tanpa merusak akurasi kunci jawaban.
- **[2026-10-07] v1.4.0:** Ekspansi masif bank soal otentik SD Kelas 1 s.d. 6 (34 paket materi x 20 butir soal = total 680+ butir soal berkualitas Kurikulum Merdeka), integrasi sistem Smart Anti-Duplicate Question Sampler (tracking riwayat soal pernah dikerjakan via LocalStorage sehingga anak bermain ulang 100% tidak ada soal yang sama), Dynamic Option & Answer Key Shuffler (Fisher-Yates dengan jaminan rotasi posisi kunci jawaban agar tidak bisa ditebak jika soal terpaksa muncul kembali), dan perbaikan persistensi quizPackageId pada sesi replay "Kerjakan Lagi".
- **[2026-10-07] v1.5.0:** Pemulihan Total Akses Menu Dashboard (penghapusan modal popup pengunci layar di awal, aktivasi profil tamu instan "Teman Belajar", tombol tutup pop-up selalu aktif & klik luar menutup jendela, serta fungsi `startQuickQuiz`) dan Implementasi Pemisahan Papan Peringkat Per-Kelas dan Per-Mata Pelajaran (Dual-Filter Tingkat Kelas 1-6 & Mata Pelajaran Kurikulum Merdeka, isolasi data prestasi siswa agar tidak tercampur, podium dinamis juara per mapel, serta sinkronisasi skor presisi per mapel saat kuis selesai).
- **[2026-10-08] v1.6.0:** Penambahan Formulir Asal Sekolah pada Masuk Akun Google & Profil Tamu (membangkitkan rasa bangga almamater siswa), Integrasi Identitas Sekolah ke Hero Banner & Hasil Kuis Cetak PDF A4, Penyediaan Dataset Dummy Papan Peringkat Komprehensif Per-Kelas (1-6) dan Per-Mapel Kurikulum Merdeka dengan Nama Asal Sekolah Otentik se-Indonesia, serta Visualisasi Asal Sekolah pada Podium Juara dan Tabel Baris Peringkat.
- **[2026-10-08] v1.7.0:** Restrukturisasi & Ergonomi Header Mobile Responsive (proporsi logo 36px anti-patah, penyesuaian chip profil siswa, penghilangan overflow horizontal sehingga tombol Google Auth tampil 100% utuh tanpa terpotong, dan penambahan micro-interactions sentuhan jempol).
- **[2026-10-08] v1.8.0:** Penomoran Soal Berurutan Teratur (Sequential 1 s.d. 10 Anti-Bingung tanpa acak nomor), Mesin Pelacak Streak Real-Time Berbasis Kalender Lokal Buka Browser (kalkulasi tanggal lokal multi-hari aktif), dan Isolasi Riwayat Belajar & Statistik Per-Siswa (filter independen riwayat kuis, total selesai, dan grafik nilai agar data tidak tercampur).
- **[2026-10-08] v1.9.0:** Penyelarasan Mutlak Bank Soal Per-Kelas & Per-Mata Pelajaran Kurikulum Merdeka (penambahan 19 paket materi baru @20 butir soal otentik untuk PAI, PJOK, Seni Budaya, dan Mulok Kelas 1-6; eliminasi total bug fallback "Latihan Tematik" melalui dynamic package registration di state; rotasi seimbang pilihan ganda idx % 4), Ekspansi Gamifikasi 24 Lencana Prestasi Edukatif (penguasaan spesifik 10 mapel, streak 3-14 hari, kecepatan & ketelitian kilat, jam terbang 5-20 kuis, daya juang pantang menyerah, kolektor bintang, dan tingkat level), serta Pemutakhiran Tangga Level 1 s.d. 10 (Pemula hingga Mahaguru Cilik) dengan visualisasi grid lencana responsif & kartu selebrasi keemasan.
- **[2026-10-08] v2.0.0:** Pembersihan Total Bocoran Tanda Kurung `(...)` dan Alias "atau" / " / " pada Bank Soal di `data-soal.js` (0 bocoran tersisa), Penyeimbangan Kunci Jawaban Statis 25% Seimbang (A: 281, B: 279, C: 280, D: 280 dari 1.120 butir soal), Integrasi Pengacakan Dinamis Opsi Jawaban Fisher-Yates pada Setiap Sesi Kuis di `app.js` (`shuffleQuestionOptions` di dalam `sampleQuizQuestions`), dan Eliminasi Mutlak Soal Duplikat dengan Penambahan 2 Paket Otentik Koding & AI Kelas 5 (`kod-k5-scratch`) dan Kelas 6 (`kod-k6-ai`) (Total 56 paket x 20 butir = 1.120 soal 100% unik).
- **[2026-10-10] v2.1.0:** Implementasi Sistem Tema Ganda Mode Gelap (Dark Mode) & Mode Terang (Light Mode) dengan Penyesuaian Visual Kontras Nyaman (Teks Putih Bersih #F8FAFC, Latar Belakang Slate #0B0F19 & #1E293B, Toggle Cepat Header #btn-toggle-theme & Pengaturan #modal-settings, serta Anti-Flicker Preloader di Head) dan Komponen Footer Human-Crafted "Created by Fairuz Maulana" (Tipografi Fredoka & Plus Jakarta Sans, Badge Penulis Estetik, Hak Cipta © 2026, dan Tata Letak Responsif Bebas Tabrakan Mobile Nav).
- **[2026-10-10] v2.1.1:** Eliminasi Total Kebocoran Background Putih/Terang pada Mode Gelap (Penyesuaian presisi background dark slate #1E293B & #0F172A pada .class-selector-wrapper 'Tingkat Kelas', tombol chip .class-chip-btn, pill kelas .class-pill-mini, kartu lencana aktif & terkunci .badge-card-item, tombol pilihan jawaban kuis .option-btn, layar hasil kuis .results-card, dan tabel leaderboard .lb-table).
- **[2026-10-11] v2.1.2:** Ergonomi Arena Kuis & Redesign Footer Ultra-Compact 1–2 Baris (Penyederhanaan komponen footer menjadi .footer-compact-card 1 baris di desktop / 2 baris di mobile 'Created by Fairuz Maulana', eliminasi kartu tebal 300px, isolasi footer otomatis saat kuis berlangsung via `#view-quiz-arena.active ~ .app-footer`, penambahan ruang lega padding bottom 3rem pada .quiz-arena, auto-scroll halus ke laci pembahasan & tombol lanjut saat jawaban dipilih, serta auto-reset scroll ke atas saat beralih ke soal berikutnya).
- **[2026-10-21] v2.2.0:** Penguncian Kelas Siswa Permanen & Syarat Ujian Kenaikan Kelas Menantang (proteksi status kelas agar integritas leaderboard terjaga, chip kelas lain terkunci gembok 🔒, evaluasi kelulusan naik kelas Level ≥ 5 & Skor Ujian ≥ 90), Portal Terdedikasi Mode Orang Tua (Parental Gate matematika acak, rapor digital singkat, peta penguasaan materi hijau/kuning/merah, catatan durasi ketelitian menjawab, rekomendasi pendampingan di rumah, dan tombol darurat ubah kelas), Golden Quiz Challenge Berkala (terbuka otomatis tiap 3–5 kuis selesai dikerjakan, timer 30 detik dengan bonus Double XP jika skor ≥ 80), serta Gamifikasi Tangga Level Anak 1–10 (Progress Bar XP interaktif di Hero banner, pembukaan bertingkat avatar eksklusif Rubah, Singa Emas, Elang, Harimau & Naga Mahaguru, selebrasi pop-up naik level, dan pencetakan Piagam Penghargaan Prestasi Belajar resmi A4 landscape via jsPDF).
- **[2026-10-31] v2.3.0:** Perbaikan Komprehensif Timer Countdown, Normalisasi Karakter UTF-8 Bank Soal, Manajemen Bank Soal Mode Guru (PIN Gate & Full CRUD), Evaluasi PDF Dinamis, Sinkronisasi Riwayat Siswa & Papan Peringkat, serta Aksesibilitas Kontras Mode Gelap (Enforced 30s countdown Golden Challenge & 45s Promotion Exam tanpa bypass santai, pembersihan 100% karakter rusak mojibake pada 56 paket bank soal, fungsi cleanChoiceText non-destruktif aman pecahan/rumus matematika, perlindungan PIN 1234 Mode Guru beserta manajemen tambah/ubah/hapus soal custom di LocalStorage, modal konfirmasi ganti kelas & reset riwayat native mobile-friendly dengan pembersihan profil di leaderboard, layout PDF kuis auto-wrap responsif berbasis panjang teks soal & pembahasan, deteksi kontras tema gelap pada grafik kanvas riwayat beserta fallback roundRect, dan eliminasi warna teks inline modal agar kontras 100% jelas pada tema gelap).
- **[2026-11-01] v2.4.0:** Penerapan Sistem Dual-Role Gating & Role Isolation (Pemisahan Tegas Mode Siswa/Anak vs Mode Guru/Pendidik). Menghadirkan layar pemilih peran awal (Splash Role Selector `#modal-role-selector`) sebelum masuk menu utama, penguncian total akses Mode Guru saat Mode Anak aktif (navigasi terkunci 🔒 & dilindungi PIN 1234), serta penguncian mutlak arena bermain kuis bagi Mode Guru (tombol kuis dialihkan menjadi Pratinjau Soal & Kunci `#modal-teacher-preview`, pemblokiran pengerjaan soal dan pencatatan skor guru demi menjamin kemurnian data leaderboard dan statistik siswa, banner edukatif mode pendidik, serta tombol fleksibel 'Ganti Peran' di header).
- **[2026-11-01] v2.4.1:** Penyembunyian Total Tombol Akses Mode Guru saat Mode Siswa Aktif dan Optimasi Ergonomi Mobile (Penyembunyian total #nav-teacher-btn dan #mobile-nav-teacher-btn pada Mode Siswa sehingga antarmuka belajar anak 100% bersih tanpa distraksi gembok guru, penyusutan bilah bawah mobile menjadi 5 tombol proporsional flex-1 anti-tabrakan, perampingan badge peran di header mobile <=480px menjadi icon-only pill rapi bebas overflow horizontal, serta penambahan opsi ganti peran di dalam Modal Pengaturan).
- **[2026-11-01] v2.5.0:** Integrasi Database Cloud Google Apps Script & Google Sheets Terpadu, Auto-Provisioning Sheets Engine, Real-Time Score Sync & Konfigurasi Deployment Vercel (Penyediaan Code.gs mandiri siap pakai dengan pembuatan otomatis tab HasilKuis, PeringkatSiswa, dan BankSoalKustom beserta styling header warna dan proteksi concurrency LockService; penambahan input URL Apps Script dinamis di Modal Pengaturan index.html dengan tombol uji koneksi dan indikator status badge online; penyuntikan fungsi otomatis syncResultToGoogleSheets pada alur simpan riwayat kuis app.js; serta penyediaan konfigurasi vercel.json untuk routing bersih dan keamanan header di Vercel).
- **[2026-11-01] v2.6.0:** Implementasi Penuh Progressive Web App (PWA) & Offline Engine Mandiri (Penyediaan manifest.json lengkap dengan metadata aplikasi standalone, warna tema #4F46E5, dan ikon resolusi tinggi maskable; pembuatan Service Worker sw.js dengan strategi Stale-While-Revalidate untuk seluruh aset lokal kuis dan pengecualian cerdas API cloud; penyediaan ikon native icon.svg, icon-192.png, dan icon-512.png; pemasangan tombol pasang satu-sentuh #btn-install-pwa di header, hero banner, dan modal pengaturan dengan penanganan event beforeinstallprompt & appinstalled; serta dukungan menyeluruh untuk instalasi di Android, iOS Safari, dan Windows/MacOS desktop PC).
- **[2026-11-01] v2.7.0:** Rekonstruksi PWA Standar bhs-inggris-anak.vercel.app & Isolasi Total Database Cloud ke Studio Guru (Pembersihan total formulir teknis Database Cloud dari modal pengaturan siswa agar anak tidak bingung dan pemindahannya secara aman ke dalam Studio Guru terlindungi PIN 1234; migrasi berkas manifest ke manifest.webmanifest dengan display_override dan deklarasi eksplisit ikon maskable & any; pemisahan logika PWA ke modul tersendiri pwa.js; penyediaan tombol chip header .install-chip [ ⬇️ Pasang ] yang memicu dialog native 'Install app' Chrome/Edge secara instan; serta penyediaan popup ajakan pasang ramah anak dengan sistem tunda snooze 5 hari dan panduan visual 3 langkah untuk pengguna iOS Safari).
- **[2026-12-13] v3.2.0:** Perluasan Bank Soal 1.120 → 2.220 soal (55 topik baru di folder `bank-soal/`, satu topik tambahan untuk tiap kelas × mapel, termasuk P5 Kelas 5 yang sebelumnya kosong); format ringkas `[pertanyaan, [kunci, pengecoh...], pembahasan, tingkat]` dengan posisi kunci tersebar rata A/B/C/D; pemilih soal kini acak tanpa pengulangan sampai bank topik habis lalu diurutkan mudah → sedang → tantangan; perbaikan paket Koding & AI Kelas 5–6 yang tersembunyi (mapelId `koding` → `koding_ai`), ID soal ganda `kod6-*`, dan karakter π rusak; cache Service Worker naik ke `kuispintar-v3.2.0`.
- **[2026-12-19] v3.3.0:** Perbaikan UI/UX menyeluruh hasil audit: header ramping (Suara, Pengaturan, Profil) tanpa overflow di lebar 320–1920 px; menu atas mulai 1024 px; viewport tidak lagi memblokir zoom; beranda disusun ulang (hero ringkas + tombol "Main Sekarang" berbasis rekomendasi, mapel di layar pertama, satu Peta Petualangan sebagai pemilih kelas, cuplikan lencana); umpan balik jawaban ✓/✗, jam berhenti saat pembahasan dan disembunyikan untuk Kelas 1–2 mode Santai; halaman hasil satu tombol utama sesuai skor; kartu "Posisimu" dan nama ringkas di peringkat; statistik 1 kolom di HP dengan penjelasan data kosong; gerbang Orang Tua 2 digit; perbaikan lencana "Quiz Pertama" gratis, streak yang tidak reset, Mode Guru yang ikut terkunci kelas, ikon bendera di Windows, toast terpotong, notifikasi versi baru di kunjungan pertama; simulasi login Google dihapus; `manifest.json` duplikat dihapus, `.vercelignore` ditambahkan; cache Service Worker naik ke `kuispintar-v3.3.0`.
- **[2026-12-19] v3.4.0:** Sistem game (`game.js`): poin hanya untuk jawaban yang dipikirkan (< 0,9 detik = 0), main ulang tanpa kemajuan = 30% poin; bintang 0–3 per materi (40/70/90); Ujian Naik Kelas butuh 60% bintang kelas, lulus ≥ 80, 1 kali sehari; streak hanya dari kuis selesai; peringkat mingguan (reset Senin); jenis soal ketik angka & benar/salah; ronde perbaikan & Latihan Ulang berjarak 1/3/7/14 hari; pemilihan soal adaptif; Bantuan 50:50 & kesempatan kedua Kelas 1–2; sesi 5 soal & pilihan dibacakan untuk Kelas 1–2; misi harian + peti; bingkai/mahkota avatar & avatar dari lencana; link Tugas dan Tantang Teman; Mode Layar Kelas; tab Rekap Siswa; library PDF/Word/Excel dimuat sesuai kebutuhan; musik latar opsional; `Code.gs` v3.4.0 (verifikasi poin, batas 30 hasil/jam, kolom Poin Minggu Ini, aksi getRekap); `tools/audit-soal.js`; cache Service Worker `kuispintar-v3.4.0`.
- **[2026-12-19] v4.0.0:** Database dibuat ulang: spreadsheet baru (Ringkasan berumus, Siswa, Nilai, Rekap Mapel, Soal Guru + sheet teknis tersembunyi), tanpa JSON di sheet guru, tanggal asli, dropdown soal; `Migrasi.gs` (pindai → pindahkan → sinkron susulan, spreadsheet lama hanya dibaca, idempoten, perapian data ganda/tanpa kode/mapel/kelas/poin); daftar ulang idempoten; penulisan batch di akhir permintaan; perawatan malam otomatis; API tetap sama; cache Service Worker `kuispintar-v4.0.0`.
