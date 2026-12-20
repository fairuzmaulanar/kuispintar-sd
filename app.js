/**
 * KuisPintar SD — Core Application Engine
 * Web Audio API, Web Speech API (TTS), jsPDF Integration,
 * Gamification, Leaderboard, History & Teacher Admin Mode.
 */

// ==========================================================================
// 1. STATE & STORAGE MANAGEMENT
// ==========================================================================
const APP_STORAGE_KEYS = {
  PROFILE: 'kuispintar_profile',
  RESULTS: 'kuispintar_results',
  SETTINGS: 'kuispintar_settings',
  CUSTOM_QUIZ: 'kuispintar_custom_quiz',
  LEADERBOARD: 'kuispintar_leaderboard',
  SEEN_QUESTIONS: 'kuispintar_seen_questions',
  THEME: 'kuispintar_theme',
  ROLE: 'kuispintar_active_role',
  APPS_SCRIPT_URL: 'kuispintar_apps_script_url'
};

const state = {
  user: null,
  currentRole: 'student', // 'student' | 'teacher'
  previewQuizPackage: null,
  settings: {
    sound: true,
    tts: true,
    timerMode: 'santai', // 'santai', 'tantangan' (45s), 'cepat' (20s)
    theme: 'light',
    music: false
  },
  activeFase: 'faseA',
  selectedKelas: 1,
  selectedMapelId: 'matematika',
  allQuizzes: [],
  currentQuizSession: null,
  resultsHistory: [],
  leaderboardData: [],
  currentReviewResult: null,
  extractedQuestions: [],
  excelExtractedSheets: [],
  activeExcelSheetIndex: 0
};

// Configure PDF.js Worker if available
if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

// ==========================================================================
// 2. AUDIO SYNTHESIZER (WEB AUDIO API)
// ==========================================================================
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      audioCtx = new AudioContext();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function playTone(type) {
  if (!state.settings.sound) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'click') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(800, now + 0.05);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === 'correct') {
      // Cheerful major chord arpeggio: C5 -> E5 -> G5
      const notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach((freq, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq, now + idx * 0.08);
        g.gain.setValueAtTime(0.2, now + idx * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + idx * 0.08);
        o.stop(now + idx * 0.08 + 0.25);
      });
    } else if (type === 'wrong') {
      // Gentle, friendly low chord (non-punishing)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.18);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (type === 'combo') {
      // Sparkly rising glissando for answer streaks
      [783.99, 987.77, 1174.66, 1567.98].forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(freq, now + 0.3 + i * 0.06);
        g.gain.setValueAtTime(0.06, now + 0.3 + i * 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.3 + i * 0.06 + 0.15);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + 0.3 + i * 0.06);
        o.stop(now + 0.3 + i * 0.06 + 0.15);
      });
    } else if (type === 'star') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1760, now + 0.12);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (type === 'fanfare') {
      // Celebratory melody
      const victoryNotes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
      victoryNotes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq, now + i * 0.1);
        g.gain.setValueAtTime(0.25, now + i * 0.1);
        g.gain.exponentialRampToValueAtTime(0.01, now + i * 0.1 + 0.35);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + i * 0.1);
        o.stop(now + i * 0.1 + 0.35);
      });
    }
  } catch (e) {
    console.warn('Audio synthesis note:', e);
  }
}

// ==========================================================================
// 3. TEXT-TO-SPEECH (WEB SPEECH API)
// ==========================================================================
function speakText(text) {
  if (!('speechSynthesis' in window)) {
    showToast('Browser Anda belum mendukung narasi suara.');
    return;
  }
  window.speechSynthesis.cancel(); // Stop prior narration

  const cleanText = text.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}]/gu, '');
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = 'id-ID';
  utterance.rate = 0.95; // Friendly cadence for children
  utterance.pitch = 1.05;

  const btnSpeaker = document.getElementById('btn-tts');
  if (btnSpeaker) btnSpeaker.classList.add('speaking');

  utterance.onend = () => {
    if (btnSpeaker) btnSpeaker.classList.remove('speaking');
  };
  utterance.onerror = () => {
    if (btnSpeaker) btnSpeaker.classList.remove('speaking');
  };

  window.speechSynthesis.speak(utterance);
}

function stopSpeech() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  const btnSpeaker = document.getElementById('btn-tts');
  if (btnSpeaker) btnSpeaker.classList.remove('speaking');
}

// ==========================================================================
// 4. DATA PERSISTENCE & INITIALIZATION
// ==========================================================================
function initApp() {
  loadUserSettings();
  applyTheme(state.settings.theme || 'light', false);
  loadCustomQuizzes();
  if (typeof Cloud !== 'undefined') Cloud.applyCachedQuestions();
  loadUserData();
  loadResultsHistory();
  repairBadgeState();
  if (typeof gameBoot === 'function') gameBoot(); // bintang, streak, link tugas/tantangan, library
  loadLeaderboard();

  // Setup DOM listeners
  setupNavigation();
  setupClassSelection();
  setupModals();
  setupSettingsToggles();
  setupTeacherMode();

  // Initial UI Render
  renderProfileHeader();
  renderFaseAndGradeCards();
  renderSubjectsGrid();
  renderBadgesShowcase();

  // Role Gating & Startup Check (Mode Siswa vs Mode Guru)
  loadUserRole();
  if (!state.currentRole) {
    openRoleSelectorModal(false);
  } else {
    finalizeRoleSwitch(state.currentRole, false);
  }

  // Dashboard is immediately accessible and interactive from first load
  updateDashboardStats();
  renderGameCards();
  if (state.currentRole === 'student') maybeStartOnboarding();

  // Sinkronisasi database Google Sheets (antrean, soal guru, peringkat)
  if (typeof Cloud !== 'undefined') Cloud.init();
}

function loadUserSettings() {
  try {
    const saved = localStorage.getItem(APP_STORAGE_KEYS.SETTINGS);
    if (saved) {
      state.settings = { ...state.settings, ...JSON.parse(saved) };
    }
    const savedTheme = localStorage.getItem(APP_STORAGE_KEYS.THEME);
    if (savedTheme) {
      state.settings.theme = savedTheme;
    }
  } catch (e) {
    console.error(e);
  }
}

function saveUserSettings() {
  localStorage.setItem(APP_STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
}

function applyTheme(themeName, showNotification = true) {
  const finalTheme = themeName === 'dark' ? 'dark' : 'light';
  state.settings.theme = finalTheme;
  document.documentElement.setAttribute('data-theme', finalTheme);
  if (document.body) {
    document.body.setAttribute('data-theme', finalTheme);
  }

  try {
    localStorage.setItem(APP_STORAGE_KEYS.THEME, finalTheme);
  } catch (e) {}
  saveUserSettings();

  const btnToggleTheme = document.getElementById('btn-toggle-theme');
  if (btnToggleTheme) {
    if (finalTheme === 'dark') {
      btnToggleTheme.innerHTML = '☀️';
      btnToggleTheme.title = 'Ubah ke Mode Terang';
      btnToggleTheme.setAttribute('aria-label', 'Ubah ke Mode Terang');
    } else {
      btnToggleTheme.innerHTML = '🌙';
      btnToggleTheme.title = 'Ubah ke Mode Gelap';
      btnToggleTheme.setAttribute('aria-label', 'Ubah ke Mode Gelap');
    }
  }

  const selectTheme = document.getElementById('select-theme-mode');
  if (selectTheme) {
    selectTheme.value = finalTheme;
  }

  if (showNotification) {
    showToast(finalTheme === 'dark' ? 'Tampilan gelap aktif 🌙' : 'Tampilan terang aktif ☀️');
    if (state.settings.sound) playTone('click');
  }
}

function toggleTheme() {
  const current = state.settings.theme === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  applyTheme(next, true);
}

function getLocalDateString(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Streak kini hanya bertambah saat kuis selesai (lihat registerStudyDay di game.js).
function updateUserStreakRealtime() {
  if (typeof refreshStreak === 'function') refreshStreak();
}

function loadUserData() {
  try {
    const saved = localStorage.getItem(APP_STORAGE_KEYS.PROFILE);
    if (saved) {
      state.user = JSON.parse(saved);
      if (!state.user.nama || state.user.nama.trim() === '') {
        state.user.nama = 'Teman Belajar';
      }
      if (!state.user.sekolah || state.user.sekolah.trim() === '') {
        state.user.sekolah = 'SD Merdeka';
      }
      if (!state.user.avatar || !AVATAR_LIST.some(a => a.id === state.user.avatar)) {
        state.user.avatar = 'kucing';
      }
      if (typeof state.user.kelasLocked === 'undefined') {
        state.user.kelasLocked = true;
      }
      if (typeof state.user.quizStreakCount === 'undefined') {
        state.user.quizStreakCount = 0;
      }
      state.selectedKelas = state.user.kelas || 1;
      updateFaseByKelas(state.selectedKelas);
    } else {
      state.user = {
        id: 'USR-' + Date.now().toString(36),
        nama: 'Teman Belajar',
        sekolah: 'SD Merdeka',
        avatar: 'kucing',
        kelas: 1,
        kelasLocked: true,
        quizStreakCount: 0,
        totalPoin: 0,
        level: 1,
        streak: 1,
        lastActiveDate: getLocalDateString(),
        activeDates: [getLocalDateString()],
        badgesEarned: [],
        isGuest: true
      };
    }
  } catch (e) {
    console.error(e);
  }
}

function saveUserData() {
  if (state.user) {
    if (typeof state.user.kelasLocked === 'undefined') {
      state.user.kelasLocked = true;
    }
    localStorage.setItem(APP_STORAGE_KEYS.PROFILE, JSON.stringify(state.user));
    if (typeof Cloud !== 'undefined') Cloud.queueProgress();
    renderProfileHeader();
    updateDashboardStats();
    renderFaseAndGradeCards();
  }
}

function loadCustomQuizzes() {
  try {
    state.allQuizzes = JSON.parse(JSON.stringify(DEFAULT_QUIZ_PACKAGES));
    const raw = localStorage.getItem(APP_STORAGE_KEYS.CUSTOM_QUIZ);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed.forEach(item => {
        const exist = state.allQuizzes.find(p => p.id === item.id);
        if (!exist) {
          state.allQuizzes.push(item);
        }
      });
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.customPackages)) {
        parsed.customPackages.forEach(pkg => {
          const exist = state.allQuizzes.find(p => p.id === pkg.id);
          if (!exist) {
            state.allQuizzes.push(pkg);
          }
        });
      }
      if (Array.isArray(parsed.customAdditions)) {
        parsed.customAdditions.forEach(add => {
          const target = state.allQuizzes.find(p => p.id === add.targetPackageId);
          if (target && Array.isArray(add.soalList)) {
            add.soalList.forEach(q => {
              if (!target.soal.some(existingQ => existingQ.id === q.id)) {
                target.soal.push(q);
              }
            });
          }
        });
      }
    }
  } catch (e) {
    console.error('Gagal memuat kuis kustom:', e);
    state.allQuizzes = JSON.parse(JSON.stringify(DEFAULT_QUIZ_PACKAGES));
  }
}

function loadResultsHistory() {
  try {
    const saved = localStorage.getItem(APP_STORAGE_KEYS.RESULTS);
    state.resultsHistory = saved ? JSON.parse(saved) : [];
  } catch (e) {
    state.resultsHistory = [];
  }
}

function saveResultsHistory(result) {
  state.resultsHistory.unshift(result);
  localStorage.setItem(APP_STORAGE_KEYS.RESULTS, JSON.stringify(state.resultsHistory));

  // Masukkan ke antrean sinkron database (dikirim saat online, tanpa duplikat)
  if (typeof Cloud !== 'undefined') Cloud.queueResult(result);
}

// ==========================================================================
// 4C. GOOGLE APPS SCRIPT CLOUD INTEGRATION (DATABASE BACKEND)
// ==========================================================================
function getAppsScriptUrl() {
  let local = '';
  try {
    local = localStorage.getItem(APP_STORAGE_KEYS.APPS_SCRIPT_URL) || '';
  } catch (e) {}
  const fromConfig = (window.KUISPINTAR_CONFIG && window.KUISPINTAR_CONFIG.GAS_URL) || '';
  return (local || fromConfig).trim();
}

function setAppsScriptUrl(url) {
  try {
    if (url && url.trim().length > 0) {
      localStorage.setItem(APP_STORAGE_KEYS.APPS_SCRIPT_URL, url.trim());
    } else {
      localStorage.removeItem(APP_STORAGE_KEYS.APPS_SCRIPT_URL);
    }
  } catch (e) {}
}

function loadCloudSettingsUI() {
  const url = getAppsScriptUrl();
  const teacherInput = document.getElementById('input-appscript-teacher-url');
  if (teacherInput) teacherInput.value = url;
  const keyInput = document.getElementById('input-teacher-cloud-key');
  if (keyInput && typeof getTeacherCloudKey === 'function') keyInput.value = getTeacherCloudKey();
  const fromConfig = window.KUISPINTAR_CONFIG && window.KUISPINTAR_CONFIG.GAS_URL;
  const cfgNote = document.getElementById('cloud-config-note');
  if (cfgNote) {
    cfgNote.textContent = fromConfig
      ? '✓ URL server sudah tertanam di config.js, jadi semua HP siswa otomatis tersambung.'
      : '⚠️ URL di kolom ini hanya berlaku di perangkat ini. Agar semua HP siswa tersambung, isi GAS_URL di file config.js lalu deploy ulang.';
  }
  const msg = document.getElementById('cloud-test-msg');
  if (msg) { msg.textContent = ''; msg.className = 'cloud-test-msg'; }
  updateCloudStatusBadge(url);
  if (typeof renderCloudStatus === 'function') renderCloudStatus();
}

function updateCloudStatusBadge(url, reachable) {
  const badge = document.getElementById('cloud-sync-status-badge');
  if (!badge) return;
  const configured = typeof isValidCloudUrl === 'function' ? isValidCloudUrl(url) : Boolean(url);

  if (configured && reachable !== false) {
    badge.textContent = reachable ? 'Terhubung 🟢' : 'Diatur ⚪';
    badge.style.background = '#D1FAE5';
    badge.style.color = '#065F46';
  } else if (configured) {
    badge.textContent = 'Tidak Bisa Dihubungi 🔴';
    badge.style.background = '#FFE4E6';
    badge.style.color = '#9F1239';
  } else {
    badge.textContent = 'Belum Terhubung';
    badge.style.background = '#FEF3C7';
    badge.style.color = '#92400E';
  }
}

function saveAndTestCloudUrl() {
  // Kompatibilitas tombol lama: gunakan pengujian koneksi baru di cloud.js
  return saveAndTestCloudSettings();
}

/**
 * Filter riwayat belajar khusus milik siswa yang sedang aktif
 * agar data nilai dan kuis tidak tercampur antar siswa
 */
function getUserResultsHistory() {
  if (!state.user) return [];
  const currentId = state.user.id;
  const currentName = (state.user.nama || '').toLowerCase().trim();

  return state.resultsHistory.filter(r => {
    if (r.userId && currentId && r.userId === currentId) return true;
    if (r.playerName && currentName && r.playerName.toLowerCase().trim() === currentName) return true;
    return false;
  });
}

function loadLeaderboard() {
  if (typeof Cloud !== 'undefined' && Cloud.enabled()) {
    // Database aktif: tampilkan peringkat siswa sungguhan (cache terakhir), bukan nama contoh
    state.leaderboardData = Cloud.cachedLeaderboard() || [];
    return;
  }
  try {
    const saved = localStorage.getItem(APP_STORAGE_KEYS.LEADERBOARD);
    if (saved) {
      const parsed = JSON.parse(saved);
      // Validate if parsed has mapelId format (v1.5 format) and sekolah property (v1.6 format)
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].mapelId && parsed[0].sekolah) {
        state.leaderboardData = parsed;
      } else {
        state.leaderboardData = [...INITIAL_LEADERBOARD];
        localStorage.setItem(APP_STORAGE_KEYS.LEADERBOARD, JSON.stringify(state.leaderboardData));
      }
    } else {
      state.leaderboardData = [...INITIAL_LEADERBOARD];
    }
  } catch (e) {
    state.leaderboardData = [...INITIAL_LEADERBOARD];
  }
}

function syncUserToLeaderboard(mapelId = null, mapelNama = null, addedPoin = 0) {
  if (!state.user || !state.user.nama) return;

  if (mapelId) {
    const existingIdx = state.leaderboardData.findIndex(item =>
      item.kelas === state.user.kelas &&
      item.mapelId === mapelId &&
      ((item.ownerId && item.ownerId === state.user.id) || item.nama.toLowerCase() === state.user.nama.toLowerCase())
    );

    const wk = currentWeekKey();
    if (existingIdx >= 0) {
      const e = state.leaderboardData[existingIdx];
      e.weekPoin = (e.week === wk ? (e.weekPoin || 0) : 0) + (addedPoin || 0);
      e.week = wk;
      state.leaderboardData[existingIdx].totalPoin += (addedPoin || 0);
      state.leaderboardData[existingIdx].nama = state.user.nama;
      state.leaderboardData[existingIdx].ownerId = state.user.id;
      state.leaderboardData[existingIdx].streak = state.user.streak || 1;
      state.leaderboardData[existingIdx].avatar = state.user.avatar;
      state.leaderboardData[existingIdx].sekolah = state.user.sekolah || 'SD Merdeka';
    } else {
      state.leaderboardData.push({
        id: 'lb-u-' + Date.now().toString(36),
        ownerId: state.user.id,
        nama: state.user.nama,
        avatar: state.user.avatar,
        kelas: state.user.kelas,
        sekolah: state.user.sekolah || 'SD Merdeka',
        mapelId: mapelId,
        mapelNama: mapelNama || 'Mata Pelajaran',
        totalPoin: addedPoin || 0,
        weekPoin: addedPoin || 0,
        week: wk,
        streak: state.user.streak || 0
      });
    }
  } else {
    state.leaderboardData.forEach(item => {
      const mine = (item.ownerId && item.ownerId === state.user.id) || item.nama.toLowerCase() === state.user.nama.toLowerCase();
      if (mine) {
        item.nama = state.user.nama; // ikut berganti bila pemain mengubah namanya
        item.avatar = state.user.avatar;
        item.kelas = state.user.kelas;
        item.streak = state.user.streak;
        item.sekolah = state.user.sekolah || 'SD Merdeka';
      }
    });
  }

  localStorage.setItem(APP_STORAGE_KEYS.LEADERBOARD, JSON.stringify(state.leaderboardData));
}

// ==========================================================================
// 4B. DUAL-ROLE GATING & ROLE ISOLATION (MODE SISWA VS MODE GURU)
// ==========================================================================
function loadUserRole() {
  try {
    const saved = localStorage.getItem(APP_STORAGE_KEYS.ROLE);
    if (saved === 'teacher' || saved === 'student') {
      state.currentRole = saved;
    } else {
      state.currentRole = null;
    }
  } catch (e) {
    state.currentRole = 'student';
  }
}

function openRoleSelectorModal(canClose = true) {
  playTone('click');
  const modal = document.getElementById('modal-role-selector');
  const closeBtn = document.getElementById('btn-close-role-selector');
  if (closeBtn) {
    closeBtn.style.display = canClose ? 'block' : 'none';
  }
  if (modal) modal.classList.add('show');
}

function closeRoleSelectorModal() {
  const modal = document.getElementById('modal-role-selector');
  if (modal) modal.classList.remove('show');
}

function applyUserRole(role) {
  playTone('click');
  if (role === 'teacher') {
    closeRoleSelectorModal();
    // Prompt PIN Gate before giving teacher access
    openTeacherGate();
  } else {
    finalizeRoleSwitch('student', true);
  }
}

function finalizeRoleSwitch(role, showToastMsg = true) {
  state.currentRole = role;
  document.body.classList.toggle('is-teacher', role === 'teacher');
  try {
    localStorage.setItem(APP_STORAGE_KEYS.ROLE, role);
  } catch (e) {}

  closeRoleSelectorModal();

  const gateModal = document.getElementById('modal-teacher-gate');
  if (gateModal) gateModal.classList.remove('show');

  const badgeIcon = document.getElementById('role-badge-icon');
  const badgeText = document.getElementById('role-badge-text');
  const navTeacherBtn = document.getElementById('nav-teacher-btn');
  const mobTeacherBtn = document.getElementById('mobile-nav-teacher-btn');
  const mobTeacherIcon = document.getElementById('mobile-nav-teacher-icon');
  const mobTeacherText = document.getElementById('mobile-nav-teacher-text');
  const teacherBanner = document.getElementById('teacher-mode-banner');
  const greetingEl = document.getElementById('hero-greeting-name');
  const goldBanner = document.getElementById('golden-challenge-banner');
  const promoBtn = document.getElementById('btn-hero-promotion');
  const settingsRoleLabel = document.getElementById('settings-current-role-label');

  if (role === 'teacher') {
    if (badgeIcon) badgeIcon.textContent = '👨‍🏫';
    if (badgeText) badgeText.textContent = 'Mode Guru';
    if (settingsRoleLabel) settingsRoleLabel.textContent = '👨‍🏫 Guru';
    if (navTeacherBtn) {
      navTeacherBtn.style.display = 'inline-flex';
      navTeacherBtn.innerHTML = '<span class="nav-ico" aria-hidden="true">📚</span> Studio Guru';
      navTeacherBtn.title = 'Buka Studio Guru';
    }
    if (mobTeacherBtn) {
      mobTeacherBtn.style.display = 'flex';
    }
    if (mobTeacherIcon) mobTeacherIcon.textContent = '📚';
    if (mobTeacherText) mobTeacherText.textContent = 'Studio';
    if (teacherBanner) teacherBanner.style.display = 'flex';
    if (greetingEl) greetingEl.textContent = 'Halo, Bapak/Ibu Guru! 👨‍🏫';
    if (goldBanner) goldBanner.style.display = 'none';
    if (promoBtn) promoBtn.style.display = 'none';

    // If currently inside quiz arena, redirect to dashboard
    const quizArena = document.getElementById('view-quiz-arena');
    if (quizArena && quizArena.classList.contains('active')) {
      switchPage('view-dashboard');
    }

    if (showToastMsg) {
      showToast('👨‍🏫 Mode Guru aktif. Ketuk pelajaran untuk melihat soal & kunci jawaban.');
    }
  } else {
    if (badgeIcon) badgeIcon.textContent = '🎒';
    if (badgeText) badgeText.textContent = 'Mode Anak';
    if (settingsRoleLabel) settingsRoleLabel.textContent = '🎒 Siswa';

    // In Student Mode: Completely HIDE Teacher Mode from dashboard & navigation
    if (navTeacherBtn) {
      navTeacherBtn.style.display = 'none';
    }
    if (mobTeacherBtn) {
      mobTeacherBtn.style.display = 'none';
    }
    if (teacherBanner) teacherBanner.style.display = 'none';
    if (greetingEl) greetingEl.textContent = `Halo, ${state.user ? state.user.nama : 'Bintang Pelajar'}! 👋`;

    if (showToastMsg) {
      showToast('🎒 Selamat belajar dan bermain kuis!');
      if (typeof maybeStartOnboarding === 'function') maybeStartOnboarding();
    }
  }

  // Refresh kartu kelas, mapel, dan tombol (Main vs Pratinjau) sesuai peran
  renderFaseAndGradeCards();
  renderSubjectsGrid();
  updateDashboardStats();
  if (typeof renderGameCards === 'function') renderGameCards();
}

function handleTeacherNavClick() {
  if (state.currentRole === 'teacher') {
    openTeacherModal();
  } else {
    openTeacherGate();
  }
}

function openTeacherModal() {
  playTone('click');
  renderTeacherCustomQuestionsList();
  loadCloudSettingsUI();
  renderTeacherPinPanel();
  const teacherModal = document.getElementById('modal-teacher');
  if (teacherModal) teacherModal.classList.add('show');
}

function openTeacherPreviewModal(quizId) {
  playTone('click');
  let quizPkg = state.allQuizzes.find(q => q.id === quizId);
  if (!quizPkg) {
    const curFaseObj = KURIKULUM_STRUCTURE[state.activeFase] || KURIKULUM_STRUCTURE.faseA;
    const mapel = curFaseObj.mapel.find(m => quizId && quizId.includes(m.id)) || curFaseObj.mapel[0];
    quizPkg = {
      id: quizId,
      kelas: state.selectedKelas,
      mapelNama: mapel.nama,
      judulMateri: `Materi Pokok ${mapel.nama} Kelas ${state.selectedKelas}`,
      soal: generateFallbackQuestions(mapel, state.selectedKelas)
    };
  }

  state.previewQuizPackage = quizPkg;

  const titleEl = document.getElementById('teacher-preview-title');
  const descEl = document.getElementById('teacher-preview-desc');
  const contentEl = document.getElementById('teacher-preview-content');
  const modal = document.getElementById('modal-teacher-preview');

  if (titleEl) {
    titleEl.textContent = `${quizPkg.mapelNama} — ${quizPkg.judulMateri} (Kelas ${quizPkg.kelas})`;
  }
  if (descEl) {
    descEl.textContent = `Total ${quizPkg.soal ? quizPkg.soal.length : 0} butir soal Kurikulum Merdeka. Kunci jawaban ditandai hijau dengan ikon centang ✓.`;
  }

  if (contentEl) {
    contentEl.innerHTML = '';
    const soalList = quizPkg.soal || [];
    if (soalList.length === 0) {
      contentEl.innerHTML = '<p style="text-align: center; color: var(--text-muted); padding: 2rem;">Belum ada butir soal dalam paket ini.</p>';
    } else {
      soalList.forEach((q, idx) => {
        const card = document.createElement('div');
        card.className = 'teacher-preview-card';

        let optionsHtml = '';
        const choices = q.pilihan || [];
        const optLabels = ['A', 'B', 'C', 'D'];
        choices.forEach((optText, optIdx) => {
          const isCorrect = (optIdx === q.jawabanBenar);
          optionsHtml += `
            <div class="teacher-preview-option ${isCorrect ? 'correct' : ''}">
              <span><strong>${optLabels[optIdx]}.</strong> ${cleanChoiceText(optText)}</span>
              ${isCorrect ? '<span>✓ Kunci Jawaban</span>' : ''}
            </div>
          `;
        });

        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
            <span class="topic-badge-pill" style="background: var(--primary-light); color: var(--primary); font-size: 0.75rem; font-weight: 700;">Butir Soal #${idx + 1}</span>
            <span style="font-size: 0.78rem; color: var(--text-muted);">Tingkat: ${q.kesulitan || 'Standar'}</span>
          </div>
          <div style="font-size: 0.95rem; font-weight: 600; color: var(--text-main); margin-bottom: 0.75rem; line-height: 1.45;">
            ${q.pertanyaan}
          </div>
          <div style="margin-bottom: 0.5rem;">
            ${optionsHtml}
          </div>
          ${q.pembahasan ? `
            <div class="teacher-preview-explanation">
              <strong>💡 Pembahasan / Kunci Logika:</strong> ${q.pembahasan}
            </div>
          ` : ''}
        `;
        contentEl.appendChild(card);
      });
    }
  }

  if (typeof renderTeacherShareTools === 'function') renderTeacherShareTools();
  if (modal) modal.classList.add('show');
}

function setLeaderboardPeriod(period) {
  state.lbPeriod = period === 'all' ? 'all' : 'week';
  playTone('click');
  renderLeaderboardView();
}

function openTeacherEditForCurrentPackage() {
  const previewModal = document.getElementById('modal-teacher-preview');
  if (previewModal) previewModal.classList.remove('show');

  openTeacherModal();

  if (state.previewQuizPackage) {
    const pkg = state.previewQuizPackage;
    const mapelSelect = document.getElementById('teacher-mapel');
    const kelasSelect = document.getElementById('teacher-kelas');
    const materiInput = document.getElementById('teacher-materi');
    if (mapelSelect && pkg.mapelId) mapelSelect.value = pkg.mapelId;
    if (kelasSelect && pkg.kelas) kelasSelect.value = pkg.kelas;
    if (materiInput && pkg.judulMateri) materiInput.value = pkg.judulMateri;
  }
}

// ==========================================================================
// 5. NAVIGATION & VIEW SWITCHER
// ==========================================================================
function switchPage(pageId) {
  playTone('click');
  stopSpeech();

  // Guard: Teacher mode cannot enter quiz arena
  if (pageId === 'view-quiz-arena' && state.currentRole === 'teacher') {
    showToast('👨‍🏫 Mode Guru Aktif: Arena kuis dikunci untuk pendidik.');
    switchPage('view-dashboard');
    return;
  }

  // Mode layar penuh saat bermain kuis: sembunyikan header & navigasi bawah
  // agar anak fokus dan tidak sengaja keluar dari kuis.
  document.body.classList.toggle('in-quiz', pageId === 'view-quiz-arena');

  // Hide all views
  document.querySelectorAll('.page-view').forEach(view => {
    view.classList.remove('active');
  });

  const targetView = document.getElementById(pageId);
  if (targetView) {
    targetView.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Update active states on nav items
  document.querySelectorAll('.nav-link, .mobile-nav-item').forEach(el => {
    if (el.dataset.page === pageId) {
      el.classList.add('active');
    } else {
      el.classList.remove('active');
    }
  });

  // Page specific hooks
  if (pageId === 'view-dashboard') {
    renderFaseAndGradeCards();
    renderSubjectsGrid();
    updateDashboardStats();
    renderBadgesShowcase();
    renderGameCards();
  } else if (pageId === 'view-leaderboard') {
    updateLeaderboardMapelOptions();
    renderLeaderboardView();
    if (typeof Cloud !== 'undefined') Cloud.refresh(); // dilewati bila data masih segar (< 30 detik)
  } else if (pageId === 'view-history') {
    renderHistoryView();
  } else if (pageId === 'view-stats') {
    renderAnalyticsView();
  }
}

function setupNavigation() {
  document.querySelectorAll('[data-page]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const pageId = el.dataset.page;
      switchPage(pageId);
    });
  });

  const brand = document.getElementById('btn-home-brand');
  if (brand) {
    brand.addEventListener('click', () => switchPage('view-dashboard'));
  }
}

// ==========================================================================
// 6. PROFILE & ONBOARDING
// ==========================================================================
function getAvatarObject(avatarId) {
  if (!avatarId) return AVATAR_LIST[0];
  const found = AVATAR_LIST.find(a => a.id === avatarId || a.emoji === avatarId);
  return found || AVATAR_LIST[0];
}

function renderProfileHeader() {
  if (!state.user) return;
  const av = getAvatarObject(state.user.avatar);
  const avatarMini = document.getElementById('user-avatar-mini');
  const nameMini = document.getElementById('user-name-mini');
  const xpMini = document.getElementById('user-xp-mini');
  const streakTag = document.getElementById('user-streak-tag');
  const schoolTag = document.getElementById('user-school-tag');

  if (avatarMini) avatarMini.textContent = av.emoji;
  if (nameMini) nameMini.textContent = state.user.nama || 'Pemain Baru';
  if (xpMini) xpMini.textContent = `⭐ ${state.user.totalPoin} Poin`;
  if (streakTag) streakTag.textContent = typeof streakLabel === 'function' ? streakLabel() : `🔥 ${state.user.streak || 0} hari`;
  if (avatarMini && typeof applyAvatarDecor === 'function') applyAvatarDecor(avatarMini, state.user.level || 1);
  if (schoolTag) schoolTag.textContent = `🏫 ${state.user.sekolah || 'SD Merdeka'}`;

  const heroGreeting = document.getElementById('hero-greeting-name');
  if (heroGreeting) {
    heroGreeting.textContent = state.user.nama ? `Halo, ${state.user.nama}! 👋` : 'Halo, Bintang Pelajar! 👋';
  }
}

// ==========================================================================
// 6. PROFILE, PROGRESS & LEVEL LADDER
// ==========================================================================
const LEVEL_TIERS = [
  { level: 1, title: 'Level 1: Pemula 🌱', minXp: 0, maxXp: 200, reward: '8 Avatar Hewan Ceria' },
  { level: 2, title: 'Level 2: Penjelajah 🚀', minXp: 200, maxXp: 500, reward: 'Bingkai Avatar Perunggu 🥉' },
  { level: 3, title: 'Level 3: Hebat Mantap 🌟', minXp: 500, maxXp: 1000, reward: 'Avatar Rubah Cerdas 🦊 & Burung Hantu 🦉' },
  { level: 4, title: 'Level 4: Juara Belajar 🏆', minXp: 1000, maxXp: 1500, reward: 'Bingkai Avatar Perak 🥈' },
  { level: 5, title: 'Level 5: Satria Pelajar 🏅', minXp: 1500, maxXp: 2000, reward: 'Avatar Singa Emas 🦁 & Elang Perkasa 🦅' },
  { level: 6, title: 'Level 6: Pakar Ilmu 💡', minXp: 2000, maxXp: 2500, reward: 'Bingkai Avatar Emas 🥇' },
  { level: 7, title: 'Level 7: Master Cerdas 👑', minXp: 2500, maxXp: 3000, reward: 'Mahkota 👑 di Avatarmu' },
  { level: 8, title: 'Level 8: Pujangga Unggul 💎', minXp: 3000, maxXp: 4000, reward: 'Avatar Harimau 🐯 & Lumba-Lumba 🐬' },
  { level: 9, title: 'Level 9: Bintang Prestasi 🪐', minXp: 4000, maxXp: 5000, reward: 'Bingkai Avatar Galaksi 🌌' },
  { level: 10, title: 'Level 10: Mahaguru Cilik 🥇', minXp: 5000, maxXp: 99999, reward: 'Avatar Legendaris Naga Mahaguru 🐉' }
];

function getLevelTier(pts) {
  for (let i = LEVEL_TIERS.length - 1; i >= 0; i--) {
    if (pts >= LEVEL_TIERS[i].minXp) {
      return LEVEL_TIERS[i];
    }
  }
  return LEVEL_TIERS[0];
}

function updateDashboardStats() {
  if (!state.user) return;
  const userResults = getUserResultsHistory();
  const countQuizzes = userResults.length;
  const totalScore = userResults.reduce((acc, r) => acc + (r.skor || 0), 0);
  const avgScore = countQuizzes > 0 ? Math.round(totalScore / countQuizzes) : 0;

  const statQuizEl = document.getElementById('stat-total-quiz');
  const statPoinEl = document.getElementById('stat-total-poin');
  const statAvgEl = document.getElementById('stat-avg-skor');
  const statBadgeEl = document.getElementById('stat-total-badge');

  if (statQuizEl) statQuizEl.textContent = countQuizzes;
  if (statPoinEl) statPoinEl.textContent = state.user.totalPoin || 0;
  if (statAvgEl) statAvgEl.textContent = countQuizzes > 0 ? `${avgScore}` : '-';
  if (statBadgeEl) statBadgeEl.textContent = `${state.user.badgesEarned ? state.user.badgesEarned.length : 0}`;

  // Calculate Level based on points (10 Progression Tiers)
  const pts = state.user.totalPoin || 0;
  const oldLevel = state.user.level || 1;
  const currentTier = getLevelTier(pts);
  const currentLevel = currentTier.level;
  const levelTitle = currentTier.title;

  state.user.level = currentLevel;
  const levelBadge = document.getElementById('user-level-badge');
  if (levelBadge) levelBadge.textContent = levelTitle;

  // Level XP Progress Bar Widget
  const nextTier = LEVEL_TIERS.find(t => t.level === currentLevel + 1);
  const xpCurrentTitle = document.getElementById('xp-current-level-title');
  const xpPointsRatio = document.getElementById('xp-points-ratio');
  const xpProgressFill = document.getElementById('xp-progress-bar-fill');
  const xpRemainingText = document.getElementById('xp-remaining-text');
  const xpNextTitle = document.getElementById('xp-next-level-title');

  if (xpCurrentTitle) xpCurrentTitle.textContent = currentTier.title;
  const xpBarEl = document.querySelector('#hero-xp-widget .level-progress-bar-bg');

  if (nextTier) {
    const range = nextTier.minXp - currentTier.minXp;
    const progressInTier = Math.max(0, pts - currentTier.minXp);
    const pct = Math.min(100, Math.round((progressInTier / range) * 100));
    const remaining = Math.max(0, nextTier.minXp - pts);

    if (xpPointsRatio) xpPointsRatio.textContent = `${pts} / ${nextTier.minXp} XP`;
    if (xpProgressFill) xpProgressFill.style.width = `${pct}%`;
    if (xpBarEl) xpBarEl.setAttribute('aria-valuenow', String(pct));
    if (xpRemainingText) xpRemainingText.textContent = `${remaining} XP lagi ke Level ${nextTier.level}`;
    if (xpNextTitle) xpNextTitle.textContent = `Berikutnya: ${nextTier.title.replace(/^Level \d+:\s*/, '')}`;
  } else {
    if (xpPointsRatio) xpPointsRatio.textContent = `${pts} XP (Maksimal)`;
    if (xpProgressFill) xpProgressFill.style.width = `100%`;
    if (xpRemainingText) xpRemainingText.textContent = `Tingkat Prestasi Tertinggi Mahaguru Cilik!`;
    if (xpNextTitle) xpNextTitle.textContent = `🏆 Legenda`;
  }

  // Award level and star collector badges if reached
  if (!state.user.badgesEarned) state.user.badgesEarned = [];
  if (currentLevel >= 5 && !state.user.badgesEarned.includes('level_5')) {
    state.user.badgesEarned.push('level_5');
    showToast('🏅 Keren! Kamu membuka Lencana: Satria Pelajar (Level 5)!');
  }
  if (currentLevel >= 10 && !state.user.badgesEarned.includes('level_10')) {
    state.user.badgesEarned.push('level_10');
    showToast('🥇 Spektakuler! Kamu membuka Lencana: Mahaguru Cilik (Level 10)!');
  }
  if (pts >= 2500 && !state.user.badgesEarned.includes('kolektor_bintang')) {
    state.user.badgesEarned.push('kolektor_bintang');
    showToast('🌟 Hebat! Kamu membuka Lencana: Kolektor Bintang (2.500 Poin)!');
  }

  // Enforce Role UI overrides on dashboard & navigation
  const teacherBanner = document.getElementById('teacher-mode-banner');
  const navTeacherBtn = document.getElementById('nav-teacher-btn');
  const mobTeacherBtn = document.getElementById('mobile-nav-teacher-btn');
  if (state.currentRole === 'teacher') {
    const greetingEl = document.getElementById('hero-greeting-name');
    if (greetingEl) greetingEl.textContent = 'Halo, Bapak/Ibu Guru! 👨‍🏫';
    const goldBanner = document.getElementById('golden-challenge-banner');
    if (goldBanner) goldBanner.style.display = 'none';
    const promoBtn = document.getElementById('btn-hero-promotion');
    if (promoBtn) promoBtn.style.display = 'none';
    if (teacherBanner) teacherBanner.style.display = 'flex';
    if (navTeacherBtn) navTeacherBtn.style.display = 'inline-flex';
    if (mobTeacherBtn) mobTeacherBtn.style.display = 'flex';
  } else {
    if (teacherBanner) teacherBanner.style.display = 'none';
    if (navTeacherBtn) navTeacherBtn.style.display = 'none';
    if (mobTeacherBtn) mobTeacherBtn.style.display = 'none';
  }

  // Check if leveled up from a previous level
  if (currentLevel > oldLevel) {
    triggerLevelUpCelebration(oldLevel, currentLevel);
  }
}

function triggerLevelUpCelebration(oldLevel, newLevel) {
  const tier = LEVEL_TIERS.find(t => t.level === newLevel) || LEVEL_TIERS[LEVEL_TIERS.length - 1];
  const modal = document.getElementById('modal-level-up');
  const title = document.getElementById('levelup-title');
  const desc = document.getElementById('levelup-desc');
  const rewardItems = document.getElementById('levelup-unlocked-items');

  if (title) title.textContent = `Selamat, Kamu Naik ke ${tier.title}! 🎉`;
  if (desc) desc.textContent = `Luar biasa! Akumulasi poinmu telah membawamu naik kelas prestasi dari Level ${oldLevel} ke Level ${newLevel}.`;
  if (rewardItems) rewardItems.textContent = `🎁 Hadiah: ${tier.reward}`;

  if (modal) modal.classList.add('show');
  playTone('fanfare');
  launchConfetti();
}

function openProfileModal(isForced = false) {
  const modal = document.getElementById('modal-profile');
  const inputNama = document.getElementById('input-player-name');
  const selectKelas = document.getElementById('select-player-grade');
  const avatarGrid = document.getElementById('avatar-grid');
  const btnClose = document.getElementById('btn-close-profile');
  const lockedNote = document.getElementById('profile-grade-locked-note');

  if (btnClose) {
    btnClose.style.display = 'flex';
  }

  const userLevel = (state.user && state.user.level) ? state.user.level : 1;

  // Populate avatars with level lock indicator
  avatarGrid.innerHTML = '';
  AVATAR_LIST.forEach(av => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const req = av.reqLevel || 1;
    const reqBadges = av.reqBadges || 0;
    const myBadges = typeof badgeCount === 'function' ? badgeCount() : 0;
    const isLocked = userLevel < req || myBadges < reqBadges;

    btn.className = `avatar-opt-btn ${state.user && state.user.avatar === av.id ? 'selected' : ''} ${isLocked ? 'locked' : ''}`;
    if (isLocked) {
      btn.setAttribute('data-req-title', reqBadges ? `${reqBadges} 🎖️` : `Lvl ${req}`);
    }

    btn.innerHTML = `<span class="emoji">${av.emoji}</span><span class="name">${av.name}</span>`;
    btn.onclick = () => {
      if (isLocked) {
        showToast(reqBadges
          ? `🔒 Avatar ${av.name} terbuka setelah kamu punya ${reqBadges} lencana (sekarang ${myBadges}).`
          : `🔒 Avatar ${av.name} terbuka saat kamu mencapai Level ${req}!`);
        playTone('wrong');
        return;
      }
      document.querySelectorAll('.avatar-opt-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      if (state.user) state.user.avatar = av.id;
      playTone('click');
    };
    avatarGrid.appendChild(btn);
  });

  const inputSekolah = document.getElementById('input-player-school');
  if (inputNama) inputNama.value = state.user ? state.user.nama : 'Teman Belajar';
  if (inputSekolah) inputSekolah.value = (state.user && state.user.sekolah) ? state.user.sekolah : '';
  if (selectKelas) {
    selectKelas.value = state.user ? state.user.kelas : 1;
    if (state.user && state.user.kelasLocked) {
      selectKelas.disabled = true;
      selectKelas.title = 'Kelas terkunci. Naik kelas melalui Ujian Kenaikan Kelas atau Mode Orang Tua.';
      if (lockedNote) lockedNote.style.display = 'block';
    } else {
      selectKelas.disabled = false;
      if (lockedNote) lockedNote.style.display = 'none';
    }
  }

  validateProfileInput();
  if (typeof renderCloudProfileSection === 'function') renderCloudProfileSection();
  modal.classList.add('show');
}

function validateProfileInput() {
  const inputNama = document.getElementById('input-player-name');
  const btnSave = document.getElementById('btn-save-profile');
  const warningMsg = document.getElementById('profile-name-warning');

  const val = inputNama ? inputNama.value.trim() : '';
  if (btnSave) btnSave.disabled = false;
  if (warningMsg) {
    if (val.length === 0) {
      warningMsg.style.display = 'none';
    } else if (val.length < 2) {
      warningMsg.style.display = 'block';
      warningMsg.textContent = 'Yuk isi namamu minimal 2 huruf, atau simpan sebagai Teman Belajar.';
    } else {
      warningMsg.style.display = 'none';
    }
  }
}

// ==========================================================================
// 7. CLASS & PHASE SELECTION (WITH CLASS LOCK & PROMOTION)
// ==========================================================================
function updateFaseByKelas(grade) {
  if (grade <= 2) {
    state.activeFase = 'faseA';
  } else if (grade <= 4) {
    state.activeFase = 'faseB';
  } else {
    state.activeFase = 'faseC';
  }
}

function isGradeLockedFor(grade) {
  // Guru boleh melihat semua kelas; siswa terkunci di kelasnya sendiri
  if (state.currentRole === 'teacher') return false;
  const userGrade = (state.user && state.user.kelas) ? state.user.kelas : 1;
  return Boolean(state.user && state.user.kelasLocked && grade !== userGrade);
}

function selectGrade(grade) {
  if (isGradeLockedFor(grade)) {
    openLockedClassModal(grade);
    return;
  }
  state.selectedKelas = grade;
  updateFaseByKelas(grade);
  renderFaseAndGradeCards();
  renderSubjectsGrid();
  playTone('click');
  const subjTitle = document.getElementById('active-grade-label');
  if (subjTitle && state.currentRole === 'teacher') {
    subjTitle.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function setupClassSelection() {
  // Kartu dunia (fase): ketuk kartu = pilih kelas pertama di dunia itu
  document.querySelectorAll('.fase-card').forEach(card => {
    card.addEventListener('click', () => {
      const faseKey = card.dataset.fase;
      const firstGrade = faseKey === 'faseA' ? 1 : (faseKey === 'faseB' ? 3 : 5);
      const userGrade = (state.user && state.user.kelas) ? state.user.kelas : 1;
      const userFase = userGrade <= 2 ? 'faseA' : (userGrade <= 4 ? 'faseB' : 'faseC');
      // Siswa yang mengetuk dunianya sendiri tetap di kelasnya
      const target = (state.currentRole !== 'teacher' && faseKey === userFase) ? userGrade : firstGrade;
      selectGrade(target);
    });
  });

  // Tombol kelas di dalam kartu dunia
  document.querySelectorAll('.class-chip-btn').forEach(chip => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation(); // jangan ikut memicu klik kartu dunia
      selectGrade(parseInt(chip.dataset.grade, 10));
    });
  });
}

function renderFaseAndGradeCards() {
  const userGrade = (state.user && state.user.kelas) ? state.user.kelas : state.selectedKelas;
  const userFase = userGrade <= 2 ? 'faseA' : (userGrade <= 4 ? 'faseB' : 'faseC');
  const isTeacher = state.currentRole === 'teacher';

  // Siswa selalu bermain di kelasnya sendiri
  if (!isTeacher && state.user && state.user.kelasLocked && state.selectedKelas !== userGrade) {
    state.selectedKelas = userGrade;
    updateFaseByKelas(userGrade);
  }

  // Tandai dunia yang aktif, dunia tempat siswa berada, dan dunia yang masih terkunci
  document.querySelectorAll('.fase-card').forEach(card => {
    const fase = card.dataset.fase;
    card.classList.toggle('selected', fase === state.activeFase);
    card.classList.toggle('is-current', !isTeacher && fase === userFase);
    card.classList.toggle('is-locked-world', !isTeacher && Boolean(state.user && state.user.kelasLocked) && fase !== userFase);
  });

  document.querySelectorAll('.class-chip-btn').forEach(chip => {
    const grade = parseInt(chip.dataset.grade, 10);
    const locked = isGradeLockedFor(grade);
    chip.classList.toggle('active', grade === state.selectedKelas);
    chip.classList.toggle('locked', locked);
    chip.setAttribute('aria-pressed', grade === state.selectedKelas ? 'true' : 'false');
    chip.title = locked ? `Kelas ${grade} masih terkunci` : `Kelas ${grade}`;
    chip.setAttribute('aria-label', locked ? `Kelas ${grade}, terkunci` : `Kelas ${grade}`);
  });

  const gradeHeaderLabel = document.getElementById('active-grade-label');
  if (gradeHeaderLabel) {
    gradeHeaderLabel.textContent = `📚 Pelajaran Kelas ${state.selectedKelas}`;
  }
  const subjSub = document.getElementById('subjects-subtitle');
  if (subjSub) {
    subjSub.textContent = isTeacher
      ? 'Ketuk pelajaran untuk melihat soal, kunci jawaban, membuat link tugas, atau main di layar kelas.'
      : `Ketuk pelajaran, pilih materi, lalu jawab ${sessionSizeFor({ kelas: state.selectedKelas }, 'reguler')} soal seru. Raih ⭐⭐⭐ di setiap materi!`;
  }

  const promo = promotionStatus();
  const mapSubtitle = document.getElementById('world-map-subtitle');
  if (mapSubtitle) {
    mapSubtitle.textContent = isTeacher
      ? 'Mode Guru: ketuk kelas mana saja untuk melihat soal dan kunci jawabannya.'
      : (userGrade >= 6
        ? 'Kamu sudah di kelas tertinggi. Kumpulkan semua bintang di Gunung Jagoan! 🏔️'
        : `Kamu di Kelas ${userGrade}. Kumpulkan ${promo.need} bintang ⭐ lalu lulus Ujian Naik Kelas untuk membuka Kelas ${userGrade + 1}!`);
  }

  // Label kelas di hero (dulu "Kelas 1 (Terkunci)" yang membingungkan)
  const lockedTag = document.getElementById('user-locked-class-tag');
  if (lockedTag) {
    lockedTag.textContent = isTeacher ? `👀 Melihat Kelas ${state.selectedKelas}` : `🎒 Kelasku: Kelas ${userGrade}`;
  }

  // Ujian Naik Kelas terbuka bila bintang di kelas ini sudah cukup (bukan lagi Level 5)
  const isEligiblePromotion = (!isTeacher && state.user && promo.ready);
  const btnHeroPromotion = document.getElementById('btn-hero-promotion');
  const bannerPromotion = document.getElementById('promotion-exam-banner');
  const promoTitle = document.getElementById('promotion-banner-title');

  if (btnHeroPromotion) {
    btnHeroPromotion.style.display = isEligiblePromotion ? 'block' : 'none';
  }
  if (bannerPromotion) {
    bannerPromotion.style.display = isEligiblePromotion ? 'flex' : 'none';
    if (promoTitle) {
      promoTitle.textContent = `Siap Naik ke Kelas ${userGrade + 1}? 🎓`;
    }
    const promoDesc = document.getElementById('promotion-banner-desc');
    if (promoDesc) {
      promoDesc.innerHTML = promo.triedToday
        ? 'Kamu sudah ikut ujian hari ini. Coba lagi <strong>besok</strong> ya, sambil latihan materi yang bintangnya masih sedikit!'
        : `Kamu sudah punya <strong>${promo.have} bintang</strong>! Ikuti Ujian Naik Kelas dan raih nilai minimal <strong>${GAME_RULES.EXAM_PASS}</strong>.`;
    }
  }

  // Golden Quiz Challenge banner visibility (quizStreakCount >= 3)
  const bannerGolden = document.getElementById('golden-challenge-banner');
  if (bannerGolden) {
    bannerGolden.style.display = (!isTeacher && state.user && (state.user.quizStreakCount || 0) >= 3) ? 'flex' : 'none';
  }

  updateHeroRecommendation();
  renderHeroStars();
}

// ==========================================================================
// 8. SUBJECTS & TOPICS CATALOG
// ==========================================================================
function getBestScoreFor(quizPkg, results) {
  const list = (results || getUserResultsHistory()).filter(r =>
    (r.quizPackageId && r.quizPackageId === quizPkg.id) || r.materiJudul === quizPkg.judulMateri);
  return list.length ? Math.max(...list.map(r => r.skor || 0)) : null;
}

function renderSubjectsGrid() {
  const container = document.getElementById('subjects-container');
  if (!container) return;

  const currentFaseObj = KURIKULUM_STRUCTURE[state.activeFase];
  const mapelList = currentFaseObj.mapel;
  const results = getUserResultsHistory();
  const isTeacher = state.currentRole === 'teacher';

  container.innerHTML = '';
  mapelList.forEach(mapel => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'subject-card';
    card.onclick = () => openTopicListModal(mapel);

    // Hitung materi yang tersedia & yang sudah pernah dimainkan
    const pkgs = state.allQuizzes.filter(q => q.kelas === state.selectedKelas && q.mapelId === mapel.id);
    const available = pkgs.length;
    const st = subjectStarStatus(state.selectedKelas, mapel.id);

    let countText = available > 0 ? `${available} materi` : 'Latihan umum';
    if (!isTeacher && st.max > 0 && st.have > 0) countText = `⭐ ${st.have}/${st.max} bintang`;
    card.setAttribute('aria-label', `${mapel.nama}, ${countText}`);

    card.innerHTML = `
      <span class="subject-icon-box" style="background: ${mapel.warna}18; color: ${mapel.warna}" aria-hidden="true">
        ${mapel.icon}
      </span>
      <span class="subject-name">${mapel.nama}</span>
      <span class="subject-count${!isTeacher && st.have > 0 ? ' is-progress' : ''}">${countText}</span>
      ${!isTeacher && st.max > 0 && st.have === st.max ? '<span class="subject-done-badge" aria-hidden="true">👑</span>' : ''}
      ${!isTeacher && st.max > 0 ? `<span class="subject-star-bar" aria-hidden="true"><span style="width:${Math.round((st.have / st.max) * 100)}%"></span></span>` : ''}
    `;
    container.appendChild(card);
  });
}

/** Kuis yang disarankan: materi yang belum pernah dimainkan, lalu yang nilainya paling rendah. */
function getRecommendedQuiz() {
  const grade = state.selectedKelas || 1;
  const fase = KURIKULUM_STRUCTURE[state.activeFase] || KURIKULUM_STRUCTURE.faseA;
  const mapelOrder = fase.mapel.map(m => m.id);
  const results = getUserResultsHistory();
  const pkgs = state.allQuizzes
    .filter(q => q.kelas === grade && Array.isArray(q.soal) && q.soal.length > 0 && mapelOrder.includes(q.mapelId))
    .map(pkg => ({ pkg, best: getBestScoreFor(pkg, results) }));
  if (pkgs.length === 0) return null;

  // Utamakan Matematika & Bahasa Indonesia untuk pemain baru, lalu urutan mapel
  const priority = id => (id === 'matematika' ? 0 : (id === 'bindonesia' ? 1 : 2 + mapelOrder.indexOf(id)));
  const unplayed = pkgs.filter(x => x.best === null)
    .sort((a, b) => priority(a.pkg.mapelId) - priority(b.pkg.mapelId));
  if (unplayed.length) return unplayed[0].pkg;
  return pkgs.sort((a, b) => a.best - b.best)[0].pkg;
}

function updateHeroRecommendation() {
  const hint = document.getElementById('hero-recommend-hint');
  const btn = document.getElementById('btn-hero-play');
  if (!hint || !btn) return;
  if (state.currentRole === 'teacher') {
    btn.style.display = 'none';
    hint.style.display = 'none';
    return;
  }
  btn.style.display = '';
  hint.style.display = '';
  const rec = getRecommendedQuiz();
  state.recommendedQuizId = rec ? rec.id : null;
  hint.textContent = rec ? `${rec.mapelNama} · ${rec.judulMateri}` : 'Pilih pelajaran di bawah';
  btn.title = rec ? `Mainkan: ${rec.mapelNama} — ${rec.judulMateri}` : 'Pilih pelajaran';
}

function startQuickQuiz() {
  if (state.currentRole === 'teacher') {
    showToast('Mode Guru: kuis hanya untuk siswa.');
    return;
  }
  playTone('click');
  const rec = state.recommendedQuizId
    ? state.allQuizzes.find(q => q.id === state.recommendedQuizId)
    : getRecommendedQuiz();
  if (rec) {
    startQuizSession(rec.id);
    return;
  }
  // Cadangan: buka daftar materi Matematika
  const currentFaseObj = KURIKULUM_STRUCTURE[state.activeFase] || KURIKULUM_STRUCTURE.faseA;
  const targetMapel = currentFaseObj.mapel.find(m => m.id === 'matematika') || currentFaseObj.mapel[0];
  openTopicListModal(targetMapel);
}

function retryCurrentQuiz() {
  const res = state.currentReviewResult;
  const id = res ? (res.quizPackageId || res.id) : '';
  // Kuis khusus (ujian / golden) tidak diulang dari sini
  if (res && (res.jenis === 'ujian' || res.jenis === 'golden')) {
    switchPage('view-dashboard');
    return;
  }
  if (res && res.jenis === 'ulang') {
    startReviewSession();
    return;
  }
  startQuizSession(id);
}

function openTopicListModal(mapel) {
  playTone('click');
  const modal = document.getElementById('modal-topics');
  const title = document.getElementById('topics-modal-title');
  const listContainer = document.getElementById('topics-list-container');

  title.innerHTML = `${mapel.icon} ${mapel.nama} (Kelas ${state.selectedKelas})`;
  listContainer.innerHTML = '';

  // Filter quizzes matching current class and subject
  let matchedQuizzes = state.allQuizzes.filter(q => q.kelas === state.selectedKelas && q.mapelId === mapel.id);

  // If no specific quiz exists for this subject yet, offer default fallback or auto-generate
  if (matchedQuizzes.length === 0) {
    const autoPkg = {
      id: `auto-${mapel.id}-k${state.selectedKelas}`,
      kelas: state.selectedKelas,
      fase: state.activeFase,
      mapelId: mapel.id,
      mapelNama: mapel.nama,
      judulMateri: `Materi Pokok ${mapel.nama} Kelas ${state.selectedKelas}`,
      deskripsi: `Latihan pemahaman konsep capaian pembelajaran ${mapel.nama} Kurikulum Merdeka untuk Kelas ${state.selectedKelas} SD.`,
      soal: generateFallbackQuestions(mapel, state.selectedKelas)
    };
    state.allQuizzes.push(autoPkg);
    matchedQuizzes = [autoPkg];
  }

  matchedQuizzes.forEach(quizPkg => {
    const item = document.createElement('div');
    item.className = 'topic-card';

    // Nilai terbaik & bintang pemain untuk materi ini
    const bestScore = getBestScoreFor(quizPkg);
    const stars = getStars(quizPkg.id);

    item.innerHTML = `
      <div class="topic-info">
        ${state.currentRole === 'teacher' ? '' : `<div class="topic-stars" aria-label="${stars} dari 3 bintang">${starIcons(stars)}</div>`}
        <h4>${quizPkg.judulMateri}</h4>
        <p>${quizPkg.deskripsi}</p>
        <div class="topic-meta">
          <span class="topic-badge-pill topic-pill-info">${state.currentRole === 'teacher' ? `${quizPkg.soal ? quizPkg.soal.length : 10} soal di bank` : `${sessionSizeFor(quizPkg, 'reguler')} soal • beda tiap main`}</span>
          ${bestScore !== null ? `<span class="topic-badge-pill topic-pill-done">Nilai terbaik: ${bestScore} ⭐</span>` : '<span class="topic-badge-pill topic-pill-new">Belum dimainkan</span>'}
        </div>
      </div>
      ${state.currentRole === 'teacher'
        ? `<button type="button" class="btn-play-topic" style="background: var(--secondary); color: white;" onclick="openTeacherPreviewModal('${quizPkg.id}')">👁️ Lihat Soal &amp; Kunci</button>`
        : `<button type="button" class="btn-play-topic" onclick="startQuizSession('${quizPkg.id}')">${bestScore !== null ? 'Main Lagi 🔄' : 'Main 🎮'}</button>`
      }
    `;
    listContainer.appendChild(item);
  });

  modal.classList.add('show');
}

// Generate sensible educational fallback pool of 20 questions for any subject lacking static bundle
function generateFallbackQuestions(mapel, grade) {
  const list = [];
  const concepts = [
    { p: `Pemahaman capaian pembelajaran mata pelajaran ${mapel.nama} untuk kelas ${grade} SD. Manakah sikap belajar yang paling tepat dan bijak?`, c: `Mempelajari materi ${mapel.nama} dengan tertib, antusias, dan sungguh-sungguh`, w: [`Mengabaikan tugas sekolah dan bermain tanpa istirahat`, `Mencontek jawaban teman saat ulangan`, `Menyerah ketika menemui soal yang agak menantang`], b: `Belajar dengan tekun dan disiplin adalah sikap terpuji yang diajarkan pada mata pelajaran ${mapel.nama}.` },
    { p: `Saat berdiskusi kelompok tentang materi ${mapel.nama}, hal baik yang harus dilakukan adalah...`, c: `Mendengarkan pendapat teman dan saling menghargai`, w: [`Memaksakan kehendak sendiri`, `Mengejek teman yang belum paham`, `Bermain sendiri dan tidak ikut berdiskusi`], b: `Kerja sama dan saling menghormati pendapat mencerminkan profil pelajar yang bijaksana.` },
    { p: `Manfaat utama kita mempelajari ${mapel.nama} dalam kehidupan sehari-hari adalah...`, c: `Menambah wawasan dan membentuk budi pekerti yang baik`, w: [`Agar bisa pamer kepada teman lain`, `Hanya untuk mendapatkan nilai ujian`, `Supaya bisa menghukum teman yang salah`], b: `Ilmu yang dipelajari bermanfaat untuk diterapkan dalam kebaikan hidup sehari-hari.` },
    { p: `Jika menemukan materi ${mapel.nama} yang belum dipahami di kelas, tindakan terbaik adalah...`, c: `Bertanya dengan sopan kepada guru atau orang tua`, w: [`Menangis dan tidak mau masuk sekolah lagi`, `Menyembunyikan buku pelajaran`, `Menyalahkan teman sebangku`], b: `Bertanya kepada guru saat belum paham adalah langkah cerdas untuk menguasai ilmu.` },
    { p: `Sebelum memulai kegiatan belajar ${mapel.nama}, kita sebaiknya membiasakan diri untuk...`, c: `Berdoa dengan khusyuk memohon kelancaran ilmu`, w: [`Mengobrol keras di dalam kelas`, `Makan makanan ringan di meja guru`, `Bermain kejar-kejaran di lorong`], b: `Berdoa sebelum belajar membuka hati dan pikiran agar ilmu mudah diserap.` },
    { p: `Ketika tugas latihan ${mapel.nama} selesai dikerjakan, sikap cermat yang perlu dilakukan adalah...`, c: `Memeriksa kembali jawaban dengan teliti sebelum dikumpulkan`, w: [`Langsung keluar kelas tanpa izin`, `Merobek halaman buku latihan`, `Membuang pensil ke tempat sampah`], b: `Memeriksa ulang jawaban melatih ketelitian dan tanggung jawab diri.` },
    { p: `Nilai luhur yang dapat kita teladani dari kegiatan belajar ${mapel.nama} adalah...`, c: `Kejujuran, kemandirian, dan semangat pantang menyerah`, w: [`Kecurangan dan kemalasan`, `Sikap sombong dan egois`, `Menggantungkan tugas pada orang lain`], b: `Kejujuran dan kemandirian adalah kunci keberhasilan setiap pelajar cerdas.` },
    { p: `Bagaimana cara merawat buku panduan ${mapel.nama} agar tetap bersih dan awet?`, c: `Menyampulnya dengan rapi dan menyimpannya di tas sekolah`, w: [`Mencoret-coret lembaran dengan spidol sembarangan`, `Melipat dan meremas halaman buku`, `Membiarkannya basah terkena air`], b: `Menjaga kebersihan buku pelajaran mencerminkan rasa syukur dan kerapian.` },
    { p: `Sikap yang tepat saat teman sedang mempresentasikan tugas ${mapel.nama} di depan kelas adalah...`, c: `Menyimak dengan tenang dan memberikan tepuk tangan apresiasi`, w: [`Mengejek suaranya yang pelan`, `Tidur di atas meja`, `Menggambar sendiri tanpa memperhatikan`], b: `Menghargai presentasi teman adalah etika berkelas dalam lingkungan belajar.` },
    { p: `Mengapa disiplin waktu dalam mengumpulkan tugas ${mapel.nama} itu penting?`, c: `Melatih kita menjadi pribadi yang bertanggung jawab dan tepat janji`, w: [`Agar tidak ketinggalan bermain game online`, `Hanya agar disukai satu orang`, `Supaya buku tidak menjadi berat`], b: `Disiplin waktu membangun kebiasaan sukses sejak usia dini di sekolah dasar.` },
    { p: `Penerapan nilai Pancasila yang selaras dengan pembelajaran ${mapel.nama} di kelas adalah...`, c: `Bergotong royong menjaga kebersihan dan ketertiban ruang kelas`, w: [`Memilih-milih teman hanya yang kaya`, `Menolak berbagi alat tulis saat darurat`, `Mengotori dinding sekolah`], b: `Gotong royong adalah pengamalan sila Pancasila yang mempererat persaudaraan.` },
    { p: `Saat menghadapi asesmen atau ulangan ${mapel.nama}, hal terpenting yang harus dijaga adalah...`, c: `Integritas dan kejujuran dalam menjawab seluruh pertanyaan`, w: [`Kecepatan melirik lembar jawaban teman`, `Membawa contekan ke ruang kelas`, `Menebak acak tanpa membaca soal`], b: `Kejujuran nilai lebih mulia daripada sekadar angka tinggi hasil curang.` },
    { p: `Jika mendapatkan nilai yang belum maksimal pada pelajaran ${mapel.nama}, kita harus...`, c: `Melakukan refleksi diri, belajar lebih giat, dan tidak putus asa`, w: [`Menyalahkan guru yang memberi soal`, `Merobek hasil ulangan`, `Berhenti bersekolah`], b: `Kegagalan adalah tangga menuju keberhasilan bila disikapi dengan tekad kuat.` },
    { p: `Apa yang harus kita lakukan jika ada teman yang kesulitan memahami konsep ${mapel.nama}?`, c: `Membantunya menjelaskan dengan ramah dan sabar`, w: [`Menertawakannya di depan teman lain`, `Menjauhinya karena merasa lebih pintar`, `Mengabaikannya`], b: `Membantu teman belajar memperdalam pemahaman kita sendiri dan menumbuhkan kasih sayang.` },
    { p: `Alat tulis yang tepat untuk membuat catatan materi ${mapel.nama} dengan rapi adalah...`, c: `Buku catatan bergaris dan pulpen atau pensil yang nyaman`, w: [`Batu tulis dan kapur jalanan`, `Punggung tangan teman`, `Meja belajar kelas`], b: `Menggunakan buku catatan menjaga kerapian materi belajar agar mudah dipelajari ulang.` },
    { p: `Manfaat membuat rangkuman ringkas setelah selesai sesi pelajaran ${mapel.nama} adalah...`, c: `Mempermudah mengingat kembali poin-poin penting materi`, w: [`Menghabiskan tinta pulpen dengan cepat`, `Membuat buku menjadi kotor`, `Supaya terlihat sangat sibuk`], b: `Rangkuman membantu otak mengorganisasi informasi penting dengan efektif.` },
    { p: `Rasa ingin tahu yang positif dalam mempelajari ${mapel.nama} ditunjukkan dengan...`, c: `Gemar membaca referensi tambahan dan aktif mengeksplorasi ilmu`, w: [`Mencari tahu gosip pribadi teman`, `Membongkar barang sekolah tanpa izin`, `Mempertanyakan aturan dengan membantah`], b: `Rasa ingin tahu akademis mendorong tumbuhnya kecerdasan dan kreativitas.` },
    { p: `Ketika guru memberikan umpan balik (feedback) pada tugas ${mapel.nama}, sikap kita adalah...`, c: `Menerima dengan lapang dada dan memperbaiki kekurangannya`, w: [`Merasa tersinggung dan marah`, `Mengabaikan catatan guru`, `Membuang tugas tersebut`], b: `Umpan balik dari guru adalah hadiah terbaik untuk meningkatkan mutu diri kita.` },
    { p: `Mengapa kita perlu istirahat yang cukup setelah giat belajar materi ${mapel.nama}?`, c: `Agar otak dan tubuh kembali segar serta siap beraktivitas esok hari`, w: [`Supaya bisa begadang semalaman menonton televisi`, `Agar bisa melupakan semua pelajaran`, `Supaya tidak perlu bangun pagi`], b: `Istirahat yang cukup membantu konsolidasi memori otak secara optimal.` },
    { p: `Cita-cita mulia yang dapat kita capai dengan tekun menguasai ilmu ${mapel.nama} adalah...`, c: `Menjadi generasi penerus bangsa yang bermanfaat bagi masyarakat`, w: [`Menjadi orang sombong yang berkuasa sewenang-wenang`, `Mengumpulkan harta tanpa peduli orang lain`, `Mencari popularitas semata`], b: `Ilmu yang barokah adalah ilmu yang memberi kemaslahatan bagi keluarga, bangsa, dan dunia.` }
  ];

  concepts.forEach((item, idx) => {
    const rawOptions = [item.c, ...item.w];
    const targetIdx = idx % 4;
    const shuffledOptions = [...rawOptions];
    if (targetIdx !== 0) {
      const temp = shuffledOptions[0];
      shuffledOptions[0] = shuffledOptions[targetIdx];
      shuffledOptions[targetIdx] = temp;
    }
    list.push({
      id: `fb-${mapel.id}-${grade}-${idx + 1}`,
      pertanyaan: `Soal ${idx + 1}: ${item.p}`,
      pilihan: shuffledOptions,
      jawabanBenar: targetIdx,
      pembahasan: item.b,
      kesulitan: idx < 7 ? 'mudah' : (idx < 14 ? 'sedang' : 'tantangan')
    });
  });

  return list;
}

// ==========================================================================
// 9. QUIZ ARENA ENGINE (SINGLE QUESTION PER SCREEN)
// ==========================================================================

function getSeenQuestionIds(quizId) {
  try {
    const raw = localStorage.getItem(APP_STORAGE_KEYS.SEEN_QUESTIONS);
    if (!raw) return [];
    const obj = JSON.parse(raw);
    return Array.isArray(obj[quizId]) ? obj[quizId] : [];
  } catch (e) {
    return [];
  }
}

function saveSeenQuestionIds(quizId, newSeenIds) {
  try {
    let obj = {};
    const raw = localStorage.getItem(APP_STORAGE_KEYS.SEEN_QUESTIONS);
    if (raw) {
      try { obj = JSON.parse(raw); } catch (e) { obj = {}; }
    }
    obj[quizId] = newSeenIds;
    localStorage.setItem(APP_STORAGE_KEYS.SEEN_QUESTIONS, JSON.stringify(obj));
  } catch (e) {
    console.error('Gagal menyimpan seen questions', e);
  }
}

function fisherYatesShuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function cleanChoiceText(text) {
  if (typeof text !== 'string') return text;
  // Hanya bersihkan petunjuk kunci jawaban yang tidak disengaja tanpa merusak pecahan atau kurung matematika
  return text.replace(/\s*\((?:kunci(?:\s*jawaban)?|benar|jawaban\s*benar)\)/gi, '').trim();
}

/**
 * Smart Option & Answer Key Shuffler (Fisher-Yates)
 * Mengacak urutan 4 opsi jawaban secara dinamis pada setiap sesi kuis
 * dan memperbarui indeks `jawabanBenar` agar anak tidak dapat menebak pola pilihan jawaban.
 */
function shuffleQuestionOptions(q, forceDifferentPosition = false) {
  if (!q || !Array.isArray(q.pilihan) || q.pilihan.length <= 1) {
    return { ...q };
  }
  const originalCorrectRaw = q.pilihan[q.jawabanBenar];
  const cleanedCorrect = cleanChoiceText(originalCorrectRaw);

  let opts = q.pilihan.map(opt => cleanChoiceText(opt));
  let newCorrectIndex = -1;
  let attempts = 0;

  do {
    opts = fisherYatesShuffle(opts);
    newCorrectIndex = opts.indexOf(cleanedCorrect);
    attempts++;
  } while (forceDifferentPosition && opts.length > 1 && newCorrectIndex === q.jawabanBenar && attempts < 15);

  return {
    ...q,
    pilihan: opts,
    jawabanBenar: newCorrectIndex >= 0 ? newCorrectIndex : 0
  };
}

/**
 * Pemilih Soal Acak Tanpa Pengulangan
 * - Mengambil 10 soal ACAK dari soal yang belum pernah dimainkan di paket ini,
 *   jadi setiap main ulang isinya berbeda.
 * - Soal baru terulang setelah semua soal di paket pernah keluar.
 * - Urutan tampil tetap dari mudah → sedang → tantangan agar anak tidak langsung kaget.
 * - Pilihan jawaban (A, B, C, D) juga diacak di setiap sesi.
 */
const URUTAN_TINGKAT = { mudah: 0, sedang: 1, tantangan: 2 };

function sampleQuizQuestions(quizPkg, targetCount = 10) {
  if (!quizPkg || !Array.isArray(quizPkg.soal) || quizPkg.soal.length === 0) {
    return [];
  }

  const allQuestions = [...quizPkg.soal];
  const count = Math.min(targetCount, allQuestions.length);
  const posisiAsli = new Map(allQuestions.map((q, i) => [q.id, i]));
  const urutkanMudahKeSulit = list => list.sort((a, b) =>
    ((URUTAN_TINGKAT[a.kesulitan] ?? 1) - (URUTAN_TINGKAT[b.kesulitan] ?? 1)) ||
    (posisiAsli.get(a.id) - posisiAsli.get(b.id))
  );

  if (allQuestions.length <= count) {
    return urutkanMudahKeSulit(allQuestions).map(q => shuffleQuestionOptions(q));
  }

  const quizId = quizPkg.id;
  const seenIds = new Set(getSeenQuestionIds(quizId));
  const unseen = fisherYatesShuffle(allQuestions.filter(q => !seenIds.has(q.id)));
  const seen = fisherYatesShuffle(allQuestions.filter(q => seenIds.has(q.id)));

  let chosen;
  let nextSeenIds;
  if (unseen.length >= count) {
    // Pilih sesuai kemampuan: banyak bintang → lebih banyak soal sedang/tantangan
    const starsNow = typeof getStars === 'function' ? getStars(quizId) : 1;
    chosen = typeof weightedPick === 'function'
      ? weightedPick(unseen, count, q => difficultyWeight(q, starsNow))
      : unseen.slice(0, count);
    nextSeenIds = [...seenIds, ...chosen.map(q => q.id)];
  } else {
    // Sisa soal baru kurang dari 10: habiskan sisanya, tambah soal lama secara acak, lalu mulai putaran baru
    chosen = [...unseen, ...seen.slice(0, count - unseen.length)];
    nextSeenIds = chosen.map(q => q.id);
  }

  saveSeenQuestionIds(quizId, nextSeenIds);
  return urutkanMudahKeSulit(chosen).map(q => shuffleQuestionOptions(q));
}

function shuffleQuizQuestions(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return [];
  return [...questions];
}

function startQuizSession(quizIdOrPkg, opts = {}) {
  const passedPkg = (quizIdOrPkg && typeof quizIdOrPkg === 'object') ? quizIdOrPkg : null;
  const quizId = passedPkg ? passedPkg.id : quizIdOrPkg;
  if (state.currentRole === 'teacher') {
    showToast('👨‍🏫 Mode Guru Aktif: Anda tidak dapat bermain kuis siswa. Menampilkan pratinjau soal...');
    if (!passedPkg) openTeacherPreviewModal(quizId);
    return;
  }

  let quizPkg = passedPkg || state.allQuizzes.find(q => q.id === quizId);

  // If not found directly, check if quizId comes from review result
  if (!quizPkg && state.currentReviewResult) {
    if (state.currentReviewResult.quizPackageId) {
      quizPkg = state.allQuizzes.find(q => q.id === state.currentReviewResult.quizPackageId);
    }
    if (!quizPkg && state.currentReviewResult.soalData) {
      quizPkg = {
        id: state.currentReviewResult.quizPackageId || quizId,
        kelas: state.currentReviewResult.kelas,
        mapelId: state.currentReviewResult.mapelId,
        mapelNama: state.currentReviewResult.mapelNama,
        judulMateri: state.currentReviewResult.materiJudul,
        soal: state.currentReviewResult.soalData
      };
    }
  }

  if (!quizPkg) {
    // Dynamically resolve subject based on quizId or current active context
    let resolvedMapel = null;
    let resolvedGrade = state.selectedKelas || 1;
    for (const faseKey of ['faseA', 'faseB', 'faseC']) {
      if (KURIKULUM_STRUCTURE[faseKey] && KURIKULUM_STRUCTURE[faseKey].mapel) {
        const found = KURIKULUM_STRUCTURE[faseKey].mapel.find(m => quizId && quizId.includes(m.id));
        if (found) {
          resolvedMapel = found;
          break;
        }
      }
    }
    if (!resolvedMapel) {
      const curFaseObj = KURIKULUM_STRUCTURE[state.activeFase] || KURIKULUM_STRUCTURE.faseA;
      resolvedMapel = curFaseObj.mapel[0] || { id: 'matematika', nama: 'Matematika' };
    }
    quizPkg = {
      id: quizId,
      kelas: resolvedGrade,
      mapelId: resolvedMapel.id,
      mapelNama: resolvedMapel.nama,
      judulMateri: `Materi Pokok ${resolvedMapel.nama} Kelas ${resolvedGrade}`,
      deskripsi: `Latihan konsep capaian pembelajaran ${resolvedMapel.nama} Kurikulum Merdeka.`,
      soal: generateFallbackQuestions(resolvedMapel, resolvedGrade)
    };
    state.allQuizzes.push(quizPkg);
  }

  // Soal acak tanpa pengulangan, jumlah sesuai kelas, sebagian jadi soal ketik angka / benar-salah
  const kind = opts.kind || 'reguler';
  const size = sessionSizeFor(quizPkg, kind);
  const sampled = kind === 'ulang'
    ? quizPkg.soal.map(q => shuffleQuestionOptions(q))
    : sampleQuizQuestions(quizPkg, size);
  const sessionPackage = {
    ...quizPkg,
    soal: decorateQuestions(sampled, quizPkg, kind)
  };

  // Close topic modal if open
  const modalTopics = document.getElementById('modal-topics');
  if (modalTopics) modalTopics.classList.remove('show');

  state.currentQuizSession = initGameSession({
    package: sessionPackage,
    currentIndex: 0,
    answers: [],
    startTime: Date.now(),
    score: 0,
    timerSeconds: state.settings.timerMode === 'cepat' ? 20 : (state.settings.timerMode === 'tantangan' ? 45 : 0),
    timerInterval: null,
    answeredCurrent: false
  }, kind, { taskId: opts.taskId || null, challenge: opts.challenge || null });

  switchPage('view-quiz-arena');
  renderCurrentQuestion();
  startQuizTimer();
}

function startQuizTimer() {
  const timerPill = document.getElementById('quiz-timer-pill');
  if (!timerPill) return;

  const sess = state.currentQuizSession;
  if (!sess) return;

  if (sess.timerInterval) {
    clearInterval(sess.timerInterval);
  }

  // Ronde perbaikan & Latihan Ulang: santai, tanpa jam
  if (sess.phase === 'fix' || sess.kind === 'ulang') {
    timerPill.className = 'timer-pill is-hidden';
    timerPill.setAttribute('aria-hidden', 'true');
    return;
  }

  // Cek apakah sesi ini adalah kuis tantangan khusus (Golden Challenge = 30s, Promotion Exam = 45s)
  const isSpecialCountdown = Boolean(sess.isGoldenChallenge || sess.isPromotionExam);

  if (!isSpecialCountdown && state.settings.timerMode === 'santai') {
    // Mode Santai reguler counts UP (Stopwatch)
    sess.timerSeconds = 0;
    // Anak Kelas 1–2 tidak perlu melihat jam berjalan (mengurangi rasa terburu-buru)
    const hideClock = (sess.package && sess.package.kelas ? sess.package.kelas : state.selectedKelas) <= 2;
    timerPill.className = hideClock ? 'timer-pill is-hidden' : 'timer-pill';
    timerPill.setAttribute('aria-hidden', hideClock ? 'true' : 'false');
    timerPill.innerHTML = `⏱️ <span id="timer-val">00:00</span>`;

    sess.timerInterval = setInterval(() => {
      sess.timerSeconds++;
      const mins = Math.floor(sess.timerSeconds / 60).toString().padStart(2, '0');
      const secs = (sess.timerSeconds % 60).toString().padStart(2, '0');
      const el = document.getElementById('timer-val');
      if (el) el.textContent = `${mins}:${secs}`;
    }, 1000);

  } else {
    // Hitung mundur waktu per soal
    let totalDuration = 45;
    if (sess.isGoldenChallenge) {
      totalDuration = 30; // Golden Challenge: 30 detik per butir soal
    } else if (sess.isPromotionExam) {
      totalDuration = 45; // Ujian Kenaikan Kelas: 45 detik per butir soal
    } else if (state.settings.timerMode === 'cepat') {
      totalDuration = 20; // Mode Cepat reguler: 20 detik
    } else {
      totalDuration = 45; // Mode Tantangan reguler: 45 detik
    }

    sess.timerSeconds = totalDuration;
    timerPill.className = 'timer-pill';
    timerPill.setAttribute('aria-hidden', 'false');
    timerPill.innerHTML = `⏳ <span id="timer-val">${totalDuration}s</span>`;

    sess.timerInterval = setInterval(() => {
      sess.timerSeconds--;
      const sec = sess.timerSeconds;
      timerPill.innerHTML = `⏳ <span id="timer-val">${sec}s</span>`;

      if (sec <= 5) {
        timerPill.className = 'timer-pill danger';
      } else if (sec <= 10) {
        timerPill.className = 'timer-pill warning';
      } else {
        timerPill.className = 'timer-pill';
      }

      if (sec <= 0) {
        clearInterval(sess.timerInterval);
        handleTimeUp();
      }
    }, 1000);
  }
}

function handleTimeUp() {
  const sess = state.currentQuizSession;
  if (!sess || sess.answeredCurrent) return;
  sess.answeredCurrent = true;
  playTone('wrong');

  const q = sess.package.soal[sess.currentIndex];

  sess.answers.push({
    soalId: q.id,
    dipilih: -1,
    status: 'waktu-habis',
    jawabanBenar: q.jawabanBenar,
    tipe: q.tipe || 'pg'
  });
  recordMistake(q, sess.package);

  // Show timeout feedback
  const feedbackBox = document.getElementById('quiz-feedback-box');
  const fbTitle = document.getElementById('feedback-title');
  const fbText = document.getElementById('feedback-text');
  const fbIcon = document.getElementById('feedback-icon');

  fbIcon.textContent = '⏰';
  fbTitle.textContent = 'Yah, waktunya habis!';
  fbTitle.style.color = '';
  fbText.textContent = `Jawaban yang tepat adalah "${q.pilihan[q.jawabanBenar]}". ${q.pembahasan || ''}`;
  feedbackBox.classList.remove('is-correct', 'is-wrong');
  feedbackBox.classList.add('show', 'is-wrong');

  sess.combo = 0;
  renderQuizDots();
  updateComboBadge();
  setBuddyMood('sad', 'Tidak apa-apa, soal berikutnya pasti bisa! ⏰');
  document.querySelectorAll('.option-btn').forEach((b, idx) => {
    if (idx === q.jawabanBenar) b.classList.add('correct'); else b.classList.add('dimmed');
  });
  document.querySelectorAll('.numpad-key, .tf-btn').forEach(b => { b.disabled = true; });
  updateNextButtonLabel();
  updateHintButton();

  updateQuizProgress(true);
  if (!q.tipe || q.tipe === 'pg') scrollCorrectOptionIntoView(q.jawabanBenar);
  else scrollElementAboveSheet(document.querySelector('#quiz-options-grid .numpad-card, #quiz-options-grid .tf-card'));

  // Disable all options
  document.querySelectorAll('.option-btn').forEach(b => b.disabled = true);
}

/** Bar kemajuan dihitung dari soal yang SUDAH dijawab, bukan nomor soal. */
function updateQuizProgress(answeredCurrent) {
  const sess = state.currentQuizSession;
  if (!sess) return;
  const total = sess.mainCount || sess.package.soal.length;
  const done = Math.min(total, sess.currentIndex + (answeredCurrent ? 1 : 0));
  const pct = Math.round((done / total) * 100);
  const progPctLabel = document.getElementById('quiz-progress-pct');
  const progFill = document.getElementById('quiz-progress-fill');
  if (progPctLabel) progPctLabel.textContent = sess.phase === 'fix' ? '💪' : `${pct}%`;
  if (progFill) progFill.style.width = `${sess.phase === 'fix' ? 100 : pct}%`;
}

function renderCurrentQuestion() {
  const sess = state.currentQuizSession;
  if (!sess) return;

  sess.answeredCurrent = false;
  const q = sess.package.soal[sess.currentIndex];
  const total = sess.mainCount || sess.package.soal.length;
  const qNum = sess.currentIndex + 1;
  const tipe = q.tipe || 'pg';

  // Update progress headers
  const numLabel = document.getElementById('quiz-question-number');
  const qMetaBadge = document.getElementById('question-badge-info');
  const ptsLabel = document.getElementById('question-points-label');

  if (numLabel) {
    numLabel.textContent = sess.phase === 'fix'
      ? `Perbaikan ${qNum - sess.mainCount} dari ${sess.package.soal.length - sess.mainCount}`
      : `Soal ${qNum} dari ${total}`;
  }
  updateQuizProgress(false);
  const tingkatLabel = { mudah: 'Mudah', sedang: 'Sedang', tantangan: 'Tantangan' }[q.kesulitan] || 'Sedang';
  const tipeLabel = tipe === 'angka' ? ' • Ketik Angka' : (tipe === 'bs' ? ' • Benar/Salah' : '');
  if (qMetaBadge) qMetaBadge.textContent = `${sess.package.mapelNama} • ${tingkatLabel}${tipeLabel}`;
  if (ptsLabel) ptsLabel.textContent = sess.phase === 'fix' ? `+${GAME_RULES.FIX_XP} Poin` : '+10 Poin';

  renderQuizDots();
  updateComboBadge();

  // Teman belajar: petunjuk khusus di soal pertama kali main & jenis soal baru
  let buddyLine = pickRandom(BUDDY_LINES.idle);
  if (sess.phase === 'fix') buddyLine = 'Ayo coba lagi soal ini. Kamu pasti bisa sekarang! 💪';
  else if (tipe === 'angka') buddyLine = 'Ketik jawabanmu pakai tombol angka, lalu tekan Jawab ✓';
  else if (tipe === 'bs') buddyLine = 'Apakah jawaban itu benar? Pilih ✓ Benar atau ✗ Salah.';
  else if (sess.firstEver && sess.currentIndex === 0) buddyLine = 'Halo! Baca soalnya, lalu ketuk jawaban yang menurutmu benar ya! 👆';
  setBuddyMood('idle', buddyLine);

  // Question statement
  const qTextEl = document.getElementById('quiz-question-text');
  if (qTextEl) qTextEl.textContent = q.pertanyaan;

  const optionsGrid = document.getElementById('quiz-options-grid');
  optionsGrid.innerHTML = '';
  optionsGrid.classList.remove('typed-mode');
  optionsGrid._numpadPress = null;

  if (tipe === 'angka') {
    renderNumberInput(q, optionsGrid);
  } else if (tipe === 'bs') {
    renderTrueFalse(q, optionsGrid);
  } else {
    const letters = ['A', 'B', 'C', 'D'];
    q.pilihan.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `option-btn opt-${idx}`;
      btn.style.animationDelay = `${idx * 0.06}s`;
      btn.innerHTML = `
        <div class="option-letter">${letters[idx]}</div>
        <div class="option-label">${optText}</div>
      `;
      btn.onclick = () => selectOptionAnswer(idx);
      optionsGrid.appendChild(btn);
    });
    // Jawaban pendek ditampilkan 2 kolom seperti tombol game
    const allShort = q.pilihan.every(t => String(t).length <= 16);
    optionsGrid.classList.toggle('compact', allShort);
  }

  // Reset feedback box
  const feedbackBox = document.getElementById('quiz-feedback-box');
  if (feedbackBox) feedbackBox.classList.remove('show');
  updateHintButton();

  // Waktu mulai membaca (untuk aturan "terlalu cepat")
  sess.qShownAt = Date.now();

  // Kelas 1–2: soal DAN pilihan jawabannya dibacakan
  if (state.settings.tts && (sess.package.kelas || state.selectedKelas) <= 2) {
    setTimeout(() => speakQuestionWithOptions(q), 400);
  }
}

function selectOptionAnswer(choiceIndex) {
  if (state.currentRole === 'teacher') {
    showToast('Akses Dibatasi: Mode Guru tidak dapat memilih jawaban.');
    return;
  }

  const sess = state.currentQuizSession;
  if (!sess || sess.answeredCurrent) return;

  const q = sess.package.soal[sess.currentIndex];
  const isCorrect = choiceIndex === q.jawabanBenar;
  const optionButtons = document.querySelectorAll('.option-btn');

  // Kelas 1–2: kesempatan kedua sebelum jawaban benar ditunjukkan
  const canRetry = sess.secondChance && sess.phase === 'main' && !sess.triedOnce[sess.currentIndex] &&
    q.pilihan.filter((_, i) => !optionButtons[i] || !optionButtons[i].disabled).length > 2;
  if (!isCorrect && canRetry) {
    sess.triedOnce[sess.currentIndex] = true;
    const btn = optionButtons[choiceIndex];
    if (btn) {
      btn.classList.add('wrong', 'try-again');
      btn.disabled = true;
    }
    stopSpeech();
    playTone('wrong');
    setBuddyMood('sad', 'Hampir! Coba sekali lagi ya 💪');
    if (state.settings.tts) setTimeout(() => speakText('Hampir! Coba sekali lagi.'), 300);
    updateHintButton();
    return;
  }

  // Highlight options
  optionButtons.forEach((btn, idx) => {
    btn.disabled = true;
    btn.classList.remove('try-again');
    if (idx === q.jawabanBenar) {
      btn.classList.add('correct');
    } else if (idx === choiceIndex && !isCorrect) {
      btn.classList.add('wrong');
    } else if (!btn.classList.contains('wrong')) {
      btn.classList.add('dimmed');
    }
  });

  resolveAnswer(isCorrect, { dipilih: choiceIndex, anchor: optionButtons[choiceIndex] });
}

/**
 * Bagian bersama untuk semua jenis soal (pilihan ganda, ketik angka, benar/salah):
 * mencatat jawaban, poin, combo, Latihan Ulang, maskot, dan lembar pembahasan.
 */
function resolveAnswer(isCorrect, info = {}) {
  const sess = state.currentQuizSession;
  if (!sess) return;
  sess.answeredCurrent = true;
  stopSpeech();

  // Jam berhenti saat pembahasan tampil agar anak bisa membaca dengan tenang
  if (sess.timerInterval) {
    clearInterval(sess.timerInterval);
    sess.timerInterval = null;
  }

  const q = sess.package.soal[sess.currentIndex];
  const ms = Date.now() - (sess.qShownAt || Date.now());
  const tipe = q.tipe || 'pg';
  let pts = 0;
  let fastNote = false;

  if (sess.phase === 'fix') {
    sess.fixAnswers.push({ soalId: q.id, status: isCorrect ? 'benar' : 'salah' });
    pts = isCorrect ? GAME_RULES.FIX_XP : 0;
    if (isCorrect) playTone('correct'); else playTone('wrong');
  } else {
    const answer = {
      soalId: q.id,
      dipilih: typeof info.dipilih === 'number' ? info.dipilih : -1,
      status: isCorrect ? 'benar' : 'salah',
      jawabanBenar: q.jawabanBenar,
      tipe,
      ms
    };
    if (info.jawabanTeks) answer.jawabanTeks = info.jawabanTeks;
    if (isCorrect && sess.triedOnce[sess.currentIndex]) answer.percobaan = 2;
    if (isCorrect && q._hinted) answer.bantuan = true;
    if (isCorrect && ms < GAME_RULES.FAST_MS && answer.percobaan !== 2) {
      answer.cepat = true;
      fastNote = true;
    }
    sess.answers.push(answer);
    pts = !isCorrect || answer.cepat ? 0 : (answer.percobaan === 2 || answer.bantuan ? 5 : 10);

    if (isCorrect) {
      sess.score += pts;
      sess.combo = (sess.combo || 0) + 1;
      sess.bestCombo = Math.max(sess.bestCombo || 0, sess.combo);
      playTone('correct');
      if (sess.combo >= 3) playTone('combo');
      recordCorrectForMistake(q.id);
    } else {
      sess.combo = 0;
      playTone('wrong');
      recordMistake(q, sess.package);
    }
  }

  // Reaksi visual untuk anak: bintang melayang, maskot bereaksi, jejak bintang
  renderQuizDots();
  updateComboBadge();
  const anchor = info.anchor || document.querySelector('#quiz-options-grid .numpad-display, #quiz-options-grid .tf-btn.correct, .question-box');
  if (isCorrect) {
    if (pts > 0) spawnFloatingReward(anchor, sess.combo >= 3 && sess.phase !== 'fix' ? `🔥 +${pts}` : `⭐ +${pts}`);
    setBuddyMood('happy', sess.phase !== 'fix' && sess.combo >= 3
      ? `Wow, ${sess.combo}x benar berturut-turut! Kamu jagoan! 🔥`
      : pickRandom(BUDDY_LINES.correct));
    if (sess.combo > 0 && sess.combo % 5 === 0 && sess.phase !== 'fix') launchConfetti();
  } else {
    setBuddyMood('sad', pickRandom(BUDDY_LINES.wrong));
  }
  praiseVoice(isCorrect);

  // Lembar pembahasan
  const feedbackBox = document.getElementById('quiz-feedback-box');
  const fbIcon = document.getElementById('feedback-icon');
  const fbTitle = document.getElementById('feedback-title');
  const fbText = document.getElementById('feedback-text');
  const correctText = q.pilihan[q.jawabanBenar];

  if (isCorrect) {
    fbIcon.textContent = fastNote ? '⚡' : pickRandom(['🎉', '🌟', '🥳', '👏', '🏅']);
    fbTitle.textContent = fastNote ? 'Benar, tapi cepat sekali!' : `${pickRandom(PRAISE_TITLES)}${pts ? ` (+${pts} Poin)` : ''}`;
    fbText.textContent = fastNote
      ? `Lain kali baca soalnya dulu ya. Jawaban secepat ini tidak mendapat poin. ${q.pembahasan || ''}`
      : (q.pembahasan || '');
  } else {
    fbIcon.textContent = '💡';
    fbTitle.textContent = 'Belum tepat, yuk lihat jawabannya';
    if (tipe === 'bs' && q.kandidat === q.jawabanBenar) {
      fbText.textContent = `Sebenarnya "${correctText}" itu BENAR. ${q.pembahasan || ''}`;
    } else {
      fbText.textContent = `Jawaban yang tepat: "${correctText}". ${q.pembahasan || ''}`;
    }
  }
  fbTitle.style.color = '';
  feedbackBox.classList.remove('is-correct', 'is-wrong');
  feedbackBox.classList.add('show', isCorrect ? 'is-correct' : 'is-wrong');

  updateNextButtonLabel();
  updateHintButton();
  updateQuizProgress(true);

  // Pastikan jawaban benar DAN pilihanmu tetap terlihat di atas lembar pembahasan
  if (tipe === 'pg') scrollCorrectOptionIntoView(q.jawabanBenar, typeof info.dipilih === 'number' ? info.dipilih : -1);
  else scrollElementAboveSheet(document.querySelector('#quiz-options-grid .numpad-card, #quiz-options-grid .tf-card'));
}

function canRunFixRound(sess) {
  return ['reguler', 'tugas', 'tantang', 'ulang'].includes(sess.kind);
}

function wrongMainQuestions(sess) {
  const main = sess.package.soal.slice(0, sess.mainCount);
  return main.filter(q => {
    const a = sess.answers.find(x => x.soalId === q.id);
    return !a || a.status !== 'benar';
  });
}

function updateNextButtonLabel() {
  const sess = state.currentQuizSession;
  const nextBtn = document.getElementById('btn-next-question');
  if (!sess || !nextBtn) return;
  let last;
  if (sess.phase === 'fix') last = sess.currentIndex + 1 >= sess.package.soal.length;
  else last = sess.currentIndex + 1 >= sess.mainCount && !(canRunFixRound(sess) && wrongMainQuestions(sess).length);
  nextBtn.innerHTML = last ? 'Lihat Hasilku 🏆' : 'Lanjut ➡️';
}

function nextQuestion() {
  playTone('click');
  const sess = state.currentQuizSession;
  if (!sess) return;

  const goTo = (idx) => {
    sess.currentIndex = idx;
    renderCurrentQuestion();
    startQuizTimer();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (sess.phase === 'fix') {
    if (sess.currentIndex + 1 < sess.package.soal.length) goTo(sess.currentIndex + 1);
    else finishQuizSession();
    return;
  }

  if (sess.currentIndex + 1 < sess.mainCount) {
    goTo(sess.currentIndex + 1);
    return;
  }

  // Selesai soal utama: tawarkan ronde perbaikan untuk soal yang belum tepat
  const wrongs = canRunFixRound(sess) ? wrongMainQuestions(sess) : [];
  if (wrongs.length) {
    const fb = document.getElementById('quiz-feedback-box');
    if (fb) fb.classList.remove('show');
    const modal = document.getElementById('modal-fix-round');
    const txt = document.getElementById('fix-round-text');
    if (txt) txt.textContent = `Ada ${wrongs.length} soal yang tadi belum tepat. Yuk coba sekali lagi! Nilaimu tidak berubah, tapi kamu jadi makin ingat (+${GAME_RULES.FIX_XP} poin per soal).`;
    if (modal) modal.classList.add('show');
    return;
  }
  finishQuizSession();
}

function startFixRound() {
  const sess = state.currentQuizSession;
  const modal = document.getElementById('modal-fix-round');
  if (modal) modal.classList.remove('show');
  if (!sess) return;
  const wrongs = wrongMainQuestions(sess);
  if (!wrongs.length) { finishQuizSession(); return; }
  sess.phase = 'fix';
  const copies = wrongs.map(q => {
    const base = { id: q.id, pertanyaan: q.pertanyaan, pilihan: q.pilihan, jawabanBenar: q.jawabanBenar, pembahasan: q.pembahasan, kesulitan: q.kesulitan };
    return { ...shuffleQuestionOptions(base), tipe: 'pg' };
  });
  sess.package.soal = sess.package.soal.slice(0, sess.mainCount).concat(copies);
  sess.currentIndex = sess.mainCount;
  renderCurrentQuestion();
  startQuizTimer();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function skipFixRound() {
  const modal = document.getElementById('modal-fix-round');
  if (modal) modal.classList.remove('show');
  finishQuizSession();
}

function scrollElementAboveSheet(el) {
  if (!el) return;
  setTimeout(() => {
    const sheet = document.getElementById('quiz-feedback-box');
    const sheetH = sheet ? sheet.getBoundingClientRect().height : 0;
    const r = el.getBoundingClientRect();
    const visibleBottom = window.innerHeight - sheetH - 12;
    if (r.bottom > visibleBottom) {
      window.scrollBy({ top: Math.min(r.bottom - visibleBottom, Math.max(0, r.top - 12)), behavior: 'smooth' });
    }
  }, 380);
}

function confirmExitQuiz() {
  playTone('click');
  const modal = document.getElementById('modal-exit-quiz');
  if (!modal) {
    doExitQuiz();
    return;
  }
  const sess = state.currentQuizSession;
  const answered = sess ? sess.answers.length : 0;
  const total = sess ? sess.package.soal.length : 10;
  const textEl = modal.querySelector('.exit-quiz-text');
  if (textEl) {
    textEl.textContent = answered > 0
      ? `Kamu sudah menjawab ${answered} dari ${total} soal. Kalau keluar sekarang, bintang di kuis ini belum tersimpan.`
      : 'Kuisnya baru mulai, lho! Yakin mau keluar sekarang?';
  }
  modal.classList.add('show');
}

function closeExitQuizModal() {
  playTone('click');
  const modal = document.getElementById('modal-exit-quiz');
  if (modal) modal.classList.remove('show');
}

function doExitQuiz() {
  const modal = document.getElementById('modal-exit-quiz');
  if (modal) modal.classList.remove('show');
  stopSpeech();
  if (state.currentQuizSession && state.currentQuizSession.timerInterval) {
    clearInterval(state.currentQuizSession.timerInterval);
  }
  state.currentQuizSession = null;
  switchPage('view-dashboard');
}

// ==========================================================================
// 9B. KID-FRIENDLY GAME FEEL: MASKOT, COMBO, JEJAK BINTANG, HADIAH MELAYANG
// ==========================================================================
const BUDDY_LINES = {
  idle: [
    'Ayo, kamu pasti bisa! 💪',
    'Baca pelan-pelan ya, lalu pilih jawabanmu.',
    'Aku percaya kamu bisa menjawab ini! ✨',
    'Hmm, soal yang seru! Ayo kita coba!',
    'Fokus ya, bintang menantimu! ⭐',
    'Kalau ragu, ketuk 🔊 untuk mendengar soalnya.'
  ],
  correct: [
    'Yeay! Benar sekali! 🎉',
    'Kamu pintar banget! 🌟',
    'Mantap! Lanjutkan! 🚀',
    'Hore! Satu bintang untukmu! ⭐',
    'Keren! Otakmu hebat! 🧠'
  ],
  wrong: [
    'Tidak apa-apa, kita belajar bersama! 🤗',
    'Hampir benar! Coba lihat penjelasannya ya.',
    'Salah itu biasa, yang penting terus mencoba! 💪',
    'Semangat! Soal berikutnya pasti bisa! 🌈'
  ]
};

const PRAISE_TITLES = ['Hebat, Benar Sekali!', 'Yeay, Kamu Benar!', 'Luar Biasa!', 'Pintar Sekali!', 'Jawaban Jitu!'];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function setBuddyMood(mood, message) {
  const avatarEl = document.getElementById('buddy-avatar');
  const bubbleEl = document.getElementById('buddy-bubble');
  const wrap = document.getElementById('quiz-buddy');
  if (!avatarEl || !bubbleEl || !wrap) return;

  const avatarObj = getAvatarObject(state.user ? state.user.avatar : 'kucing');
  avatarEl.textContent = avatarObj ? avatarObj.emoji : '🐱';
  if (typeof applyAvatarDecor === 'function') applyAvatarDecor(avatarEl, state.user ? state.user.level : 1);
  bubbleEl.textContent = message;

  wrap.classList.remove('mood-idle', 'mood-happy', 'mood-sad');
  // Paksa reflow agar animasi bisa diputar ulang
  void wrap.offsetWidth;
  wrap.classList.add(`mood-${mood}`);
}

function renderQuizDots() {
  const sess = state.currentQuizSession;
  const wrap = document.getElementById('quiz-dots');
  if (!sess || !wrap) return;
  const total = sess.mainCount || sess.package.soal.length;
  let html = '';
  for (let i = 0; i < total; i++) {
    const ans = sess.answers[i];
    let cls = 'dot';
    let icon = '';
    if (ans) {
      if (ans.status === 'benar') { cls += ' done-correct'; icon = '⭐'; }
      else if (ans.status === 'waktu-habis') { cls += ' done-wrong done-timeout'; icon = '⏰'; }
      else { cls += ' done-wrong'; icon = '✗'; }
    } else if (i === sess.currentIndex) {
      cls += ' current';
      icon = `${i + 1}`;
    } else {
      icon = `${i + 1}`;
    }
    html += `<span class="${cls}">${icon}</span>`;
  }
  wrap.innerHTML = html;
}

function updateComboBadge() {
  const el = document.getElementById('quiz-combo');
  const sess = state.currentQuizSession;
  if (!el || !sess) return;
  const combo = sess.combo || 0;
  if (combo >= 2) {
    el.textContent = `🔥 ${combo}x Beruntun!`;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('show', 'pop');
  } else {
    el.textContent = '';
    el.classList.remove('show', 'pop');
  }
}

function scrollCorrectOptionIntoView(correctIdx, chosenIdx = -1) {
  setTimeout(() => {
    const buttons = document.querySelectorAll('.option-btn');
    const targets = [buttons[correctIdx], chosenIdx >= 0 ? buttons[chosenIdx] : null].filter(Boolean);
    const sheet = document.getElementById('quiz-feedback-box');
    if (targets.length === 0) return;
    const sheetH = sheet ? sheet.getBoundingClientRect().height : 0;
    const visibleBottom = window.innerHeight - sheetH - 12;
    const top = Math.min(...targets.map(b => b.getBoundingClientRect().top));
    const bottom = Math.max(...targets.map(b => b.getBoundingClientRect().bottom));
    if (bottom > visibleBottom) {
      // Geser secukupnya agar kedua pilihan terlihat. Bila layar terlalu pendek,
      // utamakan jawaban yang benar (itulah yang perlu dipelajari anak).
      const correctRect = buttons[correctIdx] ? buttons[correctIdx].getBoundingClientRect() : null;
      let delta = bottom - visibleBottom;
      if (delta > top - 12 && correctRect) {
        delta = Math.min(correctRect.bottom - visibleBottom, correctRect.top - 12);
      }
      if (delta > 0) window.scrollBy({ top: delta, behavior: 'smooth' });
    } else if (top < 0) {
      window.scrollBy({ top: top - 12, behavior: 'smooth' });
    }
  }, 380);
}

function spawnFloatingReward(anchorEl, text) {
  if (!anchorEl) return;
  const rect = anchorEl.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'floating-reward';
  el.textContent = text;
  el.style.left = `${rect.left + rect.width / 2}px`;
  el.style.top = `${rect.top + rect.height / 2}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1200);
}

// ==========================================================================
// 10. RESULTS, CELEBRATION & BADGES
// ==========================================================================
function finishQuizSession() {
  const sess = state.currentQuizSession;
  if (!sess) return;

  if (sess.timerInterval) clearInterval(sess.timerInterval);
  stopSpeech();

  const kind = sess.kind || (sess.isGoldenChallenge ? 'golden' : (sess.isPromotionExam ? 'ujian' : 'reguler'));
  const mainSoal = sess.package.soal.slice(0, sess.mainCount || sess.package.soal.length);
  const totalQuestions = mainSoal.length;
  const correctCount = sess.answers.filter(a => a.status === 'benar').length;
  const wrongCount = totalQuestions - correctCount;
  // Benar di percobaan kedua bernilai setengah
  const weighted = sess.answers.reduce((acc, a) => acc + (a.status === 'benar' ? (a.percobaan === 2 ? 0.5 : 1) : 0), 0);
  const finalScore = Math.round((weighted / totalQuestions) * 100);
  const durationSec = Math.round((Date.now() - sess.startTime) / 1000);
  const regularLike = kind === 'reguler' || kind === 'tugas' || kind === 'tantang';
  const realPkg = regularLike && isRealPackage(state.allQuizzes.find(q => q.id === sess.package.id));

  // Nilai terbaik SEBELUM kuis ini (untuk aturan main ulang)
  const prevBest = regularLike ? getBestScoreFor(sess.package) : null;
  const isNewPackage = regularLike && prevBest === null;
  const xpInfo = computeQuizXP(sess, finalScore, prevBest);

  if (!state.user.badgesEarned) state.user.badgesEarned = [];
  const badgesBefore = state.user.badgesEarned.length;

  // Bintang materi
  const stars = starsForScore(finalScore);
  const starChange = realPkg ? setStars(sess.package.id, stars) : { before: 0, after: stars, gained: 0 };

  // Golden Challenge & Ujian Naik Kelas
  let examPassed = false;
  if (kind === 'golden') {
    if (finalScore >= 80) {
      showToast(`🔥 DOUBLE POIN! Kamu mendapat ${xpInfo.xp} poin! ⚡`);
      if (!state.user.badgesEarned.includes('golden_challenge_win')) state.user.badgesEarned.push('golden_challenge_win');
    } else {
      showToast(`Tantangan selesai! Nilai ${finalScore}. Raih 80 di tantangan berikutnya untuk poin 2x lipat!`);
    }
    state.user.quizStreakCount = 0;
  } else if (kind === 'ujian') {
    if (finalScore >= GAME_RULES.EXAM_PASS) {
      examPassed = true;
      const nextGrade = Math.min(6, state.user.kelas + 1);
      state.user.kelas = nextGrade;
      state.selectedKelas = nextGrade;
      updateFaseByKelas(nextGrade);
      if (!state.user.badgesEarned.includes('naik_kelas_lulus')) state.user.badgesEarned.push('naik_kelas_lulus');
      showToast(`🎓 LUAR BIASA! Kamu lulus dan naik ke Kelas ${nextGrade}! 🎉`);
      playTone('fanfare');
      launchConfetti();
    } else {
      showToast(`Nilai ujian ${finalScore}. Butuh ${GAME_RULES.EXAM_PASS} untuk lulus. Latihan lagi, lalu coba besok ya! 💪`);
    }
  } else if (regularLike && finalScore >= 40) {
    // Hanya kuis yang sungguh-sungguh (minimal 1 bintang) yang membuka Golden Challenge
    state.user.quizStreakCount = (state.user.quizStreakCount || 0) + 1;
    if (state.user.quizStreakCount === 3) showToast('🔥 Golden Quiz Challenge terbuka di Beranda! Poin 2x lipat!');
  }

  // Simpan hasil (hanya soal utama; ronde perbaikan tidak mengubah nilai)
  const resultRecord = {
    id: 'RES-' + Date.now().toString(36),
    quizPackageId: sess.package.id,
    userId: state.user ? state.user.id : 'GUEST',
    playerName: state.user ? state.user.nama : 'Pemain',
    avatar: state.user ? state.user.avatar : 'kucing',
    kelas: sess.package.kelas,
    mapelId: sess.package.mapelId,
    mapelNama: sess.package.mapelNama,
    materiJudul: sess.package.judulMateri,
    skor: finalScore,
    jumlahBenar: correctCount,
    jumlahSalah: wrongCount,
    durasiDetik: durationSec,
    modeTimer: state.settings.timerMode,
    poinDidapat: xpInfo.xp,
    bintang: stars,
    jenis: kind,
    tanggal: new Date().toISOString(),
    soalData: mainSoal.map(q => {
      const { _hinted, ...rest } = q;
      return rest;
    }),
    jawabanData: sess.answers
  };

  saveResultsHistory(resultRecord);
  state.currentReviewResult = resultRecord;

  // Poin, streak, lencana, misi, tugas
  const fixXP = sess.fixAnswers.filter(a => a.status === 'benar').length * GAME_RULES.FIX_XP;
  state.user.totalPoin = (state.user.totalPoin || 0) + xpInfo.xp + fixXP;
  const newDay = registerStudyDay();
  checkAndAwardBadges(finalScore, resultRecord);
  const badgeXP = badgeBonusXP(badgesBefore, state.user.badgesEarned.length);
  const missions = updateMissionsAfterQuiz({ correctCount, stars: realPkg ? stars : 0, isNewPackage: realPkg && isNewPackage, mapelId: sess.package.mapelId, kind });
  const missionXP = missions && missions.xp ? missions.xp : 0;
  state.user.totalPoin += badgeXP + missionXP;
  if (sess.taskId) completeTask(sess.taskId, finalScore);

  sess.summary = {
    kind, xpInfo, stars, starChange, fixXP, badgeXP, missionXP, examPassed, newDay,
    missionsFinished: missions && missions.finished ? missions.finished : [],
    challenge: sess.challenge || null,
    prevBest
  };

  saveUserData();
  // Papan peringkat hanya menghitung poin kuis (bukan bonus misi/lencana)
  syncUserToLeaderboard(resultRecord.mapelId, resultRecord.mapelNama, xpInfo.xp);

  renderResultsView(resultRecord);
  switchPage('view-results');

  if (missionXP) {
    setTimeout(() => {
      const chest = sess.summary.missionsFinished.includes('PETI');
      showToast(chest ? `🎁 Semua misi hari ini selesai! +${missionXP} poin` : `🎯 Misi selesai! +${missionXP} poin`);
      if (chest) launchConfetti();
    }, 2600);
  }

  // Audio Fanfare & Confetti
  if (finalScore >= 70) {
    playTone('fanfare');
    launchConfetti();
  } else {
    playTone('correct');
  }
}

// ==========================================================================
// 10B. LOCKED CLASS & PROMOTION EXAM ENGINE
// ==========================================================================
function openLockedClassModal(targetGrade) {
  playTone('click');
  const userGrade = (state.user && state.user.kelas) ? state.user.kelas : 1;
  const modal = document.getElementById('modal-locked-class');
  const title = document.getElementById('locked-class-title');
  const desc = document.getElementById('locked-class-desc');
  const btnPromotion = document.getElementById('btn-goto-promotion-exam');

  if (title) title.textContent = `Kelas ${targetGrade} masih terkunci`;
  if (desc) {
    desc.innerHTML = targetGrade < userGrade
      ? `Kamu sudah di <strong>Kelas ${userGrade}</strong>. Hebat! Ayo terus berlatih di kelasmu sekarang.`
      : `Kamu sekarang di <strong>Kelas ${userGrade}</strong>. Ayo jadi jagoan di kelasmu dulu, nanti kelas berikutnya terbuka!`;
  }
  const promo = promotionStatus();
  const needEl = document.getElementById('locked-need');
  const gradeEl = document.getElementById('locked-grade');
  const xpProgress = document.getElementById('locked-class-xp-progress');
  if (needEl) needEl.textContent = promo.need;
  if (gradeEl) gradeEl.textContent = promo.grade;
  if (xpProgress) xpProgress.textContent = promo.starsOk ? '✓ sudah!' : `(sekarang ${promo.have}/${promo.max})`;
  const passEl = document.getElementById('locked-pass');
  if (passEl) passEl.textContent = GAME_RULES.EXAM_PASS;

  if (btnPromotion) {
    if (promo.ready && targetGrade > userGrade) {
      btnPromotion.style.display = 'block';
      btnPromotion.textContent = promo.triedToday ? 'Ujian bisa diulang besok ⏳' : `Ikuti Ujian Naik ke Kelas ${userGrade + 1} 🎓`;
      btnPromotion.disabled = promo.triedToday;
    } else {
      btnPromotion.style.display = 'none';
    }
  }

  if (modal) modal.classList.add('show');
}

function openPromotionExamModal() {
  if (state.currentRole === 'teacher') {
    showToast('Mode Guru Aktif: Ujian Kenaikan Kelas khusus untuk akun siswa.');
    return;
  }
  playTone('click');
  const lockedModal = document.getElementById('modal-locked-class');
  if (lockedModal) lockedModal.classList.remove('show');

  const userGrade = (state.user && state.user.kelas) ? state.user.kelas : 1;
  if (userGrade >= 6) {
    showToast('Kamu sudah berada di Kelas 6 SD (Tingkat tertinggi)! 🎓');
    return;
  }
  const promo = promotionStatus();
  if (!promo.starsOk) {
    showToast(`Kumpulkan ${promo.need - promo.have} bintang lagi untuk membuka Ujian Naik Kelas ⭐`);
    return;
  }
  if (promo.triedToday) {
    showToast('Ujian Naik Kelas hanya 1 kali sehari. Latihan dulu, coba lagi besok ya! 💪');
    return;
  }

  const modal = document.getElementById('modal-promotion-exam');
  const title = document.getElementById('exam-modal-title');
  if (title) {
    title.textContent = `Ujian Kenaikan Kelas ${userGrade} ke Kelas ${userGrade + 1} 🎓`;
  }

  if (modal) modal.classList.add('show');
}

function startPromotionExamSession() {
  playTone('click');
  const modal = document.getElementById('modal-promotion-exam');
  if (modal) modal.classList.remove('show');

  const userGrade = (state.user && state.user.kelas) ? state.user.kelas : 1;

  // Gather questions across all subjects for this grade
  const matchingQuizzes = state.allQuizzes.filter(q => q.kelas === userGrade && Array.isArray(q.soal) && q.soal.length > 0);
  let pool = [];
  matchingQuizzes.forEach(q => {
    pool = pool.concat(q.soal);
  });

  if (pool.length === 0) {
    pool = generateFallbackQuestions({ nama: 'Ujian Kenaikan Kelas', id: 'ujian' }, userGrade);
  }

  const shuffledPool = fisherYatesShuffle(pool);
  const examQuestions = shuffledPool.slice(0, 10).map((q, idx) => {
    const shuffledQ = shuffleQuestionOptions(q, true);
    return {
      ...shuffledQ,
      pertanyaan: `Soal Ujian ${idx + 1}: ${shuffledQ.pertanyaan.replace(/^Soal\s*\d+\s*:\s*/i, '')}`
    };
  });

  const examPackage = {
    id: `exam-k${userGrade}-to-k${userGrade + 1}-${Date.now()}`,
    kelas: userGrade,
    fase: state.activeFase,
    mapelId: 'ujian_kenaikan',
    mapelNama: 'Ujian Kenaikan Kelas',
    judulMateri: `Asesmen Kenaikan Kelas ${userGrade} ke Kelas ${userGrade + 1}`,
    deskripsi: 'Ujian komprehensif penentuan kelulusan naik kelas.',
    soal: examQuestions
  };

  state.currentQuizSession = initGameSession({
    package: examPackage,
    currentIndex: 0,
    score: 0,
    startTime: Date.now(),
    answers: [],
    timerInterval: null,
    answeredCurrent: false,
    isPromotionExam: true,
    isGoldenChallenge: false
  }, 'ujian');

  // Satu kesempatan per hari (keluar di tengah ujian tetap terhitung)
  state.user.examLastDate = getLocalDateString();
  saveUserData();

  switchPage('view-quiz-arena');
  renderCurrentQuestion();
  startQuizTimer();
  showToast(`Ujian Naik Kelas dimulai! Syarat lulus: nilai minimal ${GAME_RULES.EXAM_PASS}.`);
}

// ==========================================================================
// 10C. GOLDEN QUIZ CHALLENGE ENGINE (DOUBLE XP)
// ==========================================================================
function startGoldenChallenge() {
  if (state.currentRole === 'teacher') {
    showToast('Mode Guru Aktif: Tantangan Golden Challenge khusus untuk akun siswa.');
    return;
  }
  playTone('click');
  const modal = document.getElementById('modal-golden-challenge');
  if (modal) modal.classList.add('show');
}

function launchGoldenChallengeSession() {
  if (state.currentRole === 'teacher') {
    showToast('Mode Guru Aktif: Tantangan Golden Challenge khusus untuk akun siswa.');
    return;
  }
  playTone('click');
  const modal = document.getElementById('modal-golden-challenge');
  if (modal) modal.classList.remove('show');

  const userGrade = (state.user && state.user.kelas) ? state.user.kelas : 1;

  // Gather questions across all subjects for this grade
  const matchingQuizzes = state.allQuizzes.filter(q => q.kelas === userGrade && Array.isArray(q.soal) && q.soal.length > 0);
  let pool = [];
  matchingQuizzes.forEach(q => {
    pool = pool.concat(q.soal);
  });

  if (pool.length === 0) {
    pool = generateFallbackQuestions({ nama: 'Golden Challenge', id: 'challenge' }, userGrade);
  }

  const shuffledPool = fisherYatesShuffle(pool);
  const challengeQuestions = shuffledPool.slice(0, sessionSizeFor({ kelas: userGrade }, 'golden')).map((q, idx) => {
    const shuffledQ = shuffleQuestionOptions(q, true);
    return {
      ...shuffledQ,
      pertanyaan: `[Tantangan ${idx + 1}] ${shuffledQ.pertanyaan.replace(/^Soal\s*\d+\s*:\s*/i, '')}`
    };
  });

  const challengePackage = {
    id: `golden-challenge-k${userGrade}-${Date.now()}`,
    kelas: userGrade,
    fase: state.activeFase,
    mapelId: 'golden_challenge',
    mapelNama: 'Golden Quiz Challenge',
    judulMateri: 'Tantangan Kilat Poin Ganda 🔥',
    deskripsi: 'Golden Challenge 10 soal dengan timer 30 detik berhadiah Double XP!',
    soal: challengeQuestions
  };

  state.currentQuizSession = initGameSession({
    package: challengePackage,
    currentIndex: 0,
    score: 0,
    startTime: Date.now(),
    answers: [],
    timerInterval: null,
    answeredCurrent: false,
    isGoldenChallenge: true,
    isPromotionExam: false
  }, 'golden');

  switchPage('view-quiz-arena');
  renderCurrentQuestion();
  startQuizTimer();
  showToast('🔥 Golden Challenge dimulai! Raih nilai minimal 80 untuk poin 2x lipat!');
}

// ==========================================================================
// 10D. PARENTAL MODE & PORTAL CONTROLLER
// ==========================================================================
let currentParentGateAnswer = 56;

function openParentalGate() {
  playTone('click');
  // Hitungan 2 digit × 1 digit: mudah bagi orang dewasa, sulit ditebak anak kecil
  const a = Math.floor(Math.random() * 17) + 13; // 13–29
  const b = Math.floor(Math.random() * 4) + 6;   // 6–9
  currentParentGateAnswer = a * b;

  const qEl = document.getElementById('parent-gate-question');
  const inputEl = document.getElementById('input-parent-gate-answer');
  const errEl = document.getElementById('parent-gate-error');

  if (qEl) qEl.textContent = `Berapa ${a} × ${b} ?`;
  if (inputEl) {
    inputEl.value = '';
    setTimeout(() => inputEl.focus(), 200);
  }
  if (errEl) errEl.style.display = 'none';

  const modal = document.getElementById('modal-parental-gate');
  if (modal) modal.classList.add('show');
}

function verifyParentalGate() {
  const inputEl = document.getElementById('input-parent-gate-answer');
  const errEl = document.getElementById('parent-gate-error');
  const val = inputEl ? parseInt(inputEl.value.trim(), 10) : null;

  if (val === currentParentGateAnswer) {
    const gateModal = document.getElementById('modal-parental-gate');
    if (gateModal) gateModal.classList.remove('show');

    // Open Parent Portal
    renderParentPortalData();
    const portalModal = document.getElementById('modal-parent-portal');
    if (portalModal) portalModal.classList.add('show');

    // Award parent badge if not yet
    if (!state.user.badgesEarned) state.user.badgesEarned = [];
    if (!state.user.badgesEarned.includes('mode_ortu_aktif')) {
      state.user.badgesEarned.push('mode_ortu_aktif');
      saveUserData();
    }
    playTone('correct');
    showToast('Laporan belajar untuk Ayah/Bunda dibuka ✓');
  } else {
    if (errEl) errEl.style.display = 'block';
    playTone('wrong');
  }
}

function renderParentPortalData() {
  if (!state.user) return;
  const user = state.user;
  const av = getAvatarObject(user.avatar);
  const userResults = getUserResultsHistory();
  const countQuizzes = userResults.length;
  const totalScore = userResults.reduce((acc, r) => acc + (r.skor || 0), 0);
  const avgScore = countQuizzes > 0 ? Math.round(totalScore / countQuizzes) : 0;

  // Total time spent
  const totalSeconds = userResults.reduce((acc, r) => acc + (r.durasiDetik || 0), 0);
  const totalQuestions = userResults.reduce((acc, r) => acc + (r.soalData ? r.soalData.length : 10), 0);
  const avgSecondsPerQ = totalQuestions > 0 ? Math.round(totalSeconds / totalQuestions) : 0;

  // Identity cards
  const avatarEl = document.getElementById('parent-child-avatar');
  const nameEl = document.getElementById('parent-child-name');
  const schoolEl = document.getElementById('parent-child-school');
  const gradeEl = document.getElementById('parent-child-grade');
  const levelEl = document.getElementById('parent-child-level');

  if (avatarEl) avatarEl.textContent = av.emoji;
  if (nameEl) nameEl.textContent = user.nama || 'Teman Belajar';
  if (schoolEl) schoolEl.textContent = `🏫 ${user.sekolah || 'SD Merdeka'}`;
  if (gradeEl) gradeEl.textContent = `Kelas ${user.kelas} SD (Terkunci 🔒)`;
  const tier = getLevelTier(user.totalPoin || 0);
  if (levelEl) levelEl.textContent = tier.title;

  // Stats
  const statQuiz = document.getElementById('parent-stat-quizzes');
  const statAvg = document.getElementById('parent-stat-avg');
  const statStreak = document.getElementById('parent-stat-streak');
  const statSpeed = document.getElementById('parent-stat-speed');

  if (statQuiz) statQuiz.textContent = countQuizzes;
  if (statAvg) statAvg.textContent = countQuizzes > 0 ? `${avgScore}` : '-';
  if (statStreak) statStreak.textContent = `${user.streak || 1} Hari`;
  if (statSpeed) statSpeed.textContent = totalQuestions > 0 ? `${avgSecondsPerQ} dtk/soal` : '-';

  // Subject Mastery Matrix for child's grade
  const masteryListEl = document.getElementById('parent-mastery-list');
  const recListEl = document.getElementById('parent-recommendations-list');
  if (!masteryListEl || !recListEl) return;

  masteryListEl.innerHTML = '';
  recListEl.innerHTML = '';

  const userFase = user.kelas <= 2 ? 'faseA' : (user.kelas <= 4 ? 'faseB' : 'faseC');
  const mapelList = (KURIKULUM_STRUCTURE[userFase] && KURIKULUM_STRUCTURE[userFase].mapel) ? KURIKULUM_STRUCTURE[userFase].mapel : [];

  const weakSubjects = [];
  const strongSubjects = [];

  mapelList.forEach(m => {
    const mapelResults = userResults.filter(r => r.mapelId === m.id || (r.mapelNama && r.mapelNama.toLowerCase().includes(m.nama.toLowerCase())));
    const takenCount = mapelResults.length;
    let avg = null;
    if (takenCount > 0) {
      avg = Math.round(mapelResults.reduce((acc, r) => acc + (r.skor || 0), 0) / takenCount);
    }

    let badgeClass = 'good';
    let badgeText = 'Belum Dikerjakan';
    let badgeIcon = '⚪';

    if (takenCount === 0) {
      badgeClass = '';
      badgeText = 'Belum Ada Latihan';
      badgeIcon = '⚪';
    } else if (avg >= 90) {
      badgeClass = 'excellent';
      badgeText = `Sangat Mahir (${avg} ⭐)`;
      badgeIcon = '🟢';
      strongSubjects.push({ mapel: m.nama, avg: avg });
    } else if (avg >= 70) {
      badgeClass = 'good';
      badgeText = `Berkembang Baik (${avg})`;
      badgeIcon = '🟡';
    } else {
      badgeClass = 'needs-practice';
      badgeText = `Perlu Pendampingan (${avg})`;
      badgeIcon = '🔴';
      weakSubjects.push({ mapel: m.nama, avg: avg });
    }

    const row = document.createElement('div');
    row.className = 'mastery-row';
    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.5rem;">
        <span style="font-size: 1.25rem;">${m.icon || '📚'}</span>
        <div>
          <strong style="color: var(--text-main); font-size: 0.92rem;">${m.nama}</strong>
          <div style="font-size: 0.74rem; color: #64748B;">${takenCount} kuis diselesaikan</div>
        </div>
      </div>
      <div>
        <span class="mastery-badge ${badgeClass}">${badgeIcon} ${badgeText}</span>
      </div>
    `;
    masteryListEl.appendChild(row);
  });

  // Generate Tailored Parental Recommendations
  if (countQuizzes === 0) {
    recListEl.innerHTML = `
      <div class="recommendation-item">
        <strong>👋 Mulai Latihan Pertama:</strong> Ananda belum memiliki riwayat kuis. Ayah/Bunda disarankan mendampingi Ananda mengerjakan kuis pertamanya pada mata pelajaran yang paling disukai.
      </div>
    `;
  } else {
    if (weakSubjects.length > 0) {
      weakSubjects.forEach(w => {
        recListEl.innerHTML += `
          <div class="recommendation-item" style="border-left-color: #EF4444;">
            <strong>🎯 Pendampingan Prioritas:</strong> Pada mata pelajaran <strong>${w.mapel}</strong> (Rata-rata: ${w.avg}), Ananda disarankan untuk membaca kembali rangkuman dan mengulang kuis santai tanpa batas waktu.
          </div>
        `;
      });
    }

    if (strongSubjects.length > 0) {
      const topStrong = strongSubjects[0];
      recListEl.innerHTML += `
        <div class="recommendation-item" style="border-left-color: #10B981;">
          <strong>🌟 Apresiasi Prestasi:</strong> Ananda sangat menonjol di <strong>${topStrong.mapel}</strong> dengan rata-rata <strong>${topStrong.avg}</strong>! Berikan pujian hangat untuk memotivasi semangat belajarnya.
        </div>
      `;
    }

    if (avgSecondsPerQ > 0 && avgSecondsPerQ < 6) {
      recListEl.innerHTML += `
        <div class="recommendation-item" style="border-left-color: #F59E0B;">
          <strong>⚡ Evaluasi Ketelitian:</strong> Ananda menjawab sangat cepat (rata-rata ${avgSecondsPerQ} detik/soal). Ajak Ananda membaca setiap pertanyaan dan opsi dengan lebih tenang agar tidak terkecoh.
        </div>
      `;
    } else if (avgSecondsPerQ >= 6) {
      recListEl.innerHTML += `
        <div class="recommendation-item" style="border-left-color: #3B82F6;">
          <strong>📖 Refleksi Cara Belajar:</strong> Ananda memiliki ketelitian yang baik dengan tempo rata-rata ${avgSecondsPerQ} detik per butir soal. Pertahankan kebiasaan membaca teliti ini.
        </div>
      `;
    }
  }
}

function promptParentChangeGrade() {
  playTone('click');
  const sel = document.getElementById('parent-select-new-grade');
  if (sel && state.user) {
    sel.value = state.user.kelas || 1;
  }
  const modal = document.getElementById('modal-parent-change-grade');
  if (modal) modal.classList.add('show');
}

function confirmParentChangeGrade() {
  playTone('click');
  const sel = document.getElementById('parent-select-new-grade');
  const newGrade = sel ? parseInt(sel.value, 10) : 1;
  if (isNaN(newGrade) || newGrade < 1 || newGrade > 6) return;

  state.user.kelas = newGrade;
  state.selectedKelas = newGrade;
  state.user.kelasLocked = true;
  updateFaseByKelas(newGrade);
  saveUserData();
  syncUserToLeaderboard();
  renderFaseAndGradeCards();
  renderSubjectsGrid();
  renderParentPortalData();
  const modal = document.getElementById('modal-parent-change-grade');
  if (modal) modal.classList.remove('show');
  showToast(`Kelas Ananda berhasil diselaraskan ke Kelas ${newGrade} SD.`);
}

function promptParentResetHistory() {
  playTone('click');
  const modal = document.getElementById('modal-parent-reset-confirm');
  const desc = document.getElementById('parent-reset-confirm-desc');
  if (desc && state.user) {
    desc.textContent = `Apakah Ayah/Bunda yakin ingin mereset seluruh riwayat kuis dan perolehan skor Ananda (${state.user.nama})? Tindakan ini akan mengosongkan statistik riwayat belajar dan menyelaraskan papan peringkat secara bersih.`;
  }
  if (modal) modal.classList.add('show');
}

function executeParentResetHistory() {
  playTone('click');
  const currentId = state.user ? state.user.id : null;
  const currentName = (state.user ? state.user.nama : '').toLowerCase().trim();

  state.resultsHistory = state.resultsHistory.filter(r => {
    if (r.userId && currentId && r.userId === currentId) return false;
    if (r.playerName && currentName && r.playerName.toLowerCase().trim() === currentName) return false;
    return true;
  });

  localStorage.setItem(APP_STORAGE_KEYS.RESULTS, JSON.stringify(state.resultsHistory));

  if (state.user) {
    state.user.totalPoin = 0;
    state.user.quizStreakCount = 0;
    saveUserData();
  }

  // Bersihkan data skor siswa di leaderboard
  if (currentName) {
    state.leaderboardData = state.leaderboardData.filter(item => 
      (item.nama || '').toLowerCase().trim() !== currentName
    );
    localStorage.setItem(APP_STORAGE_KEYS.LEADERBOARD, JSON.stringify(state.leaderboardData));
  }

  renderParentPortalData();
  updateDashboardStats();
  renderHistoryView();
  renderLeaderboardView();

  const modal = document.getElementById('modal-parent-reset-confirm');
  if (modal) modal.classList.remove('show');
  showToast('Riwayat kuis dan poin Ananda berhasil direset.');
}

// ==========================================================================
// 10E. JSPDF LEVEL ACHIEVEMENT CERTIFICATE GENERATOR
// ==========================================================================
function downloadLevelCertificatePDF() {
  playTone('click');
  if (!state.user) return;

  if (typeof window.jspdf === 'undefined' || !window.jspdf.jsPDF) {
    showToast('Modul PDF belum selesai dimuat. Pastikan perangkat terhubung ke internet.');
    return;
  }

  showToast('Menyiapkan Piagam Penghargaan PDF...');

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const user = state.user;
  const tier = getLevelTier(user.totalPoin || 0);
  const studentName = user.nama || 'Siswa Berprestasi';
  const schoolName = user.sekolah || 'SD Merdeka';

  // Elegant Double Gold Border
  doc.setDrawColor(217, 119, 6); // Golden Amber
  doc.setLineWidth(3);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(1);
  doc.rect(13, 13, pageWidth - 26, pageHeight - 26);

  // Background Header Glow
  doc.setFillColor(254, 243, 199); // Soft Gold
  doc.rect(14, 14, pageWidth - 28, 28, 'F');

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(146, 64, 14); // Deep Gold
  doc.text('PIAGAM PENGHARGAAN PRESTASI BELAJAR', pageWidth / 2, 28, { align: 'center' });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(180, 83, 9);
  doc.text('KuisPintar SD — Media Pembelajaran Interaktif Kurikulum Merdeka', pageWidth / 2, 36, { align: 'center' });

  // Body Text
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(12);
  doc.text('Dengan bangga piagam penghargaan ini dianugerahkan kepada:', pageWidth / 2, 60, { align: 'center' });

  // Student Name
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(79, 70, 229); // Primary Indigo
  doc.text(studentName.toUpperCase(), pageWidth / 2, 75, { align: 'center' });

  // School & Class
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(71, 85, 105);
  doc.text(`Siswa Kelas ${user.kelas} SD • ${schoolName}`, pageWidth / 2, 85, { align: 'center' });

  // Achievement narrative
  doc.setFontSize(12);
  doc.setTextColor(30, 41, 59);
  doc.text('Atas ketekunan, dedikasi, kedisiplinan, dan keberhasilan gemilang menempuh tangga prestasi:', pageWidth / 2, 102, { align: 'center' });

  // Level Badge Box
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(pageWidth / 2 - 70, 110, 140, 24, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(67, 56, 202);
  doc.text(tier.title.toUpperCase(), pageWidth / 2, 122, { align: 'center' });

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(`Total Akumulasi Prestasi: ${user.totalPoin || 0} Poin Bintang XP`, pageWidth / 2, 129, { align: 'center' });

  // Motivational quote
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text('"Teruslah belajar dengan gembira, berakhlak mulia, dan gapai cita-cita setinggi langit!"', pageWidth / 2, 146, { align: 'center' });

  // Signatures Row
  const dateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);

  // Left Signature (Orang Tua / Wali)
  doc.text('Mengetahui & Mendukung,', 50, 165, { align: 'center' });
  doc.text('Orang Tua / Wali Siswa', 50, 170, { align: 'center' });
  doc.line(30, 192, 70, 192);
  doc.text('( .................................... )', 50, 197, { align: 'center' });

  // Center Seal Stamp
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(1.5);
  doc.circle(pageWidth / 2, 178, 12, 'S');
  doc.setFontSize(8);
  doc.setTextColor(180, 83, 9);
  doc.setFont('helvetica', 'bold');
  doc.text('TERVERIFIKASI', pageWidth / 2, 176, { align: 'center' });
  doc.text('RESMI 2026', pageWidth / 2, 181, { align: 'center' });

  // Right Signature (Guru / Mentor Pembina)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(`Diterbitkan, ${dateStr}`, pageWidth - 50, 165, { align: 'center' });
  doc.text('Guru / Pembina Belajar', pageWidth - 50, 170, { align: 'center' });
  doc.line(pageWidth - 70, 192, pageWidth - 30, 192);
  doc.text('( Fairuz Maulana, S.Pd )', pageWidth - 50, 197, { align: 'center' });

  const cleanName = studentName.replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Piagam_Prestasi_Level_${tier.level}_${cleanName}.pdf`);
  showToast('Piagam Penghargaan PDF berhasil diunduh! 📜');
}

function checkAndAwardBadges(score, result) {
  if (!state.user.badgesEarned) state.user.badgesEarned = [];
  const earned = state.user.badgesEarned;

  // 1. Quiz pertama
  if (!earned.includes('quiz_pertama')) {
    earned.push('quiz_pertama');
    showToast('🎯 Selamat! Kamu meraih lencana: Quiz Pertama!');
  }

  // 2. Nilai 100
  if (score === 100 && !earned.includes('nilai_100')) {
    earned.push('nilai_100');
    showToast('⭐ Sempurna! Kamu meraih lencana: Bintang Sempurna 100!');
  }

  const userResults = getUserResultsHistory();

  // 3, 4, 5. Streak badges
  if (state.user.streak >= 3 && !earned.includes('streak_3')) {
    earned.push('streak_3');
    showToast('🔥 Luar biasa! Lencana: Api Belajar (3 Hari) terbuka!');
  }
  if (state.user.streak >= 7 && !earned.includes('streak_7')) {
    earned.push('streak_7');
    showToast('⚡ Hebat! Lencana: Semangat Juara (7 Hari) terbuka!');
  }
  if (state.user.streak >= 14 && !earned.includes('streak_14')) {
    earned.push('streak_14');
    showToast('👑 Fantastis! Lencana: Raja Disiplin (14 Hari) terbuka!');
  }

  // 6. Rajin belajar (>=5 quizzes)
  if (userResults.length >= 5 && !earned.includes('rajin_belajar')) {
    earned.push('rajin_belajar');
    showToast('📚 Hebat! Kamu meraih lencana: Rajin Belajar (5 Kuis)!');
  }

  // 7. Juara 10 Quiz
  if (userResults.length >= 10 && !earned.includes('juara_10_quiz')) {
    earned.push('juara_10_quiz');
    showToast('🏆 Fantastis! Lencana: Penjelajah Tangguh (10 Kuis)!');
  }

  // 8. Juara 20 Quiz (Legenda Kuis)
  if (userResults.length >= 20 && !earned.includes('juara_20_quiz')) {
    earned.push('juara_20_quiz');
    showToast('🎖️ Spektakuler! Kamu adalah Legenda Kuis (20 Kuis Selesai)!');
  }

  // 9. Mode Tantangan Berhasil
  if ((result.modeTimer === 'tantangan' || result.modeTimer === 'cepat') && score >= 70 && !earned.includes('tantangan_berhasil')) {
    earned.push('tantangan_berhasil');
    showToast('🚀 Mantap! Lencana: Tantangan Kilat berhasil diraih!');
  }

  // 10. Presisi Kilat 100
  if ((result.modeTimer === 'tantangan' || result.modeTimer === 'cepat') && score === 100 && !earned.includes('kilat_sempurna')) {
    earned.push('kilat_sempurna');
    showToast('⚡ Luar biasa! Lencana: Presisi Kilat 100 diraih!');
  }

  // Subject Mastery Badges (Nilai >= 90)
  const mId = (result.mapelId || '').toLowerCase();
  const mNama = (result.mapelNama || '').toLowerCase();

  // 11. Master Matematika
  if ((mId.includes('matematika') || mNama.includes('matematika')) && score >= 90 && !earned.includes('master_matematika')) {
    earned.push('master_matematika');
    showToast('🔢 Keren! Lencana: Ahli Numerasi Matematika terbuka!');
  }

  // 12. Pujangga Cilik (Bahasa Indonesia)
  if ((mId.includes('bindonesia') || mNama.includes('indonesia')) && score >= 90 && !earned.includes('pakar_bahasa')) {
    earned.push('pakar_bahasa');
    showToast('📖 Hebat! Lencana: Pujangga Cilik Bahasa Indonesia terbuka!');
  }

  // 13. Garuda Cilik (Pancasila)
  if ((mId.includes('pancasila') || mNama.includes('pancasila')) && score >= 90 && !earned.includes('sahabat_pancasila')) {
    earned.push('sahabat_pancasila');
    showToast('🦅 Bangga! Lencana: Garuda Cilik Pendidikan Pancasila terbuka!');
  }

  // 14. Peneliti IPAS
  if ((mId.includes('ipas') || mNama.includes('ipas') || mNama.includes('sains')) && score >= 90 && !earned.includes('ilmuwan_cilik')) {
    earned.push('ilmuwan_cilik');
    showToast('🔬 Cerdas! Lencana: Peneliti IPAS Sains & Sosial terbuka!');
  }

  // 15. English Explorer
  if ((mId.includes('binggris') || mNama.includes('inggris')) && score >= 90 && !earned.includes('ahli_inggris')) {
    earned.push('ahli_inggris');
    showToast('🗣️ Good job! Lencana: English Explorer terbuka!');
  }

  // 16. Budi Pekerti Luhur (PAI)
  if ((mId.includes('pai') || mNama.includes('agama')) && score >= 90 && !earned.includes('budi_pekerti')) {
    earned.push('budi_pekerti');
    showToast('🕌 Mulia! Lencana: Budi Pekerti Luhur terbuka!');
  }

  // 17. Bintang Kebugaran (PJOK)
  if ((mId.includes('pjok') || mNama.includes('pjok') || mNama.includes('jasmani')) && score >= 90 && !earned.includes('atlet_tangguh')) {
    earned.push('atlet_tangguh');
    showToast('⚽ Bugar! Lencana: Bintang Kebugaran PJOK terbuka!');
  }

  // 18. Jiwa Seni Kreatif (Seni dan Budaya)
  if ((mId.includes('senibudaya') || mNama.includes('seni')) && score >= 90 && !earned.includes('seniman_kreatif')) {
    earned.push('seniman_kreatif');
    showToast('🎨 Artistik! Lencana: Jiwa Seni Kreatif terbuka!');
  }

  // 19. Programmer Cilik (Koding & AI)
  if ((mId.includes('koding_ai') || mNama.includes('koding') || mNama.includes('ai')) && score >= 90 && !earned.includes('ahli_koding')) {
    earned.push('ahli_koding');
    showToast('🤖 Canggih! Lencana: Programmer Cilik Koding & AI terbuka!');
  }

  // 20. Pelestari Budaya & P5 (Mulok / P5 score >= 80)
  if ((mId.includes('mulok') || mId.includes('p5') || mNama.includes('lokal') || mNama.includes('p5')) && score >= 80 && !earned.includes('cinta_budaya')) {
    earned.push('cinta_budaya');
    showToast('🌾 Cinta Budaya! Lencana: Pelestari Budaya & P5 diraih!');
  }

  // 21. Pantang Menyerah (mengulang materi dan menaikkan skor sebelumnya)
  const previousSameMateri = userResults.filter(r => r.materiJudul === result.materiJudul && r.id !== result.id);
  if (previousSameMateri.length > 0) {
    const prevLowest = Math.min(...previousSameMateri.map(r => r.skor));
    if (score > prevLowest && !earned.includes('pantang_menyerah')) {
      earned.push('pantang_menyerah');
      showToast('🛡️ Luar biasa! Lencana: Pantang Menyerah diraih karena skor meningkat!');
    }
  }

  // 22. Kolektor Bintang (Total poin >= 2500)
  if ((state.user.totalPoin || 0) >= 2500 && !earned.includes('kolektor_bintang')) {
    earned.push('kolektor_bintang');
    showToast('🌟 Hebat! Lencana: Kolektor Bintang (2.500 Poin) terbuka!');
  }

  // 23 & 24. Level Progression Badges
  if ((state.user.level || 1) >= 5 && !earned.includes('level_5')) {
    earned.push('level_5');
    showToast('🏅 Keren! Lencana: Satria Pelajar (Level 5) diraih!');
  }
  if ((state.user.level || 1) >= 10 && !earned.includes('level_10')) {
    earned.push('level_10');
    showToast('🥇 Spektakuler! Lencana: Mahaguru Cilik (Level 10) diraih!');
  }
}

/** Baris tambahan di halaman hasil: rincian poin, bintang baru, tantangan, misi. */
function renderResultExtras(res) {
  const box = document.getElementById('res-extras');
  if (!box) return;
  const sess = state.currentQuizSession;
  const sum = sess && sess.summary ? sess.summary : null;
  const lines = [];
  if (sum) {
    const x = sum.xpInfo;
    if (x.base === 0 && x.fast === 0) {
      lines.push('<div class="res-line">Belum ada jawaban benar kali ini. Baca pembahasannya, lalu coba lagi ya! 💪</div>');
    } else if (x.note === 'replay') {
      lines.push(`<div class="res-line">🔄 Main ulang: <b>+${x.xp} poin latihan</b>. Kalahkan nilai terbaikmu (${sum.prevBest}) untuk poin penuh!</div>`);
    } else if (x.note === 'double') {
      lines.push(`<div class="res-line">🔥 Poin 2x lipat: <b>+${x.xp} poin</b></div>`);
    } else if (x.note === 'ulang') {
      lines.push(`<div class="res-line">🔁 Latihan Ulang: <b>+${x.xp} poin</b></div>`);
    } else {
      lines.push(`<div class="res-line">⭐ Kamu mendapat <b>+${x.xp} poin</b>${x.note === 'improved' ? ' karena nilaimu naik!' : ''}</div>`);
    }
    if (x.fast > 0) lines.push(`<div class="res-line res-warn">⚡ ${x.fast} jawaban terlalu cepat tidak mendapat poin. Baca soalnya dulu ya!</div>`);
    if (sum.starChange && sum.starChange.gained > 0) lines.push(`<div class="res-line res-good">🌟 Bintang baru di materi ini: ${starIcons(sum.starChange.after)}</div>`);
    else if (sum.starChange && sum.starChange.after === 0 && (sum.kind === 'reguler' || sum.kind === 'tugas' || sum.kind === 'tantang')) lines.push('<div class="res-line">Raih nilai 40 untuk bintang pertamamu di materi ini ⭐</div>');
    const bonus = (sum.fixXP || 0) + (sum.badgeXP || 0) + (sum.missionXP || 0);
    if (bonus > 0) {
      const parts = [];
      if (sum.fixXP) parts.push(`perbaikan +${sum.fixXP}`);
      if (sum.badgeXP) parts.push(`lencana +${sum.badgeXP}`);
      if (sum.missionXP) parts.push(`misi +${sum.missionXP}`);
      lines.push(`<div class="res-line">🎁 Bonus: ${parts.join(', ')}</div>`);
    }
    if (sum.newDay) lines.push(`<div class="res-line">🔥 Streak belajarmu: <b>${state.user.streak} hari</b></div>`);
    if (sum.challenge) {
      const ch = sum.challenge;
      const msg = res.skor > ch.skor ? `🏆 Kamu MENANG melawan ${gEscape(ch.dari)}! (${res.skor} vs ${ch.skor})`
        : res.skor === ch.skor ? `🤝 Seri dengan ${gEscape(ch.dari)} (${res.skor} vs ${ch.skor})`
          : `💪 ${gEscape(ch.dari)} masih unggul (${ch.skor} vs ${res.skor}). Coba lagi!`;
      lines.push(`<div class="res-line res-challenge">${msg}</div>`);
    }
    if (sum.kind === 'ujian' && !sum.examPassed) {
      lines.push(`<div class="res-line res-warn">Butuh nilai ${GAME_RULES.EXAM_PASS} untuk naik kelas. Ujian bisa diulang besok.</div>`);
    }
  }
  box.innerHTML = lines.join('');
  box.hidden = lines.length === 0;

  const challengeBtn = document.getElementById('btn-res-challenge');
  if (challengeBtn) {
    const ok = sum && (sum.kind === 'reguler' || sum.kind === 'tugas' || sum.kind === 'tantang') && isRealPackage(state.allQuizzes.find(q => q.id === res.quizPackageId));
    challengeBtn.hidden = !ok;
  }
}

function renderResultsView(res) {
  const scoreNum = document.getElementById('res-score-number');
  const scoreCircle = document.getElementById('res-score-circle');
  const iconBadge = document.getElementById('res-badge-icon');
  const titleMsg = document.getElementById('res-message-title');
  const descMsg = document.getElementById('res-message-desc');
  const statCorrect = document.getElementById('res-stat-correct');
  const statWrong = document.getElementById('res-stat-wrong');
  const statDuration = document.getElementById('res-stat-duration');

  // Skor dihitung naik perlahan agar terasa seperti game
  if (scoreNum) {
    const target = res.skor;
    const startT = performance.now();
    const dur = 1200;
    const tick = (t) => {
      const p = Math.min(1, (t - startT) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const val = Math.round(target * eased);
      scoreNum.textContent = val;
      if (scoreCircle) scoreCircle.style.setProperty('--score-pct', val);
      if (p < 1) requestAnimationFrame(tick);
    };
    scoreNum.textContent = '0';
    requestAnimationFrame(tick);
  }

  // Bintang 0–3 (nilai 40 / 70 / 90) — bintang inilah syarat Ujian Naik Kelas
  const starCount = typeof res.bintang === 'number' ? res.bintang : starsForScore(res.skor);
  const starsWrap = document.getElementById('res-stars');
  if (starsWrap) {
    starsWrap.querySelectorAll('.result-star').forEach((star, i) => {
      star.classList.remove('earned');
      if (i < starCount) {
        setTimeout(() => {
          star.classList.add('earned');
          playTone('star');
        }, 500 + i * 350);
      }
    });
  }

  // Motivational message
  if (res.skor >= 90) {
    if (iconBadge) iconBadge.textContent = '🌟';
    if (titleMsg) titleMsg.textContent = 'Hebat! Kamu luar biasa! 🎉';
    if (descMsg) descMsg.textContent = 'Pemahamanmu terhadap materi ini sangat memuaskan. Pertahankan prestasimu!';
  } else if (res.skor >= 70) {
    if (iconBadge) iconBadge.textContent = '👏';
    if (titleMsg) titleMsg.textContent = 'Bagus sekali! Terus berlatih ya! 🌟';
    if (descMsg) descMsg.textContent = 'Hasil yang sangat baik! Sedikit latihan lagi kamu pasti bisa meraih nilai 100!';
  } else if (res.skor >= 50) {
    if (iconBadge) iconBadge.textContent = '💪';
    if (titleMsg) titleMsg.textContent = 'Lumayan! Yuk coba lagi dan tingkatkan skormu! 💪';
    if (descMsg) descMsg.textContent = 'Jangan patah semangat. Simak pembahasannya agar semakin paham konsepnya.';
  } else {
    if (iconBadge) iconBadge.textContent = '🚀';
    if (titleMsg) titleMsg.textContent = 'Jangan menyerah! Ayo belajar dan coba lagi! 🚀';
    if (descMsg) descMsg.textContent = 'Belajar adalah proses! Baca penjelasan jawaban dan coba kuis ini sekali lagi.';
  }

  if (statCorrect) statCorrect.textContent = res.jumlahBenar;
  if (statWrong) statWrong.textContent = res.jumlahSalah;
  if (statDuration) {
    const m = Math.floor(res.durasiDetik / 60);
    const s = res.durasiDetik % 60;
    statDuration.textContent = `${m}:${String(s).padStart(2, '0')}`;
  }

  // Rincian poin, bintang baru, tantangan teman
  renderResultExtras(res);

  // Urutan tombol: skor rendah → pembahasan dulu; skor tinggi → lanjut materi lain
  const btnPrimary = document.getElementById('btn-res-primary');
  const btnSecondary = document.getElementById('btn-res-secondary');
  const btnHome = document.getElementById('btn-res-home');
  const isSpecial = res.jenis === 'ujian' || res.jenis === 'golden';
  if (btnPrimary && btnSecondary && btnHome) {
    if (res.skor >= 80) {
      btnPrimary.innerHTML = '🗺️ Main Materi Lain';
      btnPrimary.onclick = () => switchPage('view-dashboard');
      btnSecondary.innerHTML = '💡 Lihat Pembahasan';
      btnSecondary.onclick = () => openReviewPage();
      btnHome.style.display = 'none';
    } else {
      btnPrimary.innerHTML = '💡 Lihat Pembahasan';
      btnPrimary.onclick = () => openReviewPage();
      btnSecondary.innerHTML = isSpecial ? '🏠 Kembali ke Beranda' : '🔄 Main Lagi';
      btnSecondary.onclick = isSpecial ? () => switchPage('view-dashboard') : () => retryCurrentQuiz();
      btnHome.style.display = isSpecial ? 'none' : '';
    }
  }

  const subText = document.querySelector('#view-results .result-sub-text');
  if (subText) {
    const sess = state.currentQuizSession;
    const best = sess && sess.bestCombo ? sess.bestCombo : 0;
    subText.textContent = best >= 2
      ? `Kamu menjawab ${res.jumlahBenar} soal dengan benar dan rekor beruntunmu ${best}x! 🔥`
      : `Kamu menjawab ${res.jumlahBenar} dari ${res.jumlahBenar + res.jumlahSalah} soal dengan benar.`;
  }
}

// ==========================================================================
// 11. DISCUSSION & REVIEW SCREEN (PEMBAHASAN SOAL)
// ==========================================================================
function openReviewPage(resultObj = null) {
  playTone('click');
  const target = resultObj || state.currentReviewResult;
  if (!target) {
    showToast('Tidak ada data kuis untuk dibahas.');
    return;
  }

  state.currentReviewResult = target;
  const listContainer = document.getElementById('review-list-container');
  const titleHeader = document.getElementById('review-header-title');

  if (titleHeader) {
    titleHeader.textContent = `Pembahasan: ${target.materiJudul} (Nilai: ${target.skor})`;
  }
  listContainer.innerHTML = '';

  const soalList = Array.isArray(target.soalData) ? target.soalData : [];
  const jawabanList = Array.isArray(target.jawabanData) ? target.jawabanData : [];
  if (!soalList.length) {
    // Kuis lama yang dipulihkan dengan kode siswa: nilainya ada, rincian soalnya tidak ikut
    listContainer.innerHTML = `
      <div class="review-empty-note">
        <div class="review-empty-emoji">📦</div>
        <p><strong>Nilai kuis ini tersimpan, tetapi rincian soalnya tidak ikut pindah ke HP ini.</strong></p>
        <p>Pembahasan lengkap tersedia untuk 10 kuis terakhir. Ayo main lagi materi ini untuk melihat pembahasannya!</p>
      </div>`;
  }

  const letters = ['A', 'B', 'C', 'D'];
  soalList.forEach((soal, idx) => {
    const userAns = jawabanList.find(a => a.soalId === soal.id);
    const userChoice = userAns ? userAns.dipilih : -1;
    const isCorrect = userAns && userAns.status === 'benar';

    const card = document.createElement('div');
    card.className = 'review-item-card';

    let userAnsText = userChoice >= 0 ? `${letters[userChoice]}. ${soal.pilihan[userChoice]}` : 'Tidak dijawab (Waktu habis)';
    if (userAns && userAns.jawabanTeks) userAnsText = userAns.jawabanTeks;
    if (userAns && userAns.percobaan === 2) userAnsText += ' (percobaan kedua)';
    const correctAnsText = `${letters[soal.jawabanBenar]}. ${soal.pilihan[soal.jawabanBenar]}`;

    card.innerHTML = `
      <div class="review-item-header">
        <span class="question-badge">Soal ${idx + 1}</span>
        <span class="review-status-tag ${isCorrect ? 'correct' : 'wrong'}">
          ${isCorrect ? '✓ Benar' : '✗ Belum Tepat'}
        </span>
      </div>
      <div class="review-question-text">${soal.pertanyaan}</div>
      <div class="review-answers-box">
        <div class="review-ans-row">
          <strong>Jawaban Kamu:</strong>
          <span style="color: ${isCorrect ? '#059669' : '#BE123C'}; font-weight: 700;">${userAnsText}</span>
        </div>
        <div class="review-ans-row">
          <strong>Kunci Jawaban:</strong>
          <span style="color: #059669; font-weight: 700;">${correctAnsText}</span>
        </div>
      </div>
      <div class="review-explanation-box">
        💡 <strong>Pembahasan:</strong> ${soal.pembahasan}
      </div>
    `;
    listContainer.appendChild(card);
  });

  switchPage('view-review');
}

// ==========================================================================
// 12. DOWNLOAD PDF SHEET (A4 PRINT-READY)
// ==========================================================================
function downloadResultPDF() {
  playTone('click');
  const result = state.currentReviewResult;
  if (!result) {
    showToast('Pilih riwayat kuis terlebih dahulu.');
    return;
  }

  if (typeof window.jspdf === 'undefined' || !window.jspdf.jsPDF) {
    showToast('Modul PDF belum selesai dimuat. Pastikan perangkat terhubung ke internet.');
    return;
  }

  showToast('Menyiapkan lembar kerja PDF...');

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const studentName = result.playerName || (state.user ? state.user.nama : 'Siswa');
  const cleanStudentName = studentName.replace(/[^a-zA-Z0-9]/g, '_');
  const cleanMapel = result.mapelNama.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `Quiz_${cleanMapel}_Kelas_${result.kelas}_${cleanStudentName}.pdf`;

  // PDF Layout Specs
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  let cursorY = margin;

  // Header Banner
  doc.setFillColor(79, 70, 229); // Primary Indigo
  doc.rect(margin, cursorY, pageWidth - (margin * 2), 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('KUISPINTAR SD — LEMBAR HASIL BELAJAR', margin + 6, cursorY + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Game Edukasi Interaktif Berbasis Kurikulum Merdeka', margin + 6, cursorY + 16);

  cursorY += 30;

  // Student & Quiz Metadata Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, cursorY, pageWidth - (margin * 2), 30, 'FD');

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Nama Siswa   : ${studentName}`, margin + 4, cursorY + 6);
  const schoolName = (state.user && state.user.sekolah) ? state.user.sekolah : 'SD Merdeka';
  doc.text(`Asal Sekolah : ${schoolName}`, margin + 4, cursorY + 12);
  doc.text(`Kelas / Fase : Kelas ${result.kelas} SD`, margin + 4, cursorY + 18);
  doc.text(`Mata Pelajaran: ${result.mapelNama}`, margin + 4, cursorY + 24);

  doc.text(`Materi     : ${result.materiJudul}`, margin + 95, cursorY + 6);
  doc.text(`Tanggal    : ${new Date(result.tanggal).toLocaleDateString('id-ID')}`, margin + 95, cursorY + 13);

  // Score Badge
  doc.setFillColor(16, 185, 129); // Green
  doc.rect(pageWidth - margin - 35, cursorY + 4, 30, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text('NILAI AKHIR', pageWidth - margin - 31, cursorY + 10);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(`${result.skor}`, pageWidth - margin - 26, cursorY + 19);

  cursorY += 34;

  doc.setFontSize(11);
  doc.setTextColor(79, 70, 229);
  doc.setFont('helvetica', 'bold');
  doc.text('RINCIAN 10 SOAL, KUNCI JAWABAN & PEMBAHASAN LENGKAP', margin, cursorY);
  cursorY += 6;

  // Iterate over 10 questions with dynamic auto-wrap height
  const letters = ['A', 'B', 'C', 'D'];
  result.soalData.forEach((soal, index) => {
    const userAns = result.jawabanData.find(a => a.soalId === soal.id);
    const userChoice = userAns ? userAns.dipilih : -1;
    const isCorrect = userAns && userAns.status === 'benar';

    const qTitle = `No. ${index + 1} (${soal.kesulitan.toUpperCase()}): ${soal.pertanyaan}`;
    const splitTitle = doc.splitTextToSize(qTitle, pageWidth - (margin * 2) - 8);
    const userLabel = userChoice >= 0 ? `${letters[userChoice]}` : 'Tidak dijawab';
    const keyLabel = `${letters[soal.jawabanBenar]}. ${soal.pilihan[soal.jawabanBenar]}`;
    const ansText = `Jawaban Kamu: ${userLabel} (${isCorrect ? 'BENAR' : 'SALAH'})  |  Kunci: ${keyLabel}`;
    const expl = `Pembahasan: ${soal.pembahasan}`;
    const splitExpl = doc.splitTextToSize(expl, pageWidth - (margin * 2) - 8);

    const titleH = splitTitle.length * 4.2;
    const explH = splitExpl.length * 3.8;
    const cardH = Math.max(24, 6 + titleH + 5 + 4 + explH + 4);

    // Check page break
    if (cursorY + cardH > pageHeight - 15) {
      doc.addPage();
      cursorY = margin;
    }

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, cursorY, pageWidth - (margin * 2), cardH, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(splitTitle, margin + 4, cursorY + 5);

    let currentY = cursorY + 5 + titleH;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(ansText, margin + 4, currentY + 3);

    currentY += 7;

    doc.setTextColor(30, 64, 175);
    doc.text(splitExpl, margin + 4, currentY + 3);

    cursorY += cardH + 4;
  });

  // Footer page notes
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text('Dokumen dicetak secara resmi melalui aplikasi KuisPintar SD — Siap Belajar Sepanjang Hayat.', margin, pageHeight - 6);

  // Save PDF
  doc.save(filename);
}

// ==========================================================================
// 13. LEARNING HISTORY (RIWAYAT BELAJAR)
// ==========================================================================
function renderHistoryView() {
  const container = document.getElementById('history-list-container');
  const gradeFilter = document.getElementById('filter-history-grade');
  const searchFilter = document.getElementById('filter-history-search');

  if (!container) return;

  const selectedGrade = gradeFilter ? gradeFilter.value : 'all';
  const searchTerm = searchFilter ? searchFilter.value.toLowerCase().trim() : '';

  let filtered = getUserResultsHistory();

  if (selectedGrade !== 'all') {
    filtered = filtered.filter(r => r.kelas === parseInt(selectedGrade, 10));
  }

  if (searchTerm) {
    filtered = filtered.filter(r =>
      r.mapelNama.toLowerCase().includes(searchTerm) ||
      r.materiJudul.toLowerCase().includes(searchTerm)
    );
  }

  container.innerHTML = '';
  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 3rem 1rem; color: #64748B;">
        <span style="font-size: 3rem; display: block; margin-bottom: 0.5rem;">📜</span>
        <h4 style="font-size: 1.15rem; font-weight: 700; color: #1E293B;">Belum Ada Riwayat Kuis</h4>
        <p style="font-size: 0.85rem;">Pilih mata pelajaran dan materi di beranda untuk mulai mengerjakan kuis!</p>
      </div>
    `;
    return;
  }

  filtered.forEach(item => {
    const card = document.createElement('div');
    card.className = 'topic-card';

    const formattedDate = new Date(item.tanggal).toLocaleDateString('id-ID', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    card.innerHTML = `
      <div class="topic-info">
        <h4>${item.materiJudul}</h4>
        <p>Kelas ${item.kelas} SD • ${item.mapelNama} • ${formattedDate}</p>
        <div class="topic-meta">
          <span class="topic-badge-pill" style="background: ${item.skor >= 70 ? '#D1FAE5' : '#FEF3C7'}; color: ${item.skor >= 70 ? '#065F46' : '#92400E'};">
            Skor: ${item.skor} (${item.jumlahBenar} Benar / ${item.jumlahSalah} Salah)
          </span>
        </div>
      </div>
      <button class="btn-play-topic" style="background: #4F46E5;" onclick="openReviewPageById('${item.id}')">
        Pembahasan 💡
      </button>
    `;
    container.appendChild(card);
  });
}

function openReviewPageById(resultId) {
  const found = state.resultsHistory.find(r => r.id === resultId);
  if (found) {
    openReviewPage(found);
  }
}

// ==========================================================================
// 14. LEADERBOARD SCREEN
// ==========================================================================
function updateLeaderboardMapelOptions() {
  const gradeFilter = document.getElementById('filter-lb-grade');
  const mapelFilter = document.getElementById('filter-lb-mapel');
  if (!mapelFilter) return;

  const currentVal = mapelFilter.value;
  mapelFilter.innerHTML = '<option value="all">Semua Mata Pelajaran</option>';

  const gradeVal = gradeFilter ? gradeFilter.value : 'all';
  let availableMapels = [];

  if (gradeVal === 'all') {
    const seenIds = new Set();
    ['faseA', 'faseB', 'faseC'].forEach(f => {
      if (KURIKULUM_STRUCTURE[f] && Array.isArray(KURIKULUM_STRUCTURE[f].mapel)) {
        KURIKULUM_STRUCTURE[f].mapel.forEach(m => {
          if (!seenIds.has(m.id)) {
            seenIds.add(m.id);
            availableMapels.push(m);
          }
        });
      }
    });
  } else {
    const g = parseInt(gradeVal, 10);
    let faseKey = g <= 2 ? 'faseA' : (g <= 4 ? 'faseB' : 'faseC');
    if (KURIKULUM_STRUCTURE[faseKey]) {
      availableMapels = KURIKULUM_STRUCTURE[faseKey].mapel;
    }
  }

  availableMapels.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = `${m.icon || '📚'} ${m.nama}`;
    if (m.id === currentVal) opt.selected = true;
    mapelFilter.appendChild(opt);
  });
}

function handleLeaderboardFilterChange() {
  updateLeaderboardMapelOptions();
  renderLeaderboardView();
}

/** Nama ringkas untuk papan peringkat: "Budi Santoso" → "Budi S." (privasi anak). */
function shortDisplayName(nama) {
  const full = String(nama || 'Teman Belajar').trim();
  if (full === 'Teman Belajar') return full;
  const parts = full.split(/\s+/);
  if (parts.length <= 1) return parts[0];
  return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`;
}

function isSelfLeaderboardItem(item) {
  if (item.self) return true;
  if (!state.user || !state.user.nama || !item.nama) return false;
  if (item.ownerId) return item.ownerId === state.user.id;
  const sameName = item.nama.toLowerCase() === state.user.nama.toLowerCase() && item.kelas === state.user.kelas;
  // Entri yang dibuat di HP ini (id "lb-u-") selalu milik pemain sendiri
  if (String(item.id || '').startsWith('lb-u-')) return sameName;
  if (typeof Cloud !== 'undefined' && Cloud.enabled()) return false;
  return sameName;
}

function renderLeaderboardView() {
  const podiumContainer = document.getElementById('lb-podium-container');
  const tableContainer = document.getElementById('lb-table-container');
  const gradeFilter = document.getElementById('filter-lb-grade');
  const mapelFilter = document.getElementById('filter-lb-mapel');
  const headerSubtitle = document.getElementById('lb-header-subtitle');
  const meCard = document.getElementById('lb-me-card');

  if (!podiumContainer || !tableContainer) return;

  const targetGrade = gradeFilter ? gradeFilter.value : 'all';
  const targetMapel = mapelFilter ? mapelFilter.value : 'all';

  // Periode: minggu ini (direset tiap Senin) atau sepanjang masa
  const wk = currentWeekKey();
  const hasWeekly = state.leaderboardData.some(it => it.weekPoin !== undefined && it.weekPoin !== null);
  const period = hasWeekly ? (state.lbPeriod || 'week') : 'all';
  const periodBox = document.getElementById('lb-period-toggle');
  if (periodBox) {
    periodBox.hidden = !hasWeekly;
    periodBox.querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.period === period);
      b.setAttribute('aria-pressed', b.dataset.period === period ? 'true' : 'false');
    });
  }
  const pointsOf = it => (period === 'week' ? (it.week === wk ? (it.weekPoin || 0) : 0) : it.totalPoin);

  let list = state.leaderboardData.map(it => ({ ...it, totalPoin: pointsOf(it) }));
  if (period === 'week') list = list.filter(it => it.totalPoin > 0);

  // 1. Filter by Tingkat Kelas
  if (targetGrade !== 'all') {
    const g = parseInt(targetGrade, 10);
    list = list.filter(item => item.kelas === g);
  }

  // 2. Filter by Mata Pelajaran
  if (targetMapel !== 'all') {
    list = list.filter(item => item.mapelId === targetMapel);
  } else {
    // "Semua Mata Pelajaran": jumlahkan poin per siswa agar tiap siswa muncul sekali
    const studentMap = {};
    list.forEach(item => {
      const key = item.pid ? `pid_${item.pid}` : `${item.nama.toLowerCase()}_k${item.kelas}`;
      if (!studentMap[key]) {
        studentMap[key] = { ...item, sekolah: item.sekolah || 'SD Merdeka', mapelNama: '' };
      } else {
        studentMap[key].totalPoin += item.totalPoin;
        studentMap[key].streak = Math.max(studentMap[key].streak || 1, item.streak || 1);
        studentMap[key].self = studentMap[key].self || item.self;
      }
    });
    list = Object.values(studentMap);
  }

  list.sort((a, b) => b.totalPoin - a.totalPoin);

  if (headerSubtitle) {
    const gradeLabel = targetGrade === 'all' ? 'Semua kelas' : `Kelas ${targetGrade}`;
    let mapelLabel = 'semua pelajaran';
    if (targetMapel !== 'all' && mapelFilter && mapelFilter.selectedIndex >= 0) {
      mapelLabel = mapelFilter.options[mapelFilter.selectedIndex].text;
    }
    headerSubtitle.textContent = `${gradeLabel} • ${mapelLabel}${period === 'week' ? ' • direset setiap Senin' : ''}`;
  }

  // Kartu "Posisimu": pemain selalu tahu di mana dirinya
  const myIndex = list.findIndex(isSelfLeaderboardItem);
  if (meCard) {
    const av = getAvatarObject(state.user ? state.user.avatar : 'kucing');
    if (state.currentRole === 'teacher') {
      meCard.innerHTML = '';
      meCard.hidden = true;
    } else if (myIndex >= 0) {
      const me = list[myIndex];
      const ahead = myIndex > 0 ? list[myIndex - 1].totalPoin - me.totalPoin : 0;
      meCard.hidden = false;
      meCard.innerHTML = `
        <div class="lb-me-rank">#${myIndex + 1}</div>
        <div class="lb-me-avatar ${avatarFrameClass(state.user.level || 1)}${(state.user.level || 1) >= 7 ? ' has-crown' : ''}" aria-hidden="true">${av.emoji}</div>
        <div class="lb-me-info">
          <strong>Posisimu: peringkat ${myIndex + 1} dari ${list.length}</strong>
          <span>${myIndex === 0 ? 'Kamu juara 1! Pertahankan ya 👑' : `Butuh ${ahead + 1} poin lagi untuk naik 1 peringkat 🚀`}</span>
        </div>
        <div class="lb-me-pts">⭐ ${me.totalPoin}</div>
        ${(!state.user || state.user.nama === 'Teman Belajar') ? '<button type="button" class="btn btn-primary btn-sm lb-me-cta" onclick="openProfileModal(false)">Isi Namaku</button>' : ''}`;
    } else {
      const isGuestName = !state.user || !state.user.nama || state.user.nama === 'Teman Belajar';
      meCard.hidden = false;
      meCard.innerHTML = `
        <div class="lb-me-avatar" aria-hidden="true">${av.emoji}</div>
        <div class="lb-me-info">
          <strong>${isGuestName ? 'Kamu belum ada di papan peringkat' : (period === 'week' ? 'Minggu ini kamu belum dapat poin' : 'Namamu belum muncul di sini')}</strong>
          <span>${isGuestName ? 'Tulis nama panggilanmu dulu, lalu selesaikan kuis untuk ikut berlomba!' : (period === 'week' ? 'Selesaikan kuis untuk masuk peringkat minggu ini!' : 'Selesaikan kuis di kelas & pelajaran ini untuk masuk peringkat!')}</span>
        </div>
        ${isGuestName ? '<button type="button" class="btn btn-primary btn-sm" onclick="openProfileModal(false)">Isi Nama</button>' : ''}`;
    }
  }

  // Podium (Top 3) — hanya bila minimal 3 pemain agar tidak terlihat kosong
  podiumContainer.innerHTML = '';
  podiumContainer.hidden = list.length < 3;
  const podiumItem = (item, place) => {
    if (!item) return '';
    const av = getAvatarObject(item.avatar);
    const cls = place === 1 ? 'podium-first' : (place === 2 ? 'podium-second' : 'podium-third');
    return `
      <div class="podium-item ${cls}${isSelfLeaderboardItem(item) ? ' is-me' : ''}">
        <div class="podium-avatar-wrap">
          ${place === 1 ? '<div class="podium-crown">👑</div>' : ''}
          <div class="podium-avatar">${av.emoji}</div>
        </div>
        <div class="podium-name">${shortDisplayName(item.nama)}</div>
        <div class="podium-school">🏫 ${item.sekolah || 'SD Merdeka'}</div>
        <div class="podium-points">${item.totalPoin} Poin</div>
        <div class="podium-block">${place}</div>
      </div>`;
  };
  if (list.length >= 3) {
    podiumContainer.innerHTML = podiumItem(list[1], 2) + podiumItem(list[0], 1) + podiumItem(list[2], 3);
  }

  // Tabel peringkat
  tableContainer.innerHTML = '';
  if (list.length === 0) {
    tableContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">🌟</div>
        <h4>${period === 'week' ? 'Minggu ini belum ada nilai' : 'Belum ada nilai di sini'}</h4>
        <p>${period === 'week' ? 'Peringkat minggu ini dimulai dari nol setiap Senin. Jadilah yang pertama!' : 'Jadilah yang pertama menyelesaikan kuis di kelas dan pelajaran ini!'}</p>
      </div>
    `;
    return;
  }

  list.forEach((item, index) => {
    const av = getAvatarObject(item.avatar);
    const row = document.createElement('div');
    const mine = isSelfLeaderboardItem(item);
    row.className = `lb-row${mine ? ' is-me' : ''}`;

    let rankClass = '';
    if (index === 0) rankClass = 'gold';
    else if (index === 1) rankClass = 'silver';
    else if (index === 2) rankClass = 'bronze';

    const mapelBadge = item.mapelNama ? `<span class="lb-mapel-pill">${item.mapelNama}</span>` : '';

    row.innerHTML = `
      <div class="lb-rank ${rankClass}">${index + 1}</div>
      <div class="lb-user">
        <div class="lb-user-avatar" aria-hidden="true">${av.emoji}</div>
        <div class="lb-user-info">
          <h5>${shortDisplayName(item.nama)}${mine ? ' <span class="lb-you-pill">Kamu</span>' : ''} ${mapelBadge}</h5>
          <span>Kelas ${item.kelas} • 🏫 ${item.sekolah || 'SD Merdeka'} • 🔥 ${item.streak || 1} hari</span>
        </div>
      </div>
      <div class="lb-pts">⭐ ${item.totalPoin}</div>
    `;
    tableContainer.appendChild(row);
  });
}

// ==========================================================================
// 15. ANALYTICS & STATS SCREEN
// ==========================================================================
function renderAnalyticsView() {
  const userResults = getUserResultsHistory();
  const totalCompleted = userResults.length;
  const avgEl = document.getElementById('analytics-avg-score');
  const favMapelEl = document.getElementById('analytics-fav-mapel');
  const highMateriEl = document.getElementById('analytics-highest-materi');
  const practiceMateriEl = document.getElementById('analytics-practice-materi');
  const emptyBox = document.getElementById('analytics-empty');
  const emptyTitle = document.getElementById('analytics-empty-title');
  const emptyText = document.getElementById('analytics-empty-text');

  // Kotak penjelasan saat data masih sedikit (kurang dari 3 kuis)
  if (emptyBox) {
    emptyBox.hidden = totalCompleted >= 3;
    if (emptyTitle) emptyTitle.textContent = totalCompleted === 0 ? 'Belum ada kuis yang selesai' : `Baru ${totalCompleted} kuis selesai`;
    if (emptyText) emptyText.textContent = `Selesaikan ${3 - Math.min(totalCompleted, 3)} kuis lagi, nanti statistik dan grafikmu makin lengkap.`;
  }

  if (totalCompleted === 0) {
    if (avgEl) avgEl.textContent = '-';
    if (favMapelEl) favMapelEl.textContent = '-';
    if (highMateriEl) highMateriEl.textContent = '-';
    if (practiceMateriEl) practiceMateriEl.textContent = '-';
    drawStatsChart();
    return;
  }

  const totalScores = userResults.reduce((a, b) => a + b.skor, 0);
  if (avgEl) avgEl.textContent = Math.round(totalScores / totalCompleted);

  // Mapel yang paling sering dimainkan
  const mapelCount = {};
  userResults.forEach(r => {
    mapelCount[r.mapelNama] = (mapelCount[r.mapelNama] || 0) + 1;
  });
  const favMapel = Object.keys(mapelCount).reduce((a, b) => mapelCount[a] >= mapelCount[b] ? a : b);
  if (favMapelEl) favMapelEl.textContent = favMapel;

  // Nilai terbaik per materi, lalu ambil yang tertinggi & terendah (tidak boleh materi yang sama)
  const bestPerMateri = {};
  userResults.forEach(r => {
    if (!(r.materiJudul in bestPerMateri) || r.skor > bestPerMateri[r.materiJudul]) bestPerMateri[r.materiJudul] = r.skor;
  });
  const ranked = Object.entries(bestPerMateri).sort((a, b) => b[1] - a[1]);
  const [hiName, hiScore] = ranked[0];
  if (highMateriEl) highMateriEl.textContent = `${hiName} (${hiScore})`;
  if (practiceMateriEl) {
    const last = ranked[ranked.length - 1];
    practiceMateriEl.textContent = (ranked.length > 1 && last[1] < 80)
      ? `${last[0]} (${last[1]})`
      : (ranked.length > 1 ? 'Semua bagus! 🎉' : '-');
  }

  drawStatsChart();
}

function drawStatsChart() {
  const canvas = document.getElementById('stats-chart-canvas');
  if (!canvas) return;

  // Kanvas tajam di HP (ikut lebar kartu & kepadatan layar)
  const cssW = Math.max(260, Math.round(canvas.parentElement ? canvas.parentElement.clientWidth : 600));
  const cssH = cssW < 480 ? 200 : 240;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = cssW;
  const h = cssH;
  ctx.clearRect(0, 0, w, h);

  const isDark = state.settings.theme === 'dark' || document.documentElement.getAttribute('data-theme') === 'dark';
  const textColor = isDark ? '#F8FAFC' : '#1E293B';
  const mutedTextColor = isDark ? '#94A3B8' : '#64748B';
  const gridColor = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(100,116,139,0.15)';

  const userResults = getUserResultsHistory();
  const data = userResults.slice(0, 8).reverse().map(r => r.skor);
  if (data.length < 2) {
    ctx.fillStyle = mutedTextColor;
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(data.length === 0 ? 'Grafik muncul setelah kamu main kuis 📈' : 'Main 1 kuis lagi untuk melihat grafikmu 📈', w / 2, h / 2);
    return;
  }

  const padLeft = 34;
  const padRight = 12;
  const padTop = 22;
  const padBottom = 26;
  const chartW = w - padLeft - padRight;
  const chartH = h - padTop - padBottom;

  // Garis bantu 0 / 50 / 100
  ctx.font = '11px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'right';
  [0, 50, 100].forEach(v => {
    const y = padTop + chartH - (v / 100) * chartH;
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(w - padRight, y);
    ctx.stroke();
    ctx.fillStyle = mutedTextColor;
    ctx.fillText(String(v), padLeft - 6, y + 4);
  });

  const slot = chartW / data.length;
  const barWidth = Math.min(40, slot * 0.6);

  data.forEach((score, i) => {
    const x = padLeft + i * slot + (slot - barWidth) / 2;
    const barH = Math.max(2, (score / 100) * chartH);
    const y = padTop + chartH - barH;

    const grad = ctx.createLinearGradient(0, y, 0, y + barH);
    grad.addColorStop(0, score >= 70 ? '#10B981' : '#6366F1');
    grad.addColorStop(1, score >= 70 ? '#34D399' : '#06B6D4');
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, barWidth, barH, [6, 6, 0, 0]);
    } else {
      ctx.rect(x, y, barWidth, barH);
    }
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.font = 'bold 12px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${score}`, x + barWidth / 2, y - 6);

    ctx.fillStyle = mutedTextColor;
    ctx.font = '11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(i === data.length - 1 ? 'Terbaru' : `#${i + 1}`, x + barWidth / 2, h - 8);
  });
}

// ==========================================================================
// 16. BADGES SHOWCASE
// ==========================================================================
function repairBadgeState() {
  // Versi lama memberi lencana "Quiz Pertama" sebelum kuis apa pun dikerjakan
  if (!state.user || !Array.isArray(state.user.badgesEarned)) return;
  if (state.user.badgesEarned.includes('quiz_pertama') && getUserResultsHistory().length === 0) {
    state.user.badgesEarned = state.user.badgesEarned.filter(id => id !== 'quiz_pertama');
    try { localStorage.setItem(APP_STORAGE_KEYS.PROFILE, JSON.stringify(state.user)); } catch (e) {}
  }
}

function renderBadgesShowcase() {
  const grid = document.getElementById('badges-showcase-grid');
  if (!grid) return;

  const earnedIds = state.user && Array.isArray(state.user.badgesEarned) ? state.user.badgesEarned : [];
  grid.innerHTML = '';

  // Lencana yang sudah didapat tampil paling depan
  const sorted = [...BADGE_DEFINITIONS].sort((a, b) =>
    Number(earnedIds.includes(b.id)) - Number(earnedIds.includes(a.id)));

  sorted.forEach(b => {
    const isUnlocked = earnedIds.includes(b.id);
    const item = document.createElement('div');
    item.className = `badge-card-item ${isUnlocked ? '' : 'locked'}`;
    item.setAttribute('aria-label', `${b.nama}: ${isUnlocked ? 'sudah didapat' : 'belum didapat'}. ${b.deskripsi}`);

    item.innerHTML = `
      <div class="badge-card-icon" aria-hidden="true">${b.icon}</div>
      <div class="badge-card-title">${b.nama}</div>
      <div class="badge-card-desc">${b.deskripsi}</div>
      ${isUnlocked ? '' : '<div class="badge-card-lock" aria-hidden="true">🔒</div>'}
    `;
    grid.appendChild(item);
  });

  const progressText = document.getElementById('badges-progress-text');
  const earnedCount = BADGE_DEFINITIONS.filter(b => earnedIds.includes(b.id)).length;
  if (progressText) {
    progressText.textContent = earnedCount === 0
      ? `0 dari ${BADGE_DEFINITIONS.length} lencana. Selesaikan kuis pertamamu untuk lencana pertama! 🎯`
      : `Kamu sudah punya ${earnedCount} dari ${BADGE_DEFINITIONS.length} lencana. Terus kumpulkan!`;
  }
  const toggleBtn = document.getElementById('btn-toggle-badges');
  if (toggleBtn) {
    const expanded = !grid.classList.contains('is-collapsed');
    toggleBtn.textContent = expanded ? 'Tampilkan lebih sedikit' : `Lihat semua (${BADGE_DEFINITIONS.length})`;
    toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  }
}

function toggleBadgesShowcase() {
  const grid = document.getElementById('badges-showcase-grid');
  if (!grid) return;
  grid.classList.toggle('is-collapsed');
  playTone('click');
  renderBadgesShowcase();
  if (grid.classList.contains('is-collapsed')) {
    const title = document.getElementById('btn-toggle-badges');
    if (title) title.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

// ==========================================================================
// 17. TEACHER / ADMIN MODE (BANK SOAL MANAGER)
// ==========================================================================
function setupTeacherMode() {
  const form = document.getElementById('form-add-question');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      saveNewCustomQuestion();
    });
  }

  const btnExport = document.getElementById('btn-export-json');
  if (btnExport) {
    btnExport.addEventListener('click', exportQuestionsJSON);
  }

  const btnImport = document.getElementById('input-import-json');
  if (btnImport) {
    btnImport.addEventListener('change', importQuestionsJSON);
  }

  // Word (.docx) & PDF (.pdf) Document Upload Listeners
  const inputDoc = document.getElementById('input-doc-file');
  if (inputDoc) {
    inputDoc.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleDocumentFileUpload(e.target.files[0]);
        e.target.value = ''; // Reset input
      }
    });
  }

  const dropzone = document.getElementById('doc-upload-dropzone');
  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('drag-over');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleDocumentFileUpload(e.dataTransfer.files[0]);
      }
    });
  }

  const btnShowTemplate = document.getElementById('btn-show-template-info');
  if (btnShowTemplate) {
    btnShowTemplate.addEventListener('click', () => {
      document.getElementById('modal-template-info').classList.add('show');
    });
  }

  const btnSaveImported = document.getElementById('btn-save-imported-questions');
  if (btnSaveImported) {
    btnSaveImported.addEventListener('click', saveExtractedDocumentQuestions);
  }

  const btnSaveAllExcel = document.getElementById('btn-save-all-excel-sheets');
  if (btnSaveAllExcel) {
    btnSaveAllExcel.addEventListener('click', saveAllExcelExtractedSheets);
  }
}

// ==========================================================================
// 17B. WORD (.DOCX), PDF (.PDF), & EXCEL (.XLSX) DOCUMENT TEXT EXTRACTION
// ==========================================================================
function handleDocumentFileUpload(file) {
  if (!file) return;
  const fileName = file.name;
  const ext = fileName.split('.').pop().toLowerCase();

  showToast(`Membaca berkas: ${fileName}...`);

  if (ext === 'xlsx' || ext === 'xls') {
    // Process Excel Multi-Sheet via SheetJS
    handleExcelMultiSheetUpload(file);
    return;

  } else if (ext === 'docx') {
    // Process Word document via Mammoth.js
    if (typeof mammoth === 'undefined') {
      alert('Library Mammoth.js belum siap. Pastikan koneksi internet aktif.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const arrayBuffer = e.target.result;
      mammoth.extractRawText({ arrayBuffer: arrayBuffer })
        .then((result) => {
          const text = result.value;
          const parsed = parseTextToQuizQuestions(text);
          showDocumentPreviewModal(fileName, parsed);
        })
        .catch((err) => {
          alert('Gagal mengekstrak berkas Word: ' + err.message);
        });
    };
    reader.readAsArrayBuffer(file);

  } else if (ext === 'pdf') {
    // Process PDF document via Mozilla PDF.js
    if (typeof pdfjsLib === 'undefined') {
      alert('Library PDF.js belum siap. Pastikan koneksi internet aktif.');
      return;
    }
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const typedarray = new Uint8Array(e.target.result);
        const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
        let fullText = '';

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map(item => item.str).join(' ');
          fullText += pageText + '\n';
        }

        const parsed = parseTextToQuizQuestions(fullText);
        showDocumentPreviewModal(fileName, parsed);
      } catch (err) {
        alert('Gagal mengekstrak berkas PDF: ' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);

  } else if (ext === 'txt') {
    // Plain text document
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      const parsed = parseTextToQuizQuestions(text);
      showDocumentPreviewModal(fileName, parsed);
    };
    reader.readAsText(file);

  } else {
    alert('Format file tidak didukung. Harap gunakan berkas Excel (.xlsx), Word (.docx), PDF (.pdf), atau Notepad (.txt).');
  }
}

// ==========================================================================
// 17C. EXCEL MULTI-SHEET PARSER & TEMPLATE GENERATOR
// ==========================================================================
function handleExcelMultiSheetUpload(file) {
  if (typeof XLSX === 'undefined') {
    alert('Library SheetJS (XLSX) belum siap. Pastikan koneksi internet aktif.');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const extractedSheets = [];

      const mapelNameMapping = {
        matematika: { id: 'matematika', nama: 'Matematika' },
        indonesia: { id: 'bindonesia', nama: 'Bahasa Indonesia' },
        ipas: { id: 'ipas', nama: 'IPAS (Sains & Sosial)' },
        pancasila: { id: 'pancasila', nama: 'Pendidikan Pancasila' },
        agama: { id: 'pai', nama: 'Pendidikan Agama & Budi Pekerti' },
        koding: { id: 'koding_ai', nama: 'Koding & AI' },
        ai: { id: 'koding_ai', nama: 'Koding & AI' },
        inggris: { id: 'binggris', nama: 'Bahasa Inggris' },
        seni: { id: 'senibudaya', nama: 'Seni dan Budaya' },
        pjok: { id: 'pjok', nama: 'PJOK' }
      };

      workbook.SheetNames.forEach((sheetName) => {
        const worksheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!rows || rows.length === 0) return;

        // Auto-detect grade from sheet name (e.g., "Kelas 1", "Kelas 4", "K2", "Sheet1")
        let grade = 1;
        const numMatch = sheetName.match(/(\d+)/);
        if (numMatch) {
          grade = Math.min(6, Math.max(1, parseInt(numMatch[1], 10)));
        } else if (/fase\s*a/i.test(sheetName)) {
          grade = 1;
        } else if (/fase\s*b/i.test(sheetName)) {
          grade = 3;
        } else if (/fase\s*c/i.test(sheetName)) {
          grade = 5;
        }

        const questionsInSheet = [];
        let detectedMapel = 'Matematika';
        let detectedMapelId = 'matematika';
        let detectedTopic = `Materi Kuis ${sheetName}`;

        rows.forEach((row, rIdx) => {
          // Normalize column keys
          const keys = Object.keys(row);
          const findVal = (terms) => {
            for (const t of terms) {
              const matchedKey = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '').includes(t.toLowerCase().replace(/[^a-z0-9]/g, '')));
              if (matchedKey && String(row[matchedKey]).trim() !== '') return String(row[matchedKey]).trim();
            }
            return '';
          };

          const qText = findVal(['pertanyaan', 'soal', 'teks', 'question']);
          const optA = findVal(['pilihana', 'opsia', 'jawaba', 'a']);
          const optB = findVal(['pilihanb', 'opsib', 'jawabb', 'b']);
          const optC = findVal(['pilihanc', 'opsic', 'jawabc', 'c']);
          const optD = findVal(['pilihand', 'opsid', 'jawabd', 'd']);
          const rawKey = findVal(['kuncijawaban', 'kunci', 'jawaban', 'key']);
          const expl = findVal(['pembahasan', 'penjelasan', 'alasan', 'explanation']) || 'Pembahasan pemahaman konsep soal ini.';
          const rowMapel = findVal(['matapelajaran', 'mapel', 'subject']);
          const rowTopic = findVal(['topikmateri', 'topik', 'materi', 'judul', 'topic']);

          if (rowMapel) {
            detectedMapel = rowMapel;
            const lowM = rowMapel.toLowerCase();
            for (const k in mapelNameMapping) {
              if (lowM.includes(k)) {
                detectedMapelId = mapelNameMapping[k].id;
                detectedMapel = mapelNameMapping[k].nama;
                break;
              }
            }
          }

          if (rowTopic) {
            detectedTopic = rowTopic;
          }

          if (qText && optA && optB) {
            // Convert answer key to 0-3 index
            let keyIndex = 0;
            const cleanKey = rawKey.toUpperCase();
            if (cleanKey.includes('B') || cleanKey === '2') keyIndex = 1;
            else if (cleanKey.includes('C') || cleanKey === '3') keyIndex = 2;
            else if (cleanKey.includes('D') || cleanKey === '4') keyIndex = 3;

            questionsInSheet.push({
              id: `excel-${Date.now().toString(36)}-${grade}-${rIdx + 1}`,
              pertanyaan: qText,
              pilihan: [optA, optB, optC || 'Pilihan C', optD || 'Pilihan D'],
              jawabanBenar: keyIndex,
              pembahasan: expl,
              kesulitan: 'sedang',
              keyDetected: rawKey !== ''
            });
          }
        });

        if (questionsInSheet.length > 0) {
          extractedSheets.push({
            sheetName: sheetName,
            grade: grade,
            fase: grade <= 2 ? 'A' : (grade <= 4 ? 'B' : 'C'),
            mapelId: detectedMapelId,
            mapelNama: detectedMapel,
            judulMateri: detectedTopic,
            deskripsi: `Materi hasil unggahan Excel Multi-Sheet (${sheetName}) untuk Kelas ${grade} SD.`,
            soal: questionsInSheet
          });
        }
      });

      if (extractedSheets.length === 0) {
        alert('Tidak ditemukan data butir soal yang valid pada file Excel ini.\n\nPastikan kolom Excel memiliki header: Pertanyaan, Pilihan A, Pilihan B, Pilihan C, Pilihan D, dan Kunci Jawaban.');
        return;
      }

      showExcelMultiSheetPreviewModal(file.name, extractedSheets);
    } catch (err) {
      alert('Gagal memproses file Excel: ' + err.message);
    }
  };
  reader.readAsArrayBuffer(file);
}

function showExcelMultiSheetPreviewModal(fileName, sheets) {
  const modal = document.getElementById('modal-excel-preview');
  const fileInfo = document.getElementById('excel-preview-file-info');
  const summaryText = document.getElementById('excel-preview-summary-text');
  const tabsContainer = document.getElementById('excel-sheet-tabs-container');

  state.excelExtractedSheets = sheets;
  state.activeExcelSheetIndex = 0;

  const totalQuestions = sheets.reduce((acc, s) => acc + s.soal.length, 0);

  if (fileInfo) fileInfo.textContent = `File: ${fileName}`;
  if (summaryText) summaryText.textContent = `${sheets.length} Sheet Kelas Ditemukan (Total ${totalQuestions} Butir Soal)`;

  // Render Sheet Tabs Buttons
  tabsContainer.innerHTML = '';
  sheets.forEach((sheetItem, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `excel-sheet-tab-btn ${idx === 0 ? 'active' : ''}`;
    btn.innerHTML = `📄 ${sheetItem.sheetName} (${sheetItem.soal.length} Soal)`;
    btn.onclick = () => switchActiveExcelSheetTab(idx);
    tabsContainer.appendChild(btn);
  });

  renderActiveExcelSheetView();

  document.getElementById('modal-teacher').classList.remove('show');
  modal.classList.add('show');
}

function switchActiveExcelSheetTab(index) {
  state.activeExcelSheetIndex = index;
  document.querySelectorAll('.excel-sheet-tab-btn').forEach((btn, idx) => {
    btn.classList.toggle('active', idx === index);
  });
  renderActiveExcelSheetView();
  playTone('click');
}

function renderActiveExcelSheetView() {
  const sheet = state.excelExtractedSheets[state.activeExcelSheetIndex];
  if (!sheet) return;

  const titleEl = document.getElementById('excel-active-sheet-title');
  const countEl = document.getElementById('excel-active-sheet-count');
  const listEl = document.getElementById('excel-active-sheet-questions-list');

  if (titleEl) titleEl.textContent = `Lembar: "${sheet.sheetName}" • Kelas ${sheet.grade} SD (${sheet.mapelNama})`;
  if (countEl) countEl.textContent = `${sheet.soal.length} Soal Terdeteksi`;

  listEl.innerHTML = '';
  const letters = ['A', 'B', 'C', 'D'];

  sheet.soal.forEach((q, qIdx) => {
    const card = document.createElement('div');
    card.className = 'doc-preview-item';

    card.innerHTML = `
      <div class="doc-preview-header">
        <span class="doc-preview-num">No. ${qIdx + 1} (${q.kesulitan.toUpperCase()})</span>
        <span class="doc-preview-status ${q.keyDetected ? 'ok' : 'warn'}">
          ${q.keyDetected ? `✓ Kunci: ${letters[q.jawabanBenar]}` : '⚠️ Periksa Kunci'}
        </span>
      </div>
      <div class="doc-preview-qtext">${q.pertanyaan}</div>
      <div class="doc-preview-opts-grid">
        ${q.pilihan.map((opt, oIdx) => `
          <div class="doc-preview-opt-row ${oIdx === q.jawabanBenar ? 'is-key' : ''}">
            <strong>${letters[oIdx]}.</strong> <span>${opt}</span>
          </div>
        `).join('')}
      </div>
      <div class="doc-preview-expl">
        💡 <strong>Pembahasan:</strong> ${q.pembahasan}
      </div>
    `;
    listEl.appendChild(card);
  });
}

function saveAllExcelExtractedSheets() {
  if (!state.excelExtractedSheets || state.excelExtractedSheets.length === 0) {
    alert('Tidak ada data sheet Excel untuk disimpan.');
    return;
  }

  const sheets = state.excelExtractedSheets;
  let totalSaved = 0;

  sheets.forEach((sheetPkg, sIdx) => {
    const newPkg = {
      id: `excel-pkg-${Date.now().toString(36)}-${sIdx}`,
      kelas: sheetPkg.grade,
      fase: sheetPkg.fase,
      mapelId: sheetPkg.mapelId,
      mapelNama: sheetPkg.mapelNama,
      judulMateri: sheetPkg.judulMateri,
      deskripsi: sheetPkg.deskripsi,
      soal: sheetPkg.soal
    };
    state.allQuizzes.push(newPkg);
    totalSaved += sheetPkg.soal.length;
  });

  // Simpan lewat jalur yang sama dengan soal kustom lain (format lama membuat soal Excel hilang)
  saveCustomQuizzesToStorage();

  document.getElementById('modal-excel-preview').classList.remove('show');
  showToast(`Hebat! ${totalSaved} butir soal dari ${sheets.length} sheet kelas berhasil ditambahkan! 🚀`);
  playTone('fanfare');

  // Switch to the grade of the first sheet
  state.selectedKelas = sheets[0].grade;
  updateFaseByKelas(sheets[0].grade);
  renderFaseAndGradeCards();
  renderSubjectsGrid();
}

/**
 * Generator Otomatis Berkas Excel Multi-Sheet (.xlsx) dengan 6 Tab Sheet Kelas 1 s.d. 6
 */
function generateAndDownloadExcelTemplate() {
  if (typeof XLSX === 'undefined') {
    alert('Library SheetJS belum siap. Pastikan internet aktif.');
    return;
  }

  showToast('Membuat berkas template Excel Multi-Sheet...');

  const wb = XLSX.utils.book_new();

  const templateClasses = [
    {
      sheetName: 'Kelas 1',
      mapel: 'Matematika',
      topik: 'Penjumlahan Ceria 1-10',
      sampleQ: [
        ['1', 'Matematika', 'Penjumlahan Ceria 1-10', 'Ada 3 buah apel merah dan 2 buah apel hijau. Berapa jumlah apel semuanya?', '4 apel', '5 apel', '6 apel', '7 apel', 'B', '3 + 2 = 5 apel.', 'mudah'],
        ['2', 'Matematika', 'Penjumlahan Ceria 1-10', 'Berapakah hasil dari 4 + 4 ?', '6', '7', '8', '9', 'C', '4 + 4 = 8.', 'mudah']
      ]
    },
    {
      sheetName: 'Kelas 2',
      mapel: 'Matematika',
      topik: 'Perkalian Dasar',
      sampleQ: [
        ['1', 'Matematika', 'Perkalian Dasar', 'Bentuk penjumlahan berulang dari perkalian 3 x 4 adalah...', '3 + 3 + 3 + 3', '4 + 4 + 4', '3 + 4', '4 + 3 + 4', 'B', '3 x 4 artinya 3 kelompok berisi 4 (4+4+4).', 'mudah'],
        ['2', 'Matematika', 'Perkalian Dasar', 'Berapakah hasil dari 2 x 5 ?', '7', '8', '10', '12', 'C', '2 x 5 = 10.', 'mudah']
      ]
    },
    {
      sheetName: 'Kelas 3',
      mapel: 'IPAS',
      topik: 'Bagian Tubuh Tumbuhan',
      sampleQ: [
        ['1', 'IPAS', 'Bagian Tubuh Tumbuhan', 'Bagian tumbuhan yang bertugas menyerap air dan zat hara dari dalam tanah adalah...', 'Daun', 'Akar', 'Bunga', 'Buah', 'B', 'Akar menyerap air dan mineral dari tanah.', 'mudah'],
        ['2', 'IPAS', 'Bagian Tubuh Tumbuhan', 'Tempat terjadinya proses fotosintesis pada tumbuhan adalah...', 'Batang', 'Akar', 'Daun', 'Biji', 'C', 'Daun memiliki klorofil untuk fotosintesis.', 'mudah']
      ]
    },
    {
      sheetName: 'Kelas 4',
      mapel: 'Pendidikan Pancasila',
      topik: 'Makna Sila-Sila Pancasila',
      sampleQ: [
        ['1', 'Pendidikan Pancasila', 'Makna Sila Pancasila', 'Simbol Bintang pada Garuda Pancasila merupakan lambang sila ke...', '1', '2', '3', '4', 'A', 'Sila ke-1 Ketuhanan Yang Maha Esa dilambangkan dengan Bintang.', 'mudah'],
        ['2', 'Pendidikan Pancasila', 'Makna Sila Pancasila', 'Semboyan bangsa Indonesia yang berarti berbeda-beda tetapi tetap satu jua adalah...', 'Tut Wuri Handayani', 'Bhinneka Tunggal Ika', 'Mitreka Satata', 'Garuda Jaya', 'B', 'Bhinneka Tunggal Ika adalah semboyan pemersatu bangsa.', 'mudah']
      ]
    },
    {
      sheetName: 'Kelas 5',
      mapel: 'IPAS',
      topik: 'Sistem Organ Pencernaan',
      sampleQ: [
        ['1', 'IPAS', 'Sistem Organ Pencernaan', 'Organ pertama tempat terjadinya pencernaan mekanik dan kimiawi pada manusia adalah...', 'Lambung', 'Mulut', 'Kerongkongan', 'Usus Halus', 'B', 'Pencernaan mekanik (gigi) dan kimiawi (ptialin) terjadi di mulut.', 'mudah'],
        ['2', 'IPAS', 'Sistem Organ Pencernaan', 'Gerakan meremas makanan di kerongkongan menuju lambung disebut gerakan...', 'Refleks', 'Peristaltik', 'Otomatis', 'Kontraksi', 'B', 'Gerak peristaltik meremas dan mendorong makanan.', 'mudah']
      ]
    },
    {
      sheetName: 'Kelas 6',
      mapel: 'Koding & AI',
      topik: 'Berpikir Komputasional',
      sampleQ: [
        ['1', 'Koding & AI', 'Berpikir Komputasional', 'Urutan langkah-langkah logis dan sistematis untuk memecahkan masalah komputasi disebut...', 'Algoritma', 'Variabel', 'Database', 'Hardware', 'A', 'Algoritma adalah serangkaian instruksi terstruktur.', 'mudah'],
        ['2', 'Koding & AI', 'Berpikir Komputasional', 'Kesalahan penulisan kode atau instruksi yang membuat program komputer tidak berjalan semestinya disebut...', 'Bug', 'Byte', 'Bit', 'Chip', 'A', 'Bug adalah istilah populer untuk kesalahan kode.', 'mudah']
      ]
    }
  ];

  const headerRow = [
    'No',
    'Mata Pelajaran',
    'Topik Materi',
    'Pertanyaan',
    'Pilihan A',
    'Pilihan B',
    'Pilihan C',
    'Pilihan D',
    'Kunci Jawaban',
    'Pembahasan',
    'Tingkat Kesulitan'
  ];

  templateClasses.forEach((cls) => {
    const sheetData = [headerRow, ...cls.sampleQ];
    const ws = XLSX.utils.aoa_to_sheet(sheetData);

    // Set column widths for comfortable editing in Excel
    ws['!cols'] = [
      { wch: 5 },  // No
      { wch: 18 }, // Mapel
      { wch: 22 }, // Topik
      { wch: 45 }, // Pertanyaan
      { wch: 20 }, // Pilihan A
      { wch: 20 }, // Pilihan B
      { wch: 20 }, // Pilihan C
      { wch: 20 }, // Pilihan D
      { wch: 14 }, // Kunci
      { wch: 35 }, // Pembahasan
      { wch: 12 }  // Kesulitan
    ];

    XLSX.utils.book_append_sheet(wb, ws, cls.sheetName);
  });

  // Write and trigger download
  XLSX.writeFile(wb, 'Template_Bank_Soal_SD_MultiSheet.xlsx');
  showToast('Template Excel Multi-Sheet berhasil diunduh! 📊');
}

/**
 * Intelligent Smart Parser untuk mengenali butir soal, opsi A-D, kunci jawaban, dan pembahasan.
 */
function parseTextToQuizQuestions(rawText) {
  if (!rawText || rawText.trim() === '') return [];

  // Normalize line breaks
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Regex pattern to split by question blocks (e.g., "1.", "No. 1.", "Soal 1:")
  const questionBlockRegex = /(?:^|\n)\s*(?:soal\s*)?(?:no\.?\s*)?(\d+)[\.\)\:\-]\s*([\s\S]*?)(?=(?:\n\s*(?:soal\s*)?(?:no\.?\s*)?\d+[\.\)\:\-]|$))/gi;
  const questions = [];
  let match;

  while ((match = questionBlockRegex.exec(text)) !== null) {
    const qNum = match[1];
    const blockContent = match[2].trim();

    // Extract options A, B, C, D
    const optAReg = /(?:^|\n)\s*[A|a][\.\)\:\-]\s*([^\n]+)/;
    const optBReg = /(?:^|\n)\s*[B|b][\.\)\:\-]\s*([^\n]+)/;
    const optCReg = /(?:^|\n)\s*[C|c][\.\)\:\-]\s*([^\n]+)/;
    const optDReg = /(?:^|\n)\s*[D|d][\.\)\:\-]\s*([^\n]+)/;

    const optAMatch = blockContent.match(optAReg);
    const optBMatch = blockContent.match(optBReg);
    const optCMatch = blockContent.match(optCReg);
    const optDMatch = blockContent.match(optDReg);

    // Question statement is everything before option A
    let questionText = blockContent;
    if (optAMatch && optAMatch.index !== undefined) {
      questionText = blockContent.substring(0, optAMatch.index).trim();
    }

    // Extract Answer Key (e.g., "Kunci: B" or "Jawaban: C")
    const keyReg = /(?:kunci(?:\s*jawaban)?|jawaban)\s*[:\-\=]\s*([A-Da-d])/i;
    const keyMatch = blockContent.match(keyReg);
    let correctIndex = 0; // Default to A
    let keyDetected = false;

    if (keyMatch) {
      keyDetected = true;
      const letter = keyMatch[1].toUpperCase();
      if (letter === 'A') correctIndex = 0;
      else if (letter === 'B') correctIndex = 1;
      else if (letter === 'C') correctIndex = 2;
      else if (letter === 'D') correctIndex = 3;
    }

    // Extract Explanation
    const explReg = /(?:pembahasan|penjelasan|alasan)\s*[:\-\=]\s*([^\n]+(?:\n[^\n]+)*)/i;
    const explMatch = blockContent.match(explReg);
    let explanationText = explMatch ? explMatch[1].trim() : 'Pembahasan untuk pemahaman konsep soal ini.';

    // Prepare choices array
    const choices = [
      optAMatch ? optAMatch[1].trim() : 'Pilihan A',
      optBMatch ? optBMatch[1].trim() : 'Pilihan B',
      optCMatch ? optCMatch[1].trim() : 'Pilihan C',
      optDMatch ? optDMatch[1].trim() : 'Pilihan D'
    ];

    // Clean question text from any trailing artifacts
    questionText = questionText.replace(/\n+/g, ' ').trim();

    if (questionText.length > 5) {
      questions.push({
        id: `extracted-${Date.now().toString(36)}-${qNum}`,
        pertanyaan: questionText,
        pilihan: choices,
        jawabanBenar: correctIndex,
        pembahasan: explanationText,
        kesulitan: 'sedang',
        keyDetected: keyDetected
      });
    }
  }

  return questions;
}

function showDocumentPreviewModal(fileName, parsedQuestions) {
  const modal = document.getElementById('modal-doc-preview');
  const filenameLabel = document.getElementById('doc-preview-filename');
  const countBadge = document.getElementById('doc-preview-count-badge');
  const listContainer = document.getElementById('doc-preview-items-list');
  const topicInput = document.getElementById('preview-target-topic');

  if (!parsedQuestions || parsedQuestions.length === 0) {
    alert('Sistem tidak menemukan format butir soal yang sesuai pada dokumen ini.\n\nPastikan format soal diawali nomor (1., 2.), pilihan (A., B., C., D.), dan baris Kunci: X.');
    return;
  }

  // Pre-fill clean topic title from file name
  const cleanName = fileName.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
  if (topicInput) topicInput.value = cleanName;

  if (filenameLabel) filenameLabel.textContent = `File: ${fileName}`;
  if (countBadge) countBadge.textContent = `${parsedQuestions.length} Butir Soal Terdeteksi`;

  state.extractedQuestions = parsedQuestions;
  listContainer.innerHTML = '';

  const letters = ['A', 'B', 'C', 'D'];
  parsedQuestions.forEach((q, idx) => {
    const card = document.createElement('div');
    card.className = 'doc-preview-item';

    card.innerHTML = `
      <div class="doc-preview-header">
        <span class="doc-preview-num">Soal No. ${idx + 1}</span>
        <span class="doc-preview-status ${q.keyDetected ? 'ok' : 'warn'}">
          ${q.keyDetected ? '✓ Kunci Terdeteksi' : '⚠️ Periksa Kunci'}
        </span>
      </div>
      <div class="doc-preview-qtext">${q.pertanyaan}</div>
      <div class="doc-preview-opts-grid">
        ${q.pilihan.map((opt, oIdx) => `
          <div class="doc-preview-opt-row ${oIdx === q.jawabanBenar ? 'is-key' : ''}">
            <strong>${letters[oIdx]}.</strong> <span>${opt}</span>
          </div>
        `).join('')}
      </div>
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.35rem;">
        <div style="display: flex; align-items: center; gap: 0.4rem; font-size: 0.85rem;">
          <label style="font-weight: 700; color: #1E293B;">Kunci Jawaban Benar:</label>
          <select class="doc-preview-key-select" onchange="updateExtractedKey(${idx}, this.value)">
            <option value="0" ${q.jawabanBenar === 0 ? 'selected' : ''}>Pilihan A</option>
            <option value="1" ${q.jawabanBenar === 1 ? 'selected' : ''}>Pilihan B</option>
            <option value="2" ${q.jawabanBenar === 2 ? 'selected' : ''}>Pilihan C</option>
            <option value="3" ${q.jawabanBenar === 3 ? 'selected' : ''}>Pilihan D</option>
          </select>
        </div>
      </div>
      <div class="doc-preview-expl">
        💡 <strong>Pembahasan:</strong> ${q.pembahasan}
      </div>
    `;
    listContainer.appendChild(card);
  });

  // Close teacher form modal & open preview modal
  document.getElementById('modal-teacher').classList.remove('show');
  modal.classList.add('show');
}

function updateExtractedKey(questionIndex, newKeyVal) {
  if (state.extractedQuestions && state.extractedQuestions[questionIndex]) {
    state.extractedQuestions[questionIndex].jawabanBenar = parseInt(newKeyVal, 10);
    state.extractedQuestions[questionIndex].keyDetected = true;
  }
}

function saveExtractedDocumentQuestions() {
  const grade = parseInt(document.getElementById('preview-target-grade').value, 10);
  const mapelId = document.getElementById('preview-target-mapel').value;
  const topicName = document.getElementById('preview-target-topic').value.trim();

  if (!topicName) {
    alert('Harap isi Nama Materi / Topik terlebih dahulu!');
    return;
  }

  if (!state.extractedQuestions || state.extractedQuestions.length === 0) {
    alert('Tidak ada butir soal untuk disimpan.');
    return;
  }

  const mapelNames = {
    matematika: 'Matematika',
    bindonesia: 'Bahasa Indonesia',
    ipas: 'IPAS (Sains & Sosial)',
    pancasila: 'Pendidikan Pancasila',
    koding_ai: 'Koding & AI',
    binggris: 'Bahasa Inggris',
    senibudaya: 'Seni Budaya',
    pjok: 'PJOK',
    mulok: 'Muatan Lokal',
    p5: 'Kokurikuler / P5'
  };

  const newPackage = {
    id: 'doc-pkg-' + Date.now().toString(36),
    kelas: grade,
    fase: grade <= 2 ? 'A' : (grade <= 4 ? 'B' : 'C'),
    mapelId: mapelId,
    mapelNama: mapelNames[mapelId] || 'Mata Pelajaran',
    judulMateri: topicName,
    deskripsi: `Materi hasil unggahan dokumen guru untuk Kelas ${grade} SD (${state.extractedQuestions.length} Soal).`,
    soal: state.extractedQuestions
  };

  state.allQuizzes.push(newPackage);
  saveCustomQuizzesToStorage();

  document.getElementById('modal-doc-preview').classList.remove('show');
  showToast(`Berhasil menyimpan ${state.extractedQuestions.length} butir soal ke Bank Data! 🎉`);
  playTone('fanfare');

  state.selectedKelas = grade;
  updateFaseByKelas(grade);
  renderFaseAndGradeCards();
  renderSubjectsGrid();
}

function downloadSampleWordTemplate() {
  const sampleContent = `KUISPINTAR SD - CONTOH FORMAT BANK SOAL RESMI
Format Standar Ekstraksi Word (.docx), PDF (.pdf), dan Teks (.txt)

1. Ada 3 buah apel merah dan 2 apel hijau di atas meja. Berapa jumlah semua apel?
A. 4 buah apel
B. 5 buah apel
C. 6 buah apel
D. 7 buah apel
Kunci: B
Pembahasan: 3 apel + 2 apel = 5 buah apel.

2. Lawan kata (antonim) dari kata BESAR adalah...
A. Tinggi
B. Kecil
C. Panjang
D. Lebar
Kunci: B
Pembahasan: Lawan kata dari besar adalah kecil.

3. Bagian tumbuhan yang bertugas menyerap air dari dalam tanah adalah...
A. Daun
B. Akar
C. Batang
D. Biji
Kunci: B
Pembahasan: Akar menancap di tanah dan menyerap air serta unsur hara.

4. Simbol sila pertama Pancasila "Ketuhanan Yang Maha Esa" adalah...
A. Bintang
B. Rantai
C. Pohon Beringin
D. Kepala Banteng
Kunci: A
Pembahasan: Sila ke-1 dilambangkan dengan Bintang emas bersudut lima.

5. Urutan langkah-langkah logis untuk menyelesaikan suatu masalah komputasi disebut...
A. Algoritma
B. Variabel
C. Monitor
D. Kabel
Kunci: A
Pembahasan: Algoritma adalah urutan instruksi sistematis untuk memecahkan masalah.
`;

  const blob = new Blob([sampleContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Contoh_Format_Soal_KuisPintar_SD.txt';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Contoh format soal berhasil diunduh!');
}

// ==========================================================================
// 17. TEACHER MODE SECURITY & QUESTION MANAGEMENT (CRUD)
// ==========================================================================
function openTeacherGate() {
  playTone('click');
  const pinInput = document.getElementById('input-teacher-pin');
  const errEl = document.getElementById('teacher-gate-error');
  if (pinInput) pinInput.value = '';
  if (errEl) errEl.style.display = 'none';

  const modal = document.getElementById('modal-teacher-gate');
  if (modal) modal.classList.add('show');
}

// --- PIN Guru: disimpan sebagai hash, PIN bawaan hanya berlaku sampai guru membuat PIN sendiri ---
const TEACHER_PIN_KEY = 'kuispintar_teacher_pin_hash';
const TEACHER_PIN_LOCK_KEY = 'kuispintar_teacher_pin_lock';
const DEFAULT_TEACHER_PIN = '1234';
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 60 * 1000;
let teacherPinFailCount = 0;

async function hashTeacherPin(pin) {
  const salted = `kuispintar-sd::${pin}`;
  if (window.crypto && crypto.subtle && window.TextEncoder) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
    return 'sha256:' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Cadangan untuk konteks tidak aman (http di jaringan lokal)
  let h = 5381;
  for (let i = 0; i < salted.length; i++) h = ((h << 5) + h + salted.charCodeAt(i)) >>> 0;
  return 'djb2:' + h.toString(16);
}

function getStoredTeacherPinHash() {
  try { return localStorage.getItem(TEACHER_PIN_KEY); } catch (e) { return null; }
}

function isUsingDefaultTeacherPin() {
  return !getStoredTeacherPinHash();
}

async function checkTeacherPin(pin) {
  const stored = getStoredTeacherPinHash();
  if (!stored) return pin === DEFAULT_TEACHER_PIN;
  return (await hashTeacherPin(pin)) === stored;
}

function getTeacherPinLockRemaining() {
  try {
    const until = parseInt(localStorage.getItem(TEACHER_PIN_LOCK_KEY) || '0', 10);
    return Math.max(0, until - Date.now());
  } catch (e) { return 0; }
}

function renderTeacherPinPanel() {
  const panel = document.getElementById('teacher-pin-panel');
  const warn = document.getElementById('pin-default-warning');
  const help = document.getElementById('teacher-pin-help');
  const msg = document.getElementById('teacher-pin-msg');
  const isDefault = isUsingDefaultTeacherPin();
  if (panel) {
    panel.classList.toggle('is-default', isDefault);
    if (isDefault) panel.open = true;
  }
  if (warn) warn.style.display = isDefault ? 'inline-block' : 'none';
  if (help) {
    help.textContent = isDefault
      ? 'Anda masih memakai PIN bawaan yang mudah ditebak. Buat PIN sendiri (4–6 angka) agar siswa tidak bisa membuka Mode Guru.'
      : 'PIN Guru sudah diatur. Anda bisa menggantinya kapan saja. Simpan PIN baru di tempat yang hanya diketahui guru.';
  }
  if (msg) { msg.textContent = ''; msg.className = 'teacher-pin-msg'; }
  ['input-new-teacher-pin', 'input-confirm-teacher-pin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
}

async function saveNewTeacherPin() {
  const newEl = document.getElementById('input-new-teacher-pin');
  const confEl = document.getElementById('input-confirm-teacher-pin');
  const msg = document.getElementById('teacher-pin-msg');
  const newPin = newEl ? newEl.value.trim() : '';
  const confPin = confEl ? confEl.value.trim() : '';
  const showMsg = (text, ok) => {
    if (!msg) return;
    msg.textContent = text;
    msg.className = `teacher-pin-msg ${ok ? 'ok' : 'err'}`;
  };

  if (state.currentRole !== 'teacher') {
    showMsg('Masuk ke Mode Guru terlebih dahulu.', false);
    return;
  }
  if (!/^\d{4,6}$/.test(newPin)) {
    showMsg('PIN harus 4–6 angka.', false);
    return;
  }
  if (newPin === DEFAULT_TEACHER_PIN || /^(\d)\1+$/.test(newPin) || '0123456789'.includes(newPin) || '9876543210'.includes(newPin)) {
    showMsg('PIN terlalu mudah ditebak. Hindari 1234, angka urut, atau angka yang sama semua.', false);
    return;
  }
  if (newPin !== confPin) {
    showMsg('Kedua PIN belum sama. Silakan ulangi.', false);
    return;
  }

  try {
    localStorage.setItem(TEACHER_PIN_KEY, await hashTeacherPin(newPin));
  } catch (e) {
    showMsg('Gagal menyimpan PIN di perangkat ini.', false);
    return;
  }
  playTone('correct');
  renderTeacherPinPanel();
  showMsg('PIN Guru baru tersimpan ✓ Gunakan PIN ini saat membuka Mode Guru berikutnya.', true);
  showToast('🔐 PIN Guru berhasil diganti.');
}

async function verifyTeacherGate() {
  const pinInput = document.getElementById('input-teacher-pin');
  const errEl = document.getElementById('teacher-gate-error');
  const pin = pinInput ? pinInput.value.trim() : '';

  const lockLeft = getTeacherPinLockRemaining();
  if (lockLeft > 0) {
    playTone('wrong');
    if (errEl) {
      errEl.textContent = `Terlalu banyak percobaan. Tunggu ${Math.ceil(lockLeft / 1000)} detik lagi.`;
      errEl.style.display = 'block';
    }
    return;
  }

  if (await checkTeacherPin(pin)) {
    teacherPinFailCount = 0;
    playTone('correct');
    const gateModal = document.getElementById('modal-teacher-gate');
    if (gateModal) gateModal.classList.remove('show');

    // Switch active role to teacher
    finalizeRoleSwitch('teacher', false);

    renderTeacherCustomQuestionsList();
    renderTeacherPinPanel();
    const teacherModal = document.getElementById('modal-teacher');
    if (teacherModal) teacherModal.classList.add('show');
    showToast(isUsingDefaultTeacherPin()
      ? '🔐 Mode Guru aktif. Segera buat PIN Guru sendiri di bagian Keamanan.'
      : 'Akses Pendidik Terverifikasi ✓ Selamat datang di Mode Guru.');
  } else {
    playTone('wrong');
    teacherPinFailCount++;
    if (pinInput) pinInput.value = '';
    if (teacherPinFailCount >= PIN_MAX_ATTEMPTS) {
      teacherPinFailCount = 0;
      try { localStorage.setItem(TEACHER_PIN_LOCK_KEY, String(Date.now() + PIN_LOCK_MS)); } catch (e) {}
      if (errEl) errEl.textContent = 'Terlalu banyak percobaan. Tunggu 60 detik lagi.';
    } else if (errEl) {
      errEl.textContent = 'PIN belum tepat. Silakan coba lagi.';
    }
    if (errEl) errEl.style.display = 'block';
  }
}

function switchTeacherTab(tabName) {
  playTone('click');
  const tabAddBtn = document.getElementById('tab-btn-add-q');
  const tabListBtn = document.getElementById('tab-btn-list-q');
  const tabCloudBtn = document.getElementById('tab-btn-cloud-q');
  const tabRekapBtn = document.getElementById('tab-btn-rekap-q');
  const tabAddContent = document.getElementById('teacher-tab-add');
  const tabListContent = document.getElementById('teacher-tab-list');
  const tabCloudContent = document.getElementById('teacher-tab-cloud');
  const tabRekapContent = document.getElementById('teacher-tab-rekap');

  [tabAddBtn, tabListBtn, tabCloudBtn, tabRekapBtn].forEach(b => b && b.classList.remove('active'));
  [tabAddContent, tabListContent, tabCloudContent, tabRekapContent].forEach(c => c && (c.style.display = 'none'));

  if (tabName === 'add') {
    if (tabAddBtn) tabAddBtn.classList.add('active');
    if (tabAddContent) tabAddContent.style.display = 'block';
  } else if (tabName === 'list') {
    if (tabListBtn) tabListBtn.classList.add('active');
    if (tabListContent) tabListContent.style.display = 'block';
    renderTeacherCustomQuestionsList();
  } else if (tabName === 'cloud') {
    if (tabCloudBtn) tabCloudBtn.classList.add('active');
    if (tabCloudContent) tabCloudContent.style.display = 'block';
    loadCloudSettingsUI();
  } else if (tabName === 'rekap') {
    if (tabRekapBtn) tabRekapBtn.classList.add('active');
    if (tabRekapContent) tabRekapContent.style.display = 'block';
    loadTeacherRekap();
  }
}

// Paket & soal buatan guru (manual, unggah Word/PDF, Excel, impor JSON, atau dari server)
function isCustomPackage(pkg) {
  return Boolean(pkg && (pkg.isCustom || /^(pkg-|doc-pkg-|excel-pkg-|srv-)/.test(String(pkg.id))));
}

function isCustomQuestion(q, pkg) {
  return Boolean(q && q.id && (q.isCustom || q.fromServer || isCustomPackage(pkg) || /^(custom-|extracted-|excel-|sheet-)/.test(String(q.id))));
}

function getAllCustomQuestions() {
  const list = [];
  state.allQuizzes.forEach(pkg => {
    if (Array.isArray(pkg.soal)) {
      pkg.soal.forEach(q => {
        if (isCustomQuestion(q, pkg)) {
          list.push({
            packageId: pkg.id,
            grade: pkg.kelas,
            fase: pkg.fase,
            mapelId: pkg.mapelId,
            mapelNama: pkg.mapelNama,
            materiJudul: pkg.judulMateri,
            deskripsi: pkg.deskripsi,
            question: q
          });
        }
      });
    }
  });
  return list;
}

function renderTeacherCustomQuestionsList() {
  const container = document.getElementById('teacher-custom-questions-table');
  const countBadge = document.getElementById('teacher-custom-count');
  if (!container) return;

  const customItems = getAllCustomQuestions();
  if (countBadge) countBadge.textContent = customItems.length;

  if (customItems.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 2rem 1rem; color: #94A3B8; background: var(--bg-card); border-radius: 12px; border: 1.5px dashed var(--border-light);">
        <span style="font-size: 2rem; display: block; margin-bottom: 0.5rem;">📝</span>
        <strong style="color: var(--text-main);">Belum Ada Butir Soal Kustom</strong>
        <p style="font-size: 0.82rem; margin: 0.25rem 0 0 0;">Soal yang Bapak/Ibu input secara manual atau melalui upload berkas akan muncul di sini dan dapat diedit atau dihapus.</p>
      </div>
    `;
    return;
  }

  const letters = ['A', 'B', 'C', 'D'];
  container.innerHTML = '';

  customItems.forEach(item => {
    const q = item.question;
    const card = document.createElement('div');
    card.className = 'teacher-q-item-card';
    card.style = 'background: var(--bg-card); border: 1.5px solid var(--border-light); border-radius: 12px; padding: 0.85rem; display: flex; flex-direction: column; gap: 0.5rem;';
    
    card.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.4rem;">
        <div style="display: flex; gap: 0.35rem; align-items: center; flex-wrap: wrap;">
          <span class="topic-badge-pill" style="background: #E0E7FF; color: #4338CA; font-size: 0.75rem;">Kelas ${item.grade}</span>
          <span class="topic-badge-pill" style="background: #FEF3C7; color: #92400E; font-size: 0.75rem;">${item.mapelNama}</span>
          <span style="font-size: 0.78rem; font-weight: 700; color: var(--text-main);">${item.materiJudul}</span>
        </div>
        <div style="display: flex; gap: 0.35rem;">
          <button type="button" class="btn-secondary-action" onclick="editCustomQuestion('${q.id}')" style="padding: 0.25rem 0.65rem; font-size: 0.78rem; border-radius: 8px;">
            ✏️ Edit
          </button>
          <button type="button" class="btn-secondary-action" onclick="deleteCustomQuestion('${q.id}')" style="padding: 0.25rem 0.65rem; font-size: 0.78rem; border-radius: 8px; color: #EF4444;">
            🗑️ Hapus
          </button>
        </div>
      </div>
      <div style="font-size: 0.88rem; font-weight: 600; color: var(--text-main); line-height: 1.4;">
        ${q.pertanyaan}
      </div>
      <div style="font-size: 0.8rem; color: #64748B; display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem;">
        ${q.pilihan.map((opt, optIdx) => `
          <div style="${optIdx === q.jawabanBenar ? 'font-weight: 700; color: #10B981;' : ''}">
            ${letters[optIdx]}. ${opt} ${optIdx === q.jawabanBenar ? '✓' : ''}
          </div>
        `).join('')}
      </div>
    `;
    container.appendChild(card);
  });
}

function editCustomQuestion(qId) {
  playTone('click');
  const customItems = getAllCustomQuestions();
  const found = customItems.find(item => item.question.id === qId);
  if (!found) return;

  const q = found.question;
  const editIdInput = document.getElementById('teacher-editing-id');
  if (editIdInput) editIdInput.value = q.id;

  const gradeSelect = document.getElementById('teacher-grade');
  if (gradeSelect) gradeSelect.value = found.grade;

  const mapelSelect = document.getElementById('teacher-mapel');
  if (mapelSelect) mapelSelect.value = found.mapelId;

  const materiInput = document.getElementById('teacher-materi');
  if (materiInput) materiInput.value = found.materiJudul;

  const qTextInput = document.getElementById('teacher-qtext');
  if (qTextInput) qTextInput.value = q.pertanyaan;

  const optA = document.getElementById('teacher-opt-a');
  if (optA) optA.value = q.pilihan[0] || '';
  const optB = document.getElementById('teacher-opt-b');
  if (optB) optB.value = q.pilihan[1] || '';
  const optC = document.getElementById('teacher-opt-c');
  if (optC) optC.value = q.pilihan[2] || '';
  const optD = document.getElementById('teacher-opt-d');
  if (optD) optD.value = q.pilihan[3] || '';

  const correctSelect = document.getElementById('teacher-correct');
  if (correctSelect) correctSelect.value = q.jawabanBenar;

  const explInput = document.getElementById('teacher-expl');
  if (explInput) explInput.value = q.pembahasan || '';

  const titleEl = document.getElementById('teacher-form-title');
  if (titleEl) titleEl.textContent = '✏️ Edit Butir Soal Kustom';

  const btnSubmit = document.getElementById('btn-submit-teacher-q');
  if (btnSubmit) btnSubmit.textContent = 'Perbarui Soal 💾';

  const btnCancel = document.getElementById('btn-cancel-teacher-edit');
  if (btnCancel) btnCancel.style.display = 'block';

  switchTeacherTab('add');
}

function cancelTeacherEdit() {
  playTone('click');
  const editIdInput = document.getElementById('teacher-editing-id');
  if (editIdInput) editIdInput.value = '';

  const form = document.getElementById('form-add-question');
  if (form) form.reset();

  const titleEl = document.getElementById('teacher-form-title');
  if (titleEl) titleEl.textContent = 'Tambah Butir Soal Baru';

  const btnSubmit = document.getElementById('btn-submit-teacher-q');
  if (btnSubmit) btnSubmit.textContent = 'Simpan Soal ke Bank Data 💾';

  const btnCancel = document.getElementById('btn-cancel-teacher-edit');
  if (btnCancel) btnCancel.style.display = 'none';
}

function deleteCustomQuestion(qId) {
  playTone('click');
  if (!confirm('Yakin ingin menghapus butir soal ini dari bank data?')) return;

  state.allQuizzes.forEach(pkg => {
    if (Array.isArray(pkg.soal)) {
      pkg.soal = pkg.soal.filter(q => q.id !== qId);
    }
  });

  saveCustomQuizzesToStorage();
  renderTeacherCustomQuestionsList();
  renderSubjectsGrid();
  showToast('Butir soal berhasil dihapus dari bank soal.');
}

function saveCustomQuizzesToStorage() {
  // Soal dari server (fromServer) disimpan terpisah oleh cloud.js, tidak diduplikasi di sini
  const customQuizzes = state.allQuizzes
    .filter(pkg => isCustomPackage(pkg) && !pkg.fromServer)
    .map(pkg => ({ ...pkg, soal: (pkg.soal || []).filter(q => !q.fromServer) }));

  const customQuestionsInDefaults = [];
  state.allQuizzes.forEach(pkg => {
    if (!isCustomPackage(pkg)) {
      const customs = (pkg.soal || []).filter(q => isCustomQuestion(q, pkg) && !q.fromServer);
      if (customs.length > 0) {
        customQuestionsInDefaults.push({
          targetPackageId: pkg.id,
          soalList: customs
        });
      }
    }
  });

  // Paket server yang berisi soal lokal guru (sudah diedit) tetap disimpan
  state.allQuizzes.forEach(pkg => {
    if (pkg.fromServer) {
      const locals = (pkg.soal || []).filter(q => !q.fromServer);
      if (locals.length) customQuizzes.push({ ...pkg, fromServer: false, soal: locals });
    }
  });

  const storageData = {
    customPackages: customQuizzes,
    customAdditions: customQuestionsInDefaults
  };

  try {
    localStorage.setItem(APP_STORAGE_KEYS.CUSTOM_QUIZ, JSON.stringify(storageData));
  } catch (e) {
    showToast('⚠️ Penyimpanan perangkat penuh. Soal belum tersimpan permanen di perangkat ini.');
  }

  // Bagikan perubahan soal guru ke server (bila Kunci Guru diatur)
  if (typeof Cloud !== 'undefined') Cloud.pushTeacherQuestions();
}

function saveNewCustomQuestion() {
  const editingId = document.getElementById('teacher-editing-id') ? document.getElementById('teacher-editing-id').value.trim() : '';
  const grade = parseInt(document.getElementById('teacher-grade').value, 10);
  const mapelId = document.getElementById('teacher-mapel').value;
  const materi = document.getElementById('teacher-materi').value.trim();
  const qText = document.getElementById('teacher-qtext').value.trim();
  const optA = document.getElementById('teacher-opt-a').value.trim();
  const optB = document.getElementById('teacher-opt-b').value.trim();
  const optC = document.getElementById('teacher-opt-c').value.trim();
  const optD = document.getElementById('teacher-opt-d').value.trim();
  const correctKey = parseInt(document.getElementById('teacher-correct').value, 10);
  const expl = document.getElementById('teacher-expl').value.trim();

  if (!materi || !qText || !optA || !optB || !optC || !optD || !expl) {
    showToast('Harap lengkapi semua kolom butir soal!');
    return;
  }

  const mapelNames = {
    matematika: 'Matematika',
    bindonesia: 'Bahasa Indonesia',
    ipas: 'IPAS (Sains & Sosial)',
    pancasila: 'Pendidikan Pancasila',
    koding_ai: 'Koding & AI',
    binggris: 'Bahasa Inggris',
    senibudaya: 'Seni dan Budaya',
    pjok: 'PJOK'
  };

  if (editingId) {
    // Mode Perbarui / Edit Soal
    let found = false;
    state.allQuizzes.forEach(pkg => {
      if (Array.isArray(pkg.soal)) {
        const qIdx = pkg.soal.findIndex(q => q.id === editingId);
        if (qIdx !== -1) {
          pkg.soal[qIdx] = {
            id: editingId,
            pertanyaan: qText,
            pilihan: [optA, optB, optC, optD],
            jawabanBenar: correctKey,
            pembahasan: expl,
            kesulitan: 'sedang'
          };
          found = true;
        }
      }
    });

    cancelTeacherEdit();
    saveCustomQuizzesToStorage();
    renderTeacherCustomQuestionsList();
    renderSubjectsGrid();
    showToast('Butir soal berhasil diperbarui! 💾');
    return;
  }

  // Tambah Soal Baru
  const newQuestion = {
    id: 'custom-' + Date.now().toString(36),
    pertanyaan: qText,
    pilihan: [optA, optB, optC, optD],
    jawabanBenar: correctKey,
    pembahasan: expl,
    kesulitan: 'sedang'
  };

  let pkg = state.allQuizzes.find(q => q.kelas === grade && q.mapelId === mapelId && q.judulMateri.toLowerCase() === materi.toLowerCase());
  if (!pkg) {
    pkg = {
      id: 'pkg-' + Date.now().toString(36),
      kelas: grade,
      fase: grade <= 2 ? 'A' : (grade <= 4 ? 'B' : 'C'),
      mapelId: mapelId,
      mapelNama: mapelNames[mapelId] || 'Mata Pelajaran',
      judulMateri: materi,
      deskripsi: `Materi kustom guru untuk kelas ${grade} SD.`,
      isCustom: true,
      soal: [newQuestion]
    };
    state.allQuizzes.push(pkg);
  } else {
    pkg.soal.push(newQuestion);
  }

  saveCustomQuizzesToStorage();
  document.getElementById('form-add-question').reset();
  renderTeacherCustomQuestionsList();
  renderSubjectsGrid();
  showToast('Soal baru berhasil disimpan ke Bank Soal! 🎉');
}

function exportQuestionsJSON() {
  const jsonStr = JSON.stringify(state.allQuizzes, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Bank_Soal_KuisPintar_SD_${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Bank soal berhasil diekspor ke file JSON!');
}

function importQuestionsJSON(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (Array.isArray(data)) {
        // Safe Merge: tidak menimpa atau menduplikasi default packages
        data.forEach(importedPkg => {
          const existing = state.allQuizzes.find(p => p.id === importedPkg.id);
          if (existing) {
            if (Array.isArray(importedPkg.soal)) {
              importedPkg.soal.forEach(q => {
                if (!existing.soal.some(exQ => exQ.id === q.id || exQ.pertanyaan === q.pertanyaan)) {
                  existing.soal.push({ ...q, isCustom: true });
                }
              });
            }
          } else {
            importedPkg.isCustom = true;
            state.allQuizzes.push(importedPkg);
          }
        });

        saveCustomQuizzesToStorage();
        showToast('Bank soal berhasil diimpor & disinkronkan secara aman! 🎉');
        renderTeacherCustomQuestionsList();
        renderSubjectsGrid();
      } else {
        alert('Format file JSON tidak sesuai.');
      }
    } catch (err) {
      alert('Gagal membaca file JSON: ' + err.message);
    }
  };
  reader.readAsText(file);
}

// ==========================================================================
// 18. MODALS & TOGGLES CONTROLLER
// ==========================================================================
function setupModals() {
  // Profile Modal
  const inputNama = document.getElementById('input-player-name');
  if (inputNama) {
    inputNama.addEventListener('input', validateProfileInput);
  }

  const btnSaveProfile = document.getElementById('btn-save-profile');
  if (btnSaveProfile) {
    btnSaveProfile.addEventListener('click', () => {
      const nameVal = (inputNama && inputNama.value.trim()) ? inputNama.value.trim() : 'Teman Belajar';
      const inputSchoolEl = document.getElementById('input-player-school');
      const schoolVal = (inputSchoolEl && inputSchoolEl.value.trim()) ? inputSchoolEl.value.trim() : ((state.user && state.user.sekolah) ? state.user.sekolah : 'SD Merdeka');
      const selectGradeEl = document.getElementById('select-player-grade');
      const gradeVal = selectGradeEl ? parseInt(selectGradeEl.value, 10) : 1;

      if (!state.user) {
        state.user = { id: 'USR-' + Date.now().toString(36), avatar: 'kucing', totalPoin: 0, level: 1, streak: 1, badgesEarned: [], kelasLocked: true, quizStreakCount: 0 };
      }

      state.user.nama = nameVal;
      state.user.sekolah = schoolVal;

      // Only allow setting grade if not yet locked
      if (!state.user.kelasLocked) {
        state.user.kelas = gradeVal;
        state.user.kelasLocked = true;
        state.selectedKelas = gradeVal;
        updateFaseByKelas(gradeVal);
      } else {
        // Keep locked grade
        state.selectedKelas = state.user.kelas;
        updateFaseByKelas(state.user.kelas);
      }

      if (typeof finishOnboarding === 'function') finishOnboarding();
      saveUserData();
      syncUserToLeaderboard();
      renderFaseAndGradeCards();
      renderSubjectsGrid();
      updateDashboardStats();
      renderHistoryView();
      renderAnalyticsView();

      document.getElementById('modal-profile').classList.remove('show');
      showToast(`Profil ${nameVal} (${schoolVal}) berhasil disimpan!`);
      playTone('correct');
    });
  }

  const btnGuest = document.getElementById('btn-guest-profile');
  if (btnGuest) {
    btnGuest.addEventListener('click', () => {
      if (!state.user) {
        state.user = { id: 'USR-' + Date.now().toString(36), nama: 'Teman Belajar', sekolah: 'SD Merdeka', avatar: 'kucing', kelas: 1, kelasLocked: true, quizStreakCount: 0, totalPoin: 0, level: 1, streak: 1, badgesEarned: [] };
      }
      state.user.nama = state.user.nama || 'Teman Belajar';
      state.user.sekolah = state.user.sekolah || 'SD Merdeka';
      state.user.kelas = state.user.kelas || 1;
      state.user.kelasLocked = true;
      if (typeof finishOnboarding === 'function') finishOnboarding();
      saveUserData();
      updateDashboardStats();
      renderSubjectsGrid();
      renderHistoryView();
      renderAnalyticsView();
      document.getElementById('modal-profile').classList.remove('show');
      showToast('Selamat bermain sebagai Teman Belajar! 🚀');
      playTone('click');
    });
  }

  // Close modals on overlay backdrop
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        if (overlay.id === 'modal-role-selector' && !state.currentRole) {
          // Mandatory role selection on initial startup
          return;
        }
        overlay.classList.remove('show');
      }
    });
  });

  // Modal Close Buttons
  document.querySelectorAll('.modal-close-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const modal = btn.closest('.modal-overlay');
      if (modal) modal.classList.remove('show');
    });
  });

  // Tombol Esc menutup jendela paling atas (kecuali pemilihan peran pertama kali)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = [...document.querySelectorAll('.modal-overlay.show')];
    const top = open[open.length - 1];
    if (!top) return;
    if (top.id === 'modal-role-selector' && !state.currentRole) return;
    top.classList.remove('show');
  });
}

function syncSettingsUI() {
  const headerSound = document.getElementById('btn-toggle-sound');
  if (headerSound) {
    headerSound.textContent = state.settings.sound ? '🔊' : '🔇';
    headerSound.classList.toggle('muted', !state.settings.sound);
    headerSound.setAttribute('aria-pressed', state.settings.sound ? 'true' : 'false');
    const label = state.settings.sound ? 'Matikan efek suara' : 'Nyalakan efek suara';
    headerSound.title = label;
    headerSound.setAttribute('aria-label', label);
  }
  const soundSwitch = document.getElementById('settings-sound-toggle');
  if (soundSwitch) soundSwitch.checked = Boolean(state.settings.sound);
  const ttsSwitch = document.getElementById('settings-tts-toggle');
  if (ttsSwitch) ttsSwitch.checked = Boolean(state.settings.tts);
  const musicSwitch = document.getElementById('settings-music-toggle');
  if (musicSwitch) musicSwitch.checked = Boolean(state.settings.music);
  const timerModeSelect = document.getElementById('select-timer-mode');
  if (timerModeSelect) timerModeSelect.value = state.settings.timerMode;
  const selectThemeMode = document.getElementById('select-theme-mode');
  if (selectThemeMode) selectThemeMode.value = state.settings.theme || 'light';
  const settingsRoleLabel = document.getElementById('settings-current-role-label');
  if (settingsRoleLabel) {
    settingsRoleLabel.textContent = (state.currentRole === 'teacher') ? '👨‍🏫 Guru' : '🎒 Siswa';
  }
}

function openSettingsModal() {
  playTone('click');
  syncSettingsUI();
  const modal = document.getElementById('modal-settings');
  if (modal) modal.classList.add('show');
}

function closeSettingsModal() {
  const modal = document.getElementById('modal-settings');
  if (modal) modal.classList.remove('show');
}

function setSoundEnabled(enabled) {
  state.settings.sound = Boolean(enabled);
  saveUserSettings();
  syncSettingsUI();
  showToast(state.settings.sound ? 'Efek suara nyala 🔊' : 'Efek suara mati 🔇');
  if (state.settings.sound) playTone('click');
}

function setupSettingsToggles() {
  const toggleSound = document.getElementById('btn-toggle-sound');
  if (toggleSound) {
    toggleSound.addEventListener('click', () => setSoundEnabled(!state.settings.sound));
  }

  const soundSwitch = document.getElementById('settings-sound-toggle');
  if (soundSwitch) {
    soundSwitch.addEventListener('change', () => setSoundEnabled(soundSwitch.checked));
  }

  const ttsSwitch = document.getElementById('settings-tts-toggle');
  if (ttsSwitch) {
    ttsSwitch.addEventListener('change', () => {
      state.settings.tts = ttsSwitch.checked;
      saveUserSettings();
      showToast(state.settings.tts ? 'Soal akan dibacakan otomatis 🗣️' : 'Pembacaan soal otomatis dimatikan');
      if (state.settings.tts) speakText('Aku akan membacakan soal untukmu');
    });
  }

  const musicSwitch = document.getElementById('settings-music-toggle');
  if (musicSwitch) {
    musicSwitch.addEventListener('change', () => {
      state.settings.music = musicSwitch.checked;
      saveUserSettings();
      if (state.settings.music) { getAudioContext(); Music.start(); } else Music.stop();
      showToast(state.settings.music ? 'Musik latar nyala 🎵' : 'Musik latar mati');
    });
  }

  const timerModeSelect = document.getElementById('select-timer-mode');
  if (timerModeSelect) {
    timerModeSelect.addEventListener('change', () => {
      state.settings.timerMode = timerModeSelect.value;
      saveUserSettings();
      showToast(`Jenis permainan: ${timerModeSelect.options[timerModeSelect.selectedIndex].text}`);
    });
  }

  const selectThemeMode = document.getElementById('select-theme-mode');
  if (selectThemeMode) {
    selectThemeMode.addEventListener('change', () => {
      applyTheme(selectThemeMode.value, true);
      if (document.getElementById('view-stats').classList.contains('active')) drawStatsChart();
    });
  }

  syncSettingsUI();

  // Tombol "Baca Soal" di arena kuis
  const btnTtsSpeaker = document.getElementById('btn-tts');
  if (btnTtsSpeaker) {
    btnTtsSpeaker.addEventListener('click', () => {
      const sess = state.currentQuizSession;
      const q = sess ? sess.package.soal[sess.currentIndex] : null;
      if (q) speakQuestionWithOptions(q);
    });
  }

  // Grafik statistik ikut menyesuaikan saat layar diputar / diubah ukurannya
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const statsView = document.getElementById('view-stats');
      if (statsView && statsView.classList.contains('active')) drawStatsChart();
    }, 200);
  });
}

// ==========================================================================
// 19. TOAST NOTIFICATIONS & CONFETTI CELEBRATION
// ==========================================================================
function showToast(msg) {
  let toast = document.getElementById('app-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.className = 'app-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.classList.remove('show');
  }, Math.min(5000, 2200 + msg.length * 25));
}

function launchConfetti() {
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const confettiPieces = [];
  const colors = ['#4F46E5', '#06B6D4', '#F59E0B', '#10B981', '#EC4899', '#8B5CF6'];

  for (let i = 0; i < 90; i++) {
    confettiPieces.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height - canvas.height,
      size: Math.random() * 8 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      speedY: Math.random() * 4 + 2,
      speedX: Math.random() * 2 - 1,
      rotation: Math.random() * 360,
      rotSpeed: Math.random() * 10 - 5
    });
  }

  let animationFrame;
  let duration = 0;

  function renderFrame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    confettiPieces.forEach(p => {
      p.y += p.speedY;
      p.x += p.speedX;
      p.rotation += p.rotSpeed;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    });

    duration++;
    if (duration < 140) {
      animationFrame = requestAnimationFrame(renderFrame);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      cancelAnimationFrame(animationFrame);
    }
  }
  renderFrame();
}

// Global bootstrap
window.addEventListener('DOMContentLoaded', initApp);
