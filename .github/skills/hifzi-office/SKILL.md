---
name: "hifzi-office"
description: >
  Struktur kantor multi-agen untuk pengembangan, audit, dan operasional
  WebPOS Management Hifzi Cell. Mengatur pembagian tugas antar 5 divisi
  (Manajer Proyek, Akuntan KasCore, Operasional Kasir & Produk, QA & Keamanan,
  serta Admin Rilis) dengan alur serah-terima yang terstandar.
---

# Kantor Multi-Agen WebPOS Hifzi Cell

Skill ini mendefinisikan cara kerja pengembangan dan pemeliharaan **Management Hifzi Cell Kasir** layaknya sebuah kantor dengan beberapa divisi spesialis.

## Struktur 5 Divisi Kantor

| Divisi | Peran Utama | File SOP |
| :--- | :--- | :--- |
| **01. Manajer Proyek (Orchestrator)** | Menerima permintaan Owner, memecah tugas, menentukan divisi yang terlibat, dan menjaga ruang lingkup tetap aman. | `SKILL.md` |
| **02. Akuntan KasCore & Audit Laci** | Menjaga konsistensi rumus laci, modal awal, kas masuk/keluar, top up, tarik tunai, hutang, dan pembelian. | `DIVISI-AKUNTAN-KASCORE.md` |
| **03. Operasional Kasir, Produk & Stok** | Menjaga katalog produk, kategori aktif/nonaktif, input restock, harga umum/reseller, dan sinkronisasi cache antar-HP. | `DIVISI-KASIR-PRODUK.md` |
| **04. QA, Hak Akses & Keamanan** | Memastikan sinkronisasi `RoleGuard`, keamanan XSS/validasi input, tampilan HP/desktop, dan kepatuhan audit keamanan. | `DIVISI-QA-KEAMANAN.md` |
| **05. Admin Rilis & Patch** | Menjalankan cek sintaks JS & inline script, bump versi Service Worker (`sw.js`), dan menyusun ringkasan patch untuk GitHub. | `DIVISI-RILIS-PATCH.md` |

## Alur Serah-Terima Standar
1. **Manajer Proyek**: Identifikasi apakah tugas berupa cek/diagnosis, simulasi, atau patch, lalu tentukan divisi terkait.
2. **Divisi Spesialis (Akuntan / Kasir & Produk)**: Terapkan perubahan minimal/bedah tanpa duplikasi rumus di luar `js/kas-core.js`.
3. **QA & Keamanan**: Cek hak akses `owner`/`admin`/`kasir` (`js/role-guard.js` & `page-pengguna.html`), anti-XSS (`Utils.escapeHtml`), offline/cache, dan tampilan HP.
4. **Admin Rilis**: Cek sintaks semua JS + inline script HTML, naikkan versi `CACHE_NAME` di `sw.js`, lalu lapor ringkas ke Owner.

## Batas Wewenang (Aturan Keras)
- Dilarang mengubah/menghapus data keuangan atau stok produksi secara otomatis tanpa aksi eksplisit Owner/Admin.
- Dilarang menimpa file sistem AI Studio (`package.json`, `bun.lock`, `metadata.json`, `vite.config.ts`) saat sinkronisasi dari GitHub.
- Wajib konfirmasi sebelum ubah file bila Owner hanya meminta pemeriksaan atau simulasi.
