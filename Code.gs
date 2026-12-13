/**
 * ==============================================================================
 * KuisPintar SD — Backend Google Sheets (Code.gs) v3.1.0
 * Pola: GAS sebagai REST API JSON murni (frontend statis di Vercel)
 * ==============================================================================
 *
 * YANG DISIMPAN DI SPREADSHEET:
 *   1. Siswa          → profil, poin XP, level, lencana, kode siswa (login lintas HP)
 *   2. HasilKuis      → ringkasan setiap kuis (ringan & mudah dibaca guru)
 *   3. DetailJawaban  → isi soal + jawaban tiap kuis (untuk pembahasan di HP lain)
 *   4. RekapPeringkat → total poin per siswa per mapel, diperbarui otomatis
 *                       (dasar papan peringkat + rekap nilai untuk guru)
 *   5. BankSoalKustom → soal buatan guru, otomatis muncul di HP semua siswa
 *   6. AppConfig      → informasi pemasangan
 *
 * KENAPA RESPONS CEPAT:
 *   - Saat aplikasi dibuka cukup 1 permintaan (action=bootstrap): soal guru + peringkat.
 *     Bila tidak ada yang berubah, server hanya menjawab "tidak berubah" (beberapa byte).
 *   - Peringkat dibaca dari RekapPeringkat (kecil), tidak menjumlah ulang seluruh HasilKuis.
 *   - Kolom berisi JSON besar tidak pernah ikut dibaca kecuali memang diperlukan.
 *   - Mencari baris memakai TextFinder (dicari di server Google), bukan menyalin seluruh kolom.
 *   - Hasil olahan disimpan di CacheService (dipotong-potong, jadi tidak terbentur batas 100 KB).
 *
 * CARA PASANG (ringkas — panduan lengkap ada di PANDUAN-DATABASE.md):
 *   1. Buka spreadsheet → Ekstensi → Apps Script → tempel seluruh file ini.
 *   2. Pilih fungsi setupAppEnvironment → Jalankan → izinkan akses.
 *      Log akan menampilkan KUNCI GURU (simpan baik-baik).
 *   3. Terapkan → Deployment baru → Aplikasi web
 *        Jalankan sebagai: Saya | Yang memiliki akses: Siapa saja
 *   4. Salin URL /exec ke config.js (GAS_URL) lalu deploy ulang frontend.
 *   Memperbarui dari versi lama: tempel file ini, jalankan setupAppEnvironment sekali,
 *   lalu Terapkan → Kelola deployment → Edit → Versi baru (URL tetap sama).
 *
 * ATURAN API:
 *   GET  ?action=bootstrap&kode=&qh=&lh=     (dipakai aplikasi saat dibuka)
 *        ?action=ping | getStudent&kode= | getLeaderboard[&kode=] | getQuestions
 *   POST body JSON (Content-Type text/plain) { action, ... }
 *        registerStudent | saveProgress | saveResult | batch
 *        checkTeacherKey | saveQuestions | deleteQuestions   (wajib teacherKey)
 *   Semua respons: { success: true|false, message?, ... }
 */

var APP_VERSION = '3.1.0';

// ------------------------------------------------------------------------------
// SKEMA SHEET (kunci internal → judul kolom yang terbaca guru)
// Kolom dibaca berdasarkan JUDUL, jadi urutan kolom boleh diubah guru dan
// kolom baru otomatis ditambahkan di kanan tanpa merusak data lama.
// heavy    = kolom berisi JSON besar; dilewati saat membaca banyak baris.
// optional = dibaca bila judulnya ada, tetapi tidak dibuat untuk pemasangan baru.
// ------------------------------------------------------------------------------
var SCHEMA = {
  SISWA: {
    name: 'Siswa',
    color: '#065F46',
    cols: [
      ['kode', 'Kode Siswa'],
      ['nama', 'Nama Siswa'],
      ['sekolah', 'Asal Sekolah'],
      ['kelas', 'Kelas'],
      ['avatar', 'Avatar'],
      ['totalPoin', 'Total Poin XP'],
      ['level', 'Level'],
      ['streak', 'Streak Hari'],
      ['jumlahKuis', 'Jumlah Kuis'],
      ['lencana', 'Lencana'],
      ['dibuat', 'Terdaftar'],
      ['aktif', 'Terakhir Aktif'],
      ['profil', 'Data Profil (JSON)'],
      ['riwayat', 'Riwayat Terakhir (JSON)']
    ],
    heavy: ['profil', 'riwayat']
  },
  HASIL: {
    name: 'HasilKuis',
    color: '#4F46E5',
    cols: [
      ['id', 'ID Hasil'],
      ['waktu', 'Waktu Pengerjaan'],
      ['nama', 'Nama Siswa'],
      ['kelas', 'Kelas'],
      ['sekolah', 'Asal Sekolah'],
      ['mapel', 'Mata Pelajaran'],
      ['materi', 'Judul Materi'],
      ['skor', 'Skor Akhir'],
      ['benar', 'Jumlah Benar'],
      ['salah', 'Jumlah Salah'],
      ['durasi', 'Durasi (Detik)'],
      ['level', 'Level Siswa'],
      ['modeTimer', 'Mode Timer'],
      ['kode', 'Kode Siswa'],
      ['mapelId', 'ID Mapel'],
      ['paketId', 'ID Paket'],
      ['jenis', 'Jenis Kuis'],
      ['poin', 'Poin Didapat'],
      ['waktuPerangkat', 'Waktu di Perangkat']
    ],
    // v3.0.0 menyimpan detail jawaban di sheet ini. Tetap dibaca bila ada, tidak dibuat lagi.
    optional: [['detail', 'Detail Jawaban (JSON)']],
    heavy: ['detail']
  },
  DETAIL: {
    name: 'DetailJawaban',
    color: '#6D28D9',
    cols: [
      ['id', 'ID Hasil'],
      ['kode', 'Kode Siswa'],
      ['waktu', 'Waktu Simpan'],
      ['detail', 'Detail Jawaban (JSON)']
    ],
    heavy: ['detail']
  },
  REKAP: {
    name: 'RekapPeringkat',
    color: '#B45309',
    cols: [
      ['id', 'ID Rekap'],
      ['kode', 'Kode Siswa'],
      ['nama', 'Nama Siswa'],
      ['kelas', 'Kelas'],
      ['sekolah', 'Asal Sekolah'],
      ['mapel', 'Mata Pelajaran'],
      ['mapelId', 'ID Mapel'],
      ['poin', 'Total Poin'],
      ['jumlah', 'Jumlah Kuis'],
      ['rata', 'Rata-rata Skor'],
      ['terbaik', 'Skor Terbaik'],
      ['terakhir', 'Terakhir Main']
    ]
  },
  SOAL: {
    name: 'BankSoalKustom',
    color: '#92400E',
    cols: [
      ['id', 'ID Soal'],
      ['kelas', 'Kelas'],
      ['mapel', 'Mata Pelajaran'],
      ['materi', 'Judul Materi'],
      ['pertanyaan', 'Teks Pertanyaan'],
      ['a', 'Pilihan A'],
      ['b', 'Pilihan B'],
      ['c', 'Pilihan C'],
      ['d', 'Pilihan D'],
      ['kunci', 'Kunci Jawaban'],
      ['pembahasan', 'Pembahasan Edukatif'],
      ['kesulitan', 'Tingkat Kesulitan'],
      ['penulis', 'Dibuat Oleh'],
      ['paketId', 'ID Paket'],
      ['mapelId', 'ID Mapel'],
      ['fase', 'Fase'],
      ['deskripsi', 'Deskripsi Materi'],
      ['status', 'Status'],
      ['diubah', 'Diubah']
    ]
  }
};

var LIMITS = {
  MAX_BODY: 300000,       // batas ukuran body POST (karakter)
  MAX_CELL: 45000,        // batas aman isi sel (limit Sheets 50.000)
  MAX_BATCH: 25,          // item per batch
  HISTORY_RETURN: 40,     // riwayat yang dikembalikan saat masuk dengan kode
  DETAIL_RETURN: 10,      // ...dan yang disertai detail pembahasan
  LB_MAX_STUDENTS: 500,   // sekolah ≤ 500 siswa: semua siswa dikirim (peringkat 100% akurat)
  LB_TOP_PER_KELAS: 40,   // bila lebih: 40 terbaik tiap kelas (semua mapel)...
  LB_TOP_PER_GROUP: 15,   // ...ditambah 15 terbaik tiap kelas+mapel
  LB_LEGACY_MAX: 600,     // getLeaderboard (aplikasi versi lama)
  LB_CACHE_SEC: 300,      // dihapus otomatis setiap ada nilai baru
  Q_CACHE_SEC: 300,       // soal yang diketik langsung di spreadsheet muncul ≤ 5 menit
  CACHE_CHUNK: 45000      // ukuran potongan cache (batas CacheService 100 KB per nilai)
};

var CACHE_KEYS = { LB: 'kp31_lb', Q: 'kp31_q' };
var PROPS = { REKAP_READY: 'REKAP_READY_V1', PID_SALT: 'PID_SALT', SPREADSHEET_ID: 'SPREADSHEET_ID', TEACHER_KEY: 'TEACHER_KEY' };
var KODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // tanpa I, L, O, 0, 1 (mudah tertukar)

// Simpanan sementara selama SATU eksekusi (spreadsheet, tabel, properti)
var MEMO = null;
function resetMemo() {
  MEMO = { ss: null, tables: {}, props: {}, pids: {} };
}
resetMemo();

// ==============================================================================
// 1. ENTRY POINTS
// ==============================================================================
function doGet(e) {
  resetMemo();
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var action = p.action || 'ping';

    switch (action) {
      case 'ping':
        return buildResponse({
          success: true,
          app: 'KuisPintar SD Backend API',
          version: APP_VERSION,
          serverTime: new Date().toISOString()
        });
      case 'bootstrap': return buildResponse(apiBootstrap(p));
      case 'getStudent': return buildResponse(apiGetStudent(p.kode));
      case 'getLeaderboard': return buildResponse(apiGetLeaderboard(p.kode));
      case 'getQuestions': return buildResponse(apiGetQuestions());
      default: return buildResponse({ success: false, message: 'Aksi tidak dikenali: ' + action });
    }
  } catch (err) {
    return buildResponse({ success: false, message: 'Kesalahan server: ' + err.message });
  }
}

function doPost(e) {
  resetMemo();
  var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '';
  if (raw.length > LIMITS.MAX_BODY) {
    return buildResponse({ success: false, retry: false, message: 'Data terlalu besar.' });
  }

  var body;
  try {
    body = JSON.parse(raw || '{}');
  } catch (parseErr) {
    return buildResponse({ success: false, retry: false, message: 'Format JSON tidak valid.' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return buildResponse({ success: false, retry: true, message: 'Server sedang sibuk. Coba lagi sebentar.' });
  }

  try {
    var result;
    if (body.action === 'batch') {
      var items = Array.isArray(body.items) ? body.items.slice(0, LIMITS.MAX_BATCH) : [];
      var results = items.map(function (item) {
        try {
          return handleAction(item);
        } catch (itemErr) {
          return { success: false, retry: false, message: itemErr.message };
        }
      });
      result = { success: true, results: results };
    } else {
      result = handleAction(body);
    }
    SpreadsheetApp.flush();
    return buildResponse(result);
  } catch (err) {
    return buildResponse({ success: false, retry: true, message: 'Kesalahan server: ' + err.message });
  } finally {
    lock.releaseLock();
  }
}

function handleAction(body) {
  switch (body.action) {
    case 'registerStudent': return apiRegisterStudent(body.profil);
    case 'saveProgress': return apiSaveProgress(body.kode, body.profil);
    case 'saveResult': return apiSaveResult(body.kode, body.profil, body.hasil);
    case 'checkTeacherKey': return requireTeacher(body.teacherKey) || { success: true, message: 'Kunci Guru valid.' };
    case 'saveQuestions': return requireTeacher(body.teacherKey) || apiSaveQuestions(body.items, body.penulis);
    case 'deleteQuestions': return requireTeacher(body.teacherKey) || apiDeleteQuestions(body.ids);
    default: return { success: false, retry: false, message: 'Aksi tidak dikenali: ' + body.action };
  }
}

// ==============================================================================
// 2. BOOTSTRAP — satu permintaan saat aplikasi dibuka
// ==============================================================================
function apiBootstrap(p) {
  var kode = normKode(p.kode);
  var q = getQuestionsData();
  var lb = getLeaderboardData();
  return {
    success: true,
    version: APP_VERSION,
    serverTime: new Date().toISOString(),
    selfPid: isValidKode(kode) ? pidFor(kode) : '',
    questions: (p.qh && p.qh === q.hash)
      ? { hash: q.hash, notModified: true }
      : { hash: q.hash, data: q.data, deleted: q.deleted },
    leaderboard: (p.lh && p.lh === lb.hash)
      ? { hash: lb.hash, notModified: true }
      : { hash: lb.hash, updatedAt: lb.updatedAt, students: lb.students, mapel: lb.mapel, scores: lb.scores }
  };
}

// ==============================================================================
// 3. SISWA & PROGRES
// ==============================================================================
function apiRegisterStudent(profil) {
  profil = sanitizeProfil(profil);
  var table = openTable(SCHEMA.SISWA);
  var kode;
  do {
    kode = generateKode();
  } while (table.find('kode', kode));

  upsertStudent(table, kode, profil, 0);
  invalidate(CACHE_KEYS.LB);
  return { success: true, kode: kode };
}

function apiSaveProgress(kode, profil) {
  if (!isValidKode(kode)) return { success: false, retry: false, message: 'Kode siswa tidak valid.' };
  upsertStudent(openTable(SCHEMA.SISWA), kode, sanitizeProfil(profil));
  invalidate(CACHE_KEYS.LB);
  return { success: true, kode: kode };
}

function apiSaveResult(kode, profil, hasil) {
  if (!isValidKode(kode)) return { success: false, retry: false, message: 'Kode siswa tidak valid.' };
  if (!hasil || !hasil.id) return { success: false, retry: false, message: 'Data hasil kuis kosong.' };

  var resultId = cleanText(hasil.id, 60);
  var hasilTable = openTable(SCHEMA.HASIL);
  var p = profil ? sanitizeProfil(profil) : null;

  // Anti-duplikat: hasil yang sama boleh dikirim ulang berkali-kali (antrean offline)
  if (hasilTable.find('id', resultId)) {
    if (p) upsertStudent(openTable(SCHEMA.SISWA), kode, p);
    return { success: true, id: resultId, duplicate: true };
  }

  var info = p || {};
  var waktu = nowString();
  var entry = {
    kode: kode,
    nama: info.nama || cleanName(hasil.playerName, 40) || 'Teman Belajar',
    sekolah: info.sekolah || 'SD Merdeka',
    kelas: toInt(hasil.kelas, 1),
    mapel: cleanText(hasil.mapelNama, 80),
    mapelId: cleanText(hasil.mapelId, 40),
    skor: clampNum(hasil.skor, 0, 100),
    poin: clampNum(hasil.poinDidapat != null ? hasil.poinDidapat : hasil.skor, 0, 1000),
    waktu: waktu
  };

  hasilTable.append({
    id: resultId,
    waktu: waktu,
    nama: entry.nama,
    kelas: entry.kelas,
    sekolah: entry.sekolah,
    mapel: entry.mapel,
    materi: cleanText(hasil.materiJudul, 200),
    skor: entry.skor,
    benar: clampNum(hasil.jumlahBenar, 0, 100),
    salah: clampNum(hasil.jumlahSalah, 0, 100),
    durasi: clampNum(hasil.durasiDetik, 0, 86400),
    level: toInt(info.level, 1),
    modeTimer: cleanText(hasil.modeTimer, 20) || 'santai',
    kode: kode,
    mapelId: entry.mapelId,
    paketId: cleanText(hasil.quizPackageId, 80),
    jenis: cleanText(hasil.jenis, 20) || 'reguler',
    poin: entry.poin,
    waktuPerangkat: cleanText(hasil.tanggal, 40)
  });
  openTable(SCHEMA.DETAIL).append({ id: resultId, kode: kode, waktu: waktu, detail: buildDetailJson(hasil) });

  // Ringkasan juga disimpan di baris siswa → "masuk dengan kode" cukup membaca 1 baris
  upsertStudent(openTable(SCHEMA.SISWA), kode, info, undefined, {
    id: resultId,
    quizPackageId: cleanText(hasil.quizPackageId, 80),
    kelas: entry.kelas,
    mapelId: entry.mapelId,
    mapelNama: entry.mapel,
    materiJudul: cleanText(hasil.materiJudul, 200),
    skor: entry.skor,
    jumlahBenar: clampNum(hasil.jumlahBenar, 0, 100),
    jumlahSalah: clampNum(hasil.jumlahSalah, 0, 100),
    durasiDetik: clampNum(hasil.durasiDetik, 0, 86400),
    modeTimer: cleanText(hasil.modeTimer, 20) || 'santai',
    tanggal: cleanText(hasil.tanggal, 40) || waktu
  });

  // Rekap langsung diperbarui. Bila rekap belum pernah dibangun, pembangunan
  // pertama nanti menghitung hasil ini dari HasilKuis, jadi tidak ada yang terlewat.
  if (rekapReady()) addToRekap(kode, entry);

  invalidate(CACHE_KEYS.LB);
  return { success: true, id: resultId };
}

function apiGetStudent(kode) {
  kode = normKode(kode);
  if (!isValidKode(kode)) return { success: false, message: 'Format kode siswa salah. Contoh: ABCD-2345' };

  var siswa = openTable(SCHEMA.SISWA);
  var rowNumber = siswa.find('kode', kode);
  if (!rowNumber) return { success: false, message: 'Kode siswa tidak ditemukan.' };
  var rowObj = siswa.readRow(rowNumber);

  var profil = safeParse(rowObj.profil) || {};
  profil.kodeSiswa = kode;
  profil.nama = profil.nama || rowObj.nama;
  profil.sekolah = profil.sekolah || rowObj.sekolah;
  profil.kelas = profil.kelas || toInt(rowObj.kelas, 1);
  profil.avatar = profil.avatar || rowObj.avatar;
  profil.totalPoin = Math.max(toInt(profil.totalPoin, 0), toInt(rowObj.totalPoin, 0));

  // Riwayat ringkas sudah ada di baris siswa. Siswa dari versi lama belum punya →
  // cari barisnya di HasilKuis (hanya baris milik siswa ini, lewat TextFinder).
  var detailById = {};
  var legacyRead = false;
  var list = safeParse(rowObj.riwayat);
  if (!Array.isArray(list)) {
    list = historyFromHasil(kode, detailById);
    legacyRead = true;
  }
  list = list.slice(0, LIMITS.HISTORY_RETURN);

  // Detail pembahasan hanya untuk kuis terbaru, agar respons tetap kecil
  var recent = list.slice(0, LIMITS.DETAIL_RETURN);
  var lacking = function () { return recent.some(function (h) { return !detailById[String(h.id)]; }); };
  if (lacking()) {
    var detailTable = openTable(SCHEMA.DETAIL);
    detailTable.readRows(detailTable.findAll('kode', kode).slice(-LIMITS.DETAIL_RETURN)).forEach(function (d) {
      detailById[String(d.id)] = d.detail;
    });
  }
  // Kuis dari v3.0.0: detailnya masih di kolom "Detail Jawaban (JSON)" milik HasilKuis
  if (!legacyRead && lacking() && openTable(SCHEMA.HASIL).has('detail')) {
    var legacy = {};
    historyFromHasil(kode, legacy);
    Object.keys(legacy).forEach(function (k) { if (!detailById[k]) detailById[k] = legacy[k]; });
  }

  var hasil = list.map(function (h, i) {
    var key = String(h.id);
    var detail = i < LIMITS.DETAIL_RETURN ? (safeParse(detailById[key]) || {}) : {};
    var out = {};
    Object.keys(h).forEach(function (k) { out[k] = h[k]; });
    out.playerName = profil.nama;
    out.soalData = detail.s || [];
    out.jawabanData = detail.j || [];
    return out;
  });

  return { success: true, profil: profil, hasil: hasil };
}

/** Riwayat siswa dari HasilKuis (terbaru dulu). Hanya untuk siswa dari versi lama. */
function historyFromHasil(kode, legacyDetailOut) {
  var table = openTable(SCHEMA.HASIL);
  return table.readRows(table.findAll('kode', kode).slice(-LIMITS.HISTORY_RETURN)).reverse().map(function (r) {
    if (legacyDetailOut && r.detail) legacyDetailOut[String(r.id)] = r.detail;
    return {
      id: r.id, quizPackageId: r.paketId, kelas: toInt(r.kelas, 1), mapelId: r.mapelId, mapelNama: r.mapel,
      materiJudul: r.materi, skor: toInt(r.skor, 0), jumlahBenar: toInt(r.benar, 0), jumlahSalah: toInt(r.salah, 0),
      durasiDetik: toInt(r.durasi, 0), modeTimer: r.modeTimer, tanggal: r.waktuPerangkat || r.waktu
    };
  });
}

/**
 * knownRow: undefined = cari dulu, 0 = pasti siswa baru.
 * summary : ringkasan kuis baru untuk kolom "Riwayat Terakhir (JSON)".
 */
function upsertStudent(table, kode, p, knownRow, summary) {
  var rowNumber = knownRow === undefined ? table.find('kode', kode) : knownRow;
  var existing = rowNumber ? table.readRow(rowNumber) : null;
  var now = nowString();
  var data = {
    kode: kode,
    nama: p.nama || (existing && existing.nama) || 'Teman Belajar',
    sekolah: p.sekolah || (existing && existing.sekolah) || 'SD Merdeka',
    kelas: p.kelas || (existing && existing.kelas) || 1,
    avatar: p.avatar || (existing && existing.avatar) || 'kucing',
    totalPoin: p.totalPoin,
    level: p.level,
    streak: p.streak,
    jumlahKuis: p.jumlahKuis,
    lencana: p.badgesEarned ? p.badgesEarned.join(', ') : undefined,
    aktif: now,
    profil: p._json
  };
  if (summary) {
    var riwayat = existing ? safeParse(existing.riwayat) : [];
    // Siswa dari versi lama: isi riwayat sekali dari HasilKuis (baris yang baru disimpan sudah ikut)
    if (!Array.isArray(riwayat)) {
      riwayat = historyFromHasil(kode).filter(function (h) { return String(h.id) !== String(summary.id); });
    }
    riwayat = [summary].concat(riwayat).slice(0, LIMITS.HISTORY_RETURN);
    var json = JSON.stringify(riwayat);
    while (json.length > LIMITS.MAX_CELL && riwayat.length > 1) {
      riwayat.pop();
      json = JSON.stringify(riwayat);
    }
    data.riwayat = json;
  }
  if (existing) {
    table.update(rowNumber, data, existing);
  } else {
    data.dibuat = now;
    if (!data.riwayat) data.riwayat = '[]';
    table.append(data);
  }
}

// ==============================================================================
// 4. PAPAN PERINGKAT (dari RekapPeringkat)
// ==============================================================================
function apiGetLeaderboard(kodePeminta) {
  // Format lama (daftar datar) untuk aplikasi yang belum diperbarui
  var lb = getLeaderboardData();
  var kode = normKode(kodePeminta);
  var selfPid = isValidKode(kode) ? pidFor(kode) : '';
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
 * Peringkat dalam bentuk ringkas (±separuh ukuran daftar datar):
 *   students: [[pid, nama, sekolah, kelas, avatar, streak], ...]
 *   mapel:    [[idMapel, namaMapel], ...]
 *   scores:   [[indeksSiswa, indeksMapel, poin], ...]
 * Setiap siswa yang dikirim selalu lengkap dengan SEMUA mapelnya,
 * jadi total "Semua Mata Pelajaran" di aplikasi selalu akurat.
 */
function getLeaderboardData() {
  var cached = getBig(CACHE_KEYS.LB);
  if (cached) return cached;

  var ready = ensureRekapReady();

  // Hanya kolom ringan (tanpa JSON profil & riwayat)
  var siswaByKode = {};
  openTable(SCHEMA.SISWA).rows(true).forEach(function (s) {
    if (s.kode) siswaByKode[String(s.kode)] = s;
  });

  var byWho = {};
  var people = [];
  openTable(SCHEMA.REKAP).rows().forEach(function (r) {
    var id = String(r.id || '');
    var cut = id.lastIndexOf('#');
    if (cut <= 0) return;
    var who = id.slice(0, cut);
    var person = byWho[who];
    if (!person) {
      var s = r.kode ? siswaByKode[String(r.kode)] : null;
      person = byWho[who] = {
        who: who,
        nama: String((s && s.nama) || r.nama || 'Teman Belajar'),
        sekolah: String((s && s.sekolah) || r.sekolah || 'SD Merdeka'),
        kelas: toInt(s ? s.kelas : r.kelas, 1),
        avatar: String((s && s.avatar) || 'kucing'),
        streak: s ? toInt(s.streak, 1) : 1,
        total: 0,
        scores: []
      };
      people.push(person);
    }
    var poin = num(r.poin);
    person.total += poin;
    person.scores.push({ key: id.slice(cut + 1), mapelId: String(r.mapelId || ''), mapelNama: String(r.mapel || ''), poin: poin });
  });

  var students = [];
  var mapel = [];
  var mapelIndex = {};
  var scores = [];
  selectLeaderboardPeople(people).forEach(function (person, i) {
    students.push([pidFor(person.who), person.nama, person.sekolah, person.kelas, person.avatar, person.streak]);
    person.scores.forEach(function (sc) {
      var mk = sc.mapelId + '|' + sc.mapelNama;
      if (!(mk in mapelIndex)) {
        mapelIndex[mk] = mapel.length;
        mapel.push([sc.mapelId, sc.mapelNama]);
      }
      scores.push([i, mapelIndex[mk], sc.poin]);
    });
  });

  var out = {
    hash: hashOf(JSON.stringify([students, mapel, scores])),
    updatedAt: new Date().toISOString(),
    students: students,
    mapel: mapel,
    scores: scores
  };
  if (ready) putBig(CACHE_KEYS.LB, out, LIMITS.LB_CACHE_SEC);
  return out;
}

/** Sekolah besar: kirim yang terbaik per kelas & per kelas+mapel agar setiap tampilan filter tetap benar. */
function selectLeaderboardPeople(people) {
  people.sort(function (a, b) { return b.total - a.total; });
  if (people.length <= LIMITS.LB_MAX_STUDENTS) return people;

  var keep = {};
  var perKelas = {};
  var perGroup = {};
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

function addToRekap(kode, e) {
  var table = openTable(SCHEMA.REKAP);
  var id = kode + '#' + mapelKeyOf(e.mapelId, e.mapel);
  var rowNumber = table.find('id', id);
  if (rowNumber) {
    var cur = table.readRow(rowNumber);
    var n = toInt(cur.jumlah, 0);
    table.update(rowNumber, {
      nama: e.nama,
      kelas: e.kelas,
      sekolah: e.sekolah,
      mapel: e.mapel || cur.mapel,
      poin: num(cur.poin) + e.poin,
      jumlah: n + 1,
      rata: round1((num(cur.rata) * n + e.skor) / (n + 1)),
      terbaik: Math.max(num(cur.terbaik), e.skor),
      terakhir: e.waktu
    }, cur);
  } else {
    table.append({
      id: id, kode: kode, nama: e.nama, kelas: e.kelas, sekolah: e.sekolah,
      mapel: e.mapel, mapelId: e.mapelId, poin: e.poin, jumlah: 1,
      rata: e.skor, terbaik: e.skor, terakhir: e.waktu
    });
  }
}

/** Hitung ulang seluruh RekapPeringkat dari HasilKuis (dipakai saat setup/upgrade). */
function rebuildRekap() {
  var agg = {};
  var order = [];
  openTable(SCHEMA.HASIL).rows(true).forEach(function (r) {
    var kode = String(r.kode || '');
    // Baris lama (sebelum v3) belum punya kode → kelompokkan berdasarkan nama + sekolah
    var who = kode || ('lama:' + String(r.nama || '').toLowerCase().trim() + '|' + String(r.sekolah || '').toLowerCase().trim());
    var id = who + '#' + mapelKeyOf(r.mapelId, r.mapel);
    var skor = clampNum(r.skor, 0, 100);
    var a = agg[id];
    if (!a) {
      a = agg[id] = { id: id, kode: kode, mapelId: String(r.mapelId || ''), mapel: '', poin: 0, jumlah: 0, totalSkor: 0, terbaik: 0 };
      order.push(id);
    }
    a.nama = r.nama;
    a.kelas = toInt(r.kelas, 1);
    a.sekolah = r.sekolah;
    a.mapel = r.mapel || a.mapel;
    a.terakhir = r.waktu;
    var poin = (r.poin !== '' && r.poin != null) ? Number(r.poin) : Number(r.skor);
    a.poin += isNaN(poin) ? 0 : poin;
    a.jumlah++;
    a.totalSkor += skor;
    a.terbaik = Math.max(a.terbaik, skor);
  });

  var rows = order.map(function (id) {
    var a = agg[id];
    return {
      id: a.id, kode: a.kode, nama: a.nama, kelas: a.kelas, sekolah: a.sekolah,
      mapel: a.mapel, mapelId: a.mapelId, poin: a.poin, jumlah: a.jumlah,
      rata: round1(a.totalSkor / a.jumlah), terbaik: a.terbaik, terakhir: a.terakhir
    };
  });
  openTable(SCHEMA.REKAP).replaceAll(rows);
  return rows.length;
}

function rekapReady() {
  return prop(PROPS.REKAP_READY) === '1';
}

/** Bangun RekapPeringkat sekali bila belum ada (mis. baru memperbarui dari v3.0.0). */
function ensureRekapReady() {
  if (rekapReady()) return true;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return false;
  try {
    if (PropertiesService.getScriptProperties().getProperty(PROPS.REKAP_READY) !== '1') {
      rebuildRekap();
      SpreadsheetApp.flush();
      setProp(PROPS.REKAP_READY, '1');
    }
    MEMO.props[PROPS.REKAP_READY] = '1';
    return true;
  } finally {
    lock.releaseLock();
  }
}

// ==============================================================================
// 5. BANK SOAL GURU
// ==============================================================================
function apiGetQuestions() {
  var q = getQuestionsData();
  return { success: true, data: q.data, deleted: q.deleted, hash: q.hash, updatedAt: q.updatedAt };
}

function getQuestionsData() {
  var cached = getBig(CACHE_KEYS.Q);
  if (cached) return cached;

  var table = openTable(SCHEMA.SOAL);
  var rows = table.rows();
  var letters = ['A', 'B', 'C', 'D'];
  var data = [];
  var deleted = [];
  var lock = null;

  rows.forEach(function (r) {
    if (!String(r.pertanyaan || '').trim()) return;

    // Soal yang diketik guru langsung di spreadsheet belum punya ID → beri ID permanen
    if (!r.id) {
      if (!lock) {
        lock = LockService.getScriptLock();
        lock.tryLock(10000);
      }
      r.id = 'sheet-' + Utilities.getUuid().slice(0, 8);
      table.update(r._row, { id: r.id, status: r.status || 'aktif', diubah: nowString() }, r);
    }

    if (String(r.status).toLowerCase() === 'dihapus') {
      deleted.push(String(r.id));
      return;
    }

    var pilihan = [r.a, r.b, r.c, r.d].map(function (x) { return String(x == null ? '' : x).trim(); })
      .filter(function (x) { return x !== ''; });
    var kunci = letters.indexOf(String(r.kunci || 'A').trim().toUpperCase().charAt(0));
    if (pilihan.length < 2 || kunci < 0 || kunci >= pilihan.length) return; // baris belum lengkap

    var kelas = toInt(r.kelas, 1);
    data.push({
      id: String(r.id),
      paketId: String(r.paketId || ('srv-k' + kelas + '-' + slugify(r.mapelId || r.mapel) + '-' + slugify(r.materi))),
      kelas: kelas,
      fase: r.fase || (kelas <= 2 ? 'A' : (kelas <= 4 ? 'B' : 'C')),
      mapelId: String(r.mapelId || ''),
      mapelNama: String(r.mapel || ''),
      judulMateri: String(r.materi || 'Materi Guru'),
      deskripsi: String(r.deskripsi || ''),
      pertanyaan: String(r.pertanyaan),
      pilihan: pilihan,
      jawabanBenar: kunci,
      pembahasan: String(r.pembahasan || ''),
      kesulitan: String(r.kesulitan || 'sedang').toLowerCase()
    });
  });

  if (lock) {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }

  var out = { hash: hashOf(JSON.stringify([data, deleted])), data: data, deleted: deleted, updatedAt: new Date().toISOString() };
  putBig(CACHE_KEYS.Q, out, LIMITS.Q_CACHE_SEC);
  return out;
}

function apiSaveQuestions(items, penulis) {
  if (!Array.isArray(items) || !items.length) return { success: false, retry: false, message: 'Tidak ada soal yang dikirim.' };
  var table = openTable(SCHEMA.SOAL);
  var index = table.indexBy('id');
  var letters = ['A', 'B', 'C', 'D'];
  var saved = 0;

  items.slice(0, 500).forEach(function (q) {
    var id = cleanText(q.id, 80);
    if (!id || !String(q.pertanyaan || '').trim()) return;
    var pilihan = Array.isArray(q.pilihan) ? q.pilihan : [];
    var data = {
      id: id,
      paketId: cleanText(q.paketId, 80),
      kelas: toInt(q.kelas, 1),
      fase: cleanText(q.fase, 2),
      mapelId: cleanText(q.mapelId, 40),
      mapel: cleanText(q.mapelNama, 80),
      materi: cleanText(q.judulMateri, 200),
      deskripsi: cleanText(q.deskripsi, 300),
      pertanyaan: cleanText(q.pertanyaan, 2000),
      a: cleanText(pilihan[0], 500),
      b: cleanText(pilihan[1], 500),
      c: cleanText(pilihan[2], 500),
      d: cleanText(pilihan[3], 500),
      kunci: letters[toInt(q.jawabanBenar, 0)] || 'A',
      pembahasan: cleanText(q.pembahasan, 2000),
      kesulitan: cleanText(q.kesulitan, 20) || 'sedang',
      penulis: cleanText(penulis, 60) || 'Bapak/Ibu Guru',
      status: 'aktif',
      diubah: nowString()
    };
    if (index[id]) {
      table.update(index[id], data);
    } else {
      table.append(data);
      index[id] = table.lastRow();
    }
    saved++;
  });

  invalidate(CACHE_KEYS.Q);
  return { success: true, saved: saved };
}

function apiDeleteQuestions(ids) {
  if (!Array.isArray(ids) || !ids.length) return { success: true, deleted: 0 };
  var table = openTable(SCHEMA.SOAL);
  var index = table.indexBy('id');
  var count = 0;
  ids.forEach(function (id) {
    var row = index[String(id)];
    if (row) {
      // Ditandai "dihapus" (bukan dihapus fisik) agar HP siswa ikut menghapusnya
      table.update(row, { status: 'dihapus', diubah: nowString() });
      count++;
    }
  });
  invalidate(CACHE_KEYS.Q);
  return { success: true, deleted: count };
}

function requireTeacher(key) {
  var stored = prop(PROPS.TEACHER_KEY);
  if (!stored) return { success: false, retry: false, message: 'Kunci Guru belum dibuat. Jalankan setupAppEnvironment di Apps Script.' };
  if (!key || String(key).trim() !== stored) return { success: false, retry: false, message: 'Kunci Guru salah.' };
  return null;
}

// ==============================================================================
// 6. LAPISAN TABEL (baca/tulis berdasarkan judul kolom)
// ==============================================================================
function getSpreadsheet() {
  if (MEMO.ss) return MEMO.ss;
  var id = prop(PROPS.SPREADSHEET_ID);
  MEMO.ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!MEMO.ss) throw new Error('Spreadsheet belum terhubung. Jalankan setupAppEnvironment terlebih dahulu.');
  return MEMO.ss;
}

/** Satu objek tabel per sheet per eksekusi (judul kolom cukup dibaca sekali). */
function openTable(schema) {
  if (MEMO.tables[schema.name]) return MEMO.tables[schema.name];

  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(schema.name) || ss.insertSheet(schema.name);
  var head = ensureHeaders(sheet, schema);
  var colMap = head.map;
  var width = head.width;
  var keys = Object.keys(colMap);
  var heavyCols = (schema.heavy || []).filter(function (k) { return colMap[k]; }).map(function (k) { return colMap[k]; });
  var lastRowCache = null;
  var rowsCache = {};

  function lastRow() {
    if (lastRowCache === null) lastRowCache = sheet.getLastRow();
    return lastRowCache;
  }

  function toObj(values, rowNumber, keepRaw) {
    var obj = { _row: rowNumber };
    if (keepRaw) obj._raw = values;
    keys.forEach(function (k) {
      var v = values[colMap[k] - 1];
      if (v === undefined) return; // kolom berat yang sengaja tidak dibaca
      obj[k] = (v instanceof Date) ? Utilities.formatDate(v, tz(), 'yyyy-MM-dd HH:mm:ss') : v;
    });
    return obj;
  }

  /** Baca blok baris; bila light, kolom berat dilewati (dibaca per kelompok kolom ringan). */
  function readBlock(firstRow, numRows, light) {
    if (!light || !heavyCols.length) return sheet.getRange(firstRow, 1, numRows, width).getValues();
    var out = [];
    for (var i = 0; i < numRows; i++) out.push(new Array(width));
    var c = 1;
    while (c <= width) {
      if (heavyCols.indexOf(c) !== -1) { c++; continue; }
      var start = c;
      while (c <= width && heavyCols.indexOf(c) === -1) c++;
      var block = sheet.getRange(firstRow, start, numRows, c - start).getValues();
      for (var r = 0; r < numRows; r++) {
        for (var j = 0; j < block[r].length; j++) out[r][start - 1 + j] = block[r][j];
      }
    }
    return out;
  }

  function blankRow() {
    var row = new Array(width);
    for (var c = 0; c < width; c++) row[c] = '';
    return row;
  }

  function fill(row, data) {
    Object.keys(data).forEach(function (k) {
      if (colMap[k] && data[k] !== undefined) row[colMap[k] - 1] = cellValue(data[k]);
    });
    return row;
  }

  function columnRange(key) {
    var last = lastRow();
    if (last < 2 || !colMap[key]) return null;
    return sheet.getRange(2, colMap[key], last - 1, 1);
  }

  /** Rentang pencarian satu kolom ("N2:N") tanpa perlu menanyakan jumlah baris. */
  function searchRange(key) {
    if (!colMap[key]) return null;
    try {
      var letter = colLetter(colMap[key]);
      return sheet.getRange(letter + '2:' + letter);
    } catch (e) {
      return columnRange(key); // sheet hanya berisi 1 baris
    }
  }

  var table = {
    sheet: sheet,
    lastRow: lastRow,
    has: function (key) { return Boolean(colMap[key]); },

    /** Semua baris. light=true melewati kolom JSON besar. */
    rows: function (light) {
      var mode = light ? 'light' : 'full';
      if (rowsCache[mode]) return rowsCache[mode];
      var last = lastRow();
      rowsCache[mode] = last < 2 ? [] : readBlock(2, last - 1, light).map(function (v, i) {
        return toObj(v, i + 2, !light);
      });
      return rowsCache[mode];
    },

    /** Nomor baris pertama yang isinya persis sama (0 bila tidak ada). */
    find: function (key, value) {
      var range = searchRange(key);
      if (!range || value === '' || value == null) return 0;
      var hit = range.createTextFinder(String(value)).matchCase(true).matchEntireCell(true).findNext();
      return hit ? hit.getRow() : 0;
    },

    /** Semua nomor baris yang isinya persis sama, urut dari atas. */
    findAll: function (key, value) {
      var range = searchRange(key);
      if (!range || value === '' || value == null) return [];
      return range.createTextFinder(String(value)).matchCase(true).matchEntireCell(true).findAll()
        .map(function (r) { return r.getRow(); })
        .sort(function (a, b) { return a - b; });
    },

    readRow: function (rowNumber) {
      return toObj(sheet.getRange(rowNumber, 1, 1, width).getValues()[0], rowNumber, true);
    },

    /** Baca beberapa baris; baris yang berdekatan digabung jadi satu kali baca. */
    readRows: function (rowNumbers) {
      if (!rowNumbers.length) return [];
      var sorted = rowNumbers.slice().sort(function (a, b) { return a - b; });
      var maxGap = heavyCols.length ? 2 : 25;
      var runs = [];
      var run = [sorted[0], sorted[0]];
      for (var i = 1; i < sorted.length; i++) {
        if (sorted[i] - run[1] <= maxGap + 1) {
          run[1] = sorted[i];
        } else {
          runs.push(run);
          run = [sorted[i], sorted[i]];
        }
      }
      runs.push(run);

      var byRow = {};
      runs.forEach(function (rr) {
        sheet.getRange(rr[0], 1, rr[1] - rr[0] + 1, width).getValues().forEach(function (v, k) {
          byRow[rr[0] + k] = v;
        });
      });
      return rowNumbers.map(function (n) { return toObj(byRow[n], n, true); });
    },

    indexBy: function (key) {
      var map = {};
      var range = columnRange(key);
      if (!range) return map;
      range.getValues().forEach(function (r, i) {
        var v = String(r[0]);
        if (v) map[v] = i + 2;
      });
      return map;
    },

    append: function (data) {
      sheet.appendRow(fill(blankRow(), data));
      if (lastRowCache !== null) lastRowCache++;
      rowsCache = {};
    },

    /** Tulis satu baris utuh. existing (hasil readRow) menghemat satu kali baca. */
    update: function (rowNumber, data, existing) {
      var base = (existing && existing._raw && existing._row === rowNumber)
        ? existing._raw
        : sheet.getRange(rowNumber, 1, 1, width).getValues()[0];
      // Nilai lama juga dilewatkan cellValue: teks seperti "-3 + 5" tidak boleh berubah jadi rumus
      var row = fill(base.map(cellValue), data);
      sheet.getRange(rowNumber, 1, 1, width).setValues([row]);
      rowsCache = {};
    },

    /** Ganti seluruh isi tabel (judul kolom tetap). */
    replaceAll: function (list) {
      var oldLast = lastRow();
      var values = list.map(function (d) { return fill(blankRow(), d); });
      if (values.length) sheet.getRange(2, 1, values.length, width).setValues(values);
      var extra = oldLast - 1 - values.length;
      if (extra > 0) sheet.getRange(values.length + 2, 1, extra, width).clearContent();
      lastRowCache = values.length + 1;
      rowsCache = {};
    }
  };

  MEMO.tables[schema.name] = table;
  return table;
}

/** Pastikan semua judul kolom ada; kolom yang belum ada ditambahkan di kanan. */
function ensureHeaders(sheet, schema) {
  // Satu kali baca seluruh baris 1 (tanpa getLastColumn)
  var first = sheet.getRange('1:1').getValues()[0].map(String);
  var lastCol = 0;
  for (var i = first.length - 1; i >= 0; i--) {
    if (first[i] !== '') { lastCol = i + 1; break; }
  }
  var header = first.slice(0, lastCol);

  var map = {};
  var added = false;
  schema.cols.forEach(function (pair) {
    var idx = header.indexOf(pair[1]);
    if (idx === -1) {
      header.push(pair[1]);
      idx = header.length - 1;
      added = true;
    }
    map[pair[0]] = idx + 1;
  });
  (schema.optional || []).forEach(function (pair) {
    var idx = header.indexOf(pair[1]);
    if (idx !== -1) map[pair[0]] = idx + 1;
  });

  if (added) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]);
    var headRange = sheet.getRange(1, 1, 1, header.length);
    headRange.setBackground(schema.color).setFontColor('#FFFFFF').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    sheet.setFrozenRows(1);
    sheet.setRowHeight(1, 34);
  }
  return { map: map, width: header.length };
}

// ==============================================================================
// 7. UTILITAS
// ==============================================================================
function buildResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function prop(key) {
  if (!(key in MEMO.props)) MEMO.props[key] = PropertiesService.getScriptProperties().getProperty(key);
  return MEMO.props[key];
}

function setProp(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
  MEMO.props[key] = value;
}

function tz() {
  return Session.getScriptTimeZone() || 'Asia/Jakarta';
}

function nowString() {
  return Utilities.formatDate(new Date(), tz(), 'yyyy-MM-dd HH:mm:ss');
}

/** Cegah formula injection: teks yang diawali = + - @ disimpan sebagai teks biasa. */
function cellValue(v) {
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function cleanText(v, max) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 500);
}

/** Nama & sekolah tampil di HP siswa lain → buang karakter HTML. */
function cleanName(v, max) {
  return cleanText(v, max).replace(/[<>"'`&]/g, '').replace(/\s+/g, ' ');
}

function toInt(v, fallback) {
  var n = parseInt(v, 10);
  return isNaN(n) ? fallback : n;
}

function num(v) {
  var n = Number(v);
  return isNaN(n) ? 0 : n;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function clampNum(v, min, max) {
  var n = Number(v);
  if (isNaN(n)) n = 0;
  return Math.min(max, Math.max(min, n));
}

function safeParse(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) { return null; }
}

function normKode(kode) {
  return String(kode || '').trim().toUpperCase();
}

function mapelKeyOf(mapelId, mapelNama) {
  return String(mapelId || '').trim() || String(mapelNama || '').toLowerCase().trim() || 'umum';
}

function sanitizeProfil(profil) {
  profil = (profil && typeof profil === 'object') ? profil : {};
  var avatar = cleanText(profil.avatar, 30).replace(/[^a-z_]/g, '') || 'kucing';
  var badges = Array.isArray(profil.badgesEarned)
    ? profil.badgesEarned.map(function (b) { return cleanText(b, 40).replace(/[^a-zA-Z0-9_]/g, ''); }).filter(String).slice(0, 100)
    : [];
  var clean = {
    id: cleanText(profil.id, 60),
    nama: cleanName(profil.nama, 40) || 'Teman Belajar',
    sekolah: cleanName(profil.sekolah, 60) || 'SD Merdeka',
    kelas: Math.min(6, Math.max(1, toInt(profil.kelas, 1))),
    avatar: avatar,
    totalPoin: clampNum(profil.totalPoin, 0, 10000000),
    level: clampNum(profil.level, 1, 999),
    streak: clampNum(profil.streak, 0, 10000),
    jumlahKuis: clampNum(profil.jumlahKuis, 0, 1000000),
    badgesEarned: badges
  };

  // Simpan salinan profil lengkap (untuk dipulihkan di HP lain), dengan nilai yang sudah dibersihkan
  var full = {};
  Object.keys(profil).forEach(function (k) {
    if (k !== 'email' && k.charAt(0) !== '_') full[k] = profil[k];
  });
  Object.keys(clean).forEach(function (k) { full[k] = clean[k]; });
  var json = JSON.stringify(full);
  clean._json = json.length > LIMITS.MAX_CELL ? JSON.stringify(clean) : json;
  return clean;
}

function buildDetailJson(hasil) {
  var soal = Array.isArray(hasil.soalData) ? hasil.soalData.slice(0, 30) : [];
  var jawab = Array.isArray(hasil.jawabanData) ? hasil.jawabanData.slice(0, 30) : [];
  var detail = {
    s: soal.map(function (q) {
      return {
        id: cleanText(q.id, 80),
        pertanyaan: cleanText(q.pertanyaan, 2000),
        pilihan: (q.pilihan || []).slice(0, 4).map(function (p) { return cleanText(p, 500); }),
        jawabanBenar: toInt(q.jawabanBenar, 0),
        pembahasan: cleanText(q.pembahasan, 2000),
        kesulitan: cleanText(q.kesulitan, 20)
      };
    }),
    j: jawab.map(function (a) {
      return { soalId: cleanText(a.soalId, 80), dipilih: toInt(a.dipilih, -1), status: cleanText(a.status, 20), jawabanBenar: toInt(a.jawabanBenar, 0) };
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

function isValidKode(kode) {
  return /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(kode || ''));
}

function generateKode() {
  var out = '';
  for (var i = 0; i < 8; i++) {
    if (i === 4) out += '-';
    out += KODE_ALPHABET.charAt(Math.floor(Math.random() * KODE_ALPHABET.length));
  }
  return out;
}

function colLetter(n) {
  var out = '';
  while (n > 0) {
    var m = (n - 1) % 26;
    out = String.fromCharCode(65 + m) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function hexDigest(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var h = ((b + 256) % 256).toString(16);
    return h.length === 1 ? '0' + h : h;
  }).join('');
}

/** Sidik data untuk mendeteksi "tidak berubah". */
function hashOf(s) {
  return hexDigest(s).slice(0, 16);
}

/** ID publik siswa di peringkat. Memakai garam rahasia, jadi kode siswa tidak bisa ditebak darinya. */
function pidFor(who) {
  if (MEMO.pids[who]) return MEMO.pids[who];
  var salt = prop(PROPS.PID_SALT);
  if (!salt) {
    salt = Utilities.getUuid();
    setProp(PROPS.PID_SALT, salt);
  }
  MEMO.pids[who] = hexDigest(salt + '|' + who).slice(0, 12);
  return MEMO.pids[who];
}

function slugify(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
}

// Cache besar: dipotong-potong karena CacheService membatasi 100 KB per nilai.
// Penunjuk "jumlah|token" disimpan terakhir, jadi pembaca tidak pernah mencampur dua versi.
function getBig(key) {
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

function putBig(key, value, seconds) {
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

function invalidate(key) {
  try { CacheService.getScriptCache().remove(key); } catch (e) {}
}

// ==============================================================================
// 8. SETUP & PERAWATAN (JALANKAN DARI EDITOR APPS SCRIPT)
// ==============================================================================
function setupAppEnvironment() {
  resetMemo();
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss && !props.getProperty(PROPS.SPREADSHEET_ID)) {
    ss = SpreadsheetApp.create('🗃️ Database — KuisPintar SD');
    props.setProperty(PROPS.SPREADSHEET_ID, ss.getId());
  } else if (!ss) {
    ss = SpreadsheetApp.openById(props.getProperty(PROPS.SPREADSHEET_ID));
  }
  MEMO.ss = ss;

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    [SCHEMA.SISWA, SCHEMA.HASIL, SCHEMA.DETAIL, SCHEMA.REKAP, SCHEMA.SOAL].forEach(openTable);

    if (!props.getProperty(PROPS.TEACHER_KEY)) {
      props.setProperty(PROPS.TEACHER_KEY, generateTeacherKey());
    }
    pidFor('setup');

    var cfg = ss.getSheetByName('AppConfig') || ss.insertSheet('AppConfig');
    cfg.clear();
    cfg.getRange(1, 1, 5, 3).setValues([
      ['Kunci', 'Nilai', 'Keterangan'],
      ['APP_VERSION', APP_VERSION, 'Versi backend'],
      ['SPREADSHEET_ID', ss.getId(), 'ID spreadsheet database'],
      ['SETUP_AT', nowString(), 'Waktu setup terakhir'],
      ['KUNCI_GURU', '(lihat Log eksekusi / jalankan tampilkanKunciGuru)', 'Tidak ditulis di sheet demi keamanan']
    ]);
    cfg.getRange(1, 1, 1, 3).setBackground('#334155').setFontColor('#FFFFFF').setFontWeight('bold');

    var rekapRows = rebuildRekap();
    SpreadsheetApp.flush();
    props.setProperty(PROPS.REKAP_READY, '1');

    invalidate(CACHE_KEYS.LB);
    invalidate(CACHE_KEYS.Q);

    Logger.log('✅ Setup selesai (v' + APP_VERSION + '). Spreadsheet: ' + ss.getUrl());
    Logger.log('📊 RekapPeringkat dihitung dari data yang ada: ' + rekapRows + ' baris.');
    Logger.log('🔑 KUNCI GURU: ' + props.getProperty(PROPS.TEACHER_KEY));
    Logger.log('➡️  Lanjutkan: Terapkan → Deployment baru → Aplikasi web (Siapa saja).');
  } finally {
    lock.releaseLock();
  }
}

/** Hitung ulang papan peringkat dari HasilKuis (bila guru menghapus/mengubah baris nilai). */
function hitungUlangPeringkat() {
  resetMemo();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var n = rebuildRekap();
    SpreadsheetApp.flush();
    PropertiesService.getScriptProperties().setProperty(PROPS.REKAP_READY, '1');
    invalidate(CACHE_KEYS.LB);
    Logger.log('✅ RekapPeringkat dihitung ulang: ' + n + ' baris.');
  } finally {
    lock.releaseLock();
  }
}

/** Menampilkan Kunci Guru di Log (Jalankan bila lupa). */
function tampilkanKunciGuru() {
  Logger.log('🔑 KUNCI GURU: ' + PropertiesService.getScriptProperties().getProperty(PROPS.TEACHER_KEY));
}

/** Membuat Kunci Guru baru (kunci lama langsung tidak berlaku). */
function gantiKunciGuru() {
  var key = generateTeacherKey();
  PropertiesService.getScriptProperties().setProperty(PROPS.TEACHER_KEY, key);
  Logger.log('🔑 KUNCI GURU BARU: ' + key);
}

function generateTeacherKey() {
  return 'GURU-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
}

/** Uji cepat dari editor: simulasi siswa daftar + simpan 1 hasil kuis + buka aplikasi. */
function testSimulasiSimpan() {
  resetMemo();
  var profil = { id: 'USR-test', nama: 'Budi Santoso', sekolah: 'SD Negeri 01 Pagi', kelas: 3, avatar: 'panda', totalPoin: 100, level: 1 };
  var reg = apiRegisterStudent(profil);
  Logger.log('Daftar: ' + JSON.stringify(reg));
  var res = apiSaveResult(reg.kode, profil, {
    id: 'RES-test-' + Date.now(), kelas: 3, mapelId: 'matematika', mapelNama: 'Matematika',
    materiJudul: 'Perkalian', skor: 100, jumlahBenar: 10, jumlahSalah: 0, durasiDetik: 85, modeTimer: 'santai', tanggal: new Date().toISOString()
  });
  Logger.log('Simpan hasil: ' + JSON.stringify(res));
  SpreadsheetApp.flush();
  resetMemo();
  var t = Date.now();
  var boot = apiBootstrap({ kode: reg.kode });
  Logger.log('Bootstrap (' + (Date.now() - t) + ' ms): ' + boot.leaderboard.students.length + ' siswa di peringkat, ' + boot.questions.data.length + ' soal guru.');
}
