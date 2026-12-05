# SOP Divisi 05 — Admin Rilis & Dokumentasi Patch

## Checklist Wajib Sebelum Serah-Terima
1. **Cek Sintaks JS & Inline Script HTML**: Pastikan semua `js/*.js`, `sw.js`, dan `<script>` inline di HTML yang disentuh lulus cek sintaks dengan **0 error**.
2. **Verifikasi Build & Lint**: Jalankan build & lint proyek sebelum rilis.
3. **Bump Versi Service Worker (`sw.js`)**: Setiap perubahan HTML/JS produksi wajib menaikkan `CACHE_NAME` di `sw.js` (contoh `v5.10.35` → `v5.10.36`). Daftarkan halaman baru di `CORE_ASSETS` bila perlu akses offline.
4. **Sinkronisasi Preview vs GitHub**: Jangan menimpa file sistem AI Studio (`package.json`, `bun.lock`, `metadata.json`, `vite.config.ts`).
5. **Laporan ke Owner**: Sampaikan ringkasan perubahan singkat dalam bahasa Indonesia dan daftar file yang berubah/ditambahkan.
