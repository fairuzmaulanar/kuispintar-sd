/**
 * ==========================================================================
 * KuisPintar SD — Sinkronisasi Database Google Sheets (cloud.js)
 * ==========================================================================
 * - Kode Siswa: setiap siswa bernama otomatis mendapat kode (mis. ABCD-2345)
 *   untuk masuk lagi di HP lain tanpa kehilangan poin, lencana, dan riwayat.
 * - Antrean offline (outbox): hasil kuis & progres disimpan dulu di perangkat,
 *   lalu dikirim saat online. Tidak ada data yang hilang walau sinyal putus.
 * - Soal guru: ditarik dari server dan muncul di HP semua siswa.
 * - Peringkat: diambil dari data siswa asli di server.
 *
 * Bergantung pada fungsi & state global dari app.js (dimuat sebelum file ini).
 */

const CLOUD_KEYS = {
  OUTBOX: 'kuispintar_outbox',
  KODE_MAP: 'kuispintar_kode_map',
  SYNCED_RESULTS: 'kuispintar_synced_results',
  TEACHER_KEY: 'kuispintar_teacher_key',
  SERVER_QUESTIONS: 'kuispintar_server_questions',
  SERVER_LEADERBOARD: 'kuispintar_server_leaderboard',
  Q_SYNCED: 'kuispintar_q_synced',
  LAST_SYNC: 'kuispintar_last_sync',
  SELF_PID: 'kuispintar_self_pid'
};

const CLOUD_BATCH_SIZE = 10;
const CLOUD_TIMEOUT_MS = 25000;
const CLOUD_REFRESH_EVERY_MS = 5 * 60 * 1000; // aplikasi yang lama terbuka
const CLOUD_FRESH_MS = 30 * 1000;            // halaman peringkat tidak meminta ulang bila data < 30 detik

const Cloud = {
  _flushing: false,
  _flushTimer: null,
  _retryDelay: 0,
  _retryTimer: null,
  _lastError: '',

  // ------------------------------------------------------------------
  // Konfigurasi & HTTP
  // ------------------------------------------------------------------
  url() {
    return getAppsScriptUrl();
  },

  enabled() {
    return isValidCloudUrl(this.url());
  },

  async _fetchJson(url, options) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CLOUD_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...options, signal: ctrl.signal, cache: 'no-store', redirect: 'follow' });
      const text = await res.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        // GAS mengembalikan halaman HTML bila deployment tidak bisa diakses publik
        throw new CloudError('Server tidak mengembalikan JSON. Pastikan deployment Apps Script diatur "Siapa saja".', true);
      }
      return data;
    } catch (err) {
      if (err instanceof CloudError) throw err;
      throw new CloudError(err.name === 'AbortError' ? 'Server terlalu lama merespons.' : 'Tidak ada koneksi ke server.', true);
    } finally {
      clearTimeout(timer);
    }
  },

  async get(action, params = {}) {
    if (!this.enabled()) throw new CloudError('Database belum diatur.', false);
    const qs = new URLSearchParams({ action, ...params, _t: Date.now() }).toString();
    const base = this.url();
    const data = await this._fetchJson(`${base}${base.includes('?') ? '&' : '?'}${qs}`, { method: 'GET' });
    if (!data.success) throw new CloudError(data.message || 'Permintaan gagal.', false);
    return data;
  },

  async post(body) {
    if (!this.enabled()) throw new CloudError('Database belum diatur.', false);
    // WAJIB text/plain agar tidak memicu CORS preflight yang ditolak Apps Script
    return this._fetchJson(this.url(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });
  },

  // ------------------------------------------------------------------
  // Penyimpanan lokal kecil
  // ------------------------------------------------------------------
  _read(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  },

  _write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.warn('Penyimpanan perangkat penuh:', e);
      return false;
    }
  },

  outbox() {
    return this._read(CLOUD_KEYS.OUTBOX, []);
  },

  pendingCount() {
    return this.outbox().length;
  },

  _saveOutbox(box) {
    this._write(CLOUD_KEYS.OUTBOX, box);
    renderCloudStatus();
  },

  _enqueue(item, coalesceKey) {
    const box = this.outbox();
    if (coalesceKey) {
      const idx = box.findIndex(i => i.coalesce === coalesceKey);
      if (idx !== -1) box.splice(idx, 1);
      item.coalesce = coalesceKey;
    }
    item.qid = item.qid || ('q-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    item.createdAt = item.createdAt || Date.now();
    box.push(item);
    this._saveOutbox(box);
    this.scheduleFlush();
  },

  kodeFor(localId) {
    if (state.user && state.user.id === localId && state.user.kodeSiswa) return state.user.kodeSiswa;
    return this._read(CLOUD_KEYS.KODE_MAP, {})[localId] || null;
  },

  _rememberKode(localId, kode) {
    const map = this._read(CLOUD_KEYS.KODE_MAP, {});
    map[localId] = kode;
    this._write(CLOUD_KEYS.KODE_MAP, map);
    if (state.user && state.user.id === localId && state.user.kodeSiswa !== kode) {
      state.user.kodeSiswa = kode;
      localStorage.setItem(APP_STORAGE_KEYS.PROFILE, JSON.stringify(state.user));
      showToast(`☁️ Progresmu tersimpan di server! Kode siswamu: ${kode}`);
      renderCloudProfileSection();
    }
  },

  // ------------------------------------------------------------------
  // Antrean siswa: progres & hasil kuis
  // ------------------------------------------------------------------
  isSyncableUser(user = state.user) {
    if (!user || state.currentRole === 'teacher') return false;
    const nama = (user.nama || '').trim();
    return nama !== '' && nama !== 'Teman Belajar';
  },

  profileSnapshot(user = state.user) {
    const results = getUserResultsHistory();
    return { ...user, jumlahKuis: results.length };
  },

  queueProgress() {
    if (!this.enabled() || !this.isSyncableUser()) return;
    this._enqueue({
      action: 'saveProgress',
      localId: state.user.id,
      profil: this.profileSnapshot()
    }, 'progress:' + state.user.id);
  },

  queueResult(resultRecord) {
    if (!this.enabled() || !this.isSyncableUser() || !resultRecord) return;
    const box = this.outbox();
    if (box.some(i => i.action === 'saveResult' && i.resultId === resultRecord.id)) return;
    this._enqueue({
      action: 'saveResult',
      resultId: resultRecord.id,
      localId: state.user.id,
      profil: { id: state.user.id, nama: state.user.nama, sekolah: state.user.sekolah, kelas: state.user.kelas, avatar: state.user.avatar }
    });
  },

  /** Kirim riwayat lama yang belum pernah tersimpan di server (mis. dari versi sebelumnya). */
  queueUnsyncedResults() {
    if (!this.enabled() || !this.isSyncableUser()) return;
    const synced = new Set(this._read(CLOUD_KEYS.SYNCED_RESULTS, []));
    const queued = new Set(this.outbox().filter(i => i.action === 'saveResult').map(i => i.resultId));
    getUserResultsHistory()
      .filter(r => r && r.id && !synced.has(r.id) && !queued.has(r.id))
      .slice(0, 100)
      .reverse() // kirim dari yang paling lama
      .forEach(r => this.queueResult(r));
  },

  _markResultSynced(id) {
    const list = this._read(CLOUD_KEYS.SYNCED_RESULTS, []);
    if (!list.includes(id)) {
      list.push(id);
      this._write(CLOUD_KEYS.SYNCED_RESULTS, list.slice(-2000));
    }
  },

  // ------------------------------------------------------------------
  // Pengiriman antrean
  // ------------------------------------------------------------------
  scheduleFlush(delay = 2500) {
    clearTimeout(this._flushTimer);
    this._flushTimer = setTimeout(() => this.flush(), delay);
  },

  async flush() {
    if (this._flushing || !this.enabled()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let box = this.outbox();
    if (!box.length) return;

    this._flushing = true;
    this._lastError = '';
    renderCloudStatus();
    try {
      // 1) Pastikan setiap siswa di antrean sudah punya kode
      const needKode = [...new Set(box.filter(i => i.localId).map(i => i.localId))].filter(id => !this.kodeFor(id));
      for (const localId of needKode) {
        const sample = box.find(i => i.localId === localId);
        const res = await this.post({ action: 'registerStudent', profil: sample.profil });
        if (!res.success) throw new CloudError(res.message || 'Gagal mendaftarkan siswa.', res.retry !== false);
        this._rememberKode(localId, res.kode);
      }

      // 2) Kirim per batch
      box = this.outbox();
      while (box.length) {
        const chunk = box.slice(0, CLOUD_BATCH_SIZE);
        const items = chunk.map(item => this._buildRequest(item));
        const res = await this.post({ action: 'batch', items: items.map(x => x.body).filter(Boolean) });
        if (!res.success || !Array.isArray(res.results)) {
          throw new CloudError(res.message || 'Server menolak data.', res.retry !== false);
        }

        let r = 0;
        const done = new Set();
        let stopError = null;
        chunk.forEach((item, idx) => {
          if (!items[idx].body) {
            done.add(item.qid); // data lokal sudah tidak ada → buang dari antrean
            return;
          }
          const out = res.results[r++] || { success: false, retry: true };
          if (out.success) {
            this._onItemSuccess(item, out);
            done.add(item.qid);
          } else if (out.retry === false) {
            console.warn('Data ditolak server dan dibuang dari antrean:', out.message, item);
            this._lastError = out.message || 'Data ditolak server.';
            done.add(item.qid);
          } else if (!stopError) {
            stopError = new CloudError(out.message || 'Server sibuk.', true);
          }
        });

        box = this.outbox().filter(i => !done.has(i.qid));
        this._saveOutbox(box);
        if (stopError) throw stopError;
      }

      this._retryDelay = 0;
      this._write(CLOUD_KEYS.LAST_SYNC, new Date().toISOString());
      const lbView = document.getElementById('view-leaderboard');
      if (this._lbStale && lbView && lbView.classList.contains('active')) this.refresh();
    } catch (err) {
      this._lastError = err.message;
      if (!(err instanceof CloudError) || err.retry) {
        this._retryDelay = Math.min(10 * 60 * 1000, this._retryDelay ? this._retryDelay * 2 : 30000);
        clearTimeout(this._retryTimer);
        this._retryTimer = setTimeout(() => this.flush(), this._retryDelay);
      }
    } finally {
      this._flushing = false;
      renderCloudStatus();
    }
  },

  _buildRequest(item) {
    if (item.action === 'saveProgress') {
      return { body: { action: 'saveProgress', kode: this.kodeFor(item.localId), profil: item.profil } };
    }
    if (item.action === 'saveResult') {
      const hasil = (state.resultsHistory || []).find(r => r.id === item.resultId);
      if (!hasil) return { body: null };
      const isCurrent = state.user && state.user.id === item.localId;
      return {
        body: {
          action: 'saveResult',
          kode: this.kodeFor(item.localId),
          profil: isCurrent ? this.profileSnapshot() : item.profil,
          hasil
        }
      };
    }
    if (item.action === 'saveQuestions' || item.action === 'deleteQuestions') {
      const teacherKey = getTeacherCloudKey();
      if (!teacherKey) return { body: null };
      const body = { ...item.body, teacherKey };
      return { body };
    }
    return { body: null };
  },

  _onItemSuccess(item) {
    if (item.action === 'saveResult' || item.action === 'saveProgress') this._lbStale = true;
    if (item.action === 'saveResult') this._markResultSynced(item.resultId);
    if (item.action === 'saveQuestions') {
      const map = this._read(CLOUD_KEYS.Q_SYNCED, {});
      (item.hashes || []).forEach(([id, h]) => { map[id] = h; });
      this._write(CLOUD_KEYS.Q_SYNCED, map);
    }
    if (item.action === 'deleteQuestions') {
      const map = this._read(CLOUD_KEYS.Q_SYNCED, {});
      (item.body.ids || []).forEach(id => { delete map[id]; });
      this._write(CLOUD_KEYS.Q_SYNCED, map);
    }
  },

  // ------------------------------------------------------------------
  // Masuk dengan kode siswa (pulihkan progres di HP lain)
  // ------------------------------------------------------------------
  async fetchStudent(kode) {
    return this.get('getStudent', { kode: String(kode || '').trim().toUpperCase() });
  },

  applyStudent(data) {
    const profil = data.profil || {};
    if (!profil.id) profil.id = 'USR-' + Date.now().toString(36);
    profil.kelasLocked = true;
    profil.isGuest = false;

    const restored = (data.hasil || []).map(h => ({
      ...h,
      userId: profil.id,
      playerName: profil.nama,
      avatar: profil.avatar
    }));
    const existingIds = new Set((state.resultsHistory || []).map(r => r.id));
    restored.forEach(r => {
      if (!existingIds.has(r.id)) state.resultsHistory.push(r);
      this._markResultSynced(r.id);
    });
    state.resultsHistory.sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
    localStorage.setItem(APP_STORAGE_KEYS.RESULTS, JSON.stringify(state.resultsHistory));

    state.user = profil;
    this._rememberKode(profil.id, profil.kodeSiswa);
    state.selectedKelas = profil.kelas || 1;
    updateFaseByKelas(state.selectedKelas);
    saveUserData();
    renderBadgesShowcase();
    renderSubjectsGrid();
    this.refresh({ force: true }); // tandai diri sendiri di peringkat
  },

  // ------------------------------------------------------------------
  // Sinkron saat aplikasi dibuka: SATU permintaan untuk soal guru + peringkat.
  // HP mengirim sidik data yang sudah dimiliki (qh, lh); bila tidak berubah,
  // server cukup menjawab "notModified" (beberapa byte, tanpa membaca spreadsheet).
  // ------------------------------------------------------------------
  _lastRefresh: 0,
  _refreshing: null,
  _lbStale: false,

  refresh({ force = false, maxAgeMs = CLOUD_FRESH_MS } = {}) {
    if (!this.enabled()) return Promise.resolve();
    if (this._refreshing) return this._refreshing;
    if (!force && !this._lbStale && Date.now() - this._lastRefresh < maxAgeMs) return Promise.resolve();
    this._refreshing = this._doRefresh().finally(() => { this._refreshing = null; });
    return this._refreshing;
  },

  async _doRefresh() {
    if (this._legacyServer === this.url()) return this._legacyRefresh();
    const params = {};
    const kode = state.user && state.user.kodeSiswa ? state.user.kodeSiswa : '';
    if (kode) params.kode = kode;
    const q = this._read(CLOUD_KEYS.SERVER_QUESTIONS, null);
    if (q && q.hash) params.qh = q.hash;
    const lb = this._read(CLOUD_KEYS.SERVER_LEADERBOARD, null);
    if (lb && lb.hash) params.lh = lb.hash;

    try {
      const res = await this.get('bootstrap', params);
      this._lastRefresh = Date.now();
      this._lbStale = false;
      if (res.questions && !res.questions.notModified) {
        this._applyQuestions({ hash: res.questions.hash || '', data: res.questions.data || [], deleted: res.questions.deleted || [] });
      }
      if (res.leaderboard) this._applyLeaderboard(res.leaderboard, res.selfPid || '');
    } catch (err) {
      if (err instanceof CloudError && !err.retry && /tidak dikenali/i.test(err.message)) {
        // Server masih Code.gs v3.0.0 → pakai dua permintaan versi lama (diingat selama sesi ini)
        this._legacyServer = this.url();
        return this._legacyRefresh();
      }
      console.warn('Data server belum bisa dimuat:', err.message);
    }
  },

  async _legacyRefresh() {
    this._lastRefresh = Date.now();
    this._lbStale = false;
    await Promise.all([this.pullQuestions(), this.refreshLeaderboard()]);
  },

  // ------------------------------------------------------------------
  // Peringkat dari server (disimpan ringkas, diurai saat dibaca)
  // ------------------------------------------------------------------
  cachedLeaderboard() {
    const raw = this._read(CLOUD_KEYS.SERVER_LEADERBOARD, null);
    if (!raw) return null;
    if (Array.isArray(raw)) return raw; // format v3.0.0
    return expandLeaderboard(raw, this._read(CLOUD_KEYS.SELF_PID, ''));
  },

  _applyLeaderboard(lb, selfPid) {
    if (!lb.notModified) {
      this._write(CLOUD_KEYS.SERVER_LEADERBOARD, {
        hash: lb.hash || '',
        week: lb.week || '',
        students: lb.students || [],
        mapel: lb.mapel || [],
        scores: lb.scores || []
      });
    }
    this._write(CLOUD_KEYS.SELF_PID, selfPid);
    this._showLeaderboard(this.cachedLeaderboard() || []);
  },

  _showLeaderboard(list) {
    state.leaderboardData = list;
    const lbView = document.getElementById('view-leaderboard');
    if (lbView && lbView.classList.contains('active')) renderLeaderboardView();
  },

  /** Cadangan untuk server Code.gs v3.0.0. */
  async refreshLeaderboard() {
    if (!this.enabled()) return;
    try {
      const kode = state.user && state.user.kodeSiswa ? state.user.kodeSiswa : '';
      const res = await this.get('getLeaderboard', kode ? { kode } : {});
      const list = (res.data || []).map(normalizeLeaderboardItem);
      this._write(CLOUD_KEYS.SERVER_LEADERBOARD, list);
      this._showLeaderboard(list);
    } catch (err) {
      console.warn('Peringkat server belum bisa dimuat:', err.message);
    }
  },

  // ------------------------------------------------------------------
  // Soal guru: tarik dari server (semua perangkat)
  // ------------------------------------------------------------------
  applyCachedQuestions() {
    const cached = this._read(CLOUD_KEYS.SERVER_QUESTIONS, null);
    if (cached) applyServerQuestions(cached);
  },

  _applyQuestions(payload) {
    this._write(CLOUD_KEYS.SERVER_QUESTIONS, payload);
    applyServerQuestions(payload);

    // Di HP guru: catat soal server sebagai "sudah tersinkron" agar tidak dikirim ulang
    if (getTeacherCloudKey()) {
      const map = this._read(CLOUD_KEYS.Q_SYNCED, {});
      payload.data.forEach(q => { map[q.id] = questionHash(toQuestionRow(q)); });
      payload.deleted.forEach(id => { delete map[id]; });
      this._write(CLOUD_KEYS.Q_SYNCED, map);
    }

    renderSubjectsGrid();
    if (document.getElementById('teacher-custom-questions-table')) renderTeacherCustomQuestionsList();
  },

  /** Cadangan untuk server Code.gs v3.0.0. */
  async pullQuestions() {
    if (!this.enabled()) return;
    try {
      const res = await this.get('getQuestions');
      this._applyQuestions({ hash: res.hash || '', data: res.data || [], deleted: res.deleted || [] });
    } catch (err) {
      console.warn('Soal guru dari server belum bisa dimuat:', err.message);
    }
  },

  // ------------------------------------------------------------------
  // Soal guru: kirim perubahan dari HP guru (berbasis selisih)
  // ------------------------------------------------------------------
  pushTeacherQuestions({ full = false } = {}) {
    if (!this.enabled() || !getTeacherCloudKey() || state.currentRole !== 'teacher') return { upserts: 0, deletes: 0 };
    const synced = full ? {} : this._read(CLOUD_KEYS.Q_SYNCED, {});
    const rows = getAllCustomQuestions().map(item => toQuestionRow({
      ...item.question,
      paketId: item.packageId,
      kelas: item.grade,
      mapelId: item.mapelId,
      mapelNama: item.mapelNama,
      judulMateri: item.materiJudul,
      fase: item.fase,
      deskripsi: item.deskripsi
    }));
    const currentIds = new Set(rows.map(r => r.id));
    const upserts = rows.filter(r => synced[r.id] !== questionHash(r));
    const deletes = full ? [] : Object.keys(synced).filter(id => !currentIds.has(id));

    // Ganti antrean soal lama dengan selisih terbaru
    const box = this.outbox().filter(i => i.action !== 'saveQuestions' && i.action !== 'deleteQuestions');
    this._saveOutbox(box);

    for (let i = 0; i < upserts.length; i += 40) {
      const part = upserts.slice(i, i + 40);
      this._enqueue({
        action: 'saveQuestions',
        body: { action: 'saveQuestions', items: part, penulis: 'Bapak/Ibu Guru' },
        hashes: part.map(r => [r.id, questionHash(r)])
      });
    }
    if (deletes.length) {
      this._enqueue({ action: 'deleteQuestions', body: { action: 'deleteQuestions', ids: deletes } });
    }
    return { upserts: upserts.length, deletes: deletes.length };
  },

  // ------------------------------------------------------------------
  // Mulai
  // ------------------------------------------------------------------
  init() {
    window.addEventListener('online', () => this.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.flush();
        this._refreshIfStale();
      }
    });
    setInterval(() => {
      this.flush();
      this._refreshIfStale();
    }, 60000);

    renderCloudStatus();
    if (!this.enabled()) return;

    this.queueUnsyncedResults();
    this.scheduleFlush(1500);
    this.refresh({ force: true });
  },

  /** Tarik ulang soal guru & peringkat paling sering tiap 5 menit (aplikasi yang lama terbuka). */
  _refreshIfStale() {
    if (!this.enabled() || document.body.classList.contains('in-quiz')) return;
    if (Date.now() - this._lastRefresh < CLOUD_REFRESH_EVERY_MS) return;
    this.refresh({ force: true });
  }
};

class CloudError extends Error {
  constructor(message, retry) {
    super(message);
    this.retry = retry;
  }
}

// ==========================================================================
// Helper global
// ==========================================================================
function isValidCloudUrl(url) {
  if (!url) return false;
  if (/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return true;
  // Server uji lokal saat pengembangan
  const isLocalPage = ['localhost', '127.0.0.1'].includes(location.hostname);
  return isLocalPage && /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(url);
}

/** Peringkat ringkas dari server → daftar datar yang dipakai halaman peringkat. */
function expandLeaderboard(lb, selfPid) {
  const students = Array.isArray(lb.students) ? lb.students : [];
  const mapel = Array.isArray(lb.mapel) ? lb.mapel : [];
  return (Array.isArray(lb.scores) ? lb.scores : []).map(([si, mi, poin, poinMinggu]) => {
    const st = students[si] || [];
    const m = mapel[mi] || [];
    return normalizeLeaderboardItem({
      pid: st[0], nama: st[1], sekolah: st[2], kelas: st[3], avatar: st[4], streak: st[5],
      mapelId: m[0], mapelNama: m[1], totalPoin: poin, self: Boolean(selfPid) && st[0] === selfPid,
      // Server v3.4.0+: poin minggu ini (direset tiap Senin)
      weekPoin: poinMinggu, week: lb.week
    });
  });
}

function normalizeLeaderboardItem(item) {
  const mapelKey = item.mapelId || String(item.mapelNama || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    id: 'srv-' + item.pid + '-' + mapelKey,
    pid: String(item.pid || ''),
    nama: escapeHtml(item.nama || 'Teman Belajar'),
    sekolah: escapeHtml(item.sekolah || 'SD Merdeka'),
    kelas: parseInt(item.kelas, 10) || 1,
    avatar: String(item.avatar || 'kucing'),
    mapelId: String(item.mapelId || ''),
    mapelNama: escapeHtml(item.mapelNama || ''),
    totalPoin: Number(item.totalPoin) || 0,
    streak: Number(item.streak) || 1,
    self: Boolean(item.self),
    weekPoin: (item.weekPoin === undefined || item.weekPoin === null) ? undefined : (Number(item.weekPoin) || 0),
    week: item.week ? String(item.week) : undefined
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function getTeacherCloudKey() {
  try {
    return localStorage.getItem(CLOUD_KEYS.TEACHER_KEY) || '';
  } catch (e) {
    return '';
  }
}

function toQuestionRow(q) {
  return {
    id: String(q.id),
    paketId: String(q.paketId || ''),
    kelas: parseInt(q.kelas, 10) || 1,
    fase: String(q.fase || ''),
    mapelId: String(q.mapelId || ''),
    mapelNama: String(q.mapelNama || ''),
    judulMateri: String(q.judulMateri || ''),
    deskripsi: String(q.deskripsi || ''),
    pertanyaan: String(q.pertanyaan || ''),
    pilihan: (q.pilihan || []).map(p => String(p)),
    jawabanBenar: parseInt(q.jawabanBenar, 10) || 0,
    pembahasan: String(q.pembahasan || ''),
    kesulitan: String(q.kesulitan || 'sedang').toLowerCase()
  };
}

function questionHash(row) {
  const s = JSON.stringify([row.paketId, row.kelas, row.mapelId, row.judulMateri, row.pertanyaan, row.pilihan, row.jawabanBenar, row.pembahasan, row.kesulitan]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36) + ':' + s.length;
}

function resolveMapelId(row) {
  if (row.mapelId) return row.mapelId;
  const nama = String(row.mapelNama || '').toLowerCase();
  for (const faseKey of Object.keys(KURIKULUM_STRUCTURE)) {
    const found = (KURIKULUM_STRUCTURE[faseKey].mapel || []).find(m => m.nama.toLowerCase() === nama || nama.includes(m.nama.toLowerCase()));
    if (found) return found.id;
  }
  return 'matematika';
}

/** Gabungkan soal dari server ke daftar paket kuis di perangkat. */
function applyServerQuestions(payload) {
  if (!payload || !Array.isArray(payload.data)) return;
  const serverIds = new Set(payload.data.map(q => String(q.id)));
  const deleted = new Set((payload.deleted || []).map(String));

  // Buang soal server yang sudah dihapus / tidak ada lagi di spreadsheet
  state.allQuizzes.forEach(pkg => {
    if (!Array.isArray(pkg.soal)) return;
    pkg.soal = pkg.soal.filter(q => !deleted.has(String(q.id)) && !(q.fromServer && !serverIds.has(String(q.id))));
  });
  state.allQuizzes = state.allQuizzes.filter(pkg => !(pkg.fromServer && (!pkg.soal || pkg.soal.length === 0)));

  payload.data.forEach(row => {
    const mapelId = resolveMapelId(row);
    let pkg = state.allQuizzes.find(p => p.id === row.paketId);
    if (!pkg) {
      pkg = {
        id: row.paketId,
        kelas: parseInt(row.kelas, 10) || 1,
        fase: row.fase || 'A',
        mapelId,
        mapelNama: row.mapelNama || 'Mata Pelajaran',
        judulMateri: row.judulMateri || 'Materi Guru',
        deskripsi: row.deskripsi || `Materi dari Bapak/Ibu Guru untuk Kelas ${row.kelas} SD.`,
        isCustom: true,
        fromServer: true,
        soal: []
      };
      state.allQuizzes.push(pkg);
    }
    const q = {
      id: String(row.id),
      pertanyaan: row.pertanyaan,
      pilihan: row.pilihan,
      jawabanBenar: row.jawabanBenar,
      pembahasan: row.pembahasan,
      kesulitan: row.kesulitan || 'sedang',
      fromServer: true
    };
    const idx = pkg.soal.findIndex(x => String(x.id) === q.id);
    if (idx >= 0) pkg.soal[idx] = q;
    else pkg.soal.push(q);
  });
}

// ==========================================================================
// UI: status sinkron & kode siswa
// ==========================================================================
function renderCloudStatus() {
  const el = document.getElementById('cloud-queue-status');
  if (!el) return;
  if (!Cloud.enabled()) {
    el.textContent = 'Database belum diatur — data hanya tersimpan di perangkat ini.';
    return;
  }
  const n = Cloud.pendingCount();
  const last = Cloud._read(CLOUD_KEYS.LAST_SYNC, null);
  const lastText = last ? new Date(last).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }) : 'belum pernah';
  if (Cloud._flushing) {
    el.textContent = `⏳ Mengirim ${n} data ke server...`;
  } else if (n > 0) {
    el.textContent = `📦 ${n} data menunggu dikirim${Cloud._lastError ? ` (${Cloud._lastError})` : ''}. Terakhir tersinkron: ${lastText}.`;
  } else {
    el.textContent = `✅ Semua data sudah tersimpan di server. Terakhir tersinkron: ${lastText}.`;
  }
}

function renderCloudProfileSection() {
  const wrap = document.getElementById('profile-cloud-section');
  if (!wrap) return;
  const enabled = Cloud.enabled();
  wrap.style.display = enabled ? 'block' : 'none';
  if (!enabled) return;

  const kode = state.user && state.user.kodeSiswa;
  const kodeBox = document.getElementById('profile-kode-box');
  const kodeVal = document.getElementById('profile-kode-value');
  const kodeHint = document.getElementById('profile-kode-hint');
  if (kodeBox) kodeBox.style.display = kode ? 'flex' : 'none';
  if (kodeVal) kodeVal.textContent = kode || '';
  if (kodeHint) {
    kodeHint.textContent = kode
      ? 'Catat kode ini! Pakai untuk masuk di HP lain agar poin & lencanamu ikut pindah.'
      : 'Isi namamu lalu main 1 kuis, kode siswa akan muncul di sini.';
  }
  const msg = document.getElementById('kode-login-msg');
  if (msg) { msg.textContent = ''; msg.className = 'kode-login-msg'; }
  const confirmBtn = document.getElementById('btn-kode-confirm');
  if (confirmBtn) confirmBtn.style.display = 'none';
  Cloud._pendingStudent = null;
}

async function lookupStudentKode() {
  const input = document.getElementById('input-kode-siswa');
  const msg = document.getElementById('kode-login-msg');
  const confirmBtn = document.getElementById('btn-kode-confirm');
  const kode = (input ? input.value : '').trim().toUpperCase();
  const show = (text, type) => {
    if (msg) { msg.textContent = text; msg.className = `kode-login-msg ${type || ''}`; }
  };

  if (!/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(kode)) {
    show('Kode terdiri dari 8 huruf/angka, contoh: ABCD-2345', 'err');
    return;
  }
  const normalized = kode.includes('-') ? kode : `${kode.slice(0, 4)}-${kode.slice(4)}`;
  show('Mencari kode...', '');
  try {
    const data = await Cloud.fetchStudent(normalized);
    const p = data.profil || {};
    const av = getAvatarObject(p.avatar);
    Cloud._pendingStudent = data;
    show(`Ketemu! ${av.emoji} ${p.nama} • Kelas ${p.kelas} • ${p.totalPoin || 0} Poin. Progres di HP ini akan diganti.`, 'ok');
    if (confirmBtn) confirmBtn.style.display = 'block';
    playTone('correct');
  } catch (err) {
    Cloud._pendingStudent = null;
    if (confirmBtn) confirmBtn.style.display = 'none';
    show(err.message || 'Kode tidak ditemukan.', 'err');
    playTone('wrong');
  }
}

function confirmStudentKodeLogin() {
  const data = Cloud._pendingStudent;
  if (!data) return;
  Cloud.applyStudent(data);
  Cloud._pendingStudent = null;
  const modal = document.getElementById('modal-profile');
  if (modal) modal.classList.remove('show');
  const input = document.getElementById('input-kode-siswa');
  if (input) input.value = '';
  playTone('fanfare');
  showToast(`Selamat datang kembali, ${state.user.nama}! Progresmu sudah dipulihkan 🎉`);
}

function copyStudentKode() {
  const kode = state.user && state.user.kodeSiswa;
  if (!kode) return;
  const done = () => showToast(`Kode ${kode} disalin 📋`);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(kode).then(done).catch(() => showToast(`Kode siswamu: ${kode}`));
  } else {
    showToast(`Kode siswamu: ${kode}`);
  }
}

// ==========================================================================
// UI: Studio Guru — tab Database Cloud
// ==========================================================================
async function saveAndTestCloudSettings() {
  playTone('click');
  const urlEl = document.getElementById('input-appscript-teacher-url');
  const keyEl = document.getElementById('input-teacher-cloud-key');
  const msg = document.getElementById('cloud-test-msg');
  const show = (text, type) => {
    if (msg) { msg.textContent = text; msg.className = `cloud-test-msg ${type || ''}`; }
  };

  const url = urlEl ? urlEl.value.trim() : '';
  const key = keyEl ? keyEl.value.trim() : '';

  if (url && !isValidCloudUrl(url)) {
    show('URL tidak valid. Gunakan URL Web App berawalan https://script.google.com/macros/s/... dan berakhiran /exec', 'err');
    return;
  }

  setAppsScriptUrl(url);
  try {
    if (key) localStorage.setItem(CLOUD_KEYS.TEACHER_KEY, key);
    else localStorage.removeItem(CLOUD_KEYS.TEACHER_KEY);
  } catch (e) {}

  updateCloudStatusBadge(getAppsScriptUrl());
  if (!Cloud.enabled()) {
    show('Database dinonaktifkan di perangkat ini.', '');
    renderCloudStatus();
    return;
  }

  show('Menghubungi server...', '');
  try {
    const ping = await Cloud.get('ping');
    let text = `✓ Server terhubung (versi ${ping.version || '?'}).`;
    if (key) {
      const check = await Cloud.post({ action: 'checkTeacherKey', teacherKey: key });
      if (!check.success) {
        show(`${text} Tetapi Kunci Guru ditolak: ${check.message}`, 'err');
        updateCloudStatusBadge(getAppsScriptUrl(), true);
        return;
      }
      text += ' Kunci Guru valid — soal Anda akan dibagikan ke semua siswa.';
      const r = Cloud.pushTeacherQuestions();
      if (r.upserts) text += ` ${r.upserts} soal sedang dikirim.`;
    } else {
      text += ' Isi Kunci Guru agar soal buatan Anda ikut tersimpan di server.';
    }
    show(text, 'ok');
    updateCloudStatusBadge(getAppsScriptUrl(), true);
    playTone('correct');
    Cloud.flush();
    Cloud.refresh({ force: true });
  } catch (err) {
    show(`✗ ${err.message}`, 'err');
    updateCloudStatusBadge(getAppsScriptUrl(), false);
    playTone('wrong');
  }
}

function pushAllTeacherQuestionsNow() {
  playTone('click');
  if (!Cloud.enabled() || !getTeacherCloudKey()) {
    showToast('Isi URL server dan Kunci Guru terlebih dahulu, lalu tekan Simpan & Tes.');
    return;
  }
  const r = Cloud.pushTeacherQuestions({ full: true });
  showToast(r.upserts ? `📤 ${r.upserts} soal dikirim ke server...` : 'Belum ada soal buatan guru di perangkat ini.');
  Cloud.flush();
}

function syncNowFromStudio() {
  playTone('click');
  Cloud.queueUnsyncedResults();
  Cloud.flush();
  Cloud.refresh({ force: true });
}
