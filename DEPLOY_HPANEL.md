# Panduan Deploy ke Hostinger hPanel (Node.js)

Aplikasi ini adalah aplikasi full-stack (**React + Express + SQLite `node:sqlite`**) sehingga dapat dijalankan langsung di **Hostinger hPanel** melalui fitur **Websites → Add Website → Node.js Web App** (paket Business / Cloud) atau melalui **VPS**.

> **Catatan Hosting:** Fitur `Node.js Web App` tidak tersedia pada shared hosting PHP biasa (Single/Premium lama). Pastikan paket Hostinger mendukung **Node.js 22+**.

---

## 1. Persyaratan Runtime
- **Node.js**: Versi **22.x** (disarankan **22.13+** atau **22.18+**, atau **24.x**). Modul SQLite bawaan (`node:sqlite`) sudah aktif tanpa flag tambahan pada versi tersebut.
- **Paket Build**: Perintah `npm run build` otomatis membangun frontend ke folder `dist/` sekaligus mengompilasi backend `server.ts` menjadi **`server.js`**.

---

## 2. Pengaturan di Hostinger hPanel (Node.js Web App)
1. Upload/hubungkan repository Git atau arsip ZIP project (tanpa `node_modules/`, `dist/`, `.env`).
2. Di pengaturan aplikasi Node.js hPanel, isi:
   - **Node.js Version**: `22.x` (atau `24.x`)
   - **Framework Preset**: `Express` / `Other`
   - **Root Directory**: `./`
   - **Install Command**: `npm install`
   - **Build Command**: `npm run build`
   - **Start Command / Entry File**: `server.js` (atau `npm run start:hpanel`)
3. Pastikan **Environment Variables** sudah ditambahkan di panel hPanel (jangan simpan API key di dalam repositori publik):

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `NODE_ENV` | Ya | Isi `production` |
| `GEMINI_API_KEY` | Ya | API Key Gemini untuk fitur koreksi AI |
| `APP_URL` | Ya | Domain publik aplikasi, mis. `https://ujian.sekolah.sch.id` |
| `ADMIN_PASSCODE` | Opsional | Kata sandi awal Admin (`admin@sekolah.sch.id` / `ADM-001`). Jika dikosongkan, portal menampilkan form aktivasi awal satu kali di kunjungan pertama. |
| `DATA_DIR` | Disarankan | Folder penyimpanan persisten untuk `evaluaai.db` dan gambar soal (`uploads/`), mis. `/home/<user>/evaluaai-data` agar tidak tertimpa saat redeploy. Default: `./data`. |
| `PORT` | Otomatis | Biasanya diisi otomatis oleh hPanel (default `3000`). |

> Catatan keamanan: `SESSION_SECRET` bersifat opsional (jika tidak diset di hPanel, server otomatis membuat kunci acak di memori; untuk menjaga sesi tetap aktif saat server restart, Anda dapat menambahkan variabel `SESSION_SECRET` acak panjang secara langsung di dashboard hPanel).

---

## 3. Verifikasi Setelah Deploy
1. Buka `https://domain-anda/api/health` — pastikan mengembalikan:
   ```json
   { "ok": true, "status": "healthy", "database": "sqlite" }
   ```
2. Buka `https://domain-anda`:
   - Opsi **Akses Cepat Akun Demo** sudah dihapus.
   - Jika `ADMIN_PASSCODE` belum diset, segera selesaikan form **Aktivasi Portal** untuk membuat kata sandi Admin utama.
   - Jika `ADMIN_PASSCODE` sudah diset, masuk menggunakan `admin@sekolah.sch.id` (atau `ADM-001`) beserta kata sandi tersebut.
3. Unggah satu gambar soal percobaan dan pastikan tampil normal di `/api/uploads/...`.

---

## 4. Backup Data Berkala
Semua data tersimpan di dalam folder `DATA_DIR` (default `./data`):
- `evaluaai.db` (database SQLite utama; termasuk file `-wal` / `-shm` bila aktif)
- `uploads/` (file gambar soal yang diunggah guru)

Cadangkan folder tersebut secara berkala sebelum melakukan pembaruan besar atau pergantian server.

---

## 5. Alternatif Deploy di VPS Hostinger (PM2 + Nginx)
```bash
npm install
npm run build
# Siapkan file .env berdasarkan .env.example (isi GEMINI_API_KEY, APP_URL, DATA_DIR, NODE_ENV=production)
pm2 start server.js --name evaluaai
pm2 save
```
Arahkan reverse proxy Nginx/LiteSpeed ke `http://127.0.0.1:3000` dengan HTTPS aktif (SSL Let's Encrypt / AutoSSL).

---

## 6. Antisipasi Masalah Umum di hPanel
- **`node:sqlite` tidak ditemukan**: Pastikan versi Node.js di hPanel minimal **22.13+** (disarankan **22.18+** atau **24.x**). Node 18 dan 20 tidak memiliki modul bawaan `node:sqlite`.
- **`npm run build` gagal saat `NODE_ENV=production`**: `esbuild`, `tailwindcss`, dan `vite-plugin-pwa` sudah dipindahkan ke `dependencies` agar tetap terpasang walaupun `npm install` dijalankan dengan `NODE_ENV=production`.
- **Gunakan `npm install`, bukan `npm ci`**: Repositori ini belum menyertakan `package-lock.json`, jadi gunakan `npm install` sebagai perintah instalasi.
- **Direktori kerja berbeda**: `server.js` otomatis membaca `.env`, `dist/`, dan folder default `data/` relatif terhadap lokasi file `server.js` (atau `DATA_DIR` bila ditentukan).
- **Pembaruan PWA tidak langsung muncul**: Server sudah mengatur `no-cache, no-store` untuk `sw.js` dan `no-cache` untuk `manifest.webmanifest` serta `index.html`.
- **Sesi login hilang saat restart server**: Jika Anda tidak mengisi `SESSION_SECRET`, kunci sesi dibuat acak di memori setiap restart; tambahkan `SESSION_SECRET` acak panjang langsung di Environment Variables hPanel bila ingin sesi tetap bertahan saat restart.
- **Ekstraksi Bahan Belajar (PDF/DOCX/TXT/MD/CSV)**: Pustaka `unpdf` dan `mammoth` berada di `dependencies` dan bekerja penuh di memori (JavaScript murni), sehingga tidak membutuhkan instalasi biner tambahan (seperti LibreOffice atau Poppler) di hPanel. PDF hasil pindaian (gambar murni tanpa teks) tidak dapat diekstrak — gunakan PDF berbasis teks atau tempel teks manual.
- **Batas ukuran unggahan (`413 Payload Too Large`)**: Express dikonfigurasi dengan batas JSON `8 MB` untuk menampung file bahan belajar hingga `5 MB` dalam format base64. Bila memakai reverse proxy Nginx/LiteSpeed di VPS, pastikan `client_max_body_size 10m;` sudah diatur.
- **Penjadwal ujian & antrean koreksi AI**: Sinkronisasi jadwal buka/tutup otomatis (setiap 20 detik) dan antrean koreksi AI berurutan (dengan retry otomatis) berjalan langsung di dalam satu proses `server.js`, sehingga tidak memerlukan cron job maupun Redis tambahan. Hindari menjalankan banyak instance/worker untuk file SQLite yang sama.
