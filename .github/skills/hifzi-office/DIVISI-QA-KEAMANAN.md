# SOP Divisi 04 — QA, Hak Akses & Keamanan

## Tanggung Jawab Utama
Memastikan fitur baru dan perbaikan bug aman dari celah keamanan, patuh terhadap hak akses role, tidak error di HP/desktop, dan tidak merusak alur existing.

## Aturan Wajib Hak Akses (`RoleGuard`)
1. Menu baru wajib terdaftar di `MENU_HREF_MAP`, `PAGE_TO_PERM_KEY`, serta `ADMIN_DEFAULT_DENIED` / `KASIR_DEFAULT_DENIED` di `js/role-guard.js`.
2. Tab baru wajib terdaftar di `PAGE_TABS_MAP` (`js/role-guard.js`) dan saklar izin di `page-pengguna.html`.
3. Gunakan `RoleGuard.hasPerm(key, defaultAdmin, defaultKasir)` secara konsisten.

## Aturan Wajib Keamanan Kode
1. Semua string dari database/input user wajib di-escape memakai `Utils.escapeHtml(...)` sebelum masuk `innerHTML`.
2. URL gambar hanya boleh `https://`, `http://`, atau data image yang sah.
3. Jangan hardcode API key/secret pribadi di frontend. Untuk audit penuh, ikuti `.github/skills/security-audit/SKILL.md`.

## Daftar Cek QA Sebelum Rilis
- Uji skenario normal, data kosong, dan offline.
- Tidak ada `window.alert` / `window.confirm`.
- Tampilan HP (`<= 640px`) tidak melebar ke samping dan tombol mudah ditekan (`>= 40px`).
- Mode Gelap dan Mode Terang sama-sama terbaca jelas.
