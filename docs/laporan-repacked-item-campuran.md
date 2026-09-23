# Laporan Perubahan: Repacked Item Campuran (Blend)

| | |
|---|---|
| **Tanggal** | 23 September 2026 |
| **Branch** | `dropdown-byfalah` |
| **Modul** | Master Data › Repacked Items, Inventory › Repacked Stock |
| **Status** | Kode selesai dan lolos compile/build. Migrasi sudah diterapkan ke Supabase. **Belum di-commit dan belum dites lewat aplikasi.** |

---

## 1. Ringkasan

Sebelumnya satu Repacked Item hanya bisa dibuat dari **satu** item Stock List. Sekarang satu Repacked Item bisa dibuat dari **beberapa** item Stock List yang dicampur menjadi satu pack. Contohnya Arabica Bean + Indonesia Bean menjadi *Mix Bean*.

Aturan yang berlaku:

- Tombol **"+ Add Another Ingredient"** menambah bahan ke dalam satu pack.
- Bahan yang dicampur **boleh berbeda satuan** (misalnya gram dengan mL).
- **Inventory Type dan Category** adalah gabungan dari semua bahan, bukan hanya bahan pertama.
- **Pack Size** mengikuti jumlah bahan:
  - **1 bahan:** otomatis, sama dengan jumlah bahan itu dalam Base Unit-nya (seperti perilaku awal).
  - **2 bahan atau lebih:** diisi manual, termasuk satuannya.
- Stok dan biaya **semua bahan** ikut terhitung saat repack, saat dijual, dan dalam perhitungan biaya resep.

---

## 2. Latar Belakang dan Keputusan Desain

| Keputusan | Alasan |
|---|---|
| Komposisi diisi sebagai **jumlah per pack** (misalnya 100 g + 100 g), bukan persentase | Stok dan biaya dihitung per satuan, jadi tidak perlu konversi dan tidak ada masalah pembulatan. |
| Kolom `source_ingredient_id` **tetap dipertahankan** sebagai "bahan utama" (bahan pertama) | Kolom ini dipakai di banyak modul. Menghapusnya berisiko merusak modul lain. |
| Komposisi setiap repack run **disimpan sebagai snapshot** | Kalau komposisi Repacked Item diedit belakangan, menghapus run lama tetap mengembalikan stok sesuai apa yang benar-benar diambil saat itu. |
| Pack Size **manual hanya untuk campuran** | Kalau satuan bahannya campur (g + mL), total bahan tidak bisa dijumlahkan secara otomatis. Untuk 1 bahan tetap otomatis supaya tidak menambah langkah. |
| Aturan Pack Size juga ditegakkan di **backend** | Data tetap konsisten walaupun request tidak berasal dari form. |

Alternatif yang dipertimbangkan tapi tidak dipilih:

- **Memakai Prep Items untuk mencampur.** Secara teknis bisa, tapi Mix Bean akan masuk alur "olahan", bukan barang per pack di Repacked Stock.
- **Menyimpan komposisi tanpa mengubah database** (misalnya di kolom teks). Ditolak karena rapuh dan sulit dihitung.

---

## 3. Perubahan Database (Supabase)

Migrasi: `backend/prisma/migrations/20260923000000_repacked_item_blends/migration.sql`

Migrasi ini **hanya menambah**. Tidak ada kolom atau data lama yang dihapus.

| Perubahan | Keterangan |
|---|---|
| Kolom baru `repacked_items.pack_unit` | Satuan Pack Size. Item lama otomatis diisi dari satuan bahannya. |
| Tabel baru `repacked_item_ingredients` | Komposisi per Repacked Item: bahan, jumlah per pack, dan urutan. |
| Tabel baru `packed_stock_ingredients` | Snapshot per repack run: bahan, jumlah per pack, biaya per pack, dan urutan. |
| Pengisian data lama | Setiap Repacked Item dan repack run yang sudah ada dibuatkan 1 baris komposisi dari sumbernya. |

### Hasil penerapan ke Supabase

- `npx prisma migrate deploy` berhasil.
- Struktur database sudah **identik** dengan `schema.prisma` (dicek dengan `prisma migrate diff`).
- Data yang ada:

  | Data | Hasil |
  |---|---|
  | Repacked Items | 2 item, semua sudah punya komposisi dan `pack_unit` |
  | Contoh | "Botol 100 ml wipol": 100 mL · "Matcha Ice Pack": 100 gram |
  | Repack run (Repacked Stock) | Belum ada data |

---

## 4. Perubahan Backend

| File | Perubahan |
|---|---|
| `prisma/schema.prisma` | Model `RepackedItemIngredient`, `PackedStockIngredient`, dan field `packUnit`. |
| `src/controllers/repackedItemController.ts` | Create/update menerima daftar `ingredients`. Validasi: minimal 1 bahan, tidak ada bahan dobel, jumlah > 0, dan aturan Pack Size (otomatis untuk 1 bahan, wajib manual untuk campuran). Response menyertakan komposisi, Inventory Type/Category gabungan, dan jumlah pack yang masih bisa dibuat. Search dan filter mencocokkan semua bahan. Activity Log mencatat perubahan komposisi. |
| `src/controllers/packedStockController.ts` | Saat repack: stok semua bahan dicek dulu, lalu stok dan harga beli tiap bahan dikurangi dalam satu transaksi, dan snapshot disimpan. Saat run dihapus: stok dikembalikan ke setiap bahan sesuai snapshot. Berat dan satuan pack diambil dari Pack Size. |
| `src/utils/costing.ts` | Biaya per pack = Σ (biaya per satuan bahan × jumlah). Biaya per satuan pack = total biaya bahan ÷ Pack Size, jadi tetap benar untuk satuan campuran. |
| `src/utils/transactionStock.ts` | Menjual Repacked Item mengurangi stok semua bahan penyusunnya. |
| `src/utils/prepLogStock.ts` | Biaya pack campuran di Prep Log dihitung dari semua bahan. |
| `src/controllers/menuController.ts` | Biaya resep Products memperhitungkan komposisi. |
| `src/controllers/prepController.ts`, `preparedIngredientController.ts` | Biaya memperhitungkan komposisi, dan satuan yang ditampilkan memakai `packUnit`. |
| `src/controllers/ingredientController.ts` | Riwayat pemakaian Stock List menampilkan porsi tiap bahan dari repack run campuran. |
| `prisma/dummy-seed.ts` | Seed ikut membuat komposisi dan `packUnit`. |

---

## 5. Perubahan Frontend

| File | Perubahan |
|---|---|
| `components/repackedItems/NewRepackedItemModal.tsx` | Baris bahan (Stock Item, jumlah, satuan, hapus) dengan tombol **"+ Add Another Ingredient"**. Inventory Type/Category gabungan. Pack Size otomatis untuk 1 bahan dan manual (angka + satuan) untuk campuran, dengan panduan "Ingredients total: …". |
| `components/repackedItems/RepackedItemDetailsModal.tsx` | Menampilkan semua bahan beserta jumlahnya, Pack Unit, stok tiap bahan, dan jumlah pack yang masih bisa dibuat. |
| `pages/RepackedItems.tsx` | Kolom Source menampilkan semua bahan untuk item campuran. |
| `components/NewPackedStockModal.tsx` | Mengecek dan menampilkan pemakaian stok setiap bahan sebelum repack. |
| `components/RepackedStockCard.tsx`, `PackedStockDetailModal.tsx` | Menampilkan komposisi campuran, kategori gabungan, dan biaya yang memperhitungkan semua bahan. |
| `utils/packedStockCost.ts` (baru) | Helper bersama untuk biaya dan kategori Repacked Stock. |
| `types/repackedItem.ts`, `types/packedStock.ts`, `api/repackedItems.ts` | Tipe data dan payload API disesuaikan. |

### Perilaku Pack Size di form

| Kondisi | Perilaku |
|---|---|
| 1 bahan dipilih | Read-only, mengikuti jumlah bahan (misalnya 0,5 kg Arabica tampil "500 g"). |
| 2 bahan atau lebih, satuan sama | Saran total otomatis (misalnya 100 g + 100 g menjadi 200 g), masih bisa diubah. |
| 2 bahan atau lebih, satuan campur | Kosong dan wajib diisi, beserta satuannya. |
| Dari campuran kembali ke 1 bahan | Kembali otomatis, nilai manual dibuang. |
| Edit item campuran lama | Terbuka dalam mode manual dengan nilai tersimpan. |

---

## 6. Verifikasi

| Pengecekan | Hasil |
|---|---|
| TypeScript backend (`tsc --noEmit`) | Lolos |
| TypeScript frontend (`tsc --noEmit`) | Lolos |
| Build frontend (`vite build`) | Berhasil (peringatan ukuran chunk sudah ada sebelumnya) |
| Uji hitungan biaya campuran (script) | Sesuai ekspektasi, misalnya Rp200/g × 100 g + Rp100/g × 100 g = Rp30.000 per pack |
| Migrasi ke Supabase | Berhasil, struktur identik dengan schema |
| **Uji lewat aplikasi** | **Belum dilakukan** |

---

## 7. Temuan dan Catatan

1. **Dua file migrasi hilang dari repo.** Commit `135a9cb` ("usage log and waste log") menghapus migrasi `inventory_adjustments`, padahal migrasi itu sudah terpasang di Supabase.
   - `prisma migrate deploy` tetap aman dipakai.
   - **Jangan jalankan `npx prisma migrate dev`** ke database ini. Perintah itu akan menawarkan reset database yang **menghapus semua data**.
   - File `20260905074320_add_inventory_adjustment` masih bisa diambil dari commit `2e328fa`. File `20260905083940_inventory_adjustments` tidak ditemukan di riwayat git mana pun.
2. **Batas koneksi Supabase.** Saat verifikasi, pooler sempat menolak koneksi karena batasnya 15 koneksi. Kemungkinan karena beberapa proses backend jalan bersamaan.
3. **Keterbatasan kecil:** di riwayat pemakaian Stock List, pemakaian pack campuran lewat Prep Log atau penjualan masih tercatat di bahan utama saja. Angka stok dan biayanya sudah benar; ini hanya soal tampilan riwayat.

---

## 8. Langkah Selanjutnya

1. Restart backend dev server. Kalau ada error Prisma, jalankan `npx prisma generate` di folder `backend` saat server mati.
2. Uji di aplikasi:
   - Buat Repacked Item 1 bahan dan pastikan Pack Size otomatis.
   - Buat Mix Bean dari 2 bahan (termasuk yang beda satuan) dan isi Pack Size manual.
   - Lakukan repack, lalu cek stok dan harga beli kedua bahan berkurang.
   - Jual atau pakai di resep, lalu hapus run dan pastikan stok kembali.
3. Commit perubahan ke branch `dropdown-byfalah`.
4. Koordinasi dengan tim untuk mengembalikan file migrasi `inventory_adjustments` yang hilang.
