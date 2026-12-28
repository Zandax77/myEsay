# EvaluaAI — Sistem Ujian Esai Berbasis AI

Aplikasi web full-stack untuk pelaksanaan **ujian online jawaban uraian (esai)** di lingkungan **SMK/SMA**. Penilaian otomatis dilakukan oleh AI secara **objektif berbasis teks** terhadap pertanyaan tertulis, ketentuan/rumus, **kunci jawaban guru**, dan **rubrik 4 kriteria** — dengan kendali verifikasi akhir tetap berada di tangan guru.

Antarmuka dirancang bergaya **iOS Liquid Glass** (mode terang & gelap), responsif untuk mobile dan desktop, serta mendukung **Progressive Web App (PWA)** agar dapat dipasang di Android, iOS Safari, maupun komputer.

---

## Fitur Utama

### Landing Page & Halaman Login
- **Landing page minimalis** berbasis ilustrasi 3D kaca dengan alur 4 langkah (`01 Soal & Kunci`, `02 Ujian`, `03 Koreksi AI`, `04 Rilis Nilai`).
- **Halaman login bersih** (tanpa daftar akun demo) dilengkapi gadget berguna: **Jam & Tanggal langsung**, **Status Koneksi & PWA**, **Timer Fokus**, serta **Cek Kesiapan Ujian**.
- **Dukungan PWA penuh**: manifest, *service worker* (tanpa caching rute `/api/`), tombol **Pasang App**, panduan pemasangan Safari iOS, dan indikator **Mode Offline**.

### Peran Guru
- Membuat, mengubah, mengaktifkan, serta menghapus ujian (satuan, **Hapus Terpilih**, atau **Hapus Semua** milik sendiri), lengkap dengan:
  - **Salin Ujian** sekali klik ke kelas atau semester lain (menduplikasi soal, gambar, kunci jawaban, dan rubrik ke draf baru dengan token baru).
  - **Acak Urutan Soal** per siswa yang terkunci otomatis selama ujian berlangsung.
  - **Jadwal Buka & Tutup Otomatis** berdasarkan jam mulai/selesai; sisa waktu siswa otomatis dibatasi hingga jam tutup ujian.
- **Bahan Belajar per Bab & Generator Soal AI**:
  - Unggah bahan belajar per bab (PDF berbasis teks, DOCX, TXT, MD, CSV maks. 5 MB) atau tempel teks langsung; diekstrak secara aman di memori server.
  - Hasilkan draf **soal uraian, kunci jawaban, dan rubrik 4 kriteria (100%)** otomatis berdasarkan bab pilihan guru untuk ditinjau/diedit sebelum disimpan.
  - Opsi **Bagikan ke Siswa** untuk menayangkan bab sebagai materi belajar dan tautan remedial nilai.
- Menyusun bank soal uraian (disarankan 5–10 soal/sesi) lengkap dengan:
  - **Bank Soal Lintas Ujian**: cari dan impor ulang soal dari ujian lain (filter mapel, kesulitan, kata kunci) sekali klik.
  - **Gambar pendukung soal** (PNG/JPG/WEBP/GIF maks. 3 MB) khusus untuk memperjelas tampilan bagi siswa (*tidak dikirim ke AI saat koreksi*; seluruh ketentuan soal dan rumus wajib dituliskan di teks pertanyaan & kunci jawaban).
  - **Keyboard Simbol (Σ)** untuk Matematika, Fisika, Kimia, dan operator pemrograman.
  - Kunci jawaban, konsep wajib, toleransi jawaban alternatif, tingkat ketelitian rubrik (*Fleksibel / Standar / Ketat*), serta impor massal via **Excel/CSV**.
  - Hapus soal satuan, **Hapus Terpilih**, atau **Hapus Semua Soal** tanpa menghapus ujiannya (penomoran & file gambar yatim dibersihkan otomatis).
- **Pantau peserta langsung**: progres jawaban dan log pelanggaran integritas.
- **Antrean Koreksi AI & Verifikasi Nilai**:
  - Pemrosesan koreksi AI **berurutan lintas kelas** dengan **retry otomatis hingga 3 kali** (*exponential backoff* + *jitter*) saat model AI sibuk atau terjadi gangguan sementara, lengkap dengan tampilan posisi antrean dan pesan kendala bila terjadi kegagalan fatal.
  - Tinjau poin benar, poin terlewat, tandai jawaban perlu tinjauan manual (termasuk deteksi *prompt injection*), ubah skor final per nomor, tambah catatan guru, lalu **Publikasikan Nilai**.
- **Laporan akademik**: rata-rata kelas, ketuntasan KKM, analisis butir soal tersulit, rekomendasi remedial, serta ekspor **Excel (.xlsx)**, **CSV**, dan cetak.
- **Panduan interaktif** built-in di dashboard guru.

### Peran Siswa
- Portal ujian fokus dengan persetujuan tata tertib, token akses (opsional), mode layar penuh, **urutan soal teracak** (bila diaktifkan guru), dan **penyimpanan jawaban otomatis (*autosave*)**.
- Tombol mulai ujian otomatis terbuka saat memasuki **jadwal buka** tanpa perlu muat ulang halaman.
- Proteksi ruang ujian: blokir *copy/cut/paste*, klik kanan, pintasan terlarang, serta batas **5 kali keluar halaman** dengan pengumpulan otomatis.
- Melihat gambar soal (dapat diperbesar) dan mengetik jawaban uraian teks dengan bantuan **Simbol (Σ)**.
- **Tab Materi** untuk membaca bahan belajar per bab yang dibagikan guru, dilengkapi tautan remedial langsung dari halaman **Riwayat Nilai**.
- Riwayat nilai akhir dan umpan balik setelah nilai dirilis oleh guru.

### Peran Administrator
- Manajemen akun **Admin, Guru, dan Siswa** termasuk tambah/edit, impor massal, **reset akun**, dan **ganti kata sandi** per akun.
- Kelola master data: **Jurusan, Kelas, Mata Pelajaran, Tahun Ajaran**, **Profil Sekolah** (nama, tagline, logo), serta akses penuh ke **Bahan Belajar** dan **Bank Soal Lintas Ujian**.
- **Mesin AI & Kuota**: pilih model AI (`Gemini 4 Hydrogen (Akurat)` atau `Gemini 3.1 Flash Lite (Cepat)`) dan pantau penggunaan token (termasuk pembuatan soal AI).
- Penghapusan data satuan, terpilih, maupun pembersihan menyeluruh dengan konfirmasi aman.
- Audit log aktivitas sistem.

---

## Teknologi

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Chart.js, `vite-plugin-pwa`
- **Backend**: Node.js (`>=22.18.0` untuk `node server.ts`; `>=22.13.0` untuk `node server.js`), Express 4
- **Database**: SQLite bawaan Node.js (`node:sqlite` — tanpa layanan database eksternal)
- **AI Engine**: Google Gemini melalui `@google/genai` (eksklusif di sisi server)
- **Ekstraksi Dokumen Bahan Belajar**: `unpdf` (PDF teks) & `mammoth` (DOCX) secara *in-memory* (tanpa dependensi biner eksternal)
- **Ekspor/Impor Data**: SheetJS (`xlsx`)

---

## Cara Menjalankan di Lokal

1. **Pasang dependensi**
   ```bash
   npm install
   ```
2. **Siapkan variabel lingkungan**
   Salin `.env.example` menjadi `.env` lalu isi nilainya:
   ```bash
   cp .env.example .env
   ```
   Variabel yang tersedia:
   | Variabel | Wajib | Keterangan |
   | --- | --- | --- |
   | `GEMINI_API_KEY` | Ya | API key Gemini untuk koreksi AI (hanya diproses di server). |
   | `APP_URL` | Ya | URL publik aplikasi, mis. `https://ujian.sekolah.sch.id`. |
   | `ADMIN_PASSCODE` | Opsional | Kata sandi awal Admin (`admin@sekolah.sch.id` / `ADM-001`). Jika dikosongkan, halaman pertama menampilkan form **Aktivasi Portal** satu kali untuk menentukan kata sandi Admin. |
   | `DATA_DIR` | Opsional | Direktori penyimpanan persisten database `evaluaai.db` dan `uploads/`. Default: `./data`. |
   | `SESSION_SECRET` | Opsional | Kunci penandatangan token sesi acak panjang agar sesi tetap bertahan saat server restart. |
   | `NODE_ENV` | Produksi | Isi `production` pada server produksi. |
   | `PORT` | Opsional | Port HTTP server (default: `3000`). |

3. **Jalankan mode pengembangan**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000`.

---

## Perintah Build & Skrip

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server Express + middleware Vite (mode dev) |
| `npm run build` | Membangun frontend ke `dist/` (termasuk manifest & service worker PWA) dan mengompilasi `server.ts` ke `server.js` |
| `npm run build:client` | Membangun frontend saja (`dist/`) |
| `npm run build:server` | Mengompilasi backend saja (`server.js`) |
| `npm run start` | Menjalankan server menggunakan `node server.ts` |
| `npm run start:hpanel` | Menjalankan server hasil build menggunakan `node server.js` |
| `npm run lint` | Memeriksa tipe TypeScript (`tsc --noEmit`) |
| `npm run clean` | Menghapus folder `dist/` dan file `server.js` |

---

## Deploy ke Hostinger hPanel (Node.js)

Panduan lengkap tersedia di [`DEPLOY_HPANEL.md`](./DEPLOY_HPANEL.md). Ringkasannya:
- Pilih runtime **Node.js 22.x** (disarankan `22.13+` / `22.18+`, atau `24.x`).
- **Build Command**: `npm run build`
- **Entry File**: `server.js` (atau `npm run start:hpanel`)
- Set variabel lingkungan (`NODE_ENV=production`, `GEMINI_API_KEY`, `APP_URL`, `DATA_DIR`, serta `ADMIN_PASSCODE` bila diinginkan) di dashboard hPanel.
- Verifikasi endpoint kesehatan di `https://domain-anda/api/health`.

---

## Struktur Proyek

```text
├── public/                 # Ikon PWA (SVG, PNG 192/512/maskable, apple-touch-icon)
├── src/
│   ├── App.tsx             # Shell navigasi, state tema, PWA, & routing peran
│   ├── index.css           # Token desain iOS Liquid Glass & safe-area mobile
│   ├── main.tsx            # Entry React & registrasi Service Worker
│   ├── assets/images/      # Ilustrasi landing page
│   ├── client/
│   │   ├── api.ts          # Helper fetch dengan token Bearer di memori
│   │   ├── components/
│   │   │   ├── LandingPage.tsx, AuthScreen.tsx, AdminDashboard.tsx, TeacherWorkspace.tsx, StudentPortal.tsx
│   │   │   ├── MaterialsManager.tsx, AiQuestionGeneratorModal.tsx, StudentMaterialsView.tsx
│   │   │   ├── QuestionBankModal.tsx, CloneExamModal.tsx, PWAControls.tsx, dll.
│   │   └── hooks/          # usePWA (install prompt & deteksi online/offline)
│   ├── server/
│   │   ├── aiGrader.ts     # Antrean serial koreksi AI (+ retry), generator soal & rubrik dari bahan belajar
│   │   ├── auth.ts         # Signing/verifikasi token sesi & RBAC
│   │   ├── db.ts           # Skema SQLite, migrasi kolom idempoten, seeding awal, hashing password
│   │   ├── env.ts          # Pemuat file .env ringan tanpa ketergantungan eksternal
│   │   └── materialExtractor.ts # Ekstraktor teks in-memory (.pdf, .docx, .txt, .md, .csv maks. 5 MB)
│   └── shared/types.ts     # Tipe TypeScript bersama client & server
├── server.ts               # Server Express API (limit JSON 8 MB), penjadwal ujian otomatis & static serving produksi
├── vite.config.ts          # Konfigurasi Vite, Tailwind v4, & VitePWA
├── DEPLOY_HPANEL.md        # Panduan deploy ke Hostinger hPanel / VPS
└── .env.example            # Templat variabel lingkungan
```

---

## Catatan Keamanan

- API key (`GEMINI_API_KEY`) dan kata sandi tidak pernah dikirim ke browser.
- Token sesi disimpan di memori aplikasi (bukan di `localStorage` / `sessionStorage`) dan diverifikasi di server pada setiap endpoint terproteksi.
- Seluruh endpoint guru (detail, pantau, bank soal, koreksi AI, verifikasi, publikasi, dan laporan ujian) memvalidasi kepemilikan ujian agar guru tidak dapat mengakses ujian milik guru lain.
- Bahan belajar dan jawaban siswa yang dikirim ke AI dibungkus dalam tag pemisah tersanitasi untuk mencegah manipulasi instruksi (*prompt injection*).
- Batas payload JSON server diatur `8 MB` untuk mendukung unggahan bahan belajar hingga `5 MB` (base64); file diekstrak langsung di memori tanpa ditulis ke disk.
- Semua query database menggunakan prepared statement, validasi path diterapkan ketat untuk berkas gambar unggahan, dan rute `/api/` dikecualikan dari cache *service worker*.
- Halaman login tidak menampilkan daftar akun contoh maupun informasi kredensial bawaan.
