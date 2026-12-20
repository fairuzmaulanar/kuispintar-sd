#!/usr/bin/env node
/**
 * KuisPintar SD — Audit Bank Soal
 * Jalankan dari folder proyek:   node tools/audit-soal.js
 *
 * Memeriksa hal-hal yang membuat kuis mudah ditebak atau kurang menantang:
 *  1. Jawaban benar adalah pilihan PALING PANJANG (anak bisa menebak tanpa berpikir)
 *  2. Pilihan jawaban ganda (dua pilihan sama persis)
 *  3. Sebaran tingkat kesulitan per kelas (target: ±30% soal "tantangan")
 *  4. Jumlah materi per mata pelajaran per kelas
 *
 * Tambahkan --detail untuk melihat daftar soal yang perlu diperbaiki.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const files = ['data-soal.js', ...[1, 2, 3, 4, 5, 6].map(k => `bank-soal/kelas-${k}.js`)];
const ctx = { console, window: {} };
vm.createContext(ctx);
files.forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
const packages = vm.runInContext('DEFAULT_QUIZ_PACKAGES', ctx);
const detail = process.argv.includes('--detail');

let total = 0;
let longest = 0;
let dupes = 0;
const perGrade = {};
const perSubject = {};
const flagged = [];

packages.forEach(pkg => {
  const g = (perGrade[pkg.kelas] = perGrade[pkg.kelas] || { mudah: 0, sedang: 0, tantangan: 0, n: 0, longest: 0 });
  const key = `Kelas ${pkg.kelas} · ${pkg.mapelId}`;
  perSubject[key] = (perSubject[key] || 0) + 1;
  pkg.soal.forEach(q => {
    total++;
    g.n++;
    g[q.kesulitan] = (g[q.kesulitan] || 0) + 1;
    const lens = q.pilihan.map(p => String(p).trim().length);
    const max = Math.max(...lens);
    const isUniqueLongest = lens[q.jawabanBenar] === max && lens.filter(l => l === max).length === 1;
    const secondLongest = Math.max(...lens.filter((_, i) => i !== q.jawabanBenar));
    if (isUniqueLongest && max - secondLongest >= 4) {
      longest++;
      g.longest++;
      flagged.push(`[${pkg.id}] ${q.id}: "${String(q.pertanyaan).slice(0, 70)}" → benar: "${q.pilihan[q.jawabanBenar]}"`);
    }
    const norm = q.pilihan.map(p => String(p).trim()); // huruf besar/kecil dibedakan (ada soal huruf kapital)
    if (new Set(norm).size !== norm.length) {
      dupes++;
      flagged.push(`[${pkg.id}] ${q.id}: pilihan ganda/sama → ${q.pilihan.join(' | ')}`);
    }
  });
});

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';
console.log(`\nKuisPintar SD — Audit ${packages.length} paket, ${total} soal\n`);
console.log(`Jawaban benar jelas paling panjang : ${longest} soal (${pct(longest, total)})  ← target di bawah 25%`);
console.log(`Pilihan jawaban kembar             : ${dupes} soal\n`);
console.log('Kelas | Soal | Mudah | Sedang | Tantangan | Benar=terpanjang');
Object.keys(perGrade).sort().forEach(k => {
  const g = perGrade[k];
  console.log(`  ${k}   | ${String(g.n).padStart(4)} | ${pct(g.mudah, g.n).padStart(5)} | ${pct(g.sedang, g.n).padStart(6)} | ${pct(g.tantangan, g.n).padStart(9)} | ${pct(g.longest, g.n)}`);
});
const thin = Object.entries(perSubject).filter(([, n]) => n < 4);
console.log(`\nMata pelajaran dengan kurang dari 4 materi: ${thin.length} dari ${Object.keys(perSubject).length}`);
if (detail) {
  console.log('\nDaftar soal yang perlu diperbaiki:\n' + flagged.join('\n'));
} else {
  console.log('\nTambahkan --detail untuk melihat daftar soal yang perlu diperbaiki.');
}
