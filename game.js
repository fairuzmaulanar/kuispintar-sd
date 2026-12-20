/**
 * KuisPintar SD — Sistem Game (v3.4.0)
 * --------------------------------------------------------------------------
 *  1. Ekonomi poin yang adil   : poin hanya untuk jawaban yang dipikirkan,
 *                                main ulang tanpa kemajuan = poin latihan kecil
 *  2. Bintang per materi       : 0–3 bintang, jadi syarat Ujian Naik Kelas
 *  3. Streak belajar           : bertambah hanya bila menyelesaikan kuis
 *  4. Misi harian              : 3 misi per hari + hadiah peti
 *  5. Latihan Ulang            : soal yang salah muncul lagi (1, 3, 7, 14 hari)
 *  6. Jenis soal tambahan      : ketik angka & benar/salah (dari bank soal yang ada)
 *  7. Bantuan                  : 50:50 dan kesempatan kedua untuk Kelas 1–2
 *  8. Tugas & tantangan        : dibagikan lewat link (tanpa server tambahan)
 *  9. Mode Layar Kelas         : kuis tim di proyektor untuk guru
 * 10. Hadiah nyata             : bingkai & mahkota avatar, avatar dari lencana
 * 11. Musik latar & pemuat library sesuai kebutuhan
 * --------------------------------------------------------------------------
 * File ini dimuat SETELAH app.js dan memakai fungsi global di sana
 * (state, showToast, playTone, speakText, startQuizSession, dll.).
 */

const GAME_KEYS = {
  DAILY: 'kuispintar_daily',
  MISTAKES: 'kuispintar_mistakes',
  TASKS: 'kuispintar_tasks'
};

const GAME_RULES = {
  FAST_MS: 900,                    // menjawab lebih cepat dari ini = belum membaca → 0 poin
  REPLAY_RATE: 0.3,                // main ulang tanpa menaikkan nilai → 30% poin
  STAR_THRESHOLDS: [40, 70, 90],   // nilai minimal untuk 1, 2, 3 bintang
  PROMOTION_STAR_RATIO: 0.6,       // 60% bintang di kelasnya → boleh ikut ujian
  EXAM_PASS: 80,                   // nilai lulus Ujian Naik Kelas
  MISSION_XP: 20,
  MISSION_BONUS_XP: 30,
  BADGE_XP: 20,
  FIX_XP: 2,                       // tiap soal yang berhasil diperbaiki di ronde perbaikan
  MISTAKE_INTERVALS: [1, 3, 7, 14],// hari sampai soal salah muncul lagi
  MAX_MISTAKES: 80,
  SESSION_SIZE_FASE_A: 5,          // Kelas 1–2: sesi lebih pendek
  SESSION_SIZE: 10
};

// ==========================================================================
// UTILITAS
// ==========================================================================
function gRead(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) {
    return fallback;
  }
}

function gWrite(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

function gToday() {
  return getLocalDateString();
}

function gAddDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return getLocalDateString(dt);
}

function gDaysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
}

/** Senin minggu ini (yyyy-mm-dd), dipakai peringkat mingguan. */
function currentWeekKey(d = new Date()) {
  const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (dt.getDay() + 6) % 7; // 0 = Senin
  dt.setDate(dt.getDate() - dow);
  return getLocalDateString(dt);
}

function gSeededRandom(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6D2B79F5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gEscape(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function gIsStudent() {
  return state.currentRole !== 'teacher';
}

function gUserGrade() {
  return (state.user && state.user.kelas) ? state.user.kelas : 1;
}

async function gCopyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) {}
    ta.remove();
    return ok;
  }
}

async function gShareLink(url, title, text) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const ok = await gCopyText(url);
  showToast(ok ? '🔗 Link disalin! Tempel di WhatsApp atau grup kelas.' : url);
}

function appBaseUrl() {
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
}

// ==========================================================================
// 1. BINTANG PER MATERI & SYARAT NAIK KELAS
// ==========================================================================
function starsForScore(score) {
  const [a, b, c] = GAME_RULES.STAR_THRESHOLDS;
  if (score >= c) return 3;
  if (score >= b) return 2;
  if (score >= a) return 1;
  return 0;
}

function starIcons(n, max = 3) {
  let s = '';
  for (let i = 0; i < max; i++) s += i < n ? '★' : '☆';
  return s;
}

function getStars(pkgId) {
  return (state.user && state.user.stars && state.user.stars[pkgId]) || 0;
}

/** Simpan bintang terbaik. Mengembalikan { before, after, gained }. */
function setStars(pkgId, n) {
  if (!state.user) return { before: 0, after: 0, gained: 0 };
  if (!state.user.stars || typeof state.user.stars !== 'object') state.user.stars = {};
  const before = state.user.stars[pkgId] || 0;
  const after = Math.max(before, n);
  state.user.stars[pkgId] = after;
  return { before, after, gained: after - before };
}

function isRealPackage(pkg) {
  return pkg && Array.isArray(pkg.soal) && pkg.soal.length > 0 && !String(pkg.id).startsWith('auto-');
}

function gradePackages(grade) {
  return state.allQuizzes.filter(q => q.kelas === grade && isRealPackage(q));
}

function gradeStarStatus(grade) {
  const pkgs = gradePackages(grade);
  const max = pkgs.length * 3;
  const have = pkgs.reduce((acc, p) => acc + getStars(p.id), 0);
  const need = Math.ceil(max * GAME_RULES.PROMOTION_STAR_RATIO);
  return { have, max, need };
}

function subjectStarStatus(grade, mapelId) {
  const pkgs = gradePackages(grade).filter(p => p.mapelId === mapelId);
  return { have: pkgs.reduce((a, p) => a + getStars(p.id), 0), max: pkgs.length * 3, count: pkgs.length };
}

function promotionStatus() {
  const grade = gUserGrade();
  const st = gradeStarStatus(grade);
  const triedToday = Boolean(state.user && state.user.examLastDate === gToday());
  return {
    grade,
    ...st,
    maxGrade: grade >= 6,
    starsOk: st.max > 0 && st.have >= st.need,
    ready: grade < 6 && st.max > 0 && st.have >= st.need,
    triedToday
  };
}

/** Pemain lama: hitung bintang dari riwayat yang sudah ada (sekali saja). */
function backfillStarsFromHistory() {
  if (!state.user || state.user.starsMigrated) return;
  getUserResultsHistory().forEach(r => {
    if (!r.quizPackageId || (r.jenis && r.jenis !== 'reguler' && r.jenis !== 'tugas' && r.jenis !== 'tantang')) return;
    setStars(r.quizPackageId, starsForScore(r.skor || 0));
  });
  state.user.starsMigrated = true;
}

// ==========================================================================
// 2. STREAK BELAJAR (hanya bertambah saat kuis selesai)
// ==========================================================================
function resultLocalDate(r) {
  const d = new Date(r.tanggal);
  return isNaN(d) ? null : getLocalDateString(d);
}

function recomputeStreakFromHistory() {
  const dates = [...new Set(getUserResultsHistory().map(resultLocalDate).filter(Boolean))].sort().reverse();
  if (dates.length === 0) {
    state.user.streak = 0;
    state.user.lastStudyDate = null;
    return;
  }
  const today = gToday();
  if (gDaysBetween(dates[0], today) > 1) {
    state.user.streak = 0;
    state.user.lastStudyDate = dates[0];
    return;
  }
  let streak = 1;
  for (let i = 1; i < dates.length; i++) {
    if (gDaysBetween(dates[i], dates[i - 1]) === 1) streak++;
    else break;
  }
  state.user.streak = streak;
  state.user.lastStudyDate = dates[0];
}

/** Dipanggil saat aplikasi dibuka: hanya memeriksa apakah streak putus. */
function refreshStreak() {
  if (!state.user) return;
  if (!state.user.streakV2) {
    recomputeStreakFromHistory();
    state.user.streakV2 = true;
  } else if (state.user.lastStudyDate && gDaysBetween(state.user.lastStudyDate, gToday()) > 1) {
    state.user.streak = 0;
  }
}

/** Dipanggil saat kuis selesai. Mengembalikan true bila hari ini baru tercatat. */
function registerStudyDay() {
  if (!state.user) return false;
  const today = gToday();
  const last = state.user.lastStudyDate;
  if (last === today) return false;
  state.user.streak = (last && gDaysBetween(last, today) === 1) ? (state.user.streak || 0) + 1 : 1;
  state.user.lastStudyDate = today;

  if (!state.user.badgesEarned) state.user.badgesEarned = [];
  const milestones = [[3, 'streak_3', '🔥 Lencana Api Belajar: 3 hari berturut-turut!'],
    [7, 'streak_7', '⚡ Lencana Semangat Juara: 7 hari berturut-turut!'],
    [14, 'streak_14', '👑 Lencana Raja Disiplin: 14 hari berturut-turut!']];
  milestones.forEach(([n, id, msg]) => {
    if (state.user.streak >= n && !state.user.badgesEarned.includes(id)) {
      state.user.badgesEarned.push(id);
      setTimeout(() => showToast(msg), 1800);
    }
  });
  return true;
}

function streakLabel() {
  const u = state.user;
  if (!u || !u.streak) return '🔥 Mulai streak hari ini';
  if (u.lastStudyDate === gToday()) return `🔥 ${u.streak} hari beruntun`;
  return `🔥 ${u.streak} hari · main hari ini!`;
}

// ==========================================================================
// 3. MISI HARIAN
// ==========================================================================
function generateDailyMissions() {
  const today = gToday();
  const uid = state.user ? state.user.id : 'tamu';
  const rnd = gSeededRandom(`${today}|${uid}`);
  const grade = gUserGrade();
  const fase = KURIKULUM_STRUCTURE[grade <= 2 ? 'faseA' : (grade <= 4 ? 'faseB' : 'faseC')];
  const benarTarget = grade <= 2 ? 10 : 15;

  const missions = [{ type: 'kuis', icon: '🎮', text: 'Selesaikan 2 kuis', target: 2 }];
  const extras = [];
  if (dueMistakes().length >= 3) extras.push({ type: 'ulang', icon: '🔁', text: 'Selesaikan 1 Latihan Ulang', target: 1 });
  const pool = [
    { type: 'benar', icon: '🧠', text: `Jawab ${benarTarget} soal dengan benar`, target: benarTarget },
    { type: 'bintang3', icon: '⭐', text: 'Raih 3 bintang di satu materi', target: 1 },
    { type: 'baru', icon: '🆕', text: 'Coba materi yang belum pernah dimainkan', target: 1 }
  ];
  const mapel = fase.mapel[Math.floor(rnd() * fase.mapel.length)];
  if (mapel) pool.push({ type: 'mapel', icon: '📘', text: `Main 1 kuis ${mapel.nama}`, target: 1, mapelId: mapel.id });
  while (extras.length < 2 && pool.length) {
    extras.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  }
  missions.push(...extras.slice(0, 2));
  return {
    date: today,
    uid,
    bonusClaimed: false,
    missions: missions.map((m, i) => ({ ...m, id: `m${i}`, progress: 0, done: false }))
  };
}

function getDailyMissions() {
  let d = gRead(GAME_KEYS.DAILY, null);
  const uid = state.user ? state.user.id : 'tamu';
  if (!d || d.date !== gToday() || d.uid !== uid || !Array.isArray(d.missions)) {
    d = generateDailyMissions();
    gWrite(GAME_KEYS.DAILY, d);
  }
  return d;
}

/** Memperbarui misi setelah kuis. Mengembalikan XP hadiah yang didapat. */
function updateMissionsAfterQuiz(ctx) {
  if (!gIsStudent()) return { xp: 0, finished: [] };
  const d = getDailyMissions();
  let xp = 0;
  const finished = [];
  d.missions.forEach(m => {
    if (m.done) return;
    let add = 0;
    if (m.type === 'kuis') add = 1;
    else if (m.type === 'benar') add = ctx.correctCount;
    else if (m.type === 'bintang3' && ctx.stars === 3) add = 1;
    else if (m.type === 'baru' && ctx.isNewPackage) add = 1;
    else if (m.type === 'ulang' && ctx.kind === 'ulang') add = 1;
    else if (m.type === 'mapel' && ctx.mapelId === m.mapelId) add = 1;
    if (!add) return;
    m.progress = Math.min(m.target, m.progress + add);
    if (m.progress >= m.target) {
      m.done = true;
      xp += GAME_RULES.MISSION_XP;
      finished.push(m.text);
    }
  });
  if (!d.bonusClaimed && d.missions.every(m => m.done)) {
    d.bonusClaimed = true;
    xp += GAME_RULES.MISSION_BONUS_XP;
    finished.push('PETI');
  }
  gWrite(GAME_KEYS.DAILY, d);
  return { xp, finished };
}

// ==========================================================================
// 4. LATIHAN ULANG (soal yang pernah salah)
// ==========================================================================
function mistakeStore() {
  const uid = state.user ? state.user.id : 'tamu';
  let s = gRead(GAME_KEYS.MISTAKES, null);
  if (!s || s.uid !== uid || typeof s.items !== 'object') s = { uid, items: {}, mastered: 0 };
  return s;
}

function snapshotQuestion(q) {
  // Simpan versi asli (urutan pilihan dikembalikan dari soal di sesi)
  return {
    id: q.id,
    pertanyaan: q.pertanyaan,
    pilihan: [...q.pilihan],
    jawabanBenar: q.jawabanBenar,
    pembahasan: q.pembahasan || '',
    kesulitan: q.kesulitan || 'sedang'
  };
}

function recordMistake(q, pkg) {
  if (!q || !q.id || !gIsStudent()) return;
  const s = mistakeStore();
  s.items[q.id] = {
    q: snapshotQuestion(q),
    mapelNama: pkg ? pkg.mapelNama : '',
    box: 1,
    due: gAddDays(gToday(), GAME_RULES.MISTAKE_INTERVALS[0]),
    added: gToday()
  };
  const keys = Object.keys(s.items);
  if (keys.length > GAME_RULES.MAX_MISTAKES) {
    keys.sort((a, b) => (s.items[a].added || '').localeCompare(s.items[b].added || ''))
      .slice(0, keys.length - GAME_RULES.MAX_MISTAKES)
      .forEach(k => delete s.items[k]);
  }
  gWrite(GAME_KEYS.MISTAKES, s);
}

function recordCorrectForMistake(qid) {
  const s = mistakeStore();
  const item = s.items[qid];
  if (!item) return;
  item.box += 1;
  if (item.box > GAME_RULES.MISTAKE_INTERVALS.length) {
    delete s.items[qid];
    s.mastered = (s.mastered || 0) + 1;
  } else {
    item.due = gAddDays(gToday(), GAME_RULES.MISTAKE_INTERVALS[item.box - 1]);
  }
  gWrite(GAME_KEYS.MISTAKES, s);
}

function dueMistakes() {
  const s = mistakeStore();
  const today = gToday();
  return Object.values(s.items).filter(it => it.due <= today);
}

function startReviewSession() {
  if (!gIsStudent()) return;
  const due = fisherYatesShuffle(dueMistakes()).slice(0, GAME_RULES.SESSION_SIZE);
  if (due.length === 0) {
    showToast('Belum ada soal yang perlu diulang hari ini. Hebat! 🎉');
    return;
  }
  const pkg = {
    id: 'latihan-ulang',
    kelas: gUserGrade(),
    fase: state.activeFase,
    mapelId: 'latihan_ulang',
    mapelNama: 'Latihan Ulang',
    judulMateri: 'Latihan Ulang Soal yang Pernah Salah',
    deskripsi: 'Soal-soal yang pernah salah, diulang agar makin ingat.',
    soal: due.map(it => ({ ...it.q }))
  };
  startQuizSession(pkg, { kind: 'ulang' });
}

// ==========================================================================
// 5. SESI KUIS: ukuran, jenis soal tambahan, bantuan
// ==========================================================================
function sessionSizeFor(pkg, kind) {
  if (kind === 'ujian') return GAME_RULES.SESSION_SIZE;
  const grade = pkg && pkg.kelas ? pkg.kelas : gUserGrade();
  return grade <= 2 ? GAME_RULES.SESSION_SIZE_FASE_A : GAME_RULES.SESSION_SIZE;
}

/** Field tambahan untuk setiap sesi kuis. */
function initGameSession(sess, kind, extra = {}) {
  const grade = sess.package && sess.package.kelas ? sess.package.kelas : gUserGrade();
  sess.kind = kind;
  sess.mainCount = sess.package.soal.length;
  sess.hintsLeft = (kind === 'ujian' || kind === 'golden') ? 0 : (grade <= 2 ? 2 : 1);
  sess.secondChance = grade <= 2 && kind !== 'ujian' && kind !== 'golden';
  sess.triedOnce = {};
  sess.fixAnswers = [];
  sess.phase = 'main';
  sess.qShownAt = Date.now();
  sess.firstEver = getUserResultsHistory().length === 0;
  Object.assign(sess, extra);
  return sess;
}

function parseNumericAnswer(text) {
  const m = String(text).trim().match(/^(-?\d{1,5})(?:\s+([A-Za-z][A-Za-z ]{0,20}))?$/);
  return m ? { value: m[1], unit: (m[2] || '').trim() } : null;
}

function canBeNumeric(q, pkg) {
  if (!pkg || pkg.mapelId !== 'matematika') return false;
  const parsed = q.pilihan.map(parseNumericAnswer);
  if (parsed.some(p => !p)) return false;
  const unit = parsed[0].unit;
  if (!parsed.every(p => p.unit === unit)) return false;
  return new Set(parsed.map(p => Number(p.value))).size === parsed.length;
}

function canBeTrueFalse(q) {
  if (/\b(kecuali|bukan|tidak|salah|benar)\b/i.test(q.pertanyaan)) return false;
  if (q.pilihan.some(p => String(p).length > 48)) return false;
  return q.pilihan.length >= 2;
}

/** Sebagian soal pilihan ganda diubah menjadi "ketik angka" atau "benar/salah". */
function decorateQuestions(list, pkg, kind) {
  const allow = kind === 'reguler' || kind === 'tugas' || kind === 'tantang';
  let nAngka = 0;
  let nBs = 0;
  return list.map((q, i) => {
    if (!allow || i === 0) return { ...q, tipe: 'pg' };
    if (nAngka < 3 && canBeNumeric(q, pkg) && Math.random() < 0.45) {
      nAngka++;
      const p = parseNumericAnswer(q.pilihan[q.jawabanBenar]);
      return { ...q, tipe: 'angka', angka: p.value, satuan: p.unit };
    }
    if (nBs < 2 && canBeTrueFalse(q) && Math.random() < 0.22) {
      nBs++;
      let kandidat = q.jawabanBenar;
      if (Math.random() < 0.5) {
        const wrongs = q.pilihan.map((_, idx) => idx).filter(idx => idx !== q.jawabanBenar);
        kandidat = wrongs[Math.floor(Math.random() * wrongs.length)];
      }
      return { ...q, tipe: 'bs', kandidat };
    }
    return { ...q, tipe: 'pg' };
  });
}

/** Pilih soal sesuai kemampuan: sudah 2–3 bintang → lebih banyak soal sulit. */
function difficultyWeight(q, starsNow) {
  const lvl = { mudah: 0, sedang: 1, tantangan: 2 }[q.kesulitan] ?? 1;
  if (starsNow >= 2) return [0.6, 1.2, 1.8][lvl];
  if (starsNow === 0) return [1.6, 1.0, 0.6][lvl];
  return 1;
}

function weightedPick(list, count, weightFn) {
  const pool = list.map(q => ({ q, key: Math.pow(Math.random(), 1 / Math.max(0.01, weightFn(q))) }));
  pool.sort((a, b) => b.key - a.key);
  return pool.slice(0, count).map(x => x.q);
}

function speakQuestionWithOptions(q) {
  if (!q) return;
  const letters = ['A', 'B', 'C', 'D'];
  let text = q.pertanyaan;
  if (q.tipe === 'bs') {
    text += `. Jawabannya: ${q.pilihan[q.kandidat]}. Benar atau salah?`;
  } else if (q.tipe === 'angka') {
    text += '. Ketik jawabanmu dengan angka.';
  } else {
    text += '. Pilihannya: ' + q.pilihan.map((p, i) => `${letters[i]}, ${p}`).join('. ');
  }
  speakText(text);
}

function praiseVoice(isCorrect) {
  const sess = state.currentQuizSession;
  const grade = sess && sess.package ? sess.package.kelas : gUserGrade();
  if (!state.settings.tts || grade > 2) return;
  const line = isCorrect ? pickRandom(['Hebat!', 'Pintar!', 'Benar sekali!', 'Keren!']) : 'Belum tepat. Yuk lihat jawabannya.';
  setTimeout(() => speakText(line), 350);
}

/** Tombol bantuan 50:50: sembunyikan 2 jawaban salah. */
function useHint() {
  const sess = state.currentQuizSession;
  if (!sess || sess.answeredCurrent || sess.hintsLeft <= 0) return;
  const q = sess.package.soal[sess.currentIndex];
  if (!q || q.tipe !== 'pg' || q._hinted) return;
  const btns = [...document.querySelectorAll('#quiz-options-grid .option-btn')];
  const wrongIdx = btns.map((b, i) => i).filter(i => i !== q.jawabanBenar && !btns[i].disabled);
  fisherYatesShuffle(wrongIdx).slice(0, Math.max(0, wrongIdx.length - 1)).slice(0, 2).forEach(i => {
    btns[i].classList.add('hint-hidden');
    btns[i].disabled = true;
  });
  q._hinted = true;
  sess.hintsLeft -= 1;
  playTone('star');
  setBuddyMood('happy', 'Dua jawaban sudah kuhilangkan. Kamu pasti bisa! 💡');
  updateHintButton();
}

function updateHintButton() {
  const btn = document.getElementById('btn-quiz-hint');
  const sess = state.currentQuizSession;
  if (!btn || !sess) return;
  const q = sess.package.soal[sess.currentIndex];
  const usable = sess.phase === 'main' && sess.hintsLeft > 0 && q && q.tipe === 'pg' && !q._hinted && !sess.answeredCurrent;
  btn.hidden = sess.hintsLeft <= 0 && !(q && q._hinted);
  btn.disabled = !usable;
  btn.innerHTML = `💡 Bantuan 50:50 <span class="hint-count">${sess.hintsLeft}</span>`;
}

// --- Render jenis soal "ketik angka" ---
function renderNumberInput(q, container) {
  container.classList.remove('compact');
  container.classList.add('typed-mode');
  container.innerHTML = `
    <div class="numpad-card">
      <div class="numpad-display" id="numpad-display" aria-live="polite">
        <span class="numpad-value" id="numpad-value">&nbsp;</span>
        ${q.satuan ? `<span class="numpad-unit">${gEscape(q.satuan)}</span>` : ''}
      </div>
      <div class="numpad-grid">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" class="numpad-key" data-key="${n}">${n}</button>`).join('')}
        <button type="button" class="numpad-key numpad-del" data-key="del" aria-label="Hapus">⌫</button>
        <button type="button" class="numpad-key" data-key="0">0</button>
        <button type="button" class="numpad-key numpad-ok" data-key="ok" disabled>Jawab ✓</button>
      </div>
    </div>`;
  const state0 = { value: '' };
  const valueEl = container.querySelector('#numpad-value');
  const okBtn = container.querySelector('.numpad-ok');
  const update = () => {
    valueEl.textContent = state0.value || '\u00A0';
    okBtn.disabled = state0.value === '' || state0.value === '-';
  };
  const press = key => {
    const sess = state.currentQuizSession;
    if (!sess || sess.answeredCurrent) return;
    if (key === 'del') state0.value = state0.value.slice(0, -1);
    else if (key === 'ok') {
      if (okBtn.disabled) return;
      submitTypedAnswer(state0.value);
      return;
    } else if (state0.value.length < 5) state0.value += key;
    playTone('click');
    update();
  };
  container.querySelectorAll('.numpad-key').forEach(b => b.addEventListener('click', () => press(b.dataset.key)));
  container._numpadPress = press;
}

function submitTypedAnswer(raw) {
  const sess = state.currentQuizSession;
  const q = sess.package.soal[sess.currentIndex];
  const typed = String(raw).replace(/^0+(?=\d)/, '');
  const isCorrect = Number(typed) === Number(q.angka);
  let dipilih = q.jawabanBenar;
  if (!isCorrect) {
    dipilih = q.pilihan.findIndex(p => { const pp = parseNumericAnswer(p); return pp && Number(pp.value) === Number(typed); });
  }
  const display = document.getElementById('numpad-display');
  if (display) display.classList.add(isCorrect ? 'is-correct' : 'is-wrong');
  document.querySelectorAll('.numpad-key').forEach(b => { b.disabled = true; });
  resolveAnswer(isCorrect, {
    dipilih: isCorrect ? q.jawabanBenar : dipilih,
    jawabanTeks: `${typed}${q.satuan ? ' ' + q.satuan : ''}`
  });
}

// --- Render jenis soal "benar / salah" ---
function renderTrueFalse(q, container) {
  container.classList.remove('compact');
  container.classList.add('typed-mode');
  container.innerHTML = `
    <div class="tf-card">
      <div class="tf-statement">Jawabannya: <strong>${gEscape(q.pilihan[q.kandidat])}</strong></div>
      <div class="tf-question">Benar atau salah?</div>
      <div class="tf-buttons">
        <button type="button" class="tf-btn tf-true" data-val="1">✓ Benar</button>
        <button type="button" class="tf-btn tf-false" data-val="0">✗ Salah</button>
      </div>
    </div>`;
  container.querySelectorAll('.tf-btn').forEach(btn => btn.addEventListener('click', () => {
    const sess = state.currentQuizSession;
    if (!sess || sess.answeredCurrent) return;
    const saysTrue = btn.dataset.val === '1';
    const candidateRight = q.kandidat === q.jawabanBenar;
    const isCorrect = saysTrue === candidateRight;
    btn.classList.add(isCorrect ? 'correct' : 'wrong');
    container.querySelectorAll('.tf-btn').forEach(b => { b.disabled = true; });
    resolveAnswer(isCorrect, {
      dipilih: isCorrect ? q.jawabanBenar : (saysTrue ? q.kandidat : -1),
      jawabanTeks: saysTrue ? `Benar (${q.pilihan[q.kandidat]})` : `Salah (${q.pilihan[q.kandidat]})`
    });
  }));
}

// ==========================================================================
// 6. POIN (XP) KUIS
// ==========================================================================
/**
 * XP kuis (inilah yang masuk papan peringkat):
 *  - 10 per jawaban benar; 5 bila memakai bantuan 50:50 atau kesempatan kedua
 *  - 0 untuk jawaban yang terlalu cepat (< 0,9 detik)
 *  - Main ulang tanpa menaikkan nilai terbaik → 30% (poin latihan)
 *  - Golden Challenge nilai ≥ 80 → 2x; Latihan Ulang → 50%
 */
function computeQuizXP(sess, finalScore, prevBest) {
  let base = 0;
  let fast = 0;
  sess.answers.forEach(a => {
    if (a.status !== 'benar') return;
    if (a.cepat) { fast++; return; }
    base += (a.percobaan === 2 || a.bantuan) ? 5 : 10;
  });
  let xp = base;
  let note = 'normal';
  if (sess.kind === 'reguler' || sess.kind === 'tugas' || sess.kind === 'tantang') {
    if (prevBest !== null && finalScore <= prevBest) {
      xp = Math.round(base * GAME_RULES.REPLAY_RATE);
      note = 'replay';
    } else if (prevBest !== null) {
      note = 'improved';
    }
  } else if (sess.kind === 'golden') {
    if (finalScore >= 80) { xp = base * 2; note = 'double'; }
  } else if (sess.kind === 'ulang') {
    xp = Math.round(base * 0.5);
    note = 'ulang';
  }
  return { xp, base, fast, note };
}

/** Tambahan XP untuk setiap lencana baru (tidak masuk papan peringkat). */
function badgeBonusXP(before, after) {
  return Math.max(0, after - before) * GAME_RULES.BADGE_XP;
}

// ==========================================================================
// 7. HADIAH NYATA: bingkai & mahkota avatar
// ==========================================================================
function avatarFrameClass(level) {
  if (level >= 9) return 'frame-galaxy';
  if (level >= 6) return 'frame-gold';
  if (level >= 4) return 'frame-silver';
  if (level >= 2) return 'frame-bronze';
  return '';
}

function applyAvatarDecor(el, level) {
  if (!el) return;
  el.classList.remove('frame-bronze', 'frame-silver', 'frame-gold', 'frame-galaxy', 'has-crown');
  const cls = avatarFrameClass(level || 1);
  if (cls) el.classList.add(cls);
  if ((level || 1) >= 7) el.classList.add('has-crown');
}

function badgeCount() {
  return state.user && Array.isArray(state.user.badgesEarned) ? state.user.badgesEarned.length : 0;
}

// ==========================================================================
// 8. TUGAS DARI GURU & TANTANGAN TEMAN (lewat link)
// ==========================================================================
function getTasks() {
  const list = gRead(GAME_KEYS.TASKS, []);
  return Array.isArray(list) ? list : [];
}

function saveTasks(list) {
  gWrite(GAME_KEYS.TASKS, list.slice(-30));
}

function addTaskFromLink(pkgId, batas, judul) {
  const list = getTasks();
  const id = `${pkgId}|${batas || ''}`;
  if (!list.some(t => t.id === id)) {
    list.push({ id, pkgId, batas: batas || '', judul: judul || '', dibuat: gToday(), done: false, skor: null });
    saveTasks(list);
  }
  return id;
}

function completeTask(taskId, skor) {
  const list = getTasks();
  const t = list.find(x => x.id === taskId);
  if (!t) return;
  t.done = true;
  t.skor = Math.max(t.skor || 0, skor);
  t.selesai = gToday();
  saveTasks(list);
}

function startTask(taskId) {
  const t = getTasks().find(x => x.id === taskId);
  if (!t) return;
  const pkg = state.allQuizzes.find(q => q.id === t.pkgId);
  if (!pkg) {
    showToast('Materi tugas ini belum ada di HP ini. Nyalakan internet lalu buka lagi link dari guru.');
    return;
  }
  startQuizSession(pkg.id, { kind: 'tugas', taskId: t.id });
}

function deadlineLabel(batas) {
  if (!batas) return 'Tanpa batas waktu';
  const diff = gDaysBetween(gToday(), batas);
  if (diff < 0) return `Lewat ${-diff} hari`;
  if (diff === 0) return 'Batas: hari ini';
  if (diff === 1) return 'Batas: besok';
  const [y, m, d] = batas.split('-').map(Number);
  return 'Batas: ' + new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function buildTaskLink(pkgId, batas) {
  const p = new URLSearchParams({ tugas: pkgId });
  if (batas) p.set('batas', batas);
  return `${appBaseUrl()}?${p.toString()}`;
}

function buildChallengeLink(pkgId, skor) {
  const nama = state.user && state.user.nama && state.user.nama !== 'Teman Belajar'
    ? state.user.nama.split(/\s+/)[0] : 'Temanmu';
  const p = new URLSearchParams({ tantang: pkgId, skor: String(skor), dari: nama.slice(0, 20) });
  return `${appBaseUrl()}?${p.toString()}`;
}

/** Membaca ?tugas=… atau ?tantang=… saat aplikasi dibuka. */
function handleIncomingLinks() {
  let params;
  try { params = new URLSearchParams(location.search); } catch (e) { return; }
  const tugas = params.get('tugas');
  const tantang = params.get('tantang');
  if (!tugas && !tantang) return;

  if (tugas) {
    const batas = /^\d{4}-\d{2}-\d{2}$/.test(params.get('batas') || '') ? params.get('batas') : '';
    addTaskFromLink(tugas.slice(0, 80), batas, '');
    setTimeout(() => showToast('📌 Tugas dari guru tersimpan di Beranda!'), 800);
  }
  if (tantang) {
    state.pendingChallenge = {
      pkgId: tantang.slice(0, 80),
      skor: Math.max(0, Math.min(100, parseInt(params.get('skor'), 10) || 0)),
      dari: String(params.get('dari') || 'Temanmu').replace(/[<>"'`&]/g, '').slice(0, 20)
    };
  }
  try { history.replaceState(null, '', location.pathname); } catch (e) {}
}

function acceptChallenge() {
  const ch = state.pendingChallenge;
  if (!ch) return;
  const pkg = state.allQuizzes.find(q => q.id === ch.pkgId);
  if (!pkg) {
    showToast('Materi tantangan belum ada di HP ini. Coba buka lagi link-nya saat online.');
    return;
  }
  state.pendingChallenge = null;
  startQuizSession(pkg.id, { kind: 'tantang', challenge: ch });
}

function dismissChallenge() {
  state.pendingChallenge = null;
  renderGameCards();
}

function shareChallenge() {
  const res = state.currentReviewResult;
  if (!res || !res.quizPackageId) return;
  const url = buildChallengeLink(res.quizPackageId, res.skor);
  gShareLink(url, 'Tantangan KuisPintar SD', `Aku dapat nilai ${res.skor} di "${res.materiJudul}". Bisa kalahkan?`);
}

// ==========================================================================
// 9. KARTU BERANDA: tugas, tantangan, misi harian, latihan ulang
// ==========================================================================
function renderGameCards() {
  const wrap = document.getElementById('game-cards');
  if (!wrap) return;
  if (!gIsStudent() || !state.user) {
    wrap.innerHTML = '';
    return;
  }
  let html = '';

  // Tantangan dari teman
  const ch = state.pendingChallenge;
  if (ch) {
    const pkg = state.allQuizzes.find(q => q.id === ch.pkgId);
    html += `
      <div class="game-card challenge-card">
        <div class="game-card-icon" aria-hidden="true">⚔️</div>
        <div class="game-card-body">
          <strong>${gEscape(ch.dari)} menantangmu!</strong>
          <span>${pkg ? `${gEscape(pkg.mapelNama)} · ${gEscape(pkg.judulMateri)}` : 'Materi tantangan'} — nilai ${gEscape(ch.dari)}: <b>${ch.skor}</b>. Bisa kalahkan?</span>
        </div>
        <div class="game-card-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="acceptChallenge()">Terima ⚔️</button>
          <button type="button" class="link-btn" onclick="dismissChallenge()">Nanti</button>
        </div>
      </div>`;
  }

  // Tugas dari guru
  const tasks = getTasks();
  const open = tasks.filter(t => !t.done);
  const recentDone = tasks.filter(t => t.done && t.selesai && gDaysBetween(t.selesai, gToday()) <= 2);
  if (open.length || recentDone.length) {
    const rows = [...open, ...recentDone].slice(0, 4).map(t => {
      const pkg = state.allQuizzes.find(q => q.id === t.pkgId);
      const title = pkg ? `${pkg.mapelNama} · ${pkg.judulMateri}` : 'Materi dari guru';
      const late = t.batas && gDaysBetween(gToday(), t.batas) < 0;
      return `
        <div class="task-row${t.done ? ' is-done' : ''}">
          <div class="task-info">
            <strong>${gEscape(title)}</strong>
            <span class="${late && !t.done ? 'task-late' : ''}">${t.done ? `✓ Selesai · nilai ${t.skor}` : deadlineLabel(t.batas)}</span>
          </div>
          ${t.done ? '' : `<button type="button" class="btn btn-primary btn-sm" onclick="startTask('${gEscape(t.id)}')">Kerjakan</button>`}
        </div>`;
    }).join('');
    html += `
      <div class="game-card task-card">
        <div class="game-card-head"><span>📌 Tugas dari Guru</span><span class="game-card-count">${open.length} belum</span></div>
        ${rows}
      </div>`;
  }

  // Misi harian (di HP dilipat agar pelajaran tetap dekat dengan atas layar)
  const d = getDailyMissions();
  const doneCount = d.missions.filter(m => m.done).length;
  const openByDefault = sessionStorage.getItem('kp_missions_open') === '1';
  const pct = Math.round((doneCount / d.missions.length) * 100);
  html += `
    <details class="game-card mission-card" ${openByDefault ? 'open' : ''} ontoggle="sessionStorage.setItem('kp_missions_open', this.open ? '1' : '0')">
      <summary class="game-card-head">
        <span>🎯 Misi Hari Ini</span>
        <span class="mission-summary-bar" aria-hidden="true"><span style="width:${pct}%"></span></span>
        <span class="game-card-count">${doneCount}/${d.missions.length}${d.bonusClaimed ? ' · 🎁 terbuka' : ' · 🎁'}</span>
      </summary>
      ${d.missions.map(m => `
        <div class="mission-row${m.done ? ' is-done' : ''}">
          <span class="mission-icon" aria-hidden="true">${m.done ? '✅' : m.icon}</span>
          <div class="mission-body">
            <span class="mission-text">${gEscape(m.text)}</span>
            <div class="mission-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${m.target}" aria-valuenow="${m.progress}">
              <div class="mission-fill" style="width:${Math.round((m.progress / m.target) * 100)}%"></div>
            </div>
          </div>
          <span class="mission-reward">${m.done ? '✓' : `+${GAME_RULES.MISSION_XP}`}</span>
        </div>`).join('')}
      <div class="mission-foot">Selesaikan semua untuk membuka 🎁 peti (+${GAME_RULES.MISSION_BONUS_XP} poin)</div>
    </details>`;

  // Latihan Ulang
  const due = dueMistakes().length;
  if (due > 0) {
    html += `
      <div class="game-card review-card">
        <div class="game-card-icon" aria-hidden="true">🔁</div>
        <div class="game-card-body">
          <strong>Latihan Ulang: ${due} soal menunggu</strong>
          <span>Soal yang dulu salah. Jawab benar beberapa kali sampai benar-benar ingat!</span>
        </div>
        <div class="game-card-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="startReviewSession()">Mulai</button>
        </div>
      </div>`;
  }

  wrap.innerHTML = html;
}

/** Baris bintang kelas di hero. */
function renderHeroStars() {
  const el = document.getElementById('hero-stars-line');
  if (!el) return;
  if (!gIsStudent() || !state.user) {
    el.hidden = true;
    return;
  }
  const p = promotionStatus();
  el.hidden = false;
  if (p.maxGrade) {
    el.innerHTML = `⭐ <b>${p.have}/${p.max}</b> bintang Kelas 6 · kelas tertinggi!`;
  } else if (p.ready) {
    el.innerHTML = `⭐ <b>${p.have}/${p.max}</b> bintang · <b>Ujian Naik Kelas sudah terbuka!</b>`;
  } else {
    el.innerHTML = `⭐ <b>${p.have}/${p.max}</b> bintang Kelas ${p.grade} · ${p.need - p.have} lagi untuk Ujian Naik Kelas`;
  }
}

// ==========================================================================
// 10. MODE LAYAR KELAS (untuk guru, di proyektor / TV)
// ==========================================================================
const ClassScreen = {
  pkg: null,
  soal: [],
  idx: 0,
  revealed: false,
  timer: null,
  remaining: 20,
  duration: 20,
  paused: false,
  teams: [],

  open(pkgId) {
    const pkg = state.allQuizzes.find(q => q.id === pkgId) || state.previewQuizPackage;
    if (!pkg || !Array.isArray(pkg.soal) || pkg.soal.length === 0) {
      showToast('Paket soal ini kosong.');
      return;
    }
    this.pkg = pkg;
    this.soal = fisherYatesShuffle(pkg.soal).slice(0, 10).map(q => shuffleQuestionOptions(q));
    this.idx = 0;
    this.teams = [
      { name: 'Tim Merah', score: 0, color: '#EF4444' },
      { name: 'Tim Biru', score: 0, color: '#3B82F6' },
      { name: 'Tim Hijau', score: 0, color: '#10B981' },
      { name: 'Tim Kuning', score: 0, color: '#F59E0B' }
    ];
    this.teamCount = 2;
    let el = document.getElementById('class-screen');
    if (!el) {
      el = document.createElement('div');
      el.id = 'class-screen';
      el.className = 'class-screen';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'Mode Layar Kelas');
      document.body.appendChild(el);
    }
    el.hidden = false;
    document.body.classList.add('class-screen-open');
    const preview = document.getElementById('modal-teacher-preview');
    if (preview) preview.classList.remove('show');
    try { if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); } catch (e) {}
    this._onKey = this._onKey || (e => this.onKey(e));
    document.addEventListener('keydown', this._onKey);
    this.render();
    this.startTimer();
  },

  close() {
    clearInterval(this.timer);
    const el = document.getElementById('class-screen');
    if (el) el.hidden = true;
    document.body.classList.remove('class-screen-open');
    document.removeEventListener('keydown', this._onKey);
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
  },

  onKey(e) {
    if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
    if (e.isContentEditable || (e.target && e.target.isContentEditable)) return;
    if (e.key === ' ') { e.preventDefault(); this.reveal(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); this.next(); }
    else if (e.key === 'Escape') { this.close(); }
  },

  startTimer() {
    clearInterval(this.timer);
    this.revealed = false;
    this.paused = false;
    this.remaining = this.duration;
    if (!this.duration) { this.updateTimer(); return; }
    this.timer = setInterval(() => {
      if (this.paused) return;
      this.remaining -= 1;
      this.updateTimer();
      if (this.remaining <= 0) {
        clearInterval(this.timer);
        playTone('wrong');
        this.reveal();
      }
    }, 1000);
    this.updateTimer();
  },

  updateTimer() {
    const t = document.getElementById('cs-timer');
    if (!t) return;
    t.textContent = this.duration ? String(Math.max(0, this.remaining)) : '∞';
    t.classList.toggle('is-low', this.duration && this.remaining <= 5);
  },

  togglePause() {
    this.paused = !this.paused;
    const b = document.getElementById('cs-pause');
    if (b) b.textContent = this.paused ? '▶ Lanjut' : '⏸ Jeda';
  },

  setDuration(v) {
    this.duration = parseInt(v, 10) || 0;
    this.startTimer();
  },

  reveal() {
    if (this.revealed || this.idx >= this.soal.length) return;
    this.revealed = true;
    clearInterval(this.timer);
    playTone('correct');
    const q = this.soal[this.idx];
    document.querySelectorAll('.cs-option').forEach((o, i) => {
      o.classList.add(i === q.jawabanBenar ? 'is-correct' : 'is-dim');
    });
    const ex = document.getElementById('cs-expl');
    if (ex) ex.hidden = false;
  },

  next() {
    if (this.idx < this.soal.length) this.idx += 1;
    playTone('click');
    this.render();
    if (this.idx < this.soal.length) this.startTimer();
    else { clearInterval(this.timer); playTone('fanfare'); launchConfetti(); }
  },

  addScore(i, delta) {
    this.teams[i].score = Math.max(0, this.teams[i].score + delta);
    playTone(delta > 0 ? 'star' : 'click');
    this.renderTeams();
  },

  setTeamCount(n) {
    this.teamCount = parseInt(n, 10) || 2;
    this.renderTeams();
  },

  renameTeam(i, el) {
    const v = el.textContent.trim().slice(0, 20);
    this.teams[i].name = v || this.teams[i].name;
  },

  renderTeams() {
    const box = document.getElementById('cs-teams');
    if (!box) return;
    box.innerHTML = this.teams.slice(0, this.teamCount).map((t, i) => `
      <div class="cs-team" style="--team:${t.color}">
        <div class="cs-team-name" contenteditable="true" spellcheck="false" onblur="ClassScreen.renameTeam(${i}, this)">${gEscape(t.name)}</div>
        <div class="cs-team-score">${t.score}</div>
        <div class="cs-team-btns">
          <button type="button" onclick="ClassScreen.addScore(${i}, -1)" aria-label="Kurangi poin ${gEscape(t.name)}">−</button>
          <button type="button" onclick="ClassScreen.addScore(${i}, 1)" aria-label="Tambah poin ${gEscape(t.name)}">+1</button>
        </div>
      </div>`).join('');
  },

  render() {
    const el = document.getElementById('class-screen');
    if (!el) return;
    const total = this.soal.length;
    const finished = this.idx >= total;
    const letters = ['A', 'B', 'C', 'D'];
    let main;
    if (finished) {
      const ranked = this.teams.slice(0, this.teamCount).map((t, i) => ({ ...t, i })).sort((a, b) => b.score - a.score);
      const top = ranked[0];
      const tie = ranked.length > 1 && ranked[1].score === top.score;
      main = `
        <div class="cs-finish">
          <div class="cs-finish-emoji">🏆</div>
          <h2>${tie ? 'Hasilnya seri! Semua hebat!' : `${gEscape(top.name)} menang!`}</h2>
          <ol class="cs-rank">${ranked.map(t => `<li style="--team:${t.color}"><span>${gEscape(t.name)}</span><b>${t.score}</b></li>`).join('')}</ol>
          <button type="button" class="btn btn-primary btn-lg" onclick="ClassScreen.open('${gEscape(this.pkg.id)}')">🔄 Main Lagi</button>
        </div>`;
    } else {
      const q = this.soal[this.idx];
      main = `
        <div class="cs-timer" id="cs-timer" aria-live="off">${this.duration || '∞'}</div>
        <div class="cs-question">${gEscape(q.pertanyaan)}</div>
        <div class="cs-options">
          ${q.pilihan.map((p, i) => `<div class="cs-option opt-${i}"><span class="cs-letter">${letters[i]}</span><span>${gEscape(p)}</span></div>`).join('')}
        </div>
        <div class="cs-expl" id="cs-expl" hidden>💡 ${gEscape(q.pembahasan || '')}</div>`;
    }
    el.innerHTML = `
      <div class="cs-top">
        <span class="cs-title">📺 ${gEscape(this.pkg.mapelNama)} — ${gEscape(this.pkg.judulMateri)}</span>
        <span class="cs-progress">${finished ? 'Selesai' : `Soal ${this.idx + 1}/${total}`}</span>
        <button type="button" class="cs-close" onclick="ClassScreen.close()" aria-label="Tutup layar kelas">✕</button>
      </div>
      <div class="cs-main">${main}</div>
      ${finished ? '' : `
      <div class="cs-controls">
        <button type="button" id="cs-pause" onclick="ClassScreen.togglePause()">⏸ Jeda</button>
        <button type="button" class="cs-primary" onclick="ClassScreen.reveal()">👁 Tampilkan Jawaban <kbd>Spasi</kbd></button>
        <button type="button" onclick="ClassScreen.next()">Soal Berikutnya ➡ <kbd>→</kbd></button>
        <label>Waktu
          <select onchange="ClassScreen.setDuration(this.value)" aria-label="Waktu per soal">
            ${[10, 20, 30, 0].map(v => `<option value="${v}" ${v === this.duration ? 'selected' : ''}>${v ? v + ' detik' : 'Tanpa batas'}</option>`).join('')}
          </select>
        </label>
        <label>Tim
          <select onchange="ClassScreen.setTeamCount(this.value)" aria-label="Jumlah tim">
            ${[2, 3, 4].map(v => `<option value="${v}" ${v === this.teamCount ? 'selected' : ''}>${v} tim</option>`).join('')}
          </select>
        </label>
      </div>`}
      <div class="cs-teams" id="cs-teams"></div>`;
    this.renderTeams();
    this.updateTimer();
  }
};

// ==========================================================================
// 11. FITUR GURU DI PRATINJAU SOAL: link tugas & layar kelas
// ==========================================================================
function renderTeacherShareTools() {
  const box = document.getElementById('teacher-share-tools');
  const pkg = state.previewQuizPackage;
  if (!box || !pkg) return;
  const real = isRealPackage(pkg) && !String(pkg.id).startsWith('auto-');
  box.innerHTML = `
    <div class="share-tools-row">
      <label class="share-tools-label" for="task-deadline">📌 Jadikan tugas, batas:</label>
      <input type="date" id="task-deadline" class="form-input share-date" min="${gToday()}" value="${gAddDays(gToday(), 7)}">
      <button type="button" class="btn btn-secondary btn-sm" onclick="copyTaskLink()" ${real ? '' : 'disabled'}>🔗 Salin Link Tugas</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="shareTaskLink()" ${real ? '' : 'disabled'}>📤 Bagikan</button>
      <button type="button" class="btn btn-primary btn-sm" onclick="ClassScreen.open('${gEscape(pkg.id)}')">📺 Main di Layar Kelas</button>
    </div>
    <p class="share-tools-hint">Siswa yang membuka link akan melihat tugas ini di Beranda. Nilainya masuk ke sheet <b>Nilai</b> (kolom ID Paket: <code>${gEscape(pkg.id)}</code>).</p>`;
}

function currentTaskLink() {
  const pkg = state.previewQuizPackage;
  const d = document.getElementById('task-deadline');
  return pkg ? buildTaskLink(pkg.id, d && d.value ? d.value : '') : '';
}

async function copyTaskLink() {
  const url = currentTaskLink();
  if (!url) return;
  const ok = await gCopyText(url);
  showToast(ok ? '🔗 Link tugas disalin. Tempel di grup WhatsApp kelas!' : url);
}

function shareTaskLink() {
  const pkg = state.previewQuizPackage;
  const url = currentTaskLink();
  if (!url || !pkg) return;
  gShareLink(url, 'Tugas KuisPintar SD', `Tugas: ${pkg.mapelNama} — ${pkg.judulMateri}. Kerjakan di KuisPintar SD:`);
}

// ==========================================================================
// 12. REKAP SISWA DI STUDIO GURU (butuh Code.gs v3.4.0)
// ==========================================================================
async function loadTeacherRekap() {
  const box = document.getElementById('teacher-rekap-result');
  const kelasEl = document.getElementById('rekap-filter-kelas');
  const periodEl = document.getElementById('rekap-filter-period');
  if (!box) return;
  if (typeof Cloud === 'undefined' || !Cloud.enabled()) {
    box.innerHTML = '<p class="rekap-msg">Database belum terhubung. Isi URL server di tab 🌐 Database Cloud.</p>';
    return;
  }
  const key = getTeacherCloudKey();
  if (!key) {
    box.innerHTML = '<p class="rekap-msg">Isi <b>Kunci Guru</b> di tab 🌐 Database Cloud terlebih dahulu.</p>';
    return;
  }
  box.innerHTML = '<p class="rekap-msg">Memuat rekap dari server…</p>';
  try {
    const res = await Cloud.post({ action: 'getRekap', teacherKey: key, kelas: kelasEl ? parseInt(kelasEl.value, 10) || 0 : 0 });
    if (!res.success) {
      box.innerHTML = `<p class="rekap-msg">${gEscape(/tidak dikenali/i.test(res.message || '') ? 'Server masih versi lama. Perbarui Code.gs ke v3.4.0 lalu buat Versi baru di Kelola deployment.' : res.message)}</p>`;
      return;
    }
    const weekly = periodEl && periodEl.value === 'week';
    const byStudent = {};
    (res.rows || []).forEach(r => {
      const k = r.kode || `${r.nama}|${r.sekolah}`;
      const s = byStudent[k] = byStudent[k] || { nama: r.nama, kelas: r.kelas, sekolah: r.sekolah, kuis: 0, totalSkor: 0, poin: 0, minggu: 0, mapel: [] };
      s.kuis += r.jumlah;
      s.totalSkor += r.rata * r.jumlah;
      s.poin += r.poin;
      s.minggu += r.poinMinggu;
      s.mapel.push(r);
    });
    const list = Object.values(byStudent).sort((a, b) => (weekly ? b.minggu - a.minggu : b.poin - a.poin));
    if (list.length === 0) {
      box.innerHTML = '<p class="rekap-msg">Belum ada nilai siswa untuk filter ini.</p>';
      return;
    }
    box.innerHTML = `
      <div class="rekap-table-wrap">
        <table class="rekap-table">
          <thead><tr><th>Nama</th><th>Kelas</th><th>Kuis</th><th>Rata-rata</th><th>${weekly ? 'Poin minggu ini' : 'Total poin'}</th><th>Perlu latihan</th></tr></thead>
          <tbody>
            ${list.map(s => {
              const weakest = s.mapel.filter(m => m.jumlah > 0).sort((a, b) => a.rata - b.rata)[0];
              const avg = s.kuis ? Math.round(s.totalSkor / s.kuis) : 0;
              return `<tr>
                <td><strong>${gEscape(s.nama)}</strong><small>${gEscape(s.sekolah)}</small></td>
                <td>${s.kelas}</td>
                <td>${s.kuis}</td>
                <td><span class="rekap-score ${avg >= 70 ? 'ok' : 'low'}">${avg}</span></td>
                <td>${weekly ? s.minggu : s.poin}</td>
                <td>${weakest && weakest.rata < 70 ? `${gEscape(weakest.mapel)} (${Math.round(weakest.rata)})` : '—'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      <p class="rekap-msg">${list.length} siswa · data dari sheet Rekap Mapel.</p>`;
  } catch (err) {
    box.innerHTML = `<p class="rekap-msg">Gagal memuat: ${gEscape(err.message || err)}</p>`;
  }
}

// ==========================================================================
// 13. MUSIK LATAR (lembut, pilihan di Pengaturan, bawaan: mati)
// ==========================================================================
const Music = {
  timer: null,
  step: 0,
  // Melodi kotak musik sederhana (pentatonik C)
  notes: [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33],
  start() {
    if (this.timer || !state.settings.music) return;
    this.timer = setInterval(() => this.tick(), 520);
  },
  stop() {
    clearInterval(this.timer);
    this.timer = null;
  },
  tick() {
    if (document.hidden || !state.settings.music) return;
    const ctx = getAudioContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const freq = this.notes[this.step % this.notes.length] / (this.step % 16 < 8 ? 1 : 1.5);
    this.step++;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.025, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.5);
  }
};

// ==========================================================================
// 14. PEMUAT LIBRARY SESUAI KEBUTUHAN (±2 MB tidak lagi diunduh semua siswa)
// ==========================================================================
const LIB_SOURCES = {
  jspdf: { url: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', ready: () => window.jspdf && window.jspdf.jsPDF },
  mammoth: { url: 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js', ready: () => typeof window.mammoth !== 'undefined' },
  pdfjs: {
    url: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    ready: () => typeof window.pdfjsLib !== 'undefined',
    after: () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; }
  },
  xlsx: { url: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', ready: () => typeof window.XLSX !== 'undefined' }
};
const libPromises = {};

function ensureLib(name) {
  const lib = LIB_SOURCES[name];
  if (!lib) return Promise.resolve(false);
  if (lib.ready()) return Promise.resolve(true);
  if (!libPromises[name]) {
    showToast('Menyiapkan fitur… (butuh internet sebentar)');
    libPromises[name] = new Promise(resolve => {
      const s = document.createElement('script');
      s.src = lib.url;
      s.async = true;
      s.onload = () => {
        try { if (lib.after) lib.after(); } catch (e) {}
        resolve(Boolean(lib.ready()));
      };
      s.onerror = () => {
        delete libPromises[name];
        showToast('Fitur ini butuh internet. Coba lagi saat online.');
        resolve(false);
      };
      document.head.appendChild(s);
    });
  }
  return libPromises[name];
}

function wrapWithLibs(fnName, libsFor) {
  const orig = window[fnName];
  if (typeof orig !== 'function' || orig._wrapped) return;
  const wrapped = async function (...args) {
    const libs = typeof libsFor === 'function' ? libsFor(...args) : libsFor;
    for (const name of libs) {
      if (!(await ensureLib(name))) return undefined;
    }
    return orig.apply(this, args);
  };
  wrapped._wrapped = true;
  window[fnName] = wrapped;
}

function installLazyLibs() {
  wrapWithLibs('downloadResultPDF', ['jspdf']);
  wrapWithLibs('downloadLevelCertificatePDF', ['jspdf']);
  wrapWithLibs('handleExcelMultiSheetUpload', ['xlsx']);
  wrapWithLibs('generateAndDownloadExcelTemplate', ['xlsx']);
  wrapWithLibs('handleDocumentFileUpload', (file) => {
    const ext = file && file.name ? file.name.split('.').pop().toLowerCase() : '';
    if (ext === 'docx') return ['mammoth'];
    if (ext === 'pdf') return ['pdfjs'];
    if (ext === 'xlsx' || ext === 'xls') return ['xlsx'];
    return [];
  });
}

// ==========================================================================
// 15. PERKENALAN PERTAMA (onboarding)
// ==========================================================================
function maybeStartOnboarding() {
  if (!state.user || !gIsStudent() || state.user.onboarded) return;
  if (getUserResultsHistory().length > 0 || (state.user.nama && state.user.nama !== 'Teman Belajar')) {
    state.user.onboarded = true;
    return;
  }
  setTimeout(() => {
    openProfileModal(false);
    const title = document.querySelector('#modal-profile .modal-title');
    if (title) title.textContent = '👋 Kenalan dulu, yuk!';
    const intro = document.getElementById('profile-onboarding-intro');
    if (intro) intro.hidden = false;
  }, 350);
}

function finishOnboarding() {
  if (!state.user) return;
  state.user.onboarded = true;
  const title = document.querySelector('#modal-profile .modal-title');
  if (title) title.textContent = '🐾 Profil Teman Belajar';
  const intro = document.getElementById('profile-onboarding-intro');
  if (intro) intro.hidden = true;
}

// ==========================================================================
// 16. PERSIAPAN SAAT APLIKASI DIBUKA
// ==========================================================================
function gameBoot() {
  if (state.user) {
    if (!state.user.stars) state.user.stars = {};
    backfillStarsFromHistory();
    refreshStreak();
    if (getUserResultsHistory().length > 0) state.user.onboarded = true;
    try { localStorage.setItem(APP_STORAGE_KEYS.PROFILE, JSON.stringify(state.user)); } catch (e) {}
  }
  installLazyLibs();
  handleIncomingLinks();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) Music.stop(); else if (state.settings.music) Music.start();
  });
  // Musik baru boleh berbunyi setelah sentuhan pertama (aturan browser)
  document.addEventListener('pointerdown', () => { if (state.settings.music) Music.start(); }, { once: true });
  // Keyboard fisik untuk soal ketik angka
  document.addEventListener('keydown', (e) => {
    const grid = document.getElementById('quiz-options-grid');
    if (!grid || !grid._numpadPress || !document.body.classList.contains('in-quiz')) return;
    if (/^[0-9]$/.test(e.key)) grid._numpadPress(e.key);
    else if (e.key === 'Backspace') grid._numpadPress('del');
    else if (e.key === 'Enter') grid._numpadPress('ok');
  });
}
