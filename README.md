# YADIKA 5 — Academic Grade Management System

Dashboard web statis untuk menampilkan, mencari, memfilter, menganalisis, dan menyalin nilai siswa SMA Yadika 5 (TA 2026/2027) dari file Excel.

## Fitur Utama
- Login gate per mata pelajaran (KKA / Informatika) dengan sesi `sessionStorage`.
- Parsing Excel dinamis (SheetJS) langsung dari file sumber (`data/kka.xlsx`, `data/informatika.xlsx`).
- Dashboard KPI + grafik (Chart.js), statistik per kelas, quick access 15 kelas.
- Data siswa & data nilai: pencarian real-time, filter, sorting, pagination.
- Copy NR: per siswa, seluruh kelas (urutan asli Excel), atau hasil filter (dengan konfirmasi jumlah).
- Detail siswa (drawer), bilingual ID/EN, light/dark mode, responsif.

## Struktur Data Excel (hasil analisis)
- 2 file: KKA dan Informatika, masing-masing 3 worksheet (`KELAS X`, `KELAS XI`, `KELAS XII`).
- Tiap worksheet berisi 5 blok kelas (total 15 kelas per mapel).
- Kolom NR terdeteksi dari header `NR` (posisi kolom berbeda antar file/sheet, parser berbasis header).
- Baris siswa dibaca berdasarkan `No` + `Nama Siswa` + `No.Induk`; baris non-data diabaikan.

## Kredensial (UI gate)
- **KKA** — Username: `GuruKKAYadika5` — Password: `HopeYadika5#`
- **Informatika** — Username: `GuruINFYadika5` — Password: `HopeYadika5!`

> **Catatan keamanan penting:** Ini adalah aplikasi frontend statis (tanpa backend). Kredensial di JavaScript **bukan** mekanisme keamanan nyata dan dapat dilihat oleh siapa pun yang membuka source. Untuk produksi, gunakan autentikasi server-side (backend/serverless) dan kontrol akses file.

## Menjalankan Secara Lokal
Karena aplikasi memuat file Excel via `fetch()` dan menggunakan ES Modules, jalankan lewat web server lokal (bukan buka `index.html` langsung).

### Opsi 1 — Python
```bash
cd students-score-data
python -m http.server 8080
```
Buka: `http://localhost:8080`

### Opsi 2 — Node (npx)
```bash
npx serve .
```

## Deploy ke GitHub Pages
1. Push repository ke GitHub.
2. Repo Settings → Pages → Deploy from branch (`main` / root).
3. Pastikan file `data/kka.xlsx` dan `data/informatika.xlsx` ikut ter-commit.

> **Peringatan privasi data:** GitHub Pages publik membuat file Excel dapat diunduh siapa saja. Jika data siswa bersifat sensitif/privat, gunakan hosting privat atau backend dengan kontrol akses.

## Catatan Integritas Data
- Nilai NR **tidak dihitung ulang**, tidak dibulatkan, dan tidak diubah.
- Nilai kosong ditampilkan sebagai `—` (bukan 0). Nilai `0` tetap ditampilkan sebagai `0`.
- Copy NR mengambil nilai dari data asli (urutan Excel). "Copy Semua NR Kelas" menyalin seluruh siswa di kelas aktif (bukan hanya halaman tabel).

## Stack
- HTML5, CSS3, Vanilla JavaScript (ES Modules)
- SheetJS (`xlsx`) untuk parsing Excel
- Chart.js untuk grafik
- Font Awesome untuk ikon
- localStorage (tema/bahasa), sessionStorage (sesi), memory cache (data parsing)
