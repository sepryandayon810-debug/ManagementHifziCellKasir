# SOP Divisi 03 — Operasional Kasir, Produk & Stok

## Tanggung Jawab Utama
Menjaga kelancaran input produk, kategori, restock/pembelian (`page-pembelian.html` & modal cepat `page-kasir.html`), manajemen stok, serta sinkronisasi cache lintas perangkat.

## Aturan Wajib Produk & Kategori
1. **Filter Kategori Nonaktif (`status === 'inactive'`)**: Dropdown pemilihan kategori (`#beliNewCategory` di `page-kasir.html`, `#manualCategory` di `page-pembelian.html`) wajib menyembunyikan kategori `inactive` dan mengurutkan A–Z.
2. **Skema Dokumen Produk Seragam**: Wajib menyertakan `name`, `code`, `barcode`, `costPrice`, `sellingPrice`, `resellerPrice`, `stock`, `isUnlimited`, `imageUrl`, `categoryId`, `category`, `status: 'active'`, `createdAt`, `updatedAt`.
3. **Verifikasi Multi-Item**: Tampilkan label kategori di preview item pembelian baru sebelum **Simpan Semua**, dan beri peringatan bila masih ada isian yang belum ditambahkan ke daftar.

## Aturan Wajib Cache Lintas Perangkat
1. **Sinkronisasi 3 Lapisan Cache**: Bersihkan/perbarui `webpos_cache_timestamp`, `webpos_offline_products`, dan `webpos_cache_products_v1` setiap kali produk ditambah/diubah/direstock.
2. **Anti-Batas `localStorage`**: Pangkas `imageUrl` base64 > 4.000 karakter sebelum disimpan ke `localStorage` agar tidak kena `QuotaExceededError`.
3. **Update Optimistik + Background Refresh**: Produk baru wajib langsung muncul di Kasir, `renderCategoryGrid()` ikut dipanggil, dan perangkat lain melakukan refresh latar belakang dari server.

## Daftar Cek Kualitas Katalog
- Produk dengan harga jual `<= 0` atau `sellingPrice < costPrice` (potensi rugi).
- Produk aktif tanpa kategori atau menempel di kategori `inactive`.
- Produk fisik stok `<= 5` (menipis) atau `0` (habis).
