# SOP Divisi 02 — Akuntan KasCore & Audit Laci

## Tanggung Jawab Utama
Menjaga agar perhitungan kas laci, modal awal, omzet, laba, piutang/hutang, top up, tarik tunai, dan pembelian selalu cocok antar-halaman (`index.html`, `page-kasir.html`, `page-kas.html`, `page-riwayat.html`, `page-closing.html`, `page-laporan.html`).

## Aturan Wajib Perhitungan
1. **Sumber Tunggal (`js/kas-core.js`)**: Semua perhitungan arus kas wajib mengacu pada `KasCore.mapTransactionMutation()`, `KasCore.getKasLaciDisplay()`, dan `KasCore.getModalSummary()`.
2. **Arus Laci Tunai**:
   - **Menambah (`+`)**: Modal Awal, Penjualan Tunai, Top Up, Kas Masuk, Bayar Piutang Tunai (`pengaruhi_kas_global`), Admin Tarik Tunai.
   - **Mengurangi (`-`)**: Tarik Tunai (`cash_out`), Kas Keluar, Setor Bank, dan Pembelian yang dicentang **Kurangi Saldo Kasir** (`pengaruhi_kas_global === true`).
   - **Tidak Mengubah Laci**: QRIS/Transfer, Pembelian tanpa potong saldo kasir, Pembelian Simulasi Saldo Konter (`potongSaldoKonter`), serta transaksi `void` / `cancelled` / `deleted`.
3. **Scope Role**:
   - **Kasir**: Hanya menghitung transaksi/modal miliknya sendiri (`userId === currentUser.uid`).
   - **Admin**: Mengikuti aturan `KasCore` (tim kasir + milik sendiri).
   - **Owner / Developer**: Melihat seluruh toko dan dapat memfilter per kasir/role.

## Daftar Cek Audit Selisih Laci
- Transaksi `void` / `deleted` sudah dikecualikan.
- Tanggal memakai tanggal lokal perangkat (`YYYY-MM-DD`), bukan `toISOString()` UTC.
- Input manual mendukung pemisah ribuan (`type="text" inputmode="numeric"`).
- Bayar Hutang, Kas Masuk/Keluar, dan Pembelian Potong Kas sudah masuk kalkulator laci.
