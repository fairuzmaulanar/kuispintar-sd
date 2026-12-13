# RENCANA & SPESIFIKASI IMPLEMENTASI REVISI (revisi.md)
================================================================================
PROJEK       : KuisPintar SD — Media Pembelajaran Kurikulum Merdeka
REVISI BESAR : 
  1. Perbaikan Bug Kritis Timer Golden Challenge & Ujian Kenaikan Kelas (Countdown Enforced)
  2. Normalisasi Total Karakter Rusak (Mojibake UTF-8) pada Bank Soal data-soal.js
  3. Pemulihan Opsi Jawaban Pecahan & Rumus Matematika (Eliminasi Cacat cleanChoiceText)
  4. Proteksi Keamanan Mode Guru (PIN Gate) & Tabel Manajemen Soal Kustom (Edit & Hapus)
  5. Perbaikan Bug Persistensi Soal Kustom pada Paket Default (Safe LocalStorage Sync)
  6. Optimasi Layout Ekspor PDF (Auto-Wrap Bounding Box & Offline Guard Check)
  7. Perbaikan Kontras Teks Mode Gelap (Dark Mode Black-on-Black) & Canvas Chart Adaptif
  8. Dukungan 3 Opsi Pilihan Ganda (A, B, C) Khusus Fase A (Kelas 1–2 SD)
  9. Penggantian Dialog Browser prompt() & confirm() dengan Modal Interaktif Ramah Mobile
VERSI        : v2.3.0
STATUS       : SELESAI DITERAPKAN (PASSED)
TANGGAL      : 2026-10-31
AUTHOR       : ZettBOT by Zettbos (System Architect & Mentor)
================================================================================

### 1. LATAR BELAKANG & IDENTIFIKASI MASALAH

Berdasarkan audit menyeluruh pada aplikasi KuisPintar SD, ditemukan beberapa kelemahan kritis yang berdampak langsung pada reliabilitas sistem, pengalaman belajar siswa, dan keamanan data:
1. **Timer Bypass:** Sesi Golden Challenge (30 detik) dan Ujian Kenaikan Kelas (45 detik) gagal menjalankan hitung mundur jika pengguna memilih mode default 'santai', sehingga siswa dapat mengerjakan tanpa batas waktu.
2. **Teks Rusak (Mojibake):** Terdeteksi encoding ganda pada `data-soal.js` sehingga emoji apel, donat, pensil, pohon, dan tanda minus terbaca rusak dan dieja salah oleh Text-to-Speech (TTS).
3. **Kerusakan Opsi Matematika:** Fungsi `cleanChoiceText()` memotong pecahan (seperti `1 / 2` menjadi `1`) dan menghapus tanda kurung pada rumus matematika secara destruktif.
4. **Mode Guru Rentan & Tidak Ada Opsi Edit/Hapus:** Siswa dapat bebas mengakses Mode Guru tanpa verifikasi, dan guru tidak dapat melihat daftar, mengedit, atau menghapus soal kustom yang telah dibuat.
5. **Data Hilang saat Menambah Soal:** Penambahan butir soal baru pada paket bawaan tidak tersimpan permanen di `localStorage` karena filter ID yang keliru.
6. **Layout PDF Tumpang Tindih:** Kotak soal pada lembar kerja PDF diatur statis 22mm sehingga soal cerita panjang menabrak teks di bawahnya.
7. **Judul Modal Gelap di Dark Mode:** Inline style `color: #1E293B` pada judul modal menyebabkan teks tidak terbaca (hitam di atas hitam) saat Dark Mode aktif.

---

### 2. SOLUSI REKAYASA SISTEM & LANGKAH PERBAIKAN

#### A. MODUL ENGINE KUIS & TIMER (app.js)
- Pada `startQuizTimer()`, prioritaskan deteksi sesi aktif:
  * Jika `state.currentQuizSession.isGoldenChallenge === true` -> Wajib hitung mundur 30 detik per soal.
  * Jika `state.currentQuizSession.isPromotionExam === true` -> Wajib hitung mundur 45 detik per soal.
  * Sesi reguler baru mengikuti `state.settings.timerMode`.
- Pada `selectOptionAnswer()`, pastikan `clearInterval` dipanggil jika sesi countdown aktif, terlepas dari setting timer santai.
- Perbaiki `cleanChoiceText()` agar tidak memotong pecahan matematika (`/`) atau tanda kurung ekspresi sah; pembersihan hanya menargetkan label kunci yang tidak disengaja tanpa merusak konten.

#### B. NORMALISASI BANK SOAL (data-soal.js)
- Ganti seluruh karakter mojibake:
  * `ðŸ Ž` -> 🍎
  * `ðŸ  ` -> 🍏
  * `ðŸ ©` -> 🍩
  * `ðŸŒ³` -> 🌳
  * `âœ ï¸ ` -> ✏️
  * `âš½` -> ⚽
  * `ðŸ¥š` -> 🥚
  * `ðŸ ‰` -> 🍉
  * `Ã â‚¬` -> π
  * `cmÂ²` -> cm²
  * `2Â³` -> 2³
  * `â€“` -> –

#### C. KEAMANAN & MANAJEMEN MODE GURU (index.html & app.js)
- Pasang modal **Gerbang PIN Keamanan Guru** (PIN Default: `1234` atau verifikasi pendidik) sebelum membuka Mode Guru.
- Tambahkan antarmuka daftar tabel soal kustom guru dengan fitur **Edit** dan **Hapus (Delete)** agar guru memiliki kendali penuh atas bank soal.
- Perbaiki `saveNewCustomQuestion()` dan `loadCustomQuizzes()` sehingga mutasi soal pada paket bawaan maupun paket kustom tersimpan konsisten di `localStorage`.

#### D. AKSESIBILITAS DARK MODE & UI (index.html & style.css)
- Hapus seluruh inline style `color: #1E293B` pada elemen modal di `index.html` dan gunakan class CSS bertema (`--text-main` yang otomatis putih di Dark Mode).
- Sesuaikan warna teks canvas `drawStatsChart()` agar dinamis membaca atribut tema dan sediakan fallback aman untuk `ctx.roundRect()`.
- Ganti pemanggilan `prompt()` dan `confirm()` native dengan dialog modal UI interaktif yang konsisten di layar smartphone.

#### E. OPTIMASI GENERATOR PDF (app.js)
- Tambahkan perhitungan tinggi dinamis pada `downloadResultPDF()` berdasarkan panjang teks soal cerita dan pembahasan agar tidak ada teks yang saling menabrak.
- Sediakan guard check `typeof window.jspdf !== 'undefined'` dan berikan pesan ramah jika sistem sedang offline.

---

### 3. TABEL VERIFIKASI (SEBELUM VS SESUDAH)

| Modul | Kondisi Lama (v2.2.0) | Kondisi Baru (v2.3.0) | Status |
| :--- | :--- | :--- | :--- |
| **Timer Challenge** | Timer 30s bypass jika user mode santai | Countdown 30s (Golden) & 45s (Ujian) ditegakkan mutlak | Passed |
| **Encoding Soal** | Mojibake `ðŸ Ž`, `â€“`, `Ã â‚¬` | Unicode UTF-8 bersih 🍎, –, π, cm² | Passed |
| **Opsi Pecahan** | `1 / 2` dipotong jadi `1` | Pecahan & kurung matematika utuh 100% | Passed |
| **Keamanan Guru** | Tanpa PIN, terbuka untuk siswa | Dilindungi Gerbang PIN Pendidik | Passed |
| **Manajemen Guru** | Hanya Tambah Soal | Tambah, List, Edit, dan Hapus Soal | Passed |
| **Penyimpanan Guru** | Soal baru ke paket default hilang saat refresh | Tersimpan permanen dan idempoten di LocalStorage | Passed |
| **Dark Mode Modal** | Judul modal hitam di atas hitam | Teks putih kontras tinggi & terbaca jelas | Passed |
| **PDF Auto-Wrap** | Kotak kaku 22mm teks tabrakan | Tinggi fleksibel dinamis anti-tumpang tindih | Passed |

================================================================================
REVISI v2.4.0 : DUAL-ROLE GATING & ROLE ISOLATION (MODE ANAK VS MODE GURU)
STATUS        : SELESAI DITERAPKAN (PASSED)
TANGGAL       : 2026-11-01
AUTHOR        : ZettBOT by Zettbos (System Architect & Mentor)
================================================================================

### 1. PERMINTAAN PENGGUNA & ANALISIS ARSITEKTUR
- **Kebutuhan Pengguna:**
  Sebelum masuk menu utama, harus ada pilihan peran antara **Mode Anak** dan **Mode Guru** untuk membedakan akses pengguna.
  * Jika memilih **Mode Anak**: Mode Guru dikunci (siswa tidak boleh menyusup ke pengaturan soal).
  * Jika memilih **Mode Guru**: Mode Anak dikunci dan pengguna di Mode Guru **tidak bisa mencoba/memilih/menjawab soal kuis** (mencegah data skor & leaderboard siswa terkontaminasi).

### 2. RANCANGAN SISTEM & LOGIKA ALUR KERJA (USER FLOW)
1. **Layar Pemilihan Peran Awal (`#modal-role-selector`):**
   - Muncul otomatis saat aplikasi dimuat jika peran belum dipilih atau pengguna menekan tombol "Ganti Peran".
   - Menyajikan 2 Kartu Interaktif Ceria & Profesional:
     * **🎒 Mode Siswa (Anak):** "Belajar & Bermain Kuis, Kumpulkan Bintang, Naik Level, dan Raih Juara!"
     * **👨‍🏫 Mode Guru (Pendidik):** "Kelola Bank Soal, Tambah Materi Kustom, Impor File, dan Cetak Lembar Kerja." (Dilindungi PIN: `1234`).
2. **Isolasi Mode Anak (Child Mode Active):**
   - Dashboard siswa aktif penuh.
   - Tombol "Mode Guru" di header dan navigasi bawah diberi ikon 🔒.
   - Jika diklik, memanggil modal verifikasi PIN: *"Mode Guru Terkunci. Masukkan PIN Pendidik untuk beralih peran."*
3. **Isolasi Mode Guru (Teacher Mode Active):**
   - Header menampilkan status *"👨‍🏫 Mode Guru Aktif"* dengan tombol *"🔄 Beralih ke Mode Anak"*.
   - Ruang kerja berfokus pada Studio Guru (Manajemen Bank Soal & Lembar Kerja).
   - **Kunci Mutlak Arena Menjawab Kuis:**
     * Tombol "Mulai Kuis" pada kartu topik dinonaktifkan (disabled) / diubah menjadi tombol *"👁️ Pratinjau Soal & Pembahasan"* yang hanya menampilkan butir soal tanpa mekanisme input jawaban/skor.
     * Jika ada pemanggilan fungsi pengerjaan kuis (`startQuizSession`), sistem langsung memblokir dengan toast: *"Mode Guru aktif: Arena menjawab kuis khusus untuk Siswa. Guru hanya dapat melihat pratinjau soal."*
     * Riwayat, skor kuis, dan leaderboard tidak akan terkontaminasi oleh akun pendidik.
4. **Persistensi State:**
   - Disimpan di `localStorage` dengan key `kuispintar_active_role` ('student' | 'teacher').
   - Tombol "🔄 Ganti Mode" selalu dapat diakses di Header/Pengaturan.

### 3. TABEL VERIFIKASI RENCANA v2.4.0

| Fitur | Kondisi Saat Ini (v2.3.0) | Kondisi Baru (v2.4.0) | Target Status |
| :--- | :--- | :--- | :---: |
| **Splash Role Gate** | Langsung masuk Dashboard Siswa tanpa pilihan peran | Layar pilihan peran (Anak / Guru) sebelum masuk menu utama | Passed |
| **Kunci Mode Guru** | Tombol selalu ada, dilindungi PIN modal | Mode Guru terkunci total & berlabel 🔒 di Mode Anak | Passed |
| **Kunci Mode Anak** | Tidak ada isolasi guru (guru bisa ikut main kuis) | Arena menjawab kuis dikunci total untuk Guru (Pratinjau Only) | Passed |
| **Peralihan Peran** | Belum ada mekanisme switch role global | Tombol "🔄 Ganti Peran" di header & modal pemilihan peran fleksibel | Passed |

================================================================================
REVISI v2.4.1 : PENYEMBUNYIAN TOTAL AKSES GURU DI MODE SISWA & ERGONOMI MOBILE
STATUS        : SELESAI DITERAPKAN (PASSED)
TANGGAL       : 2026-11-01
AUTHOR        : ZettBOT by Zettbos (System Architect & Mentor)
================================================================================

### 1. PERMINTAAN PENGGUNA & ANALISIS ERGONOMI
- **Permintaan Pengguna:**
  1. Jika memilih **Mode Siswa**, maka tombol/akses **Mode Guru TIDAK DITAMPILKAN SAMA SEKALI** di dashboard maupun navigasi (bersih 100% dari pandangan anak).
  2. Sesuaikan tampilan **Mobile (HP)** agar tombol-tombol tidak bertabrakan, tidak ada overflow horizontal, dan tetap nyaman/enak dilihat pada layar kecil.

### 2. RANCANGAN SISTEM & LOGIKA ALUR KERJA (USER FLOW)
1. **Penyembunyian Total Mode Guru pada Mode Siswa (`role === 'student'`):**
   - Di desktop nav: `#nav-teacher-btn` diatur `display: none`.
   - Di mobile bottom nav: `#mobile-nav-teacher-btn` diatur `display: none`.
   - Di dashboard: banner `#teacher-mode-banner` diatur `display: none`.
   - Anak tidak melihat opsi guru sama sekali di alur belajar harian mereka.
2. **Kemunculan Mode Guru hanya saat Mode Pendidik Aktif (`role === 'teacher'`):**
   - Di desktop nav: `#nav-teacher-btn` muncul sebagai `📚 Studio Guru` (`display: inline-flex`).
   - Di mobile bottom nav: `#mobile-nav-teacher-btn` muncul sebagai `📚 Studio` (`display: flex`).
   - Di dashboard: `#teacher-mode-banner` muncul memberikan pintasan studio guru dan tombol kembali ke mode anak.
3. **Pintu Masuk Pendidik yang Aman:**
   - Melalui tombol badge peran di header (`#btn-switch-role`) atau menu Pengaturan (`#modal-settings`): klik "Ganti Peran", pilih Mode Guru, dan masukkan PIN `1234`.
4. **Optimasi Ergonomi Antarmuka Mobile (Anti-Collision & Sleek):**
   - **Mobile Bottom Nav:** Saat mode siswa aktif, nav hanya berisi 5 item seimbang (20% lebar per tombol: Beranda, Riwayat, Peringkat, Statistik, Orang Tua). Spasi lega, anti-tumpang tindih teks.
   - **Header Mobile:** Pada layar HP ($\le 480\text{px}$), badge peran menampilkan ikon rapi `🎒` / `👨‍🏫` tanpa teks panjang agar brand logo dan tombol profil tidak terdesak ke tepi layar.

### 3. TABEL VERIFIKASI RENCANA v2.4.1

| Fitur | Kondisi Lama (v2.4.0) | Kondisi Baru (v2.4.1) | Target Status |
| :--- | :--- | :--- | :---: |
| **Navigasi Mode Guru (Siswa)** | Tampil dengan ikon gembok `🔒 Mode Guru` | **Disembunyikan Total (display: none)** | Passed |
| **Mobile Bottom Nav (Siswa)** | 6 item berdesakan di layar HP | **5 item proporsional & lega (anti-tabrakan)** | Passed |
| **Header Mobile ($\le 480\text{px}$)** | Teks badge peran berisiko mendesak chip profil | **Icon-only compact pill rapi & elegan** | Passed |
| **Pintu Beralih Peran** | Hanya via klik badge peran | **Badge header + opsi di Modal Pengaturan** | Passed |

================================================================================
REVISI v2.5.0 : INTEGRASI DATABASE CLOUD GOOGLE APPS SCRIPT & KONFIGURASI VERCEL
STATUS        : SELESAI DITERAPKAN (PASSED)
TANGGAL       : 2026-11-01
AUTHOR        : ZettBOT by Zettbos (System Architect & Mentor)
================================================================================

### 1. PERMINTAAN PENGGUNA & ARSITEKTUR HYBRID
- **Kebutuhan Pengguna:**
  Menghubungkan aplikasi web ke Google Apps Script sebagai database Google Sheets anti-ribet & anti-salah, serta menyiapkan konfigurasi deployment ke GitHub dan Vercel.
- **Solusi Arsitektur:**
  1. Berkas backend [`Code.gs`](file:///c:/Users/lenovo/.gemini/antigravity-ide/KuisSD/Code.gs) dibuat dengan fitur **Auto-Provisioning Sheet & Headers** (`HasilKuis`, `PeringkatSiswa`, `BankSoalKustom`), proteksi concurrency `LockService`, ID sekuensial, dan endpoint REST API (`doPost` & `doGet`).
  2. Berkas konfigurasi cloud [`vercel.json`](file:///c:/Users/lenovo/.gemini/antigravity-ide/KuisSD/vercel.json) dibuat untuk rute bersih (*cleanUrls*) dan proteksi keamanan HTTP headers.
  3. Form input URL Web App Google Apps Script disematkan ke dalam antarmuka pengaturan [`index.html`](file:///c:/Users/lenovo/.gemini/antigravity-ide/KuisSD/index.html) lengkap dengan badge status koneksi online (`Terhubung 🟢`).
  4. Fungsi otomatisasi sinkronisasi skor `syncResultToGoogleSheets()` disuntikkan ke dalam alur penyimpanan riwayat [`app.js`](file:///c:/Users/lenovo/.gemini/antigravity-ide/KuisSD/app.js) dengan proteksi `no-cors` dan fallback offline.

### 2. TABEL VERIFIKASI v2.5.0

| Fitur | Kondisi Lama (v2.4.1) | Kondisi Baru (v2.5.0) | Status |
| :--- | :--- | :--- | :---: |
| **Backend Engine Code.gs** | Belum tersedia | Siap pakai, auto-create sheet & header, concurrency lock | Passed |
| **Konfigurasi Vercel** | Belum ada vercel.json | vercel.json siap deploy dengan cleanUrls & security headers | Passed |
| **Input URL Cloud di UI** | Harus edit kode manual | Tersedia input URL di Modal Pengaturan + tombol tes ping | Passed |
| **Sinkronisasi Skor Kuis** | Hanya tersimpan di LocalStorage lokal | Otomatis terkirim ke Google Sheets guru saat online | Passed |

================================================================================
REVISI v2.6.0 : PROGRESSIVE WEB APP (PWA) SUPPORT & OFFLINE ENGINE
STATUS        : SELESAI DITERAPKAN (PASSED)
TANGGAL       : 2026-11-01
AUTHOR        : ZettBOT by Zettbos (System Architect & Mentor)
================================================================================

### 1. PERMINTAAN PENGGUNA & ARSITEKTUR PWA
- **Kebutuhan Pengguna:**
  Membuat aplikasi agar dapat diunduh/dipasang (*install as app*) langsung ke layar utama HP (Android, iPhone/iPad) dan komputer/laptop PC (Windows, MacOS, ChromeOS) layaknya aplikasi native tanpa harus melalui Google Play Store / App Store.
- **Komponen Arsitektur PWA:**
  1. **Web App Manifest (`manifest.json`):** Berisi metadata nama aplikasi, warna tema, display mode (`standalone`), dan ikon resolusi tinggi (192px, 512px, SVG maskable).
  2. **Service Worker (`sw.js`):** Mengelola cache offline otomatis dengan strategi *Stale-While-Revalidate* sehingga kuis tetap bisa dimainkan meskipun tanpa koneksi internet (WiFi sekolah mati/kuota habis).
  3. **Ikon Aplikasi Resolusi Tinggi (`icon-192.png`, `icon-512.png`, `icon.svg`):** Ikon modern anti-pecah yang muncul di beranda HP dan desktop PC.
  4. **Tombol Pasang Aplikasi Interaktif (`#btn-install-pwa`):** Menangkap event `beforeinstallprompt` dan memunculkan tombol sentuh satu-klik *"📲 Pasang Aplikasi"* di header & hero banner.
  5. **Dukungan Penuh iOS Safari:** Meta tags `apple-mobile-web-app-capable`, `apple-touch-icon`, dan panduan *"Add to Home Screen"* untuk pengguna iPhone/iPad.

### 2. TABEL VERIFIKASI v2.6.0

| Komponen | Kondisi Lama (v2.5.0) | Target Kondisi Baru (v2.6.0) | Status |
| :--- | :--- | :--- | :---: |
| **Manifest PWA** | Belum ada manifest.json | manifest.json lengkap (standalone, theme #4F46E5) | Passed |
| **Offline Service Worker** | Belum ada Service Worker | sw.js aktif, cache-first kuis offline 100% | Passed |
| **Ikon App Native** | Hanya favicon emoji bawaan | Ikon resmi 192px & 512px maskable PNG & SVG | Passed |
| **Prompt Install 1-Klik** | Mengandalkan menu peramban | Tombol `📲 Pasang Aplikasi` otomatis muncul di web | Passed |
| **Dukungan PC & HP** | Hanya bisa dibuka via tab browser | Terpasang sebagai aplikasi mandiri di Windows/Android/iOS | Passed |

================================================================================
REVISI v2.7.0 : PWA NATIVE DIALOG (REFERENSI BHS-INGGRIS-ANAK) & PEMINDAHAN DATABASE CLOUD
STATUS        : SELESAI DITERAPKAN (PASSED)
TANGGAL       : 2026-11-01
AUTHOR        : ZettBOT by Zettbos (System Architect & Mentor)
================================================================================

### 1. PERMINTAAN PENGGUNA & ANALISIS TANGKAPAN LAYAR
- **Masalah 1 (Pengaturan Aplikasi):**
  Pada `#modal-settings`, masih terdapat kolom teknis *Database Cloud (Google Apps Script)*. Siswa yang membuka pengaturan menjadi bingung ("karena siswa tidak tahu apa apa").
  *Solusi Rekayasa:* Hapus total form Database Cloud dari pengaturan aplikasi umum siswa, dan pindahkan konfigurasinya secara aman ke dalam **Mode Guru / Studio Guru (`#modal-teacher`)** yang terproteksi PIN `1234`. Siswa tidak akan pernah melihat URL teknis, namun skor kuis tetap otomatis tersinkron ke spreadsheet saat guru telah mengisi URL.

- **Masalah 2 (Pengalaman PWA Standar bhs-inggris-anak.vercel.app):**
  Pengguna menginginkan pengalaman instalasi PWA yang persis seperti pada web percontohan `https://bhs-inggris-anak.vercel.app/` (gambar 2):
  1. Tombol pasang di header berformat chip minimalis `[ ⬇️ Pasang ]` (`.install-chip`) yang otomatis tersembunyi jika aplikasi sudah terpasang.
  2. Dialog instalasi native browser (Chrome/Edge "Install app: Access this site in a dedicated window on your computer") langsung terbuka saat tombol pasang diklik.
  3. Pop-up edukatif ramah anak (`.pwa-install`) dengan ilustrasi ikon, tombol "Pasang Sekarang" & "Nanti saja" (dengan memori tunda/snooze pintar 5 hari agar tidak mengganggu anak), serta panduan 3 langkah khusus iOS Safari.
  4. Berkas manifest menggunakan `manifest.webmanifest` dengan standar PWA modern (`display_override`, `maskable icons`, dan `launch_handler`).

---

### 2. SOLUSI TEKNIS & RENCANA EKSEKUSI

#### A. PEMINDAHAN DATABASE CLOUD KE MODE GURU
1. **Pembersihan `index.html`:**
   - Hapus blok form `🌐 Database Cloud (Google Apps Script)` dan blok `📲 Aplikasi Mandiri (PWA)` dari `#modal-settings`.
   - Tambahkan tab navigasi baru di dalam `#modal-teacher`: `🌐 Database Cloud` dan kartu pengaturan spreadsheet guru yang rapi, lengkap dengan input URL `/exec`, tombol `Simpan & Tes Koneksi 🚀`, dan badge status online.
2. **Penyesuaian `app.js`:**
   - Arahkan fungsi `saveAndTestCloudUrl()` membaca input dari elemen baru di Studio Guru (`#input-appscript-teacher-url`).
   - Nilai tersimpan tetap di `localStorage` (`kuispintar_appscript_url`) sehingga fungsi `syncResultToGoogleSheets()` tetap bekerja otomatis di latar belakang saat kuis siswa selesai.

#### B. REKONSTRUKSI PWA MENGIKUTI STANDAR BHS-INGGRIS-ANAK
1. **Penyediaan `manifest.webmanifest`:**
   - Menyertakan konfigurasi `display_override: ["window-controls-overlay", "standalone", "minimal-ui"]`, `id: "/"`, `categories: ["education", "kids", "games"]`, dan ikon `any` serta `maskable` 192px & 512px.
2. **Penyediaan Modul `pwa.js` Mandiri:**
   - Memisahkan engine PWA ke dalam berkas tersendiri `pwa.js` agar bersih dan modular.
   - Mengadopsi arsitektur dari referensi:
     * Deteksi aplikasi terpasang (`isInstalled()`) untuk menyembunyikan chip instalasi jika sudah dijalankan sebagai PWA.
     * Penanganan event `beforeinstallprompt` untuk mengaktifkan tombol `[data-pwa-install]`.
     * Eksekutor `acceptInstall()` yang langsung memanggil `promptEvent.prompt()` untuk memicu modal dialog native Chrome seperti pada gambar 2.
     * Komponen dialog pop-up ramah anak (`.pwa-install`) dengan sistem tunda (*snooze* 5 hari) dan panduan 3-langkah khusus iOS Safari.
3. **Penyelarasan Tampilan di `index.html` & `style.css`:**
   - Ganti tombol pasang header lama dengan `.install-chip` `[ ⬇️ Pasang ]` (`data-pwa-install hidden`).
   - Tambahkan styling pop-up `.pwa-install`, `.pwa-install-head`, `.pwa-install-steps`, dan tombol candy ramah anak di `style.css`.

---

### 3. TABEL VERIFIKASI v2.7.0

| Komponen | Kondisi Lama (v2.6.0) | Target Kondisi Baru (v2.7.0) | Status |
| :--- | :--- | :--- | :---: |
| **Pengaturan Siswa (`#modal-settings`)** | Ada input teknis Database Cloud | **100% Bersih dari Database Cloud (Hanya Timer, Tema, & Peran)** | **Passed** |
| **Pengaturan Guru (`#modal-teacher`)** | Belum ada pengaturan Cloud | **Tersedia Tab Khusus Cloud Database Spreadsheet (Aman PIN 1234)** | **Passed** |
| **Format Manifest PWA** | `manifest.json` standar dasar | **`manifest.webmanifest` modern (display_override & maskable icon)** | **Passed** |
| **Tombol Pasang Header** | Tombol hijau statis | **`.install-chip` `[ ⬇️ Pasang ]` persis bhs-inggris-anak** | **Passed** |
| **Native Chrome Install Dialog** | Prompt standar belum memicu pop-up native | **Memicu dialog native "Install app" Chrome/Edge 100% persis gambar 2** | **Passed** |
| **Pop-up Ramah Anak (PWA)** | Belum ada pop-up floating | **Pop-up edukatif dengan snooze 5 hari & panduan iOS Safari** | **Passed** |
| **Arsitektur Kode PWA** | Menyatu di `app.js` | **Modular terpisah di `pwa.js`** | **Passed** |







