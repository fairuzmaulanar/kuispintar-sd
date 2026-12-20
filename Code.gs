/**
 * ==============================================================================
 * KuisPintar SD — Server & Database (Code.gs) v4.0.0
 * Google Apps Script sebagai REST API JSON untuk aplikasi di Vercel.
 * ==============================================================================
 *
 * ISI SPREADSHEET DATABASE (dibuat otomatis oleh langkah1_SiapkanDatabase):
 *   Ringkasan    → angka penting, rekap per kelas & mapel, 10 siswa teratas, 10 kuis terakhir
 *   Siswa        → 1 baris = 1 siswa (kode, nama, kelas, poin, rata-rata, terakhir aktif)
 *   Nilai        → 1 baris = 1 kuis yang dikerjakan
 *   Rekap Mapel  → 1 baris = 1 siswa × 1 mata pelajaran (dasar papan peringkat)
 *   Soal Guru    → soal buatan guru; boleh juga diketik langsung di sheet ini
 *   _Jawaban, _Profil, _Sistem → sheet teknis (disembunyikan), jangan diubah
 *
 * FUNGSI YANG DIJALANKAN DARI EDITOR (pilih nama fungsi di atas → Jalankan):
 *   langkah1_SiapkanDatabase    membuat spreadsheet database baru (aman diulang)
 *   langkah2_PindaiDataLama     [Migrasi.gs] memeriksa data lama, TIDAK menulis apa pun
 *   langkah3_PindahkanDataLama  [Migrasi.gs] memindahkan data lama (aman diulang)
 *   langkah5_SinkronSusulan     [Migrasi.gs] memindahkan nilai yang masuk ke data lama
 *                               setelah langkah 3 (dijalankan sesudah deployment baru)
 *   alat_HitungUlang            menghitung ulang poin, rata-rata & rekap dari sheet Nilai
 *   alat_CekServer              uji baca cepat (tidak menulis data)
 *   alat_LinkDatabase           menampilkan link spreadsheet database
 *   alat_TampilkanKunciGuru / alat_GantiKunciGuru
 *   perawatanHarian             berjalan otomatis setiap malam (dipasang oleh langkah 1)
 *   Fungsi yang namanya diakhiri garis bawah (_) adalah bagian dalam; tidak tampil di menu.
 *
 * API (sama dengan v3, jadi aplikasi di HP tidak perlu diubah):
 *   GET  ?action=ping | bootstrap&kode=&qh=&lh= | getStudent&kode= | getLeaderboard | getQuestions
 *   POST body JSON (Content-Type text/plain) { action, ... }
 *        registerStudent | saveProgress | saveResult | batch
 *        checkTeacherKey | saveQuestions | deleteQuestions | getRekap   (wajib teacherKey)
 *   Semua respons: { success: true|false, message?, ... }
 *
 * BARU DI v4.0.0:
 *   - Database pindah ke spreadsheet BARU yang rapi. Spreadsheet lama tidak diubah
 *     (tetap jadi cadangan) dan datanya dipindahkan lewat Migrasi.gs.
 *   - Sheet guru berisi data yang bisa dibaca langsung (tanpa JSON); data teknis disembunyikan.
 *   - Tanggal tersimpan sebagai tanggal sungguhan (bisa diurutkan & difilter).
 *   - Daftar ulang dari HP yang sama tidak lagi membuat siswa ganda.
 *   - Penulisan dikumpulkan dan ditulis sekaligus di akhir permintaan (lebih cepat).
 *   - Perawatan otomatis tiap malam: hitung ulang rekap & rapikan rincian jawaban lama.
 */

// ==============================================================================
// 0. PENGATURAN
// ==============================================================================
var APP_VERSION = '4.0.0';
var SKEMA_VERSI = '4';

var PROPS = {
  DB_ID: 'DB_SPREADSHEET_ID',        // spreadsheet database v4 (dibuat langkah 1)
  SUMBER_ID: 'SPREADSHEET_LAMA_ID',  // spreadsheet lama (hanya dibaca saat migrasi)
  TEACHER_KEY: 'TEACHER_KEY',
  PID_SALT: 'PID_SALT'
};

var LIMITS = {
  MAX_BODY: 300000,          // batas ukuran body POST (karakter)
  MAX_CELL: 45000,           // batas aman isi sel (limit Sheets 50.000)
  MAX_BATCH: 25,             // item per batch
  HISTORY_RETURN: 40,        // riwayat yang dikembalikan saat masuk dengan kode
  DETAIL_RETURN: 10,         // ...yang disertai rincian jawaban
  DETAIL_KEEP: 10,           // rincian jawaban yang disimpan per siswa (perawatan malam)
  LB_MAX_STUDENTS: 500,      // ≤ 500 siswa: semua dikirim (peringkat 100% akurat)
  LB_TOP_PER_KELAS: 40,      // bila lebih: 40 terbaik tiap kelas...
  LB_TOP_PER_GROUP: 15,      // ...ditambah 15 terbaik tiap kelas+mapel
  LB_LEGACY_MAX: 600,        // getLeaderboard (aplikasi versi lama)
  LB_CACHE_SEC: 300,         // dihapus otomatis setiap ada nilai baru
  Q_CACHE_SEC: 300,          // soal yang diketik langsung di sheet muncul ≤ 5 menit
  CACHE_CHUNK: 45000,        // potongan cache (batas CacheService 100 KB per nilai)
  MAX_RESULTS_PER_HOUR: 30,  // hasil kuis berpoin per siswa per jam (anti-spam)
  MIN_SEC_PER_ANSWER: 1.5,   // rata-rata lebih cepat dari ini = tebak asal → poin 0
  MAX_POIN_KUIS: 200,        // poin maksimal satu kuis
  REKAP_RETURN: 3000         // baris rekap maksimal untuk Studio Guru
};

var CACHE_KEYS = { LB: 'kp4_lb', Q: 'kp4_q' };
var KODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // tanpa I, L, O, 0, 1 (mudah tertukar)

var FMT = {
  date: 'dd/mm/yyyy hh:mm',
  day: '@',
  int: '0',
  num: '#,##0',
  avg: '0.0',
  text: '@',
  json: '@'
};

/** Mata pelajaran baku: [ID Mapel, Nama Mapel] — sama dengan aplikasi. */
var MAPEL = [
  ['matematika', 'Matematika'],
  ['bindonesia', 'Bahasa Indonesia'],
  ['binggris', 'Bahasa Inggris'],
  ['ipas', 'IPAS (Sains & Sosial)'],
  ['pancasila', 'Pendidikan Pancasila'],
  ['pai', 'Pendidikan Agama & Budi Pekerti'],
  ['pjok', 'PJOK'],
  ['senibudaya', 'Seni dan Budaya'],
  ['koding_ai', 'Koding & AI'],
  ['mulok', 'Muatan Lokal']
];

/** Jenis kuis: kode di aplikasi → tulisan di sheet Nilai. */
var JENIS = {
  reguler: 'Latihan',
  golden: 'Golden Challenge',
  ujian: 'Ujian Naik Kelas',
  ulang: 'Latihan Ulang',
  tugas: 'Tugas Guru',
  tantang: 'Tantangan Teman'
};

var TINGKAT = ['mudah', 'sedang', 'tantangan'];
var STATUS_SOAL = ['aktif', 'nonaktif', 'dihapus'];

// ------------------------------------------------------------------------------
// STRUKTUR SHEET
// Kolom: [kunci, judul, tipe, lebar, { tech: kolom teknis (judul abu-abu), note }]
// Tipe : text | int | num (angka, tampil bulat) | avg (rata-rata, 1 desimal) | date (tanggal+jam) | day | json
// Kolom dibaca berdasarkan JUDUL. Kolom tambahan milik guru di kanan tidak diganggu.
// ------------------------------------------------------------------------------
var T = {
  SISWA: {
    name: 'Siswa', color: '#047857', freezeCols: 2,
    cols: [
      ['kode', 'Kode Siswa', 'text', 95, { note: 'Kode untuk masuk di HP lain. Dibuat otomatis.' }],
      ['nama', 'Nama Siswa', 'text', 180],
      ['sekolah', 'Sekolah', 'text', 170],
      ['kelas', 'Kelas', 'int', 60],
      ['avatar', 'Avatar', 'text', 80],
      ['level', 'Level', 'int', 60],
      ['poin', 'Total Poin', 'num', 85, { note: 'Poin kuis yang diakui server (sama dengan papan peringkat). XP di aplikasi bisa lebih besar karena bonus misi dan lencana.' }],
      ['poinMinggu', 'Poin Minggu Ini', 'num', 110, { note: 'Mulai dari 0 setiap Senin.' }],
      ['jumlahKuis', 'Jumlah Kuis', 'int', 90],
      ['rata', 'Rata-rata Nilai', 'avg', 110],
      ['bintang', 'Bintang', 'int', 70, { note: 'Jumlah bintang materi (0–3 per materi).' }],
      ['streak', 'Streak (hari)', 'int', 95],
      ['lencana', 'Lencana', 'int', 70],
      ['terdaftar', 'Terdaftar', 'date', 125],
      ['aktif', 'Terakhir Aktif', 'date', 125],
      ['minggu', 'Minggu Poin', 'day', 95, { tech: true, note: 'Kolom teknis: hari Senin dari minggu "Poin Minggu Ini".' }]
    ]
  },
  NILAI: {
    name: 'Nilai', color: '#4338CA', freezeCols: 3,
    cols: [
      ['waktu', 'Waktu', 'date', 125],
      ['kode', 'Kode Siswa', 'text', 95],
      ['nama', 'Nama Siswa', 'text', 170],
      ['kelas', 'Kelas', 'int', 55],
      ['sekolah', 'Sekolah', 'text', 150],
      ['mapel', 'Mata Pelajaran', 'text', 170],
      ['materi', 'Materi', 'text', 220],
      ['jenis', 'Jenis', 'text', 125],
      ['nilai', 'Nilai', 'num', 60],
      ['benar', 'Benar', 'int', 60],
      ['salah', 'Salah', 'int', 60],
      ['durasi', 'Durasi (detik)', 'int', 95],
      ['poin', 'Poin', 'num', 60],
      ['bintang', 'Bintang', 'int', 65],
      ['modeTimer', 'Mode Waktu', 'text', 90],
      ['id', 'ID Hasil', 'text', 150, { tech: true }],
      ['mapelId', 'ID Mapel', 'text', 90, { tech: true }],
      ['paketId', 'ID Paket', 'text', 160, { tech: true }],
      ['kelasSoal', 'Kelas Soal', 'int', 80, { tech: true, note: 'Kolom teknis: kelas dari paket soal yang dikerjakan.' }],
      ['waktuPerangkat', 'Waktu di Perangkat', 'text', 175, { tech: true }]
    ]
  },
  REKAP: {
    name: 'Rekap Mapel', color: '#B45309', freezeCols: 2,
    note: 'Dihitung otomatis dari sheet Nilai. Tidak perlu diubah.',
    cols: [
      ['kode', 'Kode Siswa', 'text', 95],
      ['nama', 'Nama Siswa', 'text', 170],
      ['kelas', 'Kelas', 'int', 55],
      ['sekolah', 'Sekolah', 'text', 150],
      ['mapel', 'Mata Pelajaran', 'text', 170],
      ['jumlah', 'Jumlah Kuis', 'int', 90],
      ['rata', 'Rata-rata Nilai', 'avg', 105],
      ['terbaik', 'Nilai Terbaik', 'num', 95],
      ['poin', 'Total Poin', 'num', 85],
      ['poinMinggu', 'Poin Minggu Ini', 'num', 110],
      ['terakhir', 'Terakhir Main', 'date', 125],
      ['kunci', 'Kunci Rekap', 'text', 170, { tech: true }],
      ['mapelId', 'ID Mapel', 'text', 90, { tech: true }],
      ['minggu', 'Minggu Poin', 'day', 95, { tech: true }]
    ]
  },
  SOAL: {
    name: 'Soal Guru', color: '#92400E', freezeCols: 0,
    cols: [
      ['kelas', 'Kelas', 'int', 55],
      ['mapel', 'Mata Pelajaran', 'text', 170],
      ['materi', 'Judul Materi', 'text', 180],
      ['pertanyaan', 'Pertanyaan', 'text', 320],
      ['a', 'Pilihan A', 'text', 150],
      ['b', 'Pilihan B', 'text', 150],
      ['c', 'Pilihan C', 'text', 150],
      ['d', 'Pilihan D', 'text', 150],
      ['kunci', 'Kunci', 'text', 60, { note: 'Huruf jawaban benar: A, B, C, atau D.' }],
      ['pembahasan', 'Pembahasan', 'text', 260],
      ['kesulitan', 'Tingkat', 'text', 90],
      ['status', 'Status', 'text', 85, { note: 'aktif = tampil di HP siswa. nonaktif/dihapus = disembunyikan.' }],
      ['penulis', 'Dibuat Oleh', 'text', 130],
      ['diubah', 'Diubah', 'date', 125],
      ['id', 'ID Soal', 'text', 140, { tech: true }],
      ['paketId', 'ID Paket', 'text', 170, { tech: true }],
      ['mapelId', 'ID Mapel', 'text', 90, { tech: true }],
      ['fase', 'Fase', 'text', 50, { tech: true }],
      ['deskripsi', 'Deskripsi Materi', 'text', 220, { tech: true }]
    ]
  },
  JAWABAN: {
    name: '_Jawaban', color: '#64748B', hidden: true, light: ['id', 'kode', 'waktu'],
    cols: [
      ['id', 'ID Hasil', 'text', 150],
      ['kode', 'Kode Siswa', 'text', 95],
      ['waktu', 'Waktu', 'date', 125],
      ['detail', 'Rincian Jawaban (JSON)', 'json', 400]
    ]
  },
  PROFIL: {
    name: '_Profil', color: '#64748B', hidden: true,
    cols: [
      ['kode', 'Kode Siswa', 'text', 95],
      ['perangkat', 'ID Perangkat', 'text', 130],
      ['profil', 'Profil Aplikasi (JSON)', 'json', 400],
      ['diperbarui', 'Diperbarui', 'date', 125]
    ]
  },
  SISTEM: {
    name: '_Sistem', color: '#64748B', hidden: true,
    cols: [
      ['kunci', 'Kunci', 'text', 190],
      ['nilai', 'Nilai', 'text', 260],
      ['ket', 'Keterangan', 'text', 380]
    ]
  }
};

var RINGKASAN = { name: 'Ringkasan', color: '#0F766E' };
var LAPORAN_MIGRASI = 'Laporan Migrasi';
var URUTAN_SHEET = [RINGKASAN.name, T.SISWA.name, T.NILAI.name, T.REKAP.name, T.SOAL.name, LAPORAN_MIGRASI,
  T.JAWABAN.name, T.PROFIL.name, T.SISTEM.name];

// Simpanan sementara selama SATU eksekusi
var MEMO = null;
function resetMemo_() {
  MEMO = { ss: null, tables: {}, props: {}, pids: {} };
}
resetMemo_();

// ==============================================================================
// 1. PINTU MASUK API
// ==============================================================================
function doGet(e) {
  resetMemo_();
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var action = p.action || 'ping';
    switch (action) {
      case 'ping':
        return json_({
          success: true,
          app: 'KuisPintar SD Backend API',
          version: APP_VERSION,
          database: Boolean(prop_(PROPS.DB_ID)),
          serverTime: new Date().toISOString()
        });
      case 'bootstrap': return json_(apiBootstrap_(p));
      case 'getStudent': return json_(apiGetStudent_(p.kode));
      case 'getLeaderboard': return json_(apiGetLeaderboard_(p.kode));
      case 'getQuestions': return json_(apiGetQuestions_());
      default: return json_({ success: false, message: 'Aksi tidak dikenali: ' + action });
    }
  } catch (err) {
    return json_({ success: false, message: 'Kesalahan server: ' + err.message });
  }
}

function doPost(e) {
  resetMemo_();
  var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '';
  if (raw.length > LIMITS.MAX_BODY) {
    return json_({ success: false, retry: false, message: 'Data terlalu besar.' });
  }

  var body;
  try {
    body = JSON.parse(raw || '{}');
  } catch (parseErr) {
    return json_({ success: false, retry: false, message: 'Format JSON tidak valid.' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return json_({ success: false, retry: true, message: 'Server sedang sibuk. Coba lagi sebentar.' });
  }

  try {
    var result;
    if (body.action === 'batch') {
      var items = Array.isArray(body.items) ? body.items.slice(0, LIMITS.MAX_BATCH) : [];
      var results = items.map(function (item) {
        try {
          return handleAction_(item || {});
        } catch (itemErr) {
          return { success: false, retry: true, message: 'Kesalahan server: ' + itemErr.message };
        }
      });
      result = { success: true, results: results };
    } else {
      result = handleAction_(body);
    }
    simpanSemua_(); // semua perubahan ditulis sekaligus
    SpreadsheetApp.flush();
    return json_(result);
  } catch (err) {
    return json_({ success: false, retry: true, message: 'Kesalahan server: ' + err.message });
  } finally {
    lock.releaseLock();
  }
}

function handleAction_(body) {
  switch (body.action) {
    case 'registerStudent': return apiRegisterStudent_(body.profil);
    case 'saveProgress': return apiSaveProgress_(body.kode, body.profil);
    case 'saveResult': return apiSaveResult_(body.kode, body.profil, body.hasil);
    case 'checkTeacherKey': return requireTeacher_(body.teacherKey) || { success: true, message: 'Kunci Guru valid.' };
    case 'saveQuestions': return requireTeacher_(body.teacherKey) || apiSaveQuestions_(body.items, body.penulis);
    case 'deleteQuestions': return requireTeacher_(body.teacherKey) || apiDeleteQuestions_(body.ids);
    case 'getRekap': return requireTeacher_(body.teacherKey) || apiGetRekap_(body);
    default: return { success: false, retry: false, message: 'Aksi tidak dikenali: ' + body.action };
  }
}

/** Satu permintaan saat aplikasi dibuka: soal guru + peringkat (atau "tidak berubah"). */
function apiBootstrap_(p) {
  var kode = normKode_(p.kode);
  var q = getQuestionsData_();
  var lb = getLeaderboardData_();
  return {
    success: true,
    version: APP_VERSION,
    serverTime: new Date().toISOString(),
    selfPid: isValidKode_(kode) ? pidFor_(kode) : '',
    questions: (p.qh && p.qh === q.hash)
      ? { hash: q.hash, notModified: true }
      : { hash: q.hash, data: q.data, deleted: q.deleted },
    leaderboard: (p.lh && p.lh === lb.hash)
      ? { hash: lb.hash, notModified: true }
      : { hash: lb.hash, updatedAt: lb.updatedAt, week: lb.week, students: lb.students, mapel: lb.mapel, scores: lb.scores }
  };
}

// ==============================================================================
// 2. SISWA & PROGRES
// ==============================================================================
function apiRegisterStudent_(profil) {
  var p = sanitizeProfil_(profil);
  // HP yang sama mendaftar ulang (mis. jawaban server sebelumnya tidak sampai) → kode yang sama,
  // jadi tidak ada lagi siswa ganda.
  var lama = kodeDariPerangkat_(p);
  if (lama) {
    simpanProfil_(lama, p);
    return { success: true, kode: lama, existing: true };
  }
  var siswa = tabel_(T.SISWA);
  var kode;
  do {
    kode = generateKode_();
  } while (siswa.cari('kode', kode));
  simpanProfil_(kode, p);
  invalidate_(lbCacheKey_());
  return { success: true, kode: kode };
}

function apiSaveProgress_(kode, profil) {
  kode = normKode_(kode);
  if (!isValidKode_(kode)) return { success: false, retry: false, message: 'Kode siswa tidak valid.' };
  simpanProfil_(kode, sanitizeProfil_(profil));
  invalidate_(lbCacheKey_());
  return { success: true, kode: kode };
}

function apiSaveResult_(kode, profil, hasil) {
  kode = normKode_(kode);
  if (!isValidKode_(kode)) return { success: false, retry: false, message: 'Kode siswa tidak valid.' };
  if (!hasil || !hasil.id) return { success: false, retry: false, message: 'Data hasil kuis kosong.' };

  var id = cleanText_(hasil.id, 60);
  var waktu = new Date();
  if (profil) simpanProfil_(kode, sanitizeProfil_(profil), waktu);

  // Anti-ganda: hasil yang sama boleh dikirim ulang berkali-kali (antrean offline)
  var nilai = tabel_(T.NILAI);
  if (nilai.cari('id', id)) return { success: true, id: id, duplicate: true };

  var siswa = tabel_(T.SISWA);
  var row = siswa.cari('kode', kode) || siswaMinimal_(kode, hasil, waktu);
  var s = siswa.baca(row);
  var mp = mapelBaku_(hasil.mapelId, hasil.mapelNama);

  var e = {
    waktu: waktu,
    kode: kode,
    nama: s.nama,
    kelas: clampKelas_(s.kelas),
    sekolah: s.sekolah,
    mapel: mp.nama,
    materi: cleanText_(hasil.materiJudul, 200),
    jenis: labelJenis_(hasil.jenis),
    nilai: clampNum_(hasil.skor, 0, 100),
    benar: clampNum_(hasil.jumlahBenar, 0, 100),
    salah: clampNum_(hasil.jumlahSalah, 0, 100),
    durasi: clampNum_(hasil.durasiDetik, 0, 86400),
    poin: rateLimited_(kode) ? 0 : verifiedPoin_(hasil),
    bintang: clampNum_(hasil.bintang, 0, 3),
    modeTimer: cleanText_(hasil.modeTimer, 20) || 'santai',
    id: id,
    mapelId: mp.id,
    paketId: cleanText_(hasil.quizPackageId, 80),
    kelasSoal: clampKelas_(hasil.kelas),
    waktuPerangkat: cleanText_(hasil.tanggal, 40)
  };

  nilai.tambah(e);
  tabel_(T.JAWABAN).tambah({ id: id, kode: kode, waktu: waktu, detail: buildDetailJson_(hasil) });
  tambahKeSiswa_(row, e);
  tambahKeRekap_(e);
  invalidate_(lbCacheKey_());
  return { success: true, id: id };
}

/** Kembalikan kode bila HP ini (ID perangkat sama + nama sama) sudah pernah terdaftar. */
function kodeDariPerangkat_(p) {
  if (!p.id) return '';
  var prof = tabel_(T.PROFIL);
  var siswa = tabel_(T.SISWA);
  var rows = prof.cariSemua('perangkat', p.id);
  for (var i = rows.length - 1; i >= 0; i--) {
    var kode = normKode_(prof.baca(rows[i]).kode);
    if (!isValidKode_(kode)) continue;
    var sr = siswa.cari('kode', kode);
    if (sr && kunciNama_(siswa.baca(sr).nama) === kunciNama_(p.nama)) return kode;
  }
  return '';
}

/** Perbarui baris Siswa + _Profil dari profil aplikasi (sudah dibersihkan). */
function simpanProfil_(kode, p, waktu) {
  var now = waktu || new Date();
  var siswa = tabel_(T.SISWA);
  var row = siswa.cari('kode', kode);
  var data = {
    nama: p.nama,
    sekolah: p.sekolah,
    kelas: p.kelas,
    avatar: p.avatar,
    level: p.level,
    bintang: p.bintang,
    streak: p.streak,
    lencana: p.badgesEarned.length,
    aktif: now
  };
  if (row) {
    siswa.ubah(row, data);
  } else {
    siswa.tambah(gabung_({
      kode: kode, poin: 0, poinMinggu: 0, minggu: weekKey_(now), jumlahKuis: 0, rata: '', terdaftar: now
    }, data));
  }

  var prof = tabel_(T.PROFIL);
  var pr = prof.cari('kode', kode);
  var pdata = { perangkat: p.id, profil: p._json, diperbarui: now };
  if (pr) prof.ubah(pr, pdata);
  else prof.tambah(gabung_({ kode: kode }, pdata));
}

/** Hasil kuis datang untuk kode yang belum ada di sheet Siswa → buat baris sederhana. */
function siswaMinimal_(kode, hasil, waktu) {
  return tabel_(T.SISWA).tambah({
    kode: kode,
    nama: cleanName_(hasil.playerName, 40) || 'Teman Belajar',
    sekolah: 'SD Merdeka',
    kelas: clampKelas_(hasil.kelas),
    avatar: 'kucing',
    level: 1,
    poin: 0, poinMinggu: 0, minggu: weekKey_(waktu), jumlahKuis: 0, rata: '',
    bintang: 0, streak: 0, lencana: 0,
    terdaftar: waktu, aktif: waktu
  });
}

function tambahKeSiswa_(row, e) {
  var siswa = tabel_(T.SISWA);
  var s = siswa.baca(row);
  var n = toInt_(s.jumlahKuis, 0);
  var wk = weekKey_(e.waktu);
  siswa.ubah(row, {
    poin: num_(s.poin) + e.poin,
    poinMinggu: (s.minggu === wk ? num_(s.poinMinggu) : 0) + e.poin,
    minggu: wk,
    jumlahKuis: n + 1,
    rata: (num_(s.rata) * n + e.nilai) / (n + 1),
    aktif: e.waktu
  });
}

function tambahKeRekap_(e) {
  var rekap = tabel_(T.REKAP);
  var key = kunciRekap_(e.kode, e.nama, e.sekolah, e.mapelId, e.mapel);
  var row = rekap.cari('kunci', key);
  var wk = weekKey_(e.waktu);
  if (row) {
    var r = rekap.baca(row);
    var n = toInt_(r.jumlah, 0);
    rekap.ubah(row, {
      nama: e.nama,
      kelas: e.kelas,
      sekolah: e.sekolah,
      mapel: e.mapel || r.mapel,
      jumlah: n + 1,
      rata: (num_(r.rata) * n + e.nilai) / (n + 1),
      terbaik: Math.max(num_(r.terbaik), e.nilai),
      poin: num_(r.poin) + e.poin,
      poinMinggu: (r.minggu === wk ? num_(r.poinMinggu) : 0) + e.poin,
      minggu: wk,
      terakhir: e.waktu
    });
  } else {
    rekap.tambah({
      kode: e.kode, nama: e.nama, kelas: e.kelas, sekolah: e.sekolah, mapel: e.mapel,
      jumlah: 1, rata: e.nilai, terbaik: e.nilai, poin: e.poin, poinMinggu: e.poin,
      terakhir: e.waktu, kunci: key, mapelId: e.mapelId, minggu: wk
    });
  }
}

/** Masuk dengan kode di HP lain: profil + 40 riwayat terakhir (10 terbaru dengan rincian jawaban). */
function apiGetStudent_(kode) {
  kode = normKode_(kode);
  if (!isValidKode_(kode)) return { success: false, message: 'Format kode siswa salah. Contoh: ABCD-2345' };

  var siswa = tabel_(T.SISWA);
  var sr = siswa.cari('kode', kode);
  if (!sr) return { success: false, message: 'Kode siswa tidak ditemukan.' };
  var s = siswa.baca(sr);

  var prof = tabel_(T.PROFIL);
  var pr = prof.cari('kode', kode);
  var pRow = pr ? prof.baca(pr) : {};
  var profil = safeParse_(pRow.profil) || {};
  if (!profil.id && pRow.perangkat) profil.id = pRow.perangkat;
  profil.kodeSiswa = kode;
  profil.nama = profil.nama || s.nama;
  profil.sekolah = profil.sekolah || s.sekolah;
  profil.kelas = profil.kelas || clampKelas_(s.kelas);
  profil.avatar = profil.avatar || s.avatar || 'kucing';
  profil.totalPoin = Math.max(toInt_(profil.totalPoin, 0), toInt_(s.poin, 0));

  var nilai = tabel_(T.NILAI);
  var list = nilai.bacaBanyak(nilai.cariSemua('kode', kode).slice(-LIMITS.HISTORY_RETURN));
  // Urut menurut waktu di HP (saat kuis dikerjakan), sama seperti riwayat di aplikasi
  function kapan(h) { return waktuMs_(h.waktuPerangkat) || waktuMs_(h.waktu); }
  list.sort(function (a, b) { return kapan(b) - kapan(a); });

  var recent = {};
  list.slice(0, LIMITS.DETAIL_RETURN).forEach(function (h) { recent[String(h.id)] = true; });
  var jawaban = tabel_(T.JAWABAN);
  var detailById = {};
  jawaban.bacaBanyak(jawaban.cariSemua('kode', kode).slice(-LIMITS.DETAIL_RETURN * 2)).forEach(function (d) {
    if (recent[String(d.id)]) detailById[String(d.id)] = d.detail;
  });

  var hasil = list.map(function (h, i) {
    var d = i < LIMITS.DETAIL_RETURN ? (safeParse_(detailById[String(h.id)]) || {}) : {};
    return {
      id: String(h.id),
      quizPackageId: String(h.paketId || ''),
      kelas: toInt_(h.kelasSoal, 0) || clampKelas_(h.kelas),
      mapelId: String(h.mapelId || ''),
      mapelNama: String(h.mapel || ''),
      materiJudul: String(h.materi || ''),
      skor: num_(h.nilai),
      jumlahBenar: toInt_(h.benar, 0),
      jumlahSalah: toInt_(h.salah, 0),
      durasiDetik: toInt_(h.durasi, 0),
      modeTimer: String(h.modeTimer || 'santai'),
      poinDidapat: num_(h.poin),
      bintang: toInt_(h.bintang, 0),
      jenis: kodeJenis_(h.jenis),
      tanggal: String(h.waktuPerangkat || '') || iso_(h.waktu),
      playerName: profil.nama,
      soalData: d.s || [],
      jawabanData: d.j || []
    };
  });

  return { success: true, profil: profil, hasil: hasil };
}

// ==============================================================================
// 3. PAPAN PERINGKAT & REKAP GURU
// ==============================================================================
function apiGetLeaderboard_(kodePeminta) {
  // Format lama (daftar datar) untuk aplikasi yang belum diperbarui
  var lb = getLeaderboardData_();
  var kode = normKode_(kodePeminta);
  var selfPid = isValidKode_(kode) ? pidFor_(kode) : '';
  var flat = lb.scores.map(function (sc) {
    var st = lb.students[sc[0]];
    var m = lb.mapel[sc[1]];
    return {
      pid: st[0], nama: st[1], sekolah: st[2], kelas: st[3], avatar: st[4], streak: st[5],
      mapelId: m[0], mapelNama: m[1], totalPoin: sc[2], self: Boolean(selfPid) && st[0] === selfPid
    };
  });
  flat.sort(function (a, b) { return b.totalPoin - a.totalPoin; });
  return { success: true, selfPid: selfPid, updatedAt: lb.updatedAt, data: flat.slice(0, LIMITS.LB_LEGACY_MAX) };
}

/**
 * Peringkat ringkas:
 *   students: [[pid, nama, sekolah, kelas, avatar, streak], ...]
 *   mapel:    [[idMapel, namaMapel], ...]
 *   scores:   [[indeksSiswa, indeksMapel, poin, poinMingguIni], ...]
 */
function getLeaderboardData_() {
  var wk = weekKey_();
  var cacheKey = lbCacheKey_();
  var cached = getBig_(cacheKey);
  if (cached) return cached;

  var siswaByKode = {};
  tabel_(T.SISWA).semua().forEach(function (s) {
    if (s.kode) siswaByKode[String(s.kode)] = s;
  });

  var byWho = {};
  var people = [];
  tabel_(T.REKAP).semua().forEach(function (r) {
    var key = String(r.kunci || '');
    var cut = key.lastIndexOf('#');
    if (cut <= 0) return;
    var who = key.slice(0, cut);
    var person = byWho[who];
    if (!person) {
      var s = r.kode ? siswaByKode[String(r.kode)] : null;
      person = byWho[who] = {
        who: who,
        nama: String((s && s.nama) || r.nama || 'Teman Belajar'),
        sekolah: String((s && s.sekolah) || r.sekolah || 'SD Merdeka'),
        kelas: clampKelas_(s ? s.kelas : r.kelas),
        avatar: String((s && s.avatar) || 'kucing'),
        streak: s ? toInt_(s.streak, 1) : 1,
        total: 0,
        week: 0,
        scores: []
      };
      people.push(person);
    }
    var poin = num_(r.poin);
    var poinMinggu = String(r.minggu || '') === wk ? num_(r.poinMinggu) : 0;
    person.total += poin;
    person.week += poinMinggu;
    person.scores.push({ key: key.slice(cut + 1), mapelId: String(r.mapelId || ''), mapelNama: String(r.mapel || ''), poin: poin, week: poinMinggu });
  });

  var students = [];
  var mapel = [];
  var mapelIndex = {};
  var scores = [];
  selectLeaderboardPeople_(people).forEach(function (person, i) {
    students.push([pidFor_(person.who), person.nama, person.sekolah, person.kelas, person.avatar, person.streak]);
    person.scores.forEach(function (sc) {
      var mk = sc.mapelId + '|' + sc.mapelNama;
      if (!(mk in mapelIndex)) {
        mapelIndex[mk] = mapel.length;
        mapel.push([sc.mapelId, sc.mapelNama]);
      }
      scores.push([i, mapelIndex[mk], sc.poin, sc.week]);
    });
  });

  var out = {
    hash: hashOf_(JSON.stringify([wk, students, mapel, scores])),
    updatedAt: new Date().toISOString(),
    week: wk,
    students: students,
    mapel: mapel,
    scores: scores
  };
  putBig_(cacheKey, out, LIMITS.LB_CACHE_SEC);
  return out;
}

/** Sekolah besar: kirim yang terbaik per kelas & per kelas+mapel agar setiap filter tetap benar. */
function selectLeaderboardPeople_(people) {
  people.sort(function (a, b) { return b.total - a.total; });
  if (people.length <= LIMITS.LB_MAX_STUDENTS) return people;

  var keep = {};
  var perKelas = {};
  var perGroup = {};
  var perKelasWeek = {};
  people.slice().sort(function (a, b) { return b.week - a.week; }).forEach(function (p) {
    if (p.week <= 0) return;
    perKelasWeek[p.kelas] = (perKelasWeek[p.kelas] || 0) + 1;
    if (perKelasWeek[p.kelas] <= LIMITS.LB_TOP_PER_KELAS) keep[p.who] = true;
  });
  people.forEach(function (p) {
    perKelas[p.kelas] = (perKelas[p.kelas] || 0) + 1;
    if (perKelas[p.kelas] <= LIMITS.LB_TOP_PER_KELAS) keep[p.who] = true;
    p.scores.forEach(function (sc) {
      var g = p.kelas + '#' + sc.key;
      (perGroup[g] = perGroup[g] || []).push([sc.poin, p.who]);
    });
  });
  Object.keys(perGroup).forEach(function (g) {
    perGroup[g].sort(function (a, b) { return b[0] - a[0]; })
      .slice(0, LIMITS.LB_TOP_PER_GROUP)
      .forEach(function (x) { keep[x[1]] = true; });
  });
  return people.filter(function (p) { return keep[p.who]; }).slice(0, LIMITS.LB_MAX_STUDENTS);
}

/** Rekap nilai per siswa per mapel untuk Studio Guru. */
function apiGetRekap_(body) {
  var wk = weekKey_();
  var kelas = toInt_(body && body.kelas, 0);
  var rows = tabel_(T.REKAP).semua().filter(function (r) {
    return r.kunci && (!kelas || toInt_(r.kelas, 0) === kelas);
  }).slice(0, LIMITS.REKAP_RETURN).map(function (r) {
    return {
      kode: String(r.kode || ''), nama: String(r.nama || ''), kelas: clampKelas_(r.kelas),
      sekolah: String(r.sekolah || ''), mapel: String(r.mapel || ''), mapelId: String(r.mapelId || ''),
      poin: num_(r.poin), poinMinggu: String(r.minggu || '') === wk ? num_(r.poinMinggu) : 0,
      jumlah: toInt_(r.jumlah, 0), rata: round1_(num_(r.rata)), terbaik: num_(r.terbaik),
      terakhir: r.terakhir instanceof Date ? Utilities.formatDate(r.terakhir, tz_(), 'yyyy-MM-dd HH:mm') : String(r.terakhir || '')
    };
  });
  return { success: true, week: wk, rows: rows };
}

/**
 * Poin yang diakui server:
 *  - jumlah benar dicocokkan ulang dengan kunci di rincian soal (bila dikirim),
 *  - maksimal 10 poin per jawaban benar (20 untuk Golden Challenge), maks 200 per kuis,
 *  - 0 poin bila rata-rata menjawab lebih cepat dari 1,5 detik per soal.
 */
function verifiedPoin_(hasil) {
  var claimed = clampNum_(hasil.poinDidapat != null ? hasil.poinDidapat : hasil.skor, 0, 1000);
  var benar = clampNum_(hasil.jumlahBenar, 0, 100);
  var soal = Array.isArray(hasil.soalData) ? hasil.soalData : null;
  var jawab = Array.isArray(hasil.jawabanData) ? hasil.jawabanData : null;
  if (soal && jawab && soal.length) {
    var kunci = {};
    soal.forEach(function (q) { if (q && q.id != null) kunci[String(q.id)] = toInt_(q.jawabanBenar, -9); });
    var cocok = 0;
    jawab.forEach(function (a) {
      if (a && a.status === 'benar' && toInt_(a.dipilih, -1) === kunci[String(a.soalId)]) cocok++;
    });
    benar = Math.min(benar, cocok);
  }
  var jumlah = benar + clampNum_(hasil.jumlahSalah, 0, 100);
  var durasi = clampNum_(hasil.durasiDetik, 0, 86400);
  if (jumlah > 0 && durasi < jumlah * LIMITS.MIN_SEC_PER_ANSWER) return 0;
  var maks = benar * 10 * (String(hasil.jenis) === 'golden' ? 2 : 1);
  return Math.min(claimed, maks, LIMITS.MAX_POIN_KUIS);
}

/** Lebih dari 30 hasil per jam dari satu siswa → hasil tetap disimpan, tetapi tanpa poin. */
function rateLimited_(kode) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'rl4_' + kode + '_' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMddHH');
    var n = toInt_(cache.get(key), 0) + 1;
    cache.put(key, String(n), 3700);
    return n > LIMITS.MAX_RESULTS_PER_HOUR;
  } catch (e) {
    return false;
  }
}

// ==============================================================================
// 4. SOAL GURU
// ==============================================================================
function apiGetQuestions_() {
  var q = getQuestionsData_();
  return { success: true, data: q.data, deleted: q.deleted, hash: q.hash, updatedAt: q.updatedAt };
}

function getQuestionsData_() {
  var cached = getBig_(CACHE_KEYS.Q);
  if (cached) return cached;

  var soal = tabel_(T.SOAL);
  var data = [];
  var deleted = [];
  var lock = null;
  var locked = false;

  soal.semua().forEach(function (r) {
    if (!String(r.pertanyaan || '').trim()) return;

    // Soal yang diketik guru langsung di sheet belum punya ID → beri ID permanen
    if (!r.id) {
      if (!lock) {
        lock = LockService.getScriptLock();
        locked = lock.tryLock(10000);
      }
      if (!locked) return; // muncul di permintaan berikutnya
      var kelasBaru = clampKelas_(r.kelas);
      soal.ubah(r._row, {
        id: 'sheet-' + Utilities.getUuid().slice(0, 8),
        status: normStatus_(r.status),
        diubah: new Date(),
        paketId: r.paketId || paketIdDefault_(kelasBaru, r.mapelId || r.mapel, r.materi)
      });
    }

    var status = normStatus_(r.status);
    if (status !== 'aktif') {
      deleted.push(String(r.id));
      return;
    }

    var pilihan = [r.a, r.b, r.c, r.d].map(function (x) { return String(x == null ? '' : x).trim(); })
      .filter(function (x) { return x !== ''; });
    var kunci = hurufKunci_(r.kunci);
    if (pilihan.length < 2 || kunci < 0 || kunci >= pilihan.length) return; // baris belum lengkap

    var kelas = clampKelas_(r.kelas);
    var mp = mapelBaku_(r.mapelId, r.mapel);
    data.push({
      id: String(r.id),
      paketId: String(r.paketId || paketIdDefault_(kelas, r.mapelId || r.mapel, r.materi)),
      kelas: kelas,
      fase: String(r.fase || faseDariKelas_(kelas)),
      mapelId: mp.id,
      mapelNama: mp.nama,
      judulMateri: String(r.materi || 'Materi Guru'),
      deskripsi: String(r.deskripsi || ''),
      pertanyaan: String(r.pertanyaan),
      pilihan: pilihan,
      jawabanBenar: kunci,
      pembahasan: String(r.pembahasan || ''),
      kesulitan: normTingkat_(r.kesulitan)
    });
  });

  if (lock) {
    if (locked) {
      soal.simpan();
      SpreadsheetApp.flush();
    }
    lock.releaseLock();
  }

  var out = { hash: hashOf_(JSON.stringify([data, deleted])), data: data, deleted: deleted, updatedAt: new Date().toISOString() };
  putBig_(CACHE_KEYS.Q, out, LIMITS.Q_CACHE_SEC);
  return out;
}

function apiSaveQuestions_(items, penulis) {
  if (!Array.isArray(items) || !items.length) return { success: false, retry: false, message: 'Tidak ada soal yang dikirim.' };
  var soal = tabel_(T.SOAL);
  if (items.length > 3) soal.semua(); // banyak soal: cukup satu kali baca
  var huruf = ['A', 'B', 'C', 'D'];
  var saved = 0;

  items.slice(0, 500).forEach(function (q) {
    var id = cleanText_(q && q.id, 80);
    if (!id || !String(q.pertanyaan || '').trim()) return;
    var pilihan = Array.isArray(q.pilihan) ? q.pilihan : [];
    var kelas = clampKelas_(q.kelas);
    var mp = mapelBaku_(q.mapelId, q.mapelNama);
    var data = {
      id: id,
      paketId: cleanText_(q.paketId, 80) || paketIdDefault_(kelas, q.mapelId || q.mapelNama, q.judulMateri),
      kelas: kelas,
      fase: cleanText_(q.fase, 2) || faseDariKelas_(kelas),
      mapelId: mp.id,
      mapel: mp.nama,
      materi: cleanText_(q.judulMateri, 200),
      deskripsi: cleanText_(q.deskripsi, 300),
      pertanyaan: cleanText_(q.pertanyaan, 2000),
      a: cleanText_(pilihan[0], 500),
      b: cleanText_(pilihan[1], 500),
      c: cleanText_(pilihan[2], 500),
      d: cleanText_(pilihan[3], 500),
      kunci: huruf[toInt_(q.jawabanBenar, 0)] || 'A',
      pembahasan: cleanText_(q.pembahasan, 2000),
      kesulitan: normTingkat_(q.kesulitan),
      penulis: cleanText_(penulis, 60) || 'Bapak/Ibu Guru',
      status: 'aktif',
      diubah: new Date()
    };
    var row = soal.cari('id', id);
    if (row) soal.ubah(row, data);
    else soal.tambah(data);
    saved++;
  });

  invalidate_(CACHE_KEYS.Q);
  return { success: true, saved: saved };
}

function apiDeleteQuestions_(ids) {
  if (!Array.isArray(ids) || !ids.length) return { success: true, deleted: 0 };
  var soal = tabel_(T.SOAL);
  if (ids.length > 3) soal.semua();
  var count = 0;
  ids.slice(0, 500).forEach(function (id) {
    var row = soal.cari('id', cleanText_(id, 80));
    if (row) {
      // Ditandai "dihapus" (bukan dihapus fisik) agar HP siswa ikut menghapusnya
      soal.ubah(row, { status: 'dihapus', diubah: new Date() });
      count++;
    }
  });
  invalidate_(CACHE_KEYS.Q);
  return { success: true, deleted: count };
}

function requireTeacher_(key) {
  var stored = prop_(PROPS.TEACHER_KEY);
  if (!stored) return { success: false, retry: false, message: 'Kunci Guru belum dibuat. Jalankan langkah1_SiapkanDatabase di Apps Script.' };
  if (!key || String(key).trim() !== stored) return { success: false, retry: false, message: 'Kunci Guru salah.' };
  return null;
}

// ==============================================================================
// 5. HITUNG ULANG & PERAWATAN
// ==============================================================================
/**
 * Hitung ulang semua angka turunan dari sheet Nilai (sumber kebenaran):
 * Total Poin, Poin Minggu Ini, Jumlah Kuis, Rata-rata di Siswa, dan seluruh Rekap Mapel.
 * Dipakai bila guru menghapus/mengubah baris nilai, setelah migrasi, dan tiap malam.
 */
function hitungUlang_() {
  var wk = weekKey_();
  var siswa = tabel_(T.SISWA);
  var sRows = siswa.semua();
  var byKode = {};
  sRows.forEach(function (s) {
    var k = normKode_(s.kode);
    if (k && !byKode[k]) byKode[k] = s;
  });

  var aggS = {};
  var aggR = {};
  var urutR = [];
  tabel_(T.NILAI).semua().forEach(function (r) {
    if (r.nilai === '' && !r.id && !r.nama) return; // baris kosong
    var kode = normKode_(r.kode);
    var poin = num_(r.poin);
    var nilai = num_(r.nilai);
    var t = r.waktu instanceof Date ? r.waktu : null;
    var mingguIni = t && weekKey_(t) === wk;

    if (kode) {
      var a = aggS[kode] || (aggS[kode] = { poin: 0, minggu: 0, n: 0, total: 0, awal: null, akhir: null, terbaru: r });
      a.poin += poin;
      if (mingguIni) a.minggu += poin;
      a.n++;
      a.total += nilai;
      if (t && (!a.awal || t < a.awal)) a.awal = t;
      if (t && (!a.akhir || t >= a.akhir)) { a.akhir = t; a.terbaru = r; }
    }

    var mp = mapelBaku_(r.mapelId, r.mapel);
    var key = kunciRekap_(kode, r.nama, r.sekolah, mp.id, mp.nama);
    var g = aggR[key];
    if (!g) {
      g = aggR[key] = { kunci: key, kode: kode, mapelId: mp.id, mapel: mp.nama, jumlah: 0, total: 0, terbaik: 0, poin: 0, poinMinggu: 0, terakhir: null, nama: r.nama, sekolah: r.sekolah, kelas: r.kelas };
      urutR.push(key);
    }
    g.jumlah++;
    g.total += nilai;
    g.terbaik = Math.max(g.terbaik, nilai);
    g.poin += poin;
    if (mingguIni) g.poinMinggu += poin;
    if (t && (!g.terakhir || t >= g.terakhir)) {
      g.terakhir = t;
      g.nama = r.nama; g.sekolah = r.sekolah; g.kelas = r.kelas;
    }
  });

  // Siswa: perbarui angka di tempat (urutan baris & kolom milik guru tidak diubah)
  var dibuat = 0;
  sRows.forEach(function (s) {
    var a = aggS[normKode_(s.kode)];
    if (!normKode_(s.kode)) return;
    var aktif = s.aktif instanceof Date ? s.aktif : null;
    if (a && a.akhir && (!aktif || a.akhir > aktif)) aktif = a.akhir;
    siswa.ubah(s._row, {
      poin: a ? a.poin : 0,
      poinMinggu: a ? a.minggu : 0,
      minggu: wk,
      jumlahKuis: a ? a.n : 0,
      rata: a && a.n ? a.total / a.n : '',
      aktif: aktif || s.aktif || ''
    });
  });
  // Nilai milik kode yang tidak ada di Siswa (mis. barisnya terhapus) → baris siswa dibuat lagi
  Object.keys(aggS).forEach(function (kode) {
    if (byKode[kode] || !isValidKode_(kode)) return;
    var a = aggS[kode];
    var r = a.terbaru;
    siswa.tambah({
      kode: kode, nama: cleanName_(r.nama, 40) || 'Teman Belajar', sekolah: cleanName_(r.sekolah, 60) || 'SD Merdeka',
      kelas: clampKelas_(r.kelas), avatar: 'kucing', level: 1,
      poin: a.poin, poinMinggu: a.minggu, minggu: wk, jumlahKuis: a.n, rata: a.n ? a.total / a.n : '',
      bintang: 0, streak: 0, lencana: 0, terdaftar: a.awal || '', aktif: a.akhir || ''
    });
    byKode[kode] = { kode: kode };
    dibuat++;
  });
  siswa.simpan();

  // Rekap Mapel: dibangun ulang, diurutkan per kelas → nama → mapel
  var current = {};
  siswa.semua().forEach(function (s) { var k = normKode_(s.kode); if (k) current[k] = s; });
  var rows = urutR.map(function (key) {
    var g = aggR[key];
    var s = g.kode ? current[g.kode] : null;
    return {
      kode: g.kode,
      nama: s ? s.nama : g.nama,
      kelas: clampKelas_(s ? s.kelas : g.kelas),
      sekolah: s ? s.sekolah : g.sekolah,
      mapel: g.mapel,
      jumlah: g.jumlah,
      rata: g.jumlah ? g.total / g.jumlah : '',
      terbaik: g.terbaik,
      poin: g.poin,
      poinMinggu: g.poinMinggu,
      terakhir: g.terakhir || '',
      kunci: g.kunci,
      mapelId: g.mapelId,
      minggu: wk
    };
  });
  rows.sort(function (a, b) {
    return (a.kelas - b.kelas) ||
      String(a.nama).localeCompare(String(b.nama)) ||
      String(a.kunci).localeCompare(String(b.kunci));
  });
  tabel_(T.REKAP).gantiSemua(rows);

  invalidate_(lbCacheKey_());
  return { siswa: sRows.length + dibuat, siswaDibuat: dibuat, rekap: rows.length };
}

/** Simpan hanya rincian jawaban 10 kuis terbaru per siswa (cukup untuk pembahasan di HP lain). */
function rapikanJawaban_() {
  var jaw = tabel_(T.JAWABAN);
  var ringan = jaw.semuaRingan();
  if (!ringan.length) return 0;
  var perKode = {};
  ringan.forEach(function (r) {
    var k = normKode_(r.kode) || '?';
    (perKode[k] = perKode[k] || []).push(r);
  });
  var buang = {};
  var nBuang = 0;
  var dilihat = {};
  ringan.forEach(function (r) {
    var id = String(r.id || '');
    if (!id || dilihat[id]) { buang[r._row] = true; nBuang++; } // kosong atau ganda
    dilihat[id] = true;
  });
  Object.keys(perKode).forEach(function (k) {
    var list = perKode[k];
    if (list.length <= LIMITS.DETAIL_KEEP) return;
    list.sort(function (a, b) { return waktuMs_(b.waktu) - waktuMs_(a.waktu) || b._row - a._row; });
    list.slice(LIMITS.DETAIL_KEEP).forEach(function (r) {
      if (!buang[r._row]) { buang[r._row] = true; nBuang++; }
    });
  });
  // Ditulis ulang hanya bila cukup banyak yang perlu dibuang (membaca JSON itu berat)
  if (nBuang < Math.max(50, ringan.length * 0.2)) return 0;
  var sisa = jaw.semua().filter(function (r) { return !buang[r._row]; });
  jaw.gantiSemua(sisa);
  return nBuang;
}

// ==============================================================================
// 6. FUNGSI UNTUK DIJALANKAN DARI EDITOR
// ==============================================================================
/**
 * LANGKAH 1 — Membuat spreadsheet database baru yang rapi (atau merapikan yang sudah ada).
 * Aman dijalankan berulang: data yang sudah ada tidak dihapus.
 */
function langkah1_SiapkanDatabase() {
  resetMemo_();
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var id = props.getProperty(PROPS.DB_ID);
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
  }
  var baru = !ss;
  if (!ss) {
    ss = SpreadsheetApp.create('KuisPintar SD — Database');
    props.setProperty(PROPS.DB_ID, ss.getId());
  }
  MEMO.ss = ss;

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    try { ss.setSpreadsheetTimeZone(tz_()); } catch (e) {}
    [T.SISWA, T.NILAI, T.REKAP, T.SOAL, T.JAWABAN, T.PROFIL, T.SISTEM].forEach(function (spec) {
      siapkanSheet_(ss, spec);
    });
    siapkanRingkasan_(ss);
    aturUrutanSheet_(ss);

    if (!props.getProperty(PROPS.TEACHER_KEY)) props.setProperty(PROPS.TEACHER_KEY, generateTeacherKey_());
    pidFor_('setup'); // garam ID peringkat dibuat sekali

    tulisSistem_('VERSI_SKEMA', SKEMA_VERSI, 'Versi struktur database');
    tulisSistem_('VERSI_SERVER', APP_VERSION, 'Versi Code.gs terakhir yang menjalankan langkah 1');
    if (baru) tulisSistem_('DIBUAT', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), 'Spreadsheet database dibuat');
    tulisSistem_('DISIAPKAN', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), 'Langkah 1 terakhir dijalankan');
    tulisSistem_('KUNCI_GURU', '(tidak ditulis di sini)', 'Jalankan alat_TampilkanKunciGuru untuk melihatnya');
    simpanSemua_();
    SpreadsheetApp.flush();

    pasangPemicuHarian_();
    invalidate_(lbCacheKey_());
    invalidate_(CACHE_KEYS.Q);

    Logger.log('✅ Database ' + (baru ? 'DIBUAT' : 'DIRAPIKAN') + ' (v' + APP_VERSION + ').');
    Logger.log('📄 Buka: ' + ss.getUrl());
    Logger.log('🔑 KUNCI GURU: ' + props.getProperty(PROPS.TEACHER_KEY));
    Logger.log('➡️  Punya data lama? Jalankan langkah2_PindaiDataLama. Bila tidak: Terapkan → Kelola deployment → Edit → Versi baru.');
  } finally {
    lock.releaseLock();
  }
}

/** Menghitung ulang poin, rata-rata, dan Rekap Mapel dari sheet Nilai. */
function alat_HitungUlang() {
  resetMemo_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var r = hitungUlang_();
    simpanSemua_();
    SpreadsheetApp.flush();
    tulisSistem_('HITUNG_ULANG', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), r.siswa + ' siswa, ' + r.rekap + ' baris rekap');
    simpanSemua_();
    Logger.log('✅ Dihitung ulang: ' + r.siswa + ' siswa, ' + r.rekap + ' baris Rekap Mapel.' +
      (r.siswaDibuat ? ' ' + r.siswaDibuat + ' siswa dibuat lagi dari sheet Nilai.' : ''));
  } finally {
    lock.releaseLock();
  }
}

/** Dijalankan otomatis tiap malam (pemicu waktu dipasang oleh langkah 1). */
function perawatanHarian() {
  resetMemo_();
  if (!prop_(PROPS.DB_ID)) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return; // server sibuk: coba lagi besok
  try {
    var r = hitungUlang_();
    var dibuang = rapikanJawaban_();
    simpanSemua_();
    tulisSistem_('PERAWATAN_TERAKHIR', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'),
      r.siswa + ' siswa, ' + r.rekap + ' baris rekap, ' + dibuang + ' rincian jawaban lama dirapikan');
    simpanSemua_();
    SpreadsheetApp.flush();
    invalidate_(CACHE_KEYS.Q);
  } finally {
    lock.releaseLock();
  }
}

/** Uji cepat dari editor. Hanya membaca, tidak menulis data siswa. */
function alat_CekServer() {
  resetMemo_();
  var ss = db_();
  Logger.log('📄 Database: ' + ss.getName() + ' — ' + ss.getUrl());
  [T.SISWA, T.NILAI, T.REKAP, T.SOAL, T.JAWABAN, T.PROFIL].forEach(function (spec) {
    var sh = ss.getSheetByName(spec.name);
    Logger.log((sh ? '✅ ' : '❌ ') + spec.name + ': ' + (sh ? Math.max(0, sh.getLastRow() - 1) + ' baris' : 'TIDAK ADA — jalankan langkah1_SiapkanDatabase'));
  });
  var t = Date.now();
  var boot = apiBootstrap_({});
  Logger.log('⚡ Bootstrap ' + (Date.now() - t) + ' ms: ' + boot.leaderboard.students.length + ' siswa di peringkat, ' +
    boot.questions.data.length + ' soal guru aktif.');
  Logger.log(prop_(PROPS.TEACHER_KEY) ? '🔑 Kunci Guru sudah dibuat.' : '⚠️ Kunci Guru belum ada — jalankan langkah1_SiapkanDatabase.');
}

function alat_LinkDatabase() {
  resetMemo_();
  Logger.log('📄 Spreadsheet database: ' + db_().getUrl());
  var lama = prop_(PROPS.SUMBER_ID);
  if (lama) Logger.log('🗄️ Spreadsheet lama (cadangan, tidak diubah): https://docs.google.com/spreadsheets/d/' + lama);
}

function alat_TampilkanKunciGuru() {
  Logger.log('🔑 KUNCI GURU: ' + PropertiesService.getScriptProperties().getProperty(PROPS.TEACHER_KEY));
}

/** Membuat Kunci Guru baru (kunci lama langsung tidak berlaku). */
function alat_GantiKunciGuru() {
  var key = generateTeacherKey_();
  PropertiesService.getScriptProperties().setProperty(PROPS.TEACHER_KEY, key);
  Logger.log('🔑 KUNCI GURU BARU: ' + key);
}

function pasangPemicuHarian_() {
  try {
    ScriptApp.getProjectTriggers().forEach(function (tr) {
      if (tr.getHandlerFunction() === 'perawatanHarian') ScriptApp.deleteTrigger(tr);
    });
    ScriptApp.newTrigger('perawatanHarian').timeBased().everyDays(1).atHour(2).create();
  } catch (e) {
    Logger.log('⚠️ Pemicu perawatan harian belum terpasang: ' + e.message);
  }
}

function generateTeacherKey_() {
  return 'GURU-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
}

// ==============================================================================
// 7. TAMPILAN SPREADSHEET
// ==============================================================================
/** Buat/rapikan satu sheet: judul, warna, lebar, format angka/tanggal, kolom teknis. */
function siapkanSheet_(ss, spec) {
  var sh = ss.getSheetByName(spec.name);
  var baru = !sh;
  if (!sh) sh = ss.insertSheet(spec.name);

  var header = bacaJudul_(sh);
  spec.cols.forEach(function (c) {
    if (cariJudul_(header, c[1]) === -1) header.push(c[1]);
  });
  if (header.length > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), header.length - sh.getMaxColumns());
  sh.getRange(1, 1, 1, header.length).setValues([header]);

  var head = sh.getRange(1, 1, 1, header.length);
  head.setFontWeight('bold').setFontColor('#FFFFFF').setBackground(spec.color)
    .setVerticalAlignment('middle').setHorizontalAlignment('center').setWrap(true);
  sh.setFrozenRows(1);
  if (spec.freezeCols) sh.setFrozenColumns(spec.freezeCols);
  sh.setTabColor(spec.color);

  var maxRows = Math.max(2, sh.getMaxRows());
  spec.cols.forEach(function (c) {
    var col = cariJudul_(header, c[1]) + 1;
    var o = c[4] || {};
    var cell = sh.getRange(1, col);
    if (o.tech) cell.setBackground('#94A3B8');
    var note = o.note || (o.tech ? 'Kolom teknis — diisi otomatis, jangan diubah.' : '');
    if (col === 1 && spec.note) note = spec.note + (note ? '\n' + note : '');
    cell.setNote(note);
    sh.getRange(2, col, maxRows - 1, 1).setNumberFormat(FMT[c[2]] || '@');
    if (baru) sh.setColumnWidth(col, c[3]);
  });

  if (baru) {
    sh.setRowHeight(1, 38);
    try {
      sh.getRange(2, 1, maxRows - 1, header.length).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, false, false);
    } catch (e) {}
    try {
      sh.getRange(1, 1, 1, header.length).protect()
        .setDescription('Judul kolom dibaca oleh server — jangan diubah')
        .setWarningOnly(true);
    } catch (e) {}
    if (spec === T.NILAI) aturWarnaNilai_(sh, header);
  }
  if (spec === T.SOAL) aturPilihanSoal_(sh, header, maxRows);
  return sh;
}

/** Nilai < 60 merah muda, ≥ 80 hijau muda. */
function aturWarnaNilai_(sh, header) {
  try {
    var col = cariJudul_(header, 'Nilai') + 1;
    var range = sh.getRange(2, col, Math.max(1, sh.getMaxRows() - 1), 1);
    var rules = sh.getConditionalFormatRules();
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(60)
      .setBackground('#FEE2E2').setFontColor('#991B1B').setRanges([range]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(80)
      .setBackground('#DCFCE7').setFontColor('#166534').setRanges([range]).build());
    sh.setConditionalFormatRules(rules);
  } catch (e) {}
}

/** Daftar pilihan (dropdown) untuk guru yang mengetik soal langsung di sheet. */
function aturPilihanSoal_(sh, header, maxRows) {
  function pasang(judul, daftar, bebas) {
    var col = cariJudul_(header, judul) + 1;
    if (!col) return;
    var rule = SpreadsheetApp.newDataValidation().requireValueInList(daftar, true).setAllowInvalid(Boolean(bebas)).build();
    sh.getRange(2, col, maxRows - 1, 1).setDataValidation(rule);
  }
  try {
    pasang('Kelas', ['1', '2', '3', '4', '5', '6'], false);
    pasang('Mata Pelajaran', MAPEL.map(function (m) { return m[1]; }), true);
    pasang('Kunci', ['A', 'B', 'C', 'D'], false);
    pasang('Tingkat', TINGKAT, true);
    pasang('Status', STATUS_SOAL, false);
  } catch (e) {}
}

/** Sheet Ringkasan: semuanya rumus, jadi selalu terbaru tanpa perlu dijalankan ulang. */
function siapkanRingkasan_(ss) {
  var sh = ss.getSheetByName(RINGKASAN.name) || ss.insertSheet(RINGKASAN.name, 0);
  sh.clear();
  try { sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { p.remove(); }); } catch (e) {}
  sh.setTabColor(RINGKASAN.color);

  // Huruf kolom diambil dari judul yang sebenarnya (aman bila kolom bergeser)
  var S = hurufKolom_(ss, T.SISWA);
  var N = hurufKolom_(ss, T.NILAI);
  var Q = hurufKolom_(ss, T.SOAL);
  function rS(k) { return "'" + T.SISWA.name + "'!" + S[k] + '2:' + S[k]; }
  function rN(k) { return "'" + T.NILAI.name + "'!" + N[k] + '2:' + N[k]; }
  function abs(r) { return r.replace(/!([A-Z]+)2:([A-Z]+)/, '!$$$1$$2:$$$2'); }

  sh.getRange('A1').setValue('🎓 KuisPintar SD — Ringkasan').setFontSize(18).setFontWeight('bold').setFontColor('#0F766E');
  sh.getRange('A2').setValue('Semua angka di halaman ini dihitung otomatis dari sheet Siswa, Nilai, dan Soal Guru. Tidak perlu diketik.')
    .setFontColor('#64748B').setFontStyle('italic');

  // --- Angka utama
  judulBagian_(sh, 'A4:B4', 'ANGKA UTAMA');
  var utama = [
    ['Jumlah siswa', '=COUNTA(' + rS('kode') + ')'],
    ['Kuis dikerjakan', '=COUNT(' + rN('waktu') + ')'],
    ['Kuis hari ini', '=COUNTIF(' + rN('waktu') + ',">="&TODAY())'],
    ['Kuis minggu ini (sejak Senin)', '=COUNTIF(' + rN('waktu') + ',">="&(TODAY()-WEEKDAY(TODAY(),3)))'],
    ['Siswa aktif 7 hari terakhir', '=COUNTIF(' + rS('aktif') + ',">="&(TODAY()-7))'],
    ['Rata-rata nilai semua kuis', '=IFERROR(ROUND(AVERAGE(' + rN('nilai') + '),1),"-")'],
    ['Soal guru aktif', "=COUNTIF('" + T.SOAL.name + "'!" + Q.status + '2:' + Q.status + ',"aktif")+COUNTIFS(\'' + T.SOAL.name + "'!" + Q.pertanyaan + '2:' + Q.pertanyaan + ',"<>",\'' + T.SOAL.name + "'!" + Q.status + '2:' + Q.status + ',"")']
  ];
  sh.getRange(5, 1, utama.length, 1).setValues(utama.map(function (r) { return [r[0]]; }));
  sh.getRange(5, 2, utama.length, 1).setFormulas(utama.map(function (r) { return [r[1]]; }));
  sh.getRange(5, 2, utama.length, 1).setFontWeight('bold').setFontSize(13).setHorizontalAlignment('right');

  // --- Per kelas
  judulBagian_(sh, 'D4:H4', 'PER KELAS');
  sh.getRange('D5:H5').setValues([['Kelas', 'Siswa', 'Kuis', 'Rata-rata Nilai', 'Total Poin']]).setFontWeight('bold').setBackground('#F1F5F9');
  var perKelas = [];
  for (var k = 1; k <= 6; k++) {
    var r = 5 + k;
    perKelas.push([
      '=COUNTIF(' + abs(rS('kelas')) + ',$D' + r + ')',
      '=COUNTIF(' + abs(rN('kelas')) + ',$D' + r + ')',
      '=IFERROR(ROUND(AVERAGEIF(' + abs(rN('kelas')) + ',$D' + r + ',' + abs(rN('nilai')) + '),1),"-")',
      '=SUMIF(' + abs(rS('kelas')) + ',$D' + r + ',' + abs(rS('poin')) + ')'
    ]);
  }
  sh.getRange('D6:D11').setValues([[1], [2], [3], [4], [5], [6]]).setHorizontalAlignment('center');
  sh.getRange('E6:H11').setFormulas(perKelas);

  // --- 10 siswa teratas
  var siswaRange = "'" + T.SISWA.name + "'!A2:" + hurufTerakhir_(S);
  judulBagian_(sh, 'A13:D13', '10 SISWA TERATAS (TOTAL POIN)');
  sh.getRange('A14:D14').setValues([['Nama Siswa', 'Kelas', 'Sekolah', 'Total Poin']]).setFontWeight('bold').setBackground('#F1F5F9');
  sh.getRange('A15').setFormula('=IFERROR(QUERY(' + siswaRange + ',"select ' + S.nama + ', ' + S.kelas + ', ' + S.sekolah + ', ' + S.poin +
    ' where ' + S.nama + ' is not null order by ' + S.poin + ' desc limit 10",0),"Belum ada data")');

  // --- Per mata pelajaran
  var nilaiRange = "'" + T.NILAI.name + "'!A2:" + hurufTerakhir_(N);
  judulBagian_(sh, 'F13:H13', 'PER MATA PELAJARAN');
  sh.getRange('F14').setFormula('=IFERROR(QUERY(' + nilaiRange + ',"select ' + N.mapel + ', count(' + N.nilai + '), avg(' + N.nilai + ')' +
    ' where ' + N.mapel + ' is not null group by ' + N.mapel + ' order by count(' + N.nilai + ') desc' +
    " label " + N.mapel + " 'Mata Pelajaran', count(" + N.nilai + ") 'Kuis', avg(" + N.nilai + ") 'Rata-rata Nilai'" +
    " format avg(" + N.nilai + ") '0.0'\",0),\"Belum ada data\")");

  // --- 10 kuis terakhir
  judulBagian_(sh, 'A27:F27', '10 KUIS TERAKHIR');
  sh.getRange('A28:F28').setValues([['Waktu', 'Nama Siswa', 'Kelas', 'Mata Pelajaran', 'Materi', 'Nilai']]).setFontWeight('bold').setBackground('#F1F5F9');
  sh.getRange('A29').setFormula('=IFERROR(QUERY(' + nilaiRange + ',"select ' + N.waktu + ', ' + N.nama + ', ' + N.kelas + ', ' + N.mapel + ', ' + N.materi + ', ' + N.nilai +
    ' where ' + N.waktu + ' is not null order by ' + N.waktu + ' desc limit 10",0),"Belum ada data")');
  sh.getRange('A29:A38').setNumberFormat(FMT.date);

  sh.setColumnWidth(1, 230); sh.setColumnWidth(2, 90); sh.setColumnWidth(3, 170); sh.setColumnWidth(4, 170);
  sh.setColumnWidth(5, 200); sh.setColumnWidth(6, 170); sh.setColumnWidth(7, 120); sh.setColumnWidth(8, 120);
  sh.setFrozenRows(2);
  try { sh.protect().setDescription('Ringkasan dihitung otomatis').setWarningOnly(true); } catch (e) {}
  return sh;
}

function judulBagian_(sh, a1, teks) {
  var r = sh.getRange(a1);
  r.merge().setFontWeight('bold').setFontColor('#FFFFFF').setBackground(RINGKASAN.color);
  sh.getRange(r.getRow(), r.getColumn()).setValue(teks);
}

/** Urutan tab: Ringkasan, Siswa, Nilai, Rekap Mapel, Soal Guru, (Laporan Migrasi), lalu sheet teknis tersembunyi. */
function aturUrutanSheet_(ss) {
  var pos = 1;
  URUTAN_SHEET.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    ss.setActiveSheet(sh);
    ss.moveActiveSheet(pos++);
  });
  var ring = ss.getSheetByName(RINGKASAN.name);
  if (ring) ss.setActiveSheet(ring);
  // Sheet kosong bawaan ("Sheet1"/"Lembar1") dibuang
  ss.getSheets().forEach(function (sh) {
    if (URUTAN_SHEET.indexOf(sh.getName()) === -1 && sh.getLastRow() === 0 && sh.getLastColumn() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sh);
    }
  });
  [T.JAWABAN, T.PROFIL, T.SISTEM].forEach(function (spec) {
    var sh = ss.getSheetByName(spec.name);
    if (sh && !sh.isSheetHidden()) sh.hideSheet();
  });
}

/** { kunci: huruf kolom } untuk sheet yang sudah ada. */
function hurufKolom_(ss, spec) {
  var header = bacaJudul_(ss.getSheetByName(spec.name));
  var out = {};
  spec.cols.forEach(function (c) { out[c[0]] = colLetter_(cariJudul_(header, c[1]) + 1); });
  return out;
}

function hurufTerakhir_(letters) {
  var max = 0;
  Object.keys(letters).forEach(function (k) { max = Math.max(max, colIndex_(letters[k])); });
  return colLetter_(max);
}

function tulisSistem_(kunci, nilai, ket) {
  var t = tabel_(T.SISTEM);
  var row = t.cari('kunci', kunci);
  var data = { kunci: kunci, nilai: String(nilai), ket: ket || '' };
  if (row) t.ubah(row, data);
  else t.tambah(data);
}

// ==============================================================================
// 8. LAPISAN TABEL — baca/tulis berdasarkan JUDUL kolom, ditulis sekaligus di akhir
// ==============================================================================
function db_() {
  if (MEMO.ss) return MEMO.ss;
  var id = prop_(PROPS.DB_ID);
  if (!id) throw new Error('Database belum disiapkan. Buka Apps Script lalu jalankan langkah1_SiapkanDatabase.');
  MEMO.ss = SpreadsheetApp.openById(id);
  return MEMO.ss;
}

function tabel_(spec) {
  if (MEMO.tables[spec.name]) return MEMO.tables[spec.name];
  var ss = db_();
  var sh = ss.getSheetByName(spec.name);
  if (!sh) {
    // Sheet terhapus tidak sengaja → dibuat lagi lengkap dengan formatnya
    sh = siapkanSheet_(ss, spec);
    if (spec.hidden) sh.hideSheet();
  }
  MEMO.tables[spec.name] = new Tabel_(sh, spec);
  return MEMO.tables[spec.name];
}

/** Tulis semua perubahan yang masih di memori (dipanggil di akhir setiap permintaan). */
function simpanSemua_() {
  Object.keys(MEMO.tables).forEach(function (name) { MEMO.tables[name].simpan(); });
}

function Tabel_(sh, spec) {
  this.sh = sh;
  this.spec = spec;
  var header = bacaJudul_(sh);
  var self = this;
  this.col = {};
  this.tipe = {};
  this.keys = [];
  spec.cols.forEach(function (c) {
    var i = cariJudul_(header, c[1]);
    if (i === -1) {
      // Judul hilang (mis. terhapus) → ditambahkan kembali di kanan
      header.push(c[1]);
      i = header.length - 1;
      if (i + 1 > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), i + 1 - sh.getMaxColumns());
      sh.getRange(1, i + 1).setValue(c[1]).setFontWeight('bold');
    }
    self.col[c[0]] = i;
    self.tipe[c[0]] = c[2];
    self.keys.push(c[0]);
  });
  var idx = this.keys.map(function (k) { return self.col[k]; }).sort(function (a, b) { return a - b; });
  this.minCol = idx[0];
  this.maxCol = idx[idx.length - 1];
  // Kelompok kolom bersebelahan → satu setValues per kelompok (kolom guru di sela-selanya tidak ditimpa)
  this.runs = [];
  idx.forEach(function (c) {
    var last = self.runs[self.runs.length - 1];
    if (last && last[0] + last[1] === c) last[1]++;
    else self.runs.push([c, 1]);
  });
  this.reset_();
}

Tabel_.prototype.reset_ = function () {
  this._last = null;
  this._rows = {};
  this._dirty = {};
  this._baru = [];
  this._idx = {};
  this._full = {};
  this._all = null;
};

Tabel_.prototype.lastRow = function () {
  if (this._last === null) this._last = Math.max(1, this.sh.getLastRow());
  return this._last;
};

Tabel_.prototype.dariSel_ = function (values, row) {
  var o = { _row: row };
  for (var i = 0; i < this.keys.length; i++) {
    var k = this.keys[i];
    o[k] = dariSel_(this.tipe[k], values[this.col[k] - this.minCol]);
  }
  return o;
};

/** Nomor baris pertama yang isinya persis sama (0 bila tidak ada). */
Tabel_.prototype.cari = function (key, value) {
  value = String(value == null ? '' : value).trim();
  if (!value) return 0;
  var has = Object.prototype.hasOwnProperty;
  var memo = this._idx[key] || (this._idx[key] = {});
  if (has.call(memo, value) && memo[value]) return memo[value];
  for (var j = 0; j < this._baru.length; j++) {
    if (String(this._baru[j][key]).trim() === value) return (memo[value] = this._baru[j]._row);
  }
  if (has.call(memo, value)) return memo[value];
  var hit = 0;
  if (this._all) {
    // Semua baris sudah di memori → buat indeks sekali, lalu cari tanpa membaca sheet
    if (!this._full[key]) {
      this._all.forEach(function (o) {
        var v = String(o[key] == null ? '' : o[key]).trim();
        if (v && !memo[v]) memo[v] = o._row;
      });
      this._full[key] = true;
    }
    hit = memo[value] || 0;
  } else {
    var last = this.lastRow();
    if (last >= 2) {
      var f = this.sh.getRange(2, this.col[key] + 1, last - 1, 1).createTextFinder(value)
        .matchCase(true).matchEntireCell(true).findNext();
      hit = f ? f.getRow() : 0;
    }
  }
  memo[value] = hit;
  return hit;
};

/** Semua nomor baris yang isinya persis sama, urut dari atas. */
Tabel_.prototype.cariSemua = function (key, value) {
  value = String(value == null ? '' : value).trim();
  if (!value) return [];
  var out = [];
  var last = this.lastRow();
  if (last >= 2) {
    out = this.sh.getRange(2, this.col[key] + 1, last - 1, 1).createTextFinder(value)
      .matchCase(true).matchEntireCell(true).findAll()
      .map(function (r) { return r.getRow(); });
  }
  this._baru.forEach(function (o) { if (String(o[key]) === value) out.push(o._row); });
  return out.sort(function (a, b) { return a - b; });
};

Tabel_.prototype.baca = function (row) {
  if (this._rows[row]) return this._rows[row];
  var values = this.sh.getRange(row, this.minCol + 1, 1, this.maxCol - this.minCol + 1).getValues()[0];
  this._rows[row] = this.dariSel_(values, row);
  return this._rows[row];
};

/** Baca beberapa baris; baris yang berdekatan dibaca sekaligus. Urut naik. */
Tabel_.prototype.bacaBanyak = function (rows) {
  var self = this;
  var sorted = rows.filter(function (r, i) { return rows.indexOf(r) === i; }).sort(function (a, b) { return a - b; });
  var need = sorted.filter(function (r) { return !self._rows[r]; });
  var i = 0;
  while (i < need.length) {
    var start = need[i];
    var end = start;
    while (i + 1 < need.length && need[i + 1] - end <= 3) { i++; end = need[i]; }
    var values = this.sh.getRange(start, this.minCol + 1, end - start + 1, this.maxCol - this.minCol + 1).getValues();
    for (var r = start; r <= end; r++) {
      if (!this._rows[r]) this._rows[r] = this.dariSel_(values[r - start], r);
    }
    i++;
  }
  return sorted.map(function (r) { return self._rows[r]; });
};

/** Semua baris (termasuk yang baru ditambahkan di memori). */
Tabel_.prototype.semua = function () {
  if (this._all) return this._all.concat(this._baru);
  var last = this.lastRow();
  var out = [];
  if (last >= 2) {
    var values = this.sh.getRange(2, this.minCol + 1, last - 1, this.maxCol - this.minCol + 1).getValues();
    for (var i = 0; i < values.length; i++) {
      var row = i + 2;
      if (!this._rows[row]) this._rows[row] = this.dariSel_(values[i], row);
      out.push(this._rows[row]);
    }
  }
  this._all = out;
  this._full = {};
  return out.concat(this._baru);
};

/** Hanya kolom ringan (spec.light), tanpa JSON besar. */
Tabel_.prototype.semuaRingan = function () {
  var self = this;
  var keys = this.spec.light || this.keys;
  var last = this.lastRow();
  if (last < 2) return [];
  var cols = keys.map(function (k) { return self.col[k]; });
  var a = Math.min.apply(null, cols);
  var b = Math.max.apply(null, cols);
  var values = this.sh.getRange(2, a + 1, last - 1, b - a + 1).getValues();
  return values.map(function (v, i) {
    var o = { _row: i + 2 };
    keys.forEach(function (k) { o[k] = dariSel_(self.tipe[k], v[self.col[k] - a]); });
    return o;
  });
};

/** Isi satu kolom (untuk indeks cepat saat migrasi). */
Tabel_.prototype.isiKolom = function (key) {
  var last = this.lastRow();
  if (last < 2) return [];
  var tipe = this.tipe[key];
  return this.sh.getRange(2, this.col[key] + 1, last - 1, 1).getValues().map(function (v) { return dariSel_(tipe, v[0]); });
};

Tabel_.prototype.ubah = function (row, patch) {
  var o = this.baca(row);
  for (var k in patch) {
    if (Object.prototype.hasOwnProperty.call(patch, k) && this.tipe[k] && patch[k] !== undefined) o[k] = patch[k];
  }
  if (row <= this.lastRow()) this._dirty[row] = true;
  return o;
};

Tabel_.prototype.tambah = function (data) {
  var row = this.lastRow() + this._baru.length + 1;
  var o = { _row: row };
  for (var i = 0; i < this.keys.length; i++) {
    var k = this.keys[i];
    o[k] = data[k] === undefined ? '' : data[k];
  }
  this._baru.push(o);
  this._rows[row] = o;
  for (var key in this._idx) {
    var v = String(o[key] == null ? '' : o[key]).trim();
    if (v && !this._idx[key][v]) this._idx[key][v] = row;
  }
  return row;
};

/** Langsung tulis banyak baris baru di bawah (dipakai migrasi). */
Tabel_.prototype.tambahLangsung = function (list) {
  if (!list.length) return 0;
  this.simpan();
  var start = this.lastRow() + 1;
  this.tulisBlok_(start, list);
  this._last = start + list.length - 1;
  this._all = null;
  this._idx = {};
  this._full = {};
  return list.length;
};

/** Tulis ulang seluruh isi tabel (judul tetap). */
Tabel_.prototype.gantiSemua = function (list) {
  var last = this.lastRow();
  if (list.length) this.tulisBlok_(2, list);
  var sisa = last - (list.length + 1);
  if (sisa > 0) {
    var self = this;
    this.runs.forEach(function (run) {
      self.sh.getRange(list.length + 2, run[0] + 1, sisa, run[1]).clearContent();
    });
  }
  this.reset_();
  this._last = list.length + 1;
};

/** Tulis baris yang berubah + baris baru. */
Tabel_.prototype.simpan = function () {
  var self = this;
  var dirty = Object.keys(this._dirty).map(Number).sort(function (a, b) { return a - b; });
  var i = 0;
  while (i < dirty.length) {
    var start = dirty[i];
    var end = start;
    while (i + 1 < dirty.length && dirty[i + 1] === end + 1) { i++; end = dirty[i]; }
    var list = [];
    for (var r = start; r <= end; r++) list.push(this._rows[r]);
    this.tulisBlok_(start, list);
    i++;
  }
  this._dirty = {};
  if (this._baru.length) {
    var mulai = this.lastRow() + 1;
    this.tulisBlok_(mulai, this._baru);
    this._last = mulai + this._baru.length - 1;
    if (this._all) this._all = this._all.concat(this._baru);
    this._baru = [];
  }
};

Tabel_.prototype.tulisBlok_ = function (startRow, list) {
  var self = this;
  var endRow = startRow + list.length - 1;
  var max = this.sh.getMaxRows();
  if (endRow > max) this.sh.insertRowsAfter(max, endRow - max + 200);
  var CH = 2000;
  for (var off = 0; off < list.length; off += CH) {
    var part = list.slice(off, off + CH);
    this.runs.forEach(function (run) {
      var values = part.map(function (o) {
        var row = [];
        for (var c = run[0]; c < run[0] + run[1]; c++) {
          var k = self.keyAt_(c);
          row.push(keSel_(self.tipe[k], o[k]));
        }
        return row;
      });
      self.sh.getRange(startRow + off, run[0] + 1, part.length, run[1]).setValues(values);
    });
  }
};

Tabel_.prototype.keyAt_ = function (colIndex) {
  if (!this._byCol) {
    var m = {};
    var self = this;
    this.keys.forEach(function (k) { m[self.col[k]] = k; });
    this._byCol = m;
  }
  return this._byCol[colIndex];
};

/** Nilai sel → nilai di kode. */
function dariSel_(tipe, v) {
  if (v === undefined || v === null || v === '') return '';
  switch (tipe) {
    case 'date':
      return v instanceof Date ? v : (parseTanggal_(v) || '');
    case 'day':
      return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(v).slice(0, 10);
    case 'int':
    case 'num':
    case 'avg':
      var n = Number(v);
      return isNaN(n) ? '' : n;
    default:
      return String(v);
  }
}

/** Nilai di kode → nilai sel. */
function keSel_(tipe, v) {
  if (v === undefined || v === null || v === '') return '';
  switch (tipe) {
    case 'date':
      return v instanceof Date ? v : (parseTanggal_(v) || '');
    case 'int':
      var i = Math.round(Number(v));
      return isNaN(i) ? '' : i;
    case 'num':
    case 'avg':
      var n = Number(v);
      return isNaN(n) ? '' : Math.round(n * 1000) / 1000;
    default:
      return cellValue_(String(v));
  }
}

function bacaJudul_(sh) {
  var lastCol = sh.getLastColumn();
  if (lastCol < 1) return [];
  var first = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v).trim(); });
  while (first.length && first[first.length - 1] === '') first.pop();
  return first;
}

function cariJudul_(header, judul) {
  var target = normJudul_(judul);
  for (var i = 0; i < header.length; i++) {
    if (normJudul_(header[i]) === target) return i;
  }
  return -1;
}

function normJudul_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// ==============================================================================
// 9. UTILITAS
// ==============================================================================
function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function prop_(key) {
  if (!(key in MEMO.props)) MEMO.props[key] = PropertiesService.getScriptProperties().getProperty(key);
  return MEMO.props[key];
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
  MEMO.props[key] = value;
}

function tz_() {
  return Session.getScriptTimeZone() || 'Asia/Jakarta';
}

/** Teks tanggal dari mana pun (ISO, "yyyy-MM-dd HH:mm:ss", "dd/MM/yyyy HH:mm") → Date. */
function parseTanggal_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v || '').trim();
  if (!s) return null;
  var m;
  try {
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      var d = new Date(s);
      return isNaN(d.getTime()) ? null : d;
    }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) return Utilities.parseDate(m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]) + ' ' + pad2_(m[4] || 0) + ':' + (m[5] || '00') + ':' + (m[6] || '00'), tz_(), 'yyyy-MM-dd HH:mm:ss');
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?)?$/);
    if (m) return Utilities.parseDate(m[3] + '-' + pad2_(m[2]) + '-' + pad2_(m[1]) + ' ' + pad2_(m[4] || 0) + ':' + (m[5] || '00') + ':' + (m[6] || '00'), tz_(), 'yyyy-MM-dd HH:mm:ss');
  } catch (e) {
    return null;
  }
  return null;
}

function pad2_(n) {
  n = String(n);
  return n.length < 2 ? '0' + n : n;
}

function waktuMs_(v) {
  var d = v instanceof Date ? v : parseTanggal_(v);
  return d ? d.getTime() : 0;
}

function iso_(v) {
  var d = v instanceof Date ? v : parseTanggal_(v);
  return d ? d.toISOString() : '';
}

/** Tanggal Senin minggu ini (zona waktu skrip), mis. "2026-12-14". */
function weekKey_(date) {
  var s = Utilities.formatDate(date || new Date(), tz_(), 'yyyy-MM-dd');
  var p = s.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  var dow = (d.getUTCDay() + 6) % 7; // 0 = Senin
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

function lbCacheKey_() {
  return CACHE_KEYS.LB + '_' + weekKey_();
}

/** Cegah formula injection: teks yang diawali "=" disimpan sebagai teks biasa. */
function cellValue_(v) {
  if (typeof v === 'string' && v.charAt(0) === '=') return "'" + v;
  return v;
}

function cleanText_(v, max) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 500);
}

/** Nama & sekolah tampil di HP siswa lain → buang karakter HTML, rapikan spasi. */
function cleanName_(v, max) {
  return cleanText_(v, (max || 60) * 2).replace(/[<>"'`&]/g, '').replace(/\s+/g, ' ').trim().slice(0, max || 60);
}

function kunciNama_(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function toInt_(v, fallback) {
  var n = parseInt(v, 10);
  return isNaN(n) ? fallback : n;
}

function num_(v) {
  var n = Number(v);
  return isNaN(n) ? 0 : n;
}

function round1_(v) {
  return Math.round(v * 10) / 10;
}

function clampNum_(v, min, max) {
  var n = Number(v);
  if (isNaN(n)) n = 0;
  return Math.min(max, Math.max(min, n));
}

function clampKelas_(v) {
  return Math.min(6, Math.max(1, toInt_(v, 1)));
}

function gabung_(a, b) {
  var out = {};
  Object.keys(a).forEach(function (k) { out[k] = a[k]; });
  Object.keys(b).forEach(function (k) { out[k] = b[k]; });
  return out;
}

function safeParse_(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) { return null; }
}

function normKode_(kode) {
  return String(kode || '').trim().toUpperCase();
}

function isValidKode_(kode) {
  return /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(kode || ''));
}

function generateKode_() {
  var out = '';
  for (var i = 0; i < 8; i++) {
    if (i === 4) out += '-';
    out += KODE_ALPHABET.charAt(Math.floor(Math.random() * KODE_ALPHABET.length));
  }
  return out;
}

function mapelKeyOf_(mapelId, mapelNama) {
  return String(mapelId || '').trim() || String(mapelNama || '').toLowerCase().trim() || 'umum';
}

function kunciRekap_(kode, nama, sekolah, mapelId, mapelNama) {
  var who = normKode_(kode) || ('lama:' + kunciNama_(nama) + '|' + kunciNama_(sekolah));
  return who + '#' + mapelKeyOf_(mapelId, mapelNama);
}

/** { id, nama } baku dari ID dan/atau nama mapel apa pun (mis. "matematika", "IPAS"). */
function mapelBaku_(id, nama) {
  var i = String(id || '').trim().toLowerCase();
  var n = String(nama || '').trim();
  var nl = n.toLowerCase();
  for (var a = 0; a < MAPEL.length; a++) {
    if (i && i === MAPEL[a][0]) return { id: MAPEL[a][0], nama: MAPEL[a][1] };
  }
  if (nl) {
    for (var b = 0; b < MAPEL.length; b++) {
      var baku = MAPEL[b][1].toLowerCase();
      if (nl === baku || nl === MAPEL[b][0]) return { id: MAPEL[b][0], nama: MAPEL[b][1] };
    }
    for (var c = 0; c < MAPEL.length; c++) {
      var pendek = MAPEL[c][1].toLowerCase().split(' (')[0];
      if (nl.indexOf(pendek) === 0 || pendek.indexOf(nl) === 0) return { id: MAPEL[c][0], nama: MAPEL[c][1] };
    }
  }
  return { id: cleanText_(id, 40), nama: cleanText_(n, 80) };
}

function labelJenis_(kode) {
  var k = String(kode || '').trim().toLowerCase();
  if (!k) return JENIS.reguler;
  if (JENIS[k]) return JENIS[k];
  for (var key in JENIS) {
    if (JENIS[key].toLowerCase() === k) return JENIS[key];
  }
  return cleanText_(kode, 30);
}

function kodeJenis_(label) {
  var l = String(label || '').trim().toLowerCase();
  for (var key in JENIS) {
    if (JENIS[key].toLowerCase() === l || key === l) return key;
  }
  return l || 'reguler';
}

function normTingkat_(v) {
  var t = String(v || '').trim().toLowerCase();
  if (t === 'sulit' || t === 'susah' || t === 'hots') return 'tantangan';
  return TINGKAT.indexOf(t) !== -1 ? t : 'sedang';
}

function normStatus_(v) {
  var s = String(v || '').trim().toLowerCase();
  if (!s) return 'aktif';
  if (s === 'hapus' || s === 'terhapus') return 'dihapus';
  if (s === 'non-aktif' || s === 'tidak aktif' || s === 'off') return 'nonaktif';
  return STATUS_SOAL.indexOf(s) !== -1 ? s : 'aktif';
}

/** "A".."D" (atau "a", "1".."4") → indeks 0..3; -1 bila tidak terbaca. */
function hurufKunci_(v) {
  var s = String(v == null ? '' : v).trim().toUpperCase().charAt(0);
  var i = ['A', 'B', 'C', 'D'].indexOf(s);
  if (i !== -1) return i;
  var n = toInt_(s, 0);
  return n >= 1 && n <= 4 ? n - 1 : -1;
}

function faseDariKelas_(kelas) {
  return kelas <= 2 ? 'A' : (kelas <= 4 ? 'B' : 'C');
}

/** Rumus ID paket yang sama dengan v3 (agar bintang siswa untuk paket guru tetap). */
function paketIdDefault_(kelas, mapelIdAtauNama, materi) {
  return 'srv-k' + kelas + '-' + slugify_(mapelIdAtauNama) + '-' + slugify_(materi);
}

function slugify_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
}

function sanitizeProfil_(profil) {
  profil = (profil && typeof profil === 'object') ? profil : {};
  var avatar = cleanText_(profil.avatar, 30).replace(/[^a-z_]/g, '') || 'kucing';
  var badges = Array.isArray(profil.badgesEarned)
    ? profil.badgesEarned.map(function (b) { return cleanText_(b, 40).replace(/[^a-zA-Z0-9_]/g, ''); }).filter(String).slice(0, 100)
    : [];
  var clean = {
    id: cleanText_(profil.id, 60),
    nama: cleanName_(profil.nama, 40) || 'Teman Belajar',
    sekolah: cleanName_(profil.sekolah, 60) || 'SD Merdeka',
    kelas: clampKelas_(profil.kelas),
    avatar: avatar,
    totalPoin: clampNum_(profil.totalPoin, 0, 10000000),
    level: clampNum_(profil.level, 1, 999),
    streak: clampNum_(profil.streak, 0, 10000),
    jumlahKuis: clampNum_(profil.jumlahKuis, 0, 1000000),
    badgesEarned: badges
  };

  // Salinan profil lengkap (untuk dipulihkan di HP lain), dengan nilai yang sudah dibersihkan
  var full = {};
  Object.keys(profil).forEach(function (k) {
    if (k !== 'email' && k.charAt(0) !== '_') full[k] = profil[k];
  });
  Object.keys(clean).forEach(function (k) { full[k] = clean[k]; });
  var json = JSON.stringify(full);
  clean._json = json.length > LIMITS.MAX_CELL ? JSON.stringify(clean) : json;

  var bintang = 0;
  if (profil.stars && typeof profil.stars === 'object') {
    Object.keys(profil.stars).forEach(function (k) {
      bintang += Math.min(3, Math.max(0, toInt_(profil.stars[k], 0)));
    });
  }
  clean.bintang = bintang;
  return clean;
}

function buildDetailJson_(hasil) {
  var soal = Array.isArray(hasil.soalData) ? hasil.soalData.slice(0, 30) : [];
  var jawab = Array.isArray(hasil.jawabanData) ? hasil.jawabanData.slice(0, 30) : [];
  var detail = {
    s: soal.map(function (q) {
      q = q || {};
      return {
        id: cleanText_(q.id, 80),
        pertanyaan: cleanText_(q.pertanyaan, 2000),
        pilihan: (Array.isArray(q.pilihan) ? q.pilihan : []).slice(0, 4).map(function (p) { return cleanText_(p, 500); }),
        jawabanBenar: toInt_(q.jawabanBenar, 0),
        pembahasan: cleanText_(q.pembahasan, 2000),
        kesulitan: cleanText_(q.kesulitan, 20)
      };
    }),
    j: jawab.map(function (a) {
      a = a || {};
      return { soalId: cleanText_(a.soalId, 80), dipilih: toInt_(a.dipilih, -1), status: cleanText_(a.status, 20), jawabanBenar: toInt_(a.jawabanBenar, 0) };
    })
  };
  var json = JSON.stringify(detail);
  if (json.length > LIMITS.MAX_CELL) {
    detail.s.forEach(function (q) { q.pembahasan = ''; });
    json = JSON.stringify(detail);
  }
  if (json.length > LIMITS.MAX_CELL) json = JSON.stringify({ s: [], j: detail.j });
  return json;
}

function colLetter_(n) {
  var s = '';
  while (n > 0) {
    var m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function colIndex_(letters) {
  var n = 0;
  for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
  return n;
}

function hexDigest_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var h = ((b + 256) % 256).toString(16);
    return h.length === 1 ? '0' + h : h;
  }).join('');
}

/** Sidik data untuk mendeteksi "tidak berubah". */
function hashOf_(s) {
  return hexDigest_(s).slice(0, 16);
}

/** ID publik siswa di peringkat. Memakai garam rahasia, jadi kode siswa tidak bisa ditebak darinya. */
function pidFor_(who) {
  if (MEMO.pids[who]) return MEMO.pids[who];
  var salt = prop_(PROPS.PID_SALT);
  if (!salt) {
    salt = Utilities.getUuid();
    setProp_(PROPS.PID_SALT, salt);
  }
  MEMO.pids[who] = hexDigest_(salt + '|' + who).slice(0, 12);
  return MEMO.pids[who];
}

// Cache besar: dipotong-potong karena CacheService membatasi 100 KB per nilai.
// Penunjuk "jumlah|token" disimpan terakhir, jadi pembaca tidak pernah mencampur dua versi.
function getBig_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var head = cache.get(key);
    if (!head) return null;
    var parts = head.split('|');
    var n = parseInt(parts[0], 10);
    var keys = [];
    for (var i = 0; i < n; i++) keys.push(key + ':' + parts[1] + ':' + i);
    var got = cache.getAll(keys);
    var s = '';
    for (var j = 0; j < n; j++) {
      if (got[keys[j]] == null) return null;
      s += got[keys[j]];
    }
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}

function putBig_(key, value, seconds) {
  try {
    var s = JSON.stringify(value);
    var size = LIMITS.CACHE_CHUNK;
    var n = Math.max(1, Math.ceil(s.length / size));
    if (n > 20) return; // > ±900 KB: tidak di-cache, data tetap benar
    var token = Utilities.getUuid().slice(0, 8);
    var parts = {};
    for (var i = 0; i < n; i++) parts[key + ':' + token + ':' + i] = s.substr(i * size, size);
    var cache = CacheService.getScriptCache();
    cache.putAll(parts, seconds + 60);
    cache.put(key, n + '|' + token, seconds);
  } catch (e) { /* cache penuh: abaikan, data tetap benar */ }
}

function invalidate_(key) {
  try { CacheService.getScriptCache().remove(key); } catch (e) {}
}
