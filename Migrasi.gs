/**
 * ==============================================================================
 * KuisPintar SD — Pindah Data Lama ke Database v4 (Migrasi.gs)
 * ==============================================================================
 * ATURAN: spreadsheet LAMA hanya DIBACA, tidak pernah diubah (tetap menjadi cadangan).
 * Semua penulisan masuk ke spreadsheet database baru (dibuat oleh langkah1_SiapkanDatabase).
 *
 *   langkah2_PindaiDataLama     → memeriksa & menghitung saja, TIDAK menulis data.
 *                                 Hasilnya di sheet "Laporan Migrasi" dan di Log eksekusi.
 *   langkah3_PindahkanDataLama  → memindahkan. Aman dijalankan berulang: data yang sudah
 *                                 pindah dilewati, jadi tidak pernah ada data ganda.
 *   langkah5_SinkronSusulan     → sama dengan langkah 3. Dijalankan SETELAH deployment baru
 *                                 untuk memindahkan nilai yang sempat masuk ke spreadsheet lama.
 *
 * Yang dirapikan saat pindah:
 *   - siswa ganda akibat daftar ulang (tanpa nilai) dibuang, baris berkode sama digabung
 *   - nama & sekolah dirapikan, kelas di luar 1–6 diperbaiki
 *   - nilai ganda (ID sama) dibuang, nilai tanpa ID diberi ID tetap
 *   - nilai lama tanpa kode dicocokkan ke siswa lewat nama + sekolah (bila hanya ada satu yang cocok)
 *   - nama mata pelajaran disamakan, poin di atas 200 per kuis dipotong
 *   - tanggal menjadi tanggal sungguhan; rincian jawaban hanya 10 kuis terbaru per siswa
 *
 * Data yang SUDAH ada di database baru tidak pernah ditimpa (database baru selalu menang).
 * Bila data sangat banyak dan waktu habis, laporan menulis "BELUM SELESAI": jalankan
 * langkah 3 sekali lagi, ia melanjutkan bagian yang belum pindah.
 * Setelah semuanya selesai, file Migrasi.gs ini boleh dihapus dari proyek.
 */

// Biasanya terdeteksi otomatis. Bila tidak, tempel URL spreadsheet lama di antara tanda kutip:
var SPREADSHEET_LAMA = '';

var MIGRASI_BATAS_MS = 270000; // ±4,5 menit; sisanya untuk hitung ulang & laporan (batas Google 6 menit)

/** Judul kolom di versi lama (beberapa nama dicoba, dicocokkan tanpa peduli huruf besar/spasi). */
var SUMBER = {
  SISWA: {
    names: ['Siswa', 'Data Siswa'],
    berat: ['riwayat'],
    cols: {
      kode: ['Kode Siswa', 'Kode'],
      nama: ['Nama Siswa', 'Nama'],
      sekolah: ['Asal Sekolah', 'Sekolah'],
      kelas: ['Kelas'],
      avatar: ['Avatar'],
      totalPoin: ['Total Poin XP', 'Total Poin', 'Poin'],
      level: ['Level'],
      streak: ['Streak Hari', 'Streak (hari)', 'Streak'],
      jumlahKuis: ['Jumlah Kuis'],
      lencana: ['Lencana'],
      dibuat: ['Terdaftar', 'Dibuat'],
      aktif: ['Terakhir Aktif'],
      profil: ['Data Profil (JSON)', 'Profil (JSON)', 'Profil'],
      riwayat: ['Riwayat Terakhir (JSON)']
    }
  },
  HASIL: {
    names: ['HasilKuis', 'Hasil Kuis', 'Hasil'],
    berat: ['detail'],
    cols: {
      id: ['ID Hasil', 'ID'],
      waktu: ['Waktu Pengerjaan', 'Waktu', 'Tanggal'],
      nama: ['Nama Siswa', 'Nama'],
      kelas: ['Kelas'],
      sekolah: ['Asal Sekolah', 'Sekolah'],
      mapel: ['Mata Pelajaran', 'Mapel'],
      materi: ['Judul Materi', 'Materi'],
      skor: ['Skor Akhir', 'Skor', 'Nilai'],
      benar: ['Jumlah Benar', 'Benar'],
      salah: ['Jumlah Salah', 'Salah'],
      durasi: ['Durasi (Detik)', 'Durasi'],
      level: ['Level Siswa', 'Level'],
      modeTimer: ['Mode Timer', 'Mode Waktu'],
      kode: ['Kode Siswa', 'Kode'],
      mapelId: ['ID Mapel'],
      paketId: ['ID Paket'],
      jenis: ['Jenis Kuis', 'Jenis'],
      poin: ['Poin Didapat', 'Poin'],
      waktuPerangkat: ['Waktu di Perangkat'],
      detail: ['Detail Jawaban (JSON)']
    }
  },
  DETAIL: {
    names: ['DetailJawaban', 'Detail Jawaban'],
    berat: ['detail'],
    cols: {
      id: ['ID Hasil', 'ID'],
      kode: ['Kode Siswa', 'Kode'],
      waktu: ['Waktu Simpan', 'Waktu'],
      detail: ['Detail Jawaban (JSON)', 'Detail']
    }
  },
  SOAL: {
    names: ['BankSoalKustom', 'Bank Soal Kustom', 'Bank Soal'],
    berat: [],
    tampilan: true, // dibaca sebagai teks yang tampil (pilihan "1/2" tidak berubah jadi tanggal)
    cols: {
      id: ['ID Soal'],
      kelas: ['Kelas'],
      mapel: ['Mata Pelajaran', 'Mapel'],
      materi: ['Judul Materi', 'Materi'],
      pertanyaan: ['Teks Pertanyaan', 'Pertanyaan'],
      a: ['Pilihan A'],
      b: ['Pilihan B'],
      c: ['Pilihan C'],
      d: ['Pilihan D'],
      kunci: ['Kunci Jawaban', 'Kunci'],
      pembahasan: ['Pembahasan Edukatif', 'Pembahasan'],
      kesulitan: ['Tingkat Kesulitan', 'Tingkat'],
      penulis: ['Dibuat Oleh', 'Penulis'],
      paketId: ['ID Paket'],
      mapelId: ['ID Mapel'],
      fase: ['Fase'],
      deskripsi: ['Deskripsi Materi', 'Deskripsi'],
      status: ['Status'],
      diubah: ['Diubah']
    }
  }
};

// ==============================================================================
// FUNGSI YANG DIJALANKAN DARI EDITOR
// ==============================================================================
/** LANGKAH 2 — Periksa data lama. Tidak ada yang ditulis kecuali sheet "Laporan Migrasi". */
function langkah2_PindaiDataLama() {
  jalankanMigrasi_(false, 'Pindai');
}

/** LANGKAH 3 — Pindahkan data lama ke database baru. Aman diulang. */
function langkah3_PindahkanDataLama() {
  jalankanMigrasi_(true, 'Pindahkan');
}

/** LANGKAH 5 — Setelah deployment baru: pindahkan nilai yang sempat masuk ke spreadsheet lama. */
function langkah5_SinkronSusulan() {
  jalankanMigrasi_(true, 'Sinkron susulan');
}

// ==============================================================================
// ALUR MIGRASI
// ==============================================================================
function jalankanMigrasi_(tulis, mode) {
  resetMemo_();
  var batas = Date.now() + MIGRASI_BATAS_MS;
  var db = db_();
  var src = bukaSumber_(db);
  var lap = new Laporan_(src, tulis, mode);

  var lama = {
    SISWA: bacaSheetLama_(src, SUMBER.SISWA),
    HASIL: bacaSheetLama_(src, SUMBER.HASIL),
    DETAIL: bacaSheetLama_(src, SUMBER.DETAIL),
    SOAL: bacaSheetLama_(src, SUMBER.SOAL)
  };
  if (!lama.SISWA && !lama.HASIL && !lama.SOAL) {
    throw new Error('Spreadsheet "' + src.getName() + '" tidak berisi sheet Siswa / HasilKuis / BankSoalKustom. ' +
      'Pastikan URL di SPREADSHEET_LAMA (Migrasi.gs) adalah spreadsheet database lama.');
  }
  var rencana = susunRencana_(lama, lap);

  var lock = null;
  if (tulis) {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) throw new Error('Server sedang sibuk menyimpan nilai siswa. Tunggu sebentar lalu jalankan lagi.');
  }
  try {
    var selesai = terapkanRencana_(rencana, lama, lap, tulis, batas);
    if (tulis) {
      simpanSemua_();
      if (selesai) {
        var r = hitungUlang_();
        simpanSemua_();
        lap.set('hitungSiswa', r.siswa);
        lap.set('hitungRekap', r.rekap);
        tulisSistem_('SUMBER_MIGRASI', src.getId(), 'Spreadsheet lama: ' + src.getName() + ' (hanya dibaca)');
        tulisSistem_('MIGRASI_TERAKHIR', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'),
          mode + ': ' + lap.get('siswaBaru') + ' siswa, ' + lap.get('nilaiDipindah') + ' nilai, ' + lap.get('soalBaru') + ' soal baru');
        simpanSemua_();
      }
      SpreadsheetApp.flush();
      invalidate_(lbCacheKey_());
      invalidate_(CACHE_KEYS.Q);
    }
    lap.selesai = selesai;
  } finally {
    if (lock) lock.releaseLock();
  }

  tulisLaporan_(db, lap);
  lap.keLog();
}

/** Buka spreadsheet lama (hanya untuk dibaca). */
function bukaSumber_(db) {
  var props = PropertiesService.getScriptProperties();
  var kandidat = [];
  if (String(SPREADSHEET_LAMA || '').trim()) {
    var dipilih = idDariUrl_(SPREADSHEET_LAMA);
    if (dipilih === db.getId()) {
      throw new Error('SPREADSHEET_LAMA berisi spreadsheet database BARU. Tempel URL spreadsheet LAMA.');
    }
    kandidat.push(dipilih);
  }
  kandidat.push(props.getProperty(PROPS.SUMBER_ID));
  kandidat.push(props.getProperty('SPREADSHEET_ID')); // dipakai Code.gs v3
  try {
    var aktif = SpreadsheetApp.getActiveSpreadsheet(); // skrip yang menempel di spreadsheet lama
    if (aktif) kandidat.push(aktif.getId());
  } catch (e) {}

  for (var i = 0; i < kandidat.length; i++) {
    var id = idDariUrl_(kandidat[i]);
    if (!id || id === db.getId()) continue;
    var ss = null;
    try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
    if (!ss) continue;
    var cocok = [SUMBER.SISWA, SUMBER.HASIL, SUMBER.SOAL].some(function (def) { return Boolean(cariSheetLama_(ss, def.names)); });
    if (!cocok) continue;
    props.setProperty(PROPS.SUMBER_ID, id);
    return ss;
  }
  throw new Error('Spreadsheet lama tidak ditemukan. Buka file Migrasi.gs, tempel URL spreadsheet lama ' +
    'pada baris  var SPREADSHEET_LAMA = \'...\';  simpan, lalu jalankan lagi.');
}

function idDariUrl_(v) {
  var s = String(v || '').trim();
  var m = s.match(/\/d\/([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : s;
}

function cariSheetLama_(ss, names) {
  var target = names.map(normJudul_);
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (target.indexOf(normJudul_(sheets[i].getName())) !== -1) return sheets[i];
  }
  return null;
}

/** Baca satu sheet lama berdasarkan judul kolom. Kolom JSON besar tidak ikut dibaca. */
function bacaSheetLama_(ss, def) {
  var sh = cariSheetLama_(ss, def.names);
  if (!sh) return null;
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  var out = { sh: sh, col: {}, rows: [] };
  if (lastRow < 1 || lastCol < 1) return out;

  var header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v).trim(); });
  Object.keys(def.cols).forEach(function (k) {
    var aliases = def.cols[k];
    for (var a = 0; a < aliases.length; a++) {
      var i = cariJudul_(header, aliases[a]);
      if (i !== -1 && !Object.keys(out.col).some(function (x) { return out.col[x] === i; })) {
        out.col[k] = i;
        break;
      }
    }
  });
  if (lastRow < 2) return out;

  var keys = Object.keys(out.col).filter(function (k) { return def.berat.indexOf(k) === -1; });
  var cols = keys.map(function (k) { return out.col[k]; }).sort(function (a, b) { return a - b; });
  var runs = [];
  cols.forEach(function (c) {
    var last = runs[runs.length - 1];
    if (last && last[0] + last[1] === c) last[1]++;
    else runs.push([c, 1]);
  });

  var n = lastRow - 1;
  for (var r = 0; r < n; r++) out.rows.push({ _row: r + 2 });
  runs.forEach(function (run) {
    var range = sh.getRange(2, run[0] + 1, n, run[1]);
    var values = def.tampilan ? range.getDisplayValues() : range.getValues();
    keys.forEach(function (k) {
      var c = out.col[k];
      if (c < run[0] || c >= run[0] + run[1]) return;
      for (var i = 0; i < n; i++) out.rows[i][k] = values[i][c - run[0]];
    });
  });
  return out;
}

// ==============================================================================
// SUSUN RENCANA: bersihkan & rapikan di memori (belum menulis apa pun)
// ==============================================================================
function susunRencana_(lama, lap) {
  var murid = {};
  var urutMurid = [];

  // ---------- Siswa
  ((lama.SISWA && lama.SISWA.rows) || []).forEach(function (r) {
    var kode = normKode_(r.kode);
    var adaIsi = String(r.nama || '').trim() || String(r.kode || '').trim();
    if (!adaIsi) return;
    lap.inc('siswaLama');
    if (!isValidKode_(kode)) { lap.inc('siswaTanpaKode'); return; }

    var json = safeParse_(r.profil);
    var dariBaris = {
      nama: r.nama, sekolah: r.sekolah, kelas: r.kelas, avatar: r.avatar,
      totalPoin: r.totalPoin, level: r.level, streak: r.streak, jumlahKuis: r.jumlahKuis,
      badgesEarned: String(r.lencana || '').split(',').map(function (x) { return x.trim(); }).filter(String)
    };
    var p = sanitizeProfil_(gabung_(dariBaris, (json && typeof json === 'object') ? json : {}));

    var namaAsli = String((json && json.nama) || r.nama || '').trim();
    var sekolahAsli = String((json && json.sekolah) || r.sekolah || '').trim();
    if ((namaAsli && namaAsli !== p.nama) || (sekolahAsli && sekolahAsli !== p.sekolah)) lap.inc('namaDirapikan');
    var kelasAsli = toInt_((json && json.kelas) || r.kelas, NaN);
    if (isNaN(kelasAsli) || kelasAsli < 1 || kelasAsli > 6) lap.inc('kelasDiperbaiki');

    var s = {
      kode: kode, nama: p.nama, sekolah: p.sekolah, kelas: p.kelas, avatar: p.avatar, level: p.level,
      bintang: p.bintang, streak: p.streak, lencana: p.badgesEarned.length,
      terdaftar: parseTanggal_(r.dibuat) || '', aktif: parseTanggal_(r.aktif) || '',
      perangkat: p.id, profilJson: p._json
    };
    var ada = murid[kode];
    if (ada) {
      lap.inc('siswaKodeGanda');
      if (waktuMs_(s.aktif) > waktuMs_(ada.aktif)) {
        s.terdaftar = ada.terdaftar || s.terdaftar;
        murid[kode] = s;
      }
      return;
    }
    murid[kode] = s;
    urutMurid.push(kode);
  });

  // Hitung dulu nilai per kode (dibutuhkan untuk mengenali siswa ganda tanpa nilai)
  var nPerKode = {};
  ((lama.HASIL && lama.HASIL.rows) || []).forEach(function (r) {
    var k = normKode_(r.kode);
    if (isValidKode_(k)) nPerKode[k] = (nPerKode[k] || 0) + 1;
  });

  // ---------- Siswa ganda akibat daftar ulang dari HP yang sama (tanpa nilai) → dibuang
  var perPerangkat = {};
  urutMurid.forEach(function (kode) {
    var s = murid[kode];
    if (!s.perangkat) return;
    var k = s.perangkat + '|' + kunciNama_(s.nama);
    (perPerangkat[k] = perPerangkat[k] || []).push(kode);
  });
  var dibuang = {};
  Object.keys(perPerangkat).forEach(function (k) {
    var list = perPerangkat[k];
    if (list.length < 2) return;
    var punyaNilai = list.filter(function (kode) { return nPerKode[kode]; });
    var simpan = punyaNilai.length ? punyaNilai : [list.slice().sort(function (a, b) {
      return waktuMs_(murid[b].aktif) - waktuMs_(murid[a].aktif);
    })[0]];
    list.forEach(function (kode) {
      if (simpan.indexOf(kode) === -1) { dibuang[kode] = true; lap.inc('siswaGandaDibuang'); }
    });
  });

  var perNama = {};
  urutMurid.forEach(function (kode) {
    if (dibuang[kode]) return;
    var s = murid[kode];
    var k = kunciNama_(s.nama) + '|' + kunciNama_(s.sekolah);
    (perNama[k] = perNama[k] || []).push(kode);
  });

  // ---------- Nilai
  var nilai = [];
  var adaId = {};
  ((lama.HASIL && lama.HASIL.rows) || []).forEach(function (r) {
    var kosong = !String(r.id || '').trim() && !String(r.nama || '').trim() && String(r.skor === undefined ? '' : r.skor).trim() === '';
    if (kosong) return;
    lap.inc('nilaiLama');

    var id = cleanText_(r.id, 60);
    if (!id) {
      id = 'LAMA-' + hashOf_(JSON.stringify([iso_(r.waktu) || String(r.waktu || ''), r.nama, r.sekolah, r.mapel, r.materi,
        r.skor, r.benar, r.salah, r.durasi, String(r.waktuPerangkat || '')])).slice(0, 12);
      lap.inc('nilaiTanpaId');
    }
    if (adaId[id]) { lap.inc('nilaiGanda'); return; }
    adaId[id] = true;

    var kode = normKode_(r.kode);
    if (!isValidKode_(kode)) {
      kode = '';
      var cocok = perNama[kunciNama_(cleanName_(r.nama, 40)) + '|' + kunciNama_(cleanName_(r.sekolah, 60))];
      if (cocok && cocok.length === 1) {
        kode = cocok[0];
        lap.inc('nilaiDicocokkan');
      } else {
        lap.inc('nilaiTanpaKode');
      }
    } else if (!murid[kode]) {
      // Ada nilainya, tetapi baris siswanya hilang → dibuat dari data nilai
      murid[kode] = {
        kode: kode, nama: cleanName_(r.nama, 40) || 'Teman Belajar', sekolah: cleanName_(r.sekolah, 60) || 'SD Merdeka',
        kelas: clampKelas_(r.kelas), avatar: 'kucing', level: clampNum_(r.level, 1, 999), bintang: 0, streak: 0, lencana: 0,
        terdaftar: '', aktif: '', perangkat: '', profilJson: '', dariNilai: true
      };
      urutMurid.push(kode);
      lap.inc('siswaDariNilai');
    }

    var waktu = parseTanggal_(r.waktu) || parseTanggal_(r.waktuPerangkat) || '';
    if (!waktu) lap.inc('nilaiTanpaWaktu');

    var mp = mapelBaku_(r.mapelId, r.mapel);
    if (mp.nama !== String(r.mapel || '').trim() || mp.id !== String(r.mapelId || '').trim()) lap.inc('mapelDisamakan');

    var mentah = Number(r.poin);
    if (r.poin === '' || r.poin === null || r.poin === undefined || isNaN(mentah)) mentah = Number(r.skor);
    if (isNaN(mentah)) mentah = 0;
    if (mentah > LIMITS.MAX_POIN_KUIS) lap.inc('poinDipotong');
    var skor = clampNum_(r.skor, 0, 100);

    var s = kode ? murid[kode] : null;
    nilai.push({
      waktu: waktu,
      kode: kode,
      nama: s ? s.nama : (cleanName_(r.nama, 40) || 'Tanpa Nama'),
      kelas: s ? s.kelas : clampKelas_(r.kelas),
      sekolah: s ? s.sekolah : cleanName_(r.sekolah, 60),
      mapel: mp.nama,
      materi: cleanText_(r.materi, 200),
      jenis: labelJenis_(r.jenis),
      nilai: skor,
      benar: clampNum_(r.benar, 0, 100),
      salah: clampNum_(r.salah, 0, 100),
      durasi: clampNum_(r.durasi, 0, 86400),
      poin: clampNum_(mentah, 0, LIMITS.MAX_POIN_KUIS),
      bintang: skor >= 90 ? 3 : (skor >= 70 ? 2 : (skor >= 40 ? 1 : 0)),
      modeTimer: cleanText_(r.modeTimer, 20) || 'santai',
      id: id,
      mapelId: mp.id,
      paketId: cleanText_(r.paketId, 80),
      kelasSoal: clampKelas_(r.kelas),
      waktuPerangkat: r.waktuPerangkat instanceof Date ? r.waktuPerangkat.toISOString() : cleanText_(r.waktuPerangkat, 40)
    });
  });

  // Tanggal daftar/aktif yang kosong diisi dari nilai pertama/terakhir
  var awal = {};
  var akhir = {};
  nilai.forEach(function (n) {
    if (!n.kode || !(n.waktu instanceof Date)) return;
    if (!awal[n.kode] || n.waktu < awal[n.kode]) awal[n.kode] = n.waktu;
    if (!akhir[n.kode] || n.waktu > akhir[n.kode]) akhir[n.kode] = n.waktu;
  });
  var siswa = urutMurid.filter(function (k) { return !dibuang[k]; }).map(function (kode) {
    var s = murid[kode];
    if (!s.terdaftar) s.terdaftar = awal[kode] || s.aktif || '';
    if (!s.aktif) s.aktif = akhir[kode] || s.terdaftar || '';
    return s;
  });

  // ---------- Rincian jawaban: 10 kuis terbaru per siswa
  var perKode = {};
  nilai.forEach(function (n) { if (n.kode) (perKode[n.kode] = perKode[n.kode] || []).push(n); });
  var detailDicari = {};
  Object.keys(perKode).forEach(function (kode) {
    perKode[kode].sort(function (a, b) { return waktuMs_(b.waktu) - waktuMs_(a.waktu); })
      .slice(0, LIMITS.DETAIL_KEEP)
      .forEach(function (n) { detailDicari[n.id] = { kode: kode, waktu: n.waktu }; });
  });

  // ---------- Soal guru
  var soal = [];
  var adaSoal = {};
  ((lama.SOAL && lama.SOAL.rows) || []).forEach(function (r) {
    if (!String(r.pertanyaan || '').trim()) return;
    lap.inc('soalLama');
    var kelas = clampKelas_(r.kelas);
    var id = cleanText_(r.id, 80) ||
      ('lama-' + hashOf_(JSON.stringify([String(r.kelas), r.pertanyaan, r.a, r.b, r.c, r.d])).slice(0, 10));
    if (adaSoal[id]) { lap.inc('soalGanda'); return; }
    adaSoal[id] = true;
    var mp = mapelBaku_(r.mapelId, r.mapel);
    var k = hurufKunci_(r.kunci);
    if (k < 0) lap.inc('kunciDiperbaiki');
    soal.push({
      kelas: kelas,
      mapel: mp.nama,
      materi: cleanText_(r.materi, 200),
      pertanyaan: cleanText_(r.pertanyaan, 2000),
      a: cleanText_(r.a, 500), b: cleanText_(r.b, 500), c: cleanText_(r.c, 500), d: cleanText_(r.d, 500),
      kunci: ['A', 'B', 'C', 'D'][k < 0 ? 0 : k],
      pembahasan: cleanText_(r.pembahasan, 2000),
      kesulitan: normTingkat_(r.kesulitan),
      status: normStatus_(r.status),
      penulis: cleanText_(r.penulis, 60) || 'Bapak/Ibu Guru',
      diubah: parseTanggal_(r.diubah) || '',
      id: id,
      // Rumus ID paket sama dengan v3 (memakai nilai lama apa adanya) → bintang siswa tidak hilang
      paketId: cleanText_(r.paketId, 80) || paketIdDefault_(toInt_(r.kelas, 1), r.mapelId || r.mapel, r.materi),
      mapelId: mp.id,
      fase: cleanText_(r.fase, 2) || faseDariKelas_(kelas),
      deskripsi: cleanText_(r.deskripsi, 300)
    });
  });

  nilai.sort(function (a, b) { return waktuMs_(a.waktu) - waktuMs_(b.waktu); });
  return { siswa: siswa, nilai: nilai, soal: soal, detailDicari: detailDicari };
}

// ==============================================================================
// TERAPKAN: bandingkan dengan database baru, lalu tulis yang belum ada
// ==============================================================================
function terapkanRencana_(rencana, lama, lap, tulis, batas) {
  var ada = {
    soal: himpunan_(tabel_(T.SOAL).isiKolom('id')),
    siswa: himpunan_(tabel_(T.SISWA).isiKolom('kode').map(normKode_)),
    profil: himpunan_(tabel_(T.PROFIL).isiKolom('kode').map(normKode_)),
    nilai: himpunan_(tabel_(T.NILAI).isiKolom('id')),
    jawaban: himpunan_(tabel_(T.JAWABAN).isiKolom('id'))
  };

  var soalBaru = rencana.soal.filter(function (q) { return !ada.soal[q.id]; });
  var siswaBaru = rencana.siswa.filter(function (s) { return !ada.siswa[s.kode]; });
  var profilBaru = rencana.siswa.filter(function (s) { return s.profilJson && !ada.profil[s.kode]; });
  var nilaiBaru = rencana.nilai.filter(function (n) { return !ada.nilai[n.id]; });
  var detailPerlu = {};
  Object.keys(rencana.detailDicari).forEach(function (id) {
    if (!ada.jawaban[id]) detailPerlu[id] = rencana.detailDicari[id];
  });

  lap.set('soalBaru', soalBaru.length);
  lap.set('soalSudahAda', rencana.soal.length - soalBaru.length);
  lap.set('siswaBaru', siswaBaru.length);
  lap.set('siswaSudahAda', rencana.siswa.length - siswaBaru.length);
  lap.set('nilaiBaru', nilaiBaru.length);
  lap.set('nilaiSudahAda', rencana.nilai.length - nilaiBaru.length);
  lap.set('detailPerlu', Object.keys(detailPerlu).length);

  if (!tulis) {
    lap.set('detailTersedia', hitungDetailTersedia_(lama, detailPerlu));
    return true;
  }

  // Urutan: soal → siswa → profil → nilai → rincian jawaban
  tabel_(T.SOAL).tambahLangsung(soalBaru);
  tabel_(T.SISWA).tambahLangsung(siswaBaru.map(function (s) {
    return {
      kode: s.kode, nama: s.nama, sekolah: s.sekolah, kelas: s.kelas, avatar: s.avatar, level: s.level,
      poin: 0, poinMinggu: 0, minggu: '', jumlahKuis: 0, rata: '',
      bintang: s.bintang, streak: s.streak, lencana: s.lencana, terdaftar: s.terdaftar, aktif: s.aktif
    };
  }));
  tabel_(T.PROFIL).tambahLangsung(profilBaru.map(function (s) {
    return { kode: s.kode, perangkat: s.perangkat, profil: s.profilJson, diperbarui: s.aktif || new Date() };
  }));

  var nilaiTabel = tabel_(T.NILAI);
  var CH = 3000;
  for (var i = 0; i < nilaiBaru.length; i += CH) {
    if (Date.now() > batas) { lap.belumSelesai = true; return false; }
    var part = nilaiBaru.slice(i, i + CH);
    nilaiTabel.tambahLangsung(part);
    lap.inc('nilaiDipindah', part.length);
  }

  var ok = salinDetail_(lama.DETAIL, detailPerlu, lap, batas);
  if (ok) ok = salinDetail_(lama.HASIL, detailPerlu, lap, batas); // rincian dari versi 3.0 (kolom di HasilKuis)
  if (!ok) { lap.belumSelesai = true; return false; }
  return true;
}

/**
 * Salin rincian jawaban yang dicari dari satu sheet lama.
 * Kolom ID dibaca sekali; kolom JSON hanya dibaca di sekitar baris yang dibutuhkan, dari bawah (terbaru).
 */
function salinDetail_(info, perlu, lap, batas) {
  if (!info || info.col.id === undefined || info.col.detail === undefined) return true;
  if (!Object.keys(perlu).length) return true;
  var sh = info.sh;
  var last = sh.getLastRow();
  if (last < 2) return true;

  var ids = sh.getRange(2, info.col.id + 1, last - 1, 1).getValues();
  var kena = [];
  for (var i = ids.length - 1; i >= 0; i--) {
    var id = String(ids[i][0]).trim();
    if (perlu[id]) kena.push({ row: i + 2, id: id });
  }
  var jaw = tabel_(T.JAWABAN);
  var antre = [];
  var BLOK = 300;
  var k = 0;
  while (k < kena.length) {
    if (Date.now() > batas) {
      jaw.tambahLangsung(antre);
      return false;
    }
    var akhir = kena[k].row;
    var awal = akhir;
    var j = k;
    while (j + 1 < kena.length && akhir - kena[j + 1].row < BLOK) { j++; awal = kena[j].row; }
    var values = sh.getRange(awal, info.col.detail + 1, akhir - awal + 1, 1).getValues();
    for (var x = k; x <= j; x++) {
      var item = kena[x];
      var detail = String(values[item.row - awal][0] || '');
      var info2 = perlu[item.id];
      if (!detail || !info2) continue;
      antre.push({ id: item.id, kode: info2.kode, waktu: info2.waktu || '', detail: detail.length > LIMITS.MAX_CELL ? '{"s":[],"j":[]}' : detail });
      delete perlu[item.id];
      lap.inc('detailDipindah');
    }
    if (antre.length >= 500) {
      jaw.tambahLangsung(antre);
      antre = [];
    }
    k = j + 1;
  }
  jaw.tambahLangsung(antre);
  return true;
}

/** Untuk laporan pindai: berapa rincian yang dicari memang ada di data lama (hanya kolom ID yang dibaca). */
function hitungDetailTersedia_(lama, perlu) {
  var ada = {};
  [lama.DETAIL, lama.HASIL].forEach(function (info) {
    if (!info || info.col.id === undefined || info.col.detail === undefined) return;
    var last = info.sh.getLastRow();
    if (last < 2) return;
    info.sh.getRange(2, info.col.id + 1, last - 1, 1).getValues().forEach(function (v) {
      var id = String(v[0]).trim();
      if (perlu[id]) ada[id] = true;
    });
  });
  return Object.keys(ada).length;
}

function himpunan_(list) {
  var out = {};
  list.forEach(function (v) {
    var s = String(v == null ? '' : v).trim();
    if (s) out[s] = true;
  });
  return out;
}

// ==============================================================================
// LAPORAN
// ==============================================================================
function Laporan_(src, tulis, mode) {
  this.src = src;
  this.tulis = tulis;
  this.mode = mode;
  this.n = {};
  this.belumSelesai = false;
  this.selesai = false;
  this.waktu = new Date();
}

Laporan_.prototype.inc = function (k, by) { this.n[k] = (this.n[k] || 0) + (by === undefined ? 1 : by); };
Laporan_.prototype.set = function (k, v) { this.n[k] = v; };
Laporan_.prototype.get = function (k) { return this.n[k] || 0; };

Laporan_.prototype.status = function () {
  if (!this.tulis) return '🔍 PINDAI SAJA — belum ada data yang dipindahkan';
  if (this.belumSelesai || !this.selesai) return '⏳ BELUM SELESAI — waktu habis, jalankan lagi untuk melanjutkan';
  return '✅ SELESAI';
};

Laporan_.prototype.baris = function () {
  var g = this.get.bind(this);
  var akan = this.tulis ? '' : ' (akan)';
  var rows = [
    ['STATUS', this.status(), ''],
    ['Mode', this.mode, Utilities.formatDate(this.waktu, tz_(), 'dd/MM/yyyy HH:mm')],
    ['Spreadsheet lama', this.src.getName(), 'Hanya dibaca — tidak diubah sama sekali (tetap jadi cadangan)'],
    ['#SISWA', '', ''],
    ['Siswa di data lama', g('siswaLama'), ''],
    ['Siswa baru dipindahkan' + akan, g('siswaBaru'), ''],
    ['Sudah ada di database baru (dilewati)', g('siswaSudahAda'), 'Data di database baru tidak ditimpa'],
    ['Siswa ganda karena daftar ulang — dibuang', g('siswaGandaDibuang'), 'Kode cadangan dari HP yang sama, tanpa nilai'],
    ['Baris dengan kode yang sama — digabung', g('siswaKodeGanda'), 'Yang dipakai: yang terakhir aktif'],
    ['Siswa dibuat dari data nilai', g('siswaDariNilai'), 'Nilainya ada tetapi baris siswanya hilang'],
    ['Baris siswa tanpa kode — dilewati', g('siswaTanpaKode'), ''],
    ['Nama/sekolah dirapikan', g('namaDirapikan'), 'Spasi ganda & karakter aneh dibuang'],
    ['Kelas di luar 1–6 — diperbaiki', g('kelasDiperbaiki'), ''],
    ['#NILAI', '', ''],
    ['Nilai di data lama', g('nilaiLama'), ''],
    ['Nilai baru dipindahkan' + akan, this.tulis ? g('nilaiDipindah') : g('nilaiBaru'), this.tulis && g('nilaiDipindah') < g('nilaiBaru') ? 'dari ' + g('nilaiBaru') + ' — sisanya di putaran berikutnya' : ''],
    ['Sudah ada di database baru (dilewati)', g('nilaiSudahAda'), ''],
    ['Nilai ganda (ID sama) — dibuang', g('nilaiGanda'), ''],
    ['Nilai tanpa ID — diberi ID tetap', g('nilaiTanpaId'), 'ID dibuat dari isinya, jadi aman bila dipindahkan ulang'],
    ['Nilai lama tanpa kode — dicocokkan ke siswa', g('nilaiDicocokkan'), 'Lewat nama + sekolah yang sama persis'],
    ['Nilai lama tanpa kode — tetap tanpa kode', g('nilaiTanpaKode'), 'Tetap tampil di sheet Nilai & peringkat (berdasarkan nama + sekolah)'],
    ['Poin di atas 200 per kuis — dipotong', g('poinDipotong'), 'Batas poin satu kuis sejak v3.4'],
    ['Nama mata pelajaran disamakan', g('mapelDisamakan'), 'Mis. "matematika" → "Matematika"'],
    ['Nilai tanpa tanggal', g('nilaiTanpaWaktu'), ''],
    ['#RINCIAN JAWABAN', '', ''],
    ['Rincian yang perlu dipindahkan', g('detailPerlu'), '10 kuis terbaru per siswa (untuk pembahasan saat masuk di HP lain)'],
    [this.tulis ? 'Rincian dipindahkan' : 'Rincian yang tersedia di data lama', this.tulis ? g('detailDipindah') : g('detailTersedia'), 'Rincian yang lebih lama tetap aman di spreadsheet lama'],
    ['#SOAL GURU', '', ''],
    ['Soal di data lama', g('soalLama'), ''],
    ['Soal baru dipindahkan' + akan, g('soalBaru'), ''],
    ['Sudah ada di database baru (dilewati)', g('soalSudahAda'), ''],
    ['Soal ganda — dibuang', g('soalGanda'), ''],
    ['Kunci jawaban tidak terbaca — diisi A', g('kunciDiperbaiki'), 'Periksa soal ini di sheet Soal Guru']
  ];
  if (this.tulis && this.selesai) {
    rows.push(['#HITUNG ULANG', '', '']);
    rows.push(['Siswa dihitung ulang', g('hitungSiswa'), 'Total Poin, Poin Minggu Ini, Jumlah Kuis, Rata-rata']);
    rows.push(['Baris Rekap Mapel', g('hitungRekap'), 'Dasar papan peringkat']);
  }
  rows.push(['#LANGKAH BERIKUTNYA', '', '']);
  rows.push(['➡️', this.langkahBerikut(), '']);
  return rows;
};

Laporan_.prototype.langkahBerikut = function () {
  if (!this.tulis) return 'Bila angka di atas masuk akal, jalankan langkah3_PindahkanDataLama.';
  if (!this.selesai) return 'Jalankan ' + (this.mode === 'Sinkron susulan' ? 'langkah5_SinkronSusulan' : 'langkah3_PindahkanDataLama') + ' sekali lagi untuk melanjutkan.';
  if (this.mode === 'Sinkron susulan') return 'Migrasi selesai. Aplikasi sudah memakai database baru. Migrasi.gs boleh dihapus dari proyek.';
  return 'Terapkan → Kelola deployment → Edit (ikon pensil) → Versi: Versi baru → Terapkan. Lalu jalankan langkah5_SinkronSusulan sekali.';
};

Laporan_.prototype.keLog = function () {
  this.baris().forEach(function (r) {
    if (String(r[0]).charAt(0) === '#') Logger.log('—— ' + String(r[0]).slice(1) + ' ——');
    else Logger.log(r[0] + ': ' + r[1] + (r[2] ? '   (' + r[2] + ')' : ''));
  });
};

/** Sheet "Laporan Migrasi" di database baru (boleh dihapus setelah migrasi selesai). */
function tulisLaporan_(db, lap) {
  var sh = db.getSheetByName(LAPORAN_MIGRASI);
  if (!sh) {
    sh = db.insertSheet(LAPORAN_MIGRASI);
    sh.setColumnWidth(1, 330);
    sh.setColumnWidth(2, 260);
    sh.setColumnWidth(3, 460);
    sh.setTabColor('#7C3AED');
    aturUrutanSheet_(db);
  }
  sh.clear();
  var rows = lap.baris();
  var values = [['Bagian', 'Jumlah', 'Keterangan']].concat(rows.map(function (r) {
    return [String(r[0]).charAt(0) === '#' ? String(r[0]).slice(1) : r[0], r[1], r[2]];
  }));
  sh.getRange(1, 1, values.length, 3).setValues(values);
  sh.getRange(1, 1, 1, 3).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#7C3AED');
  sh.getRange(2, 1, 1, 3).setFontWeight('bold').setFontSize(12);
  rows.forEach(function (r, i) {
    if (String(r[0]).charAt(0) === '#') {
      sh.getRange(i + 2, 1, 1, 3).setFontWeight('bold').setBackground('#EDE9FE');
    }
  });
  sh.getRange(2, 2, values.length - 1, 1).setHorizontalAlignment('left');
  sh.setFrozenRows(1);
}
