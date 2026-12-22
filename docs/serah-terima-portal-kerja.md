# Serah terima: perbaikan stok dan portal kerja

Disusun 22 Desember 2026. Dasar kode: `main` pada commit `a9f03f6`.

Sebagian besar isi panduan ini (portal kerja, impor Runchise, perbaikan stok) sudah masuk ke `main` lewat commit `188325b` dan migrasi `20261221000000_work_portals`. Pull request ini hanya menambah nomor 14 (biaya penjualan memakai harga beli), ujinya, dan panduan ini. Tidak ada migrasi baru.

Status: diuji di database lokal saja, belum di Supabase atau Vercel.

Hasil uji lokal:
- `scripts/uji-stok.mjs`: semua lolos.
- `scripts/uji-portal.mjs`: 96 lulus, 0 gagal.
- `npx tsc` di backend dan `npm run build` di frontend berhasil.
- Migrasi `20261220000000_transaction_stock_taken` dan `20261221000000_work_portals`, dipasang di atas skema `2c0aeb8`, menghasilkan skema yang sama persis dengan `schema.prisma`.

## 1. Isi perubahan

### A. Perbaikan stok dan laporan

| No | Masalah | Sebelum | Sesudah |
|---|---|---|---|
| 1 | Bahan repack terpotong dua kali | Bahan mentah 700 jadi 625 g, pack tetap 20 | Bahan mentah tetap 700 g, pack jadi 15 |
| 2 | Pencatatan bersamaan saling menimpa | Pembelian atau pemakaian hilang | Diproses bergantian, tidak ada yang hilang |
| 3 | Impor penjualan lama setelah opname | Stok hasil hitung 800 jadi 600 | Tetap 800 |
| 4 | Hapus impor saat stok pernah kurang | Stok 100 jadi 500 | Kembali 100 |
| 5 | OPS bisa reset menu atau bahan, ubah harga, hapus impor | Diizinkan | Ditolak (403) |
| 6 | HPP bulan lalu berubah setelah harga beli naik | 60.000 jadi 80.000 | Tetap 60.000 |
| 7 | Omzet Dashboard belum dikurangi refund | 250.000 | 200.000 |
| 8 | Laporan unduhan | Angka berupa teks, tanpa periode, tanggal mundur sehari, terpotong di 1.000 baris | Angka asli, ada periode dan total, semua baris |
| 9 | Stok kurang saat impor | Tidak diberitahukan | Muncul peringatan nama bahan dan jumlahnya |
| 10 | Pemakaian internal tercatat dua kali; penyesuaian minus melebihi stok dan menerima nama palsu | Ya | Tidak |
| 11 | Impor hanya mengenal format Majoo | File Runchise tidak terbaca | File "Daftar Penjualan" Runchise terbaca; Majoo tetap bisa |
| 12 | Bahan pilihan Runchise (beans, es) tidak masuk HPP di Dashboard dan Sales Log | HPP lebih rendah | Sama dengan Ingredient Report |
| 13 | Nama pilihan tertutup label di Ekstra Tracking pada layar sempit | Tertutup | Terlihat |
| 14 | Stok bahan, bungkus, atau hasil prep tanpa nilai rupiah | Biaya penjualan Rp 0 | Memakai harga beli; prep memakai resep dengan harga beli |

Untuk nomor 14, nilai stoknya sendiri tidak diubah, sehingga membatalkan penjualan mengembalikan nilai yang sama persis. Logikanya ada di `backend/src/utils/transactionStock.ts` (`prepUnitCost`, `packUnitCost`) dan `nestedPrepCosts.ts` (`plannedPrepUnitCost`).

### B. Portal kerja (baru)

Akun peran `OPS` kini bisa diberi satu atau beberapa tugas (`accounts.tasks`): `PURCHASING`, `RECEIVING`, `REPACK`, `PREP`, `SUPERVISOR`. Akun dengan tugas hanya melihat menu tugasnya. Akun OPS tanpa tugas berjalan seperti sebelumnya.

| Menu | Pengguna | Isi |
|---|---|---|
| Pembelian | Purchasing | Mencatat nota dengan foto wajib. Stok **belum** bertambah. |
| Penerimaan Barang | TL, admin keuangan | Menghitung barang yang datang. Stok bertambah di sini. |
| Repack | Tim repack | Mulai: bahan diambil dari stok. Selesai: jumlah bungkus dan sisa bahan. Di tengah: lapor tumpah atau rusak. |
| Prep | Tim prep | Sama dengan repack. Bahan bisa dari stok mentah atau hasil repack. |
| Pemeriksaan Harian | TL | Temuan hari itu; tandai sudah diperiksa atau batalkan pekerjaan. |
| Rekap Pembelian, Rekap Repack, Rekap Prep | Owner, admin (TL: repack dan prep saja) | Tabel bernomor PB-, RPK-, PRP-, selisih terhadap standar, bahan terbuang. |

Kode: `backend/src/routes/portalRoutes.ts`, `backend/src/services/portal*.ts`, `frontend/src/pages/portal`, `frontend/src/pages/manage`.

## 2. Aturan baru yang perlu diketahui

- **Form lama untuk pembelian, repack, dan prep ditutup** kecuali untuk OWNER (`middleware/closedStockInput.ts`). Pencatatan baru lewat portal. OWNER tetap bisa memperbaiki catatan lama; catatan dari portal dibatalkan di portal.
- Semua perubahan stok memakai satu kunci database (`utils/stockLock.ts`). Kode baru yang mengubah stok wajib memakai `stockTransaction`. Selama impor besar, pencatatan lain menunggu; setelah 20 detik muncul error dan perlu diulang.
- Periode impor yang memuat hari opname ditolak (409). Pecah file menjadi sebelum dan sesudah opname.
- Opname yang selesai sebelum pukul 12.00 WIB dianggap hitungan penutupan hari sebelumnya.
- Produk dan pilihan dari satu file Runchise disimpan dan dihapus bersama. Hari yang belum selesai, file terfilter, dan status selain "Dibayar" ditolak.
- Reset hanya OWNER. Data master dan impor hanya OWNER/ADMIN.
- Bahan dari hasil repack diambil per bungkus utuh.
- Sisa bahan saat menyelesaikan pekerjaan diisi operator, tidak diisi otomatis. TL melihat perbandingan sisa seharusnya dan sisa tercatat; selisih di atas 2% ditandai merah. Operator tidak melihat angka ini.
- Plastik dan kemasan dicatat sebagai bahan di resep repack, sama seperti data saat ini.
- Foto nota disimpan sebagai teks base64 di database (`purchase_intakes.receipt_photo`), paling besar 3 juta karakter (sekitar 2 MB). Ini masih di bawah batas 4,5 MB per permintaan di Vercel, tetapi database akan membesar. Pertimbangkan Supabase Storage nanti.

## 3. Cara memasang

1. Backup database produksi dan pastikan backup bisa dipulihkan.
2. Ambil branch ini dan periksa perubahannya.
3. Di `backend`: `npm ci`, `npx prisma generate`, `npx tsc --noEmit`. Di `frontend`: `npm ci`, `npm run build`.
4. Uji di database uji (bagian 4).
5. Produksi, berurutan: `npx prisma migrate deploy`, lalu backend, lalu frontend. Dua migrasi sejak `2c0aeb8` hanya **menambah**, tidak menghapus apa pun:
   - `20261220000000_transaction_stock_taken`: dua kolom kosong di `transaction_ingredients`.
   - `20261221000000_work_portals`: kolom `accounts.tasks` dan `inventory_adjustments.work_job_id`, lima tabel portal, dan empat enum.
6. Pastikan `CORS_ORIGINS` di produksi berisi alamat website.
7. Buat akun untuk tiap tugas lewat menu Pengguna (login OWNER).
8. **Lakukan opname penuh setelah dipasang.** Perbaikan ini tidak membetulkan angka stok yang sudah terlanjur salah.

**Migrasi dari database kosong gagal** (P3018 di `20260930000000_add_prep_as_prep_ingredient_source`): tipe `PrepIngredientSourceType` tidak dibuat oleh migrasi mana pun. Ini masalah lama. Untuk database uji, pakai `npx prisma db push`; untuk jangka panjang, buat migrasi baseline.

## 4. Uji penerimaan

**Jangan arahkan ke produksi: skrip ini menghapus data.** Skrip menolak berjalan kecuali database-nya lokal dan namanya memuat "uji" atau "test".

```
cd backend
npm run build
npm start
node scripts/uji-stok.mjs      (di terminal lain)
node scripts/uji-portal.mjs
```

Hasil yang diharapkan: `Semua uji LOLOS` dan `0 gagal`.

Cek manual di staging, dengan HP untuk akun tugas:
- Pembelian tanpa foto ditolak. Setelah dicatat, stok belum berubah; setelah diterima TL, stok bertambah.
- Repack dan prep: mulai, laporkan bahan tumpah, selesaikan. Sisa yang tidak masuk akal ditolak dengan penjelasan hitungannya.
- Batalkan pekerjaan: bahan kembali ke stok, laporan terbuang tetap tercatat.
- Unduh Sales Log, Ingredient Report, Stock List, Stock Purchase, Repacked Stock. Kolom Rupiah harus bisa dijumlahkan di Excel.
- Impor file Runchise satu hari: total, jumlah terjual, dan jumlah batal sama dengan baris TOTAL di file.

## 5. Kalau harus mundur

Kembalikan backend dan frontend ke versi sebelumnya. Kolom dan tabel baru boleh dibiarkan. Pekerjaan yang masih berjalan di portal tidak bisa diselesaikan di versi lama; selesaikan atau batalkan dulu. Pulihkan backup hanya jika data rusak, karena catatan setelah backup akan hilang.

## 6. Belum dikerjakan

1. Membatalkan repack masih menyisakan selisih timbang sebagai bahan terbuang. Ditunda atas keputusan pemilik.
2. Prep yang dibuat dari bahan tanpa nilai rupiah mendapat nilai terlalu rendah (bukan nol), sehingga aturan harga beli tidak menangkapnya.
3. Runchise: void, refund, diskon, dan batal sebagian menunggu file contoh. Selama itu, satu refund atau void membuat file hari itu ditolak.
4. Pembelian bertanggal mundur sebelum opname kemungkinan menambah stok lagi (belum diuji).
5. Rentang tanggal di server memakai UTC, bukan WIB. Periksa transaksi sekitar tengah malam.
6. TL masih melihat nilai rupiah di Waste Log.
7. Pesan error penyelesaian pekerjaan menyebut "isi keterangan", padahal kolomnya berlabel "Catatan".
8. Beberapa tulisan masih menyebut Majoo, misalnya di Dashboard Owner.
9. Belum diuji di tablet kasir dengan Runchise yang berjalan bersamaan.
10. Data (bukan kode): resep yang belum memuat biji kopi, 4 resep menu yang tautan prep-nya putus, dan bahan yang belum punya harga.
