@echo off
setlocal
rem ==================================================================
rem  KuisPintar SD - Kirim perubahan ke GitHub
rem  Setelah terkirim, Vercel men-deploy situs secara otomatis.
rem
rem  Cara pakai: klik dua kali file ini (ada di folder tools),
rem  atau jalankan dari terminal:  tools\push-github.bat
rem  Bisa dipakai lagi setiap kali ada perubahan baru.
rem ==================================================================

rem Pindah ke folder utama proyek (satu tingkat di atas folder tools)
cd /d "%~dp0.."

where git >nul 2>nul
if errorlevel 1 (
  echo [X] Git belum terpasang. Unduh di https://git-scm.com/download/win
  goto :gagal
)
if not exist ".git" (
  echo [X] Folder ini bukan repository git: %CD%
  goto :gagal
)
for /f %%b in ('git rev-parse --abbrev-ref HEAD') do set CABANG=%%b
if /i not "%CABANG%"=="main" (
  echo [X] Sedang di cabang %CABANG%, bukan main.
  goto :gagal
)
echo Folder: %CD%

echo.
echo === 1. Buang berkas lama yang tidak dipakai ===
if exist manifest.json (
  del /q manifest.json
  echo     manifest.json dihapus - sudah diganti manifest.webmanifest
) else (
  echo     Tidak ada.
)

echo.
echo === 2. Kumpulkan perubahan ===
rem autocrlf=true: akhir baris Windows disamakan dengan isi GitHub, jadi tidak ada perubahan palsu
git -c core.autocrlf=true add -A
if errorlevel 1 goto :gagal
git diff --cached --quiet
if not errorlevel 1 (
  echo     Tidak ada perubahan baru di folder ini.
  goto :kirim
)
git status --short

echo.
set PESAN=
set /p PESAN=Pesan commit - tekan Enter untuk memakai pesan bawaan:
if "%PESAN%"=="" set PESAN=KuisPintar SD v4.0.0: database baru, sistem game v3.4, UI/UX v3.3

echo.
echo === 3. Simpan (commit) ===
git commit -m "%PESAN%"
if errorlevel 1 goto :gagal

:kirim
echo.
echo === 4. Ambil perubahan terbaru dari GitHub ===
git pull --rebase origin main
if errorlevel 1 (
  echo [X] Ada perubahan di GitHub yang bentrok dengan perubahan di komputer ini.
  echo     Selesaikan bentroknya di editor, lalu jalankan:  git rebase --continue
  echo     Atau batalkan dengan:  git rebase --abort
  goto :gagal
)

for /f %%n in ('git rev-list --count origin/main..HEAD') do set BELUM=%%n
if "%BELUM%"=="0" (
  echo.
  echo Semua sudah ada di GitHub. Tidak ada yang perlu dikirim.
  goto :selesai
)

echo.
echo === 5. Kirim ke GitHub ===
git push origin main
if errorlevel 1 goto :gagal

echo.
echo [OK] Terkirim ke GitHub. Vercel men-deploy otomatis dalam 1-2 menit:
echo      https://kuispintar-sd.vercel.app
goto :selesai

:gagal
echo.
echo [X] Berhenti karena ada masalah di atas. Langkah setelahnya tidak dijalankan.

:selesai
echo.
pause
endlocal
