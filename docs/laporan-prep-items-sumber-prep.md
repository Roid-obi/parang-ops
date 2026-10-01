# Laporan Perubahan: Dukungan Prep Item sebagai Bahan Baku Prep Item (Nested Prep Items)

| | |
|---|---|
| **Tanggal** | 30 September 2026 |
| **Branch** | `dropdown-byfalah` |
| **Modul** | Master Data › Prep Items, Inventory › Preparation Log |
| **Status** | Kode selesai dan lolos kompilasi TypeScript (`tsc --noEmit`) 100%. Migrasi database telah berhasil diaplikasikan ke PostgreSQL Supabase. |

---

## 1. Ringkasan

Sebelumnya, fitur **Add / Edit Prep Items** hanya mendukung pengambilan bahan dari 2 sumber:
1. **Repacked Items** (Level 2)
2. **Stock List / Raw Ingredients** (Level 1)

Melalui pembaruan ini, Prep Item kini mendukung konsep **Nested Prep Items** (Sub-Recipes), yaitu sebuah Prep Item dapat menggunakan **Prep Item lain** sebagai salah satu bahan bakunya.

Contoh kasus nyata di dapur/bar F&B:
- *Prep Item A:* **Simple Syrup** (dibuat dari Gula + Air).
- *Prep Item B:* **Vanilla Syrup Base** (dibuat dari **Simple Syrup** [Prep Item] + Vanilla Extract [Repacked]).
- *Prep Item C:* **Signature Bottled Coffee** (dibuat dari **Vanilla Syrup Base** [Prep Item] + Espresso Concentrate [Prep Item] + Fresh Milk [Raw]).

Aturan & fitur utama yang diimplementasikan:
- Form **Add / Edit Prep Item** menyediakan 3 pilihan jenis sumber bahan: `[Repacked]`, `[Stock List]`, dan `[Prep Item]`.
- Dropdown Prep Item menampilkan semua Prep Item yang aktif beserta *expected output yield*-nya.
- **Pencegahan Self-Selection:** Prep Item yang sedang diedit otomatis disembunyikan dari dropdown bahan agar tidak memilih dirinya sendiri.
- **Validasi Anti-Circular Dependency (Pendeteksi Siklus):** Backend memeriksa struktur dependensi menggunakan algoritma penelusuran graf (Cycle Detection DFS) untuk memastikan tidak terjadi siklus berputar (misal A butuh B, dan B butuh A).
- **Perhitungan HPP / Costing Otomatis:** Biaya baris bahan Prep Item dihitung dinamis dari harga per satuan (`costPerBaseUnit` dan `referenceCostPerBaseUnit`) dari Prep Item sumber.
- **Integrasi Stok di Preparation Log:** Saat staf mencatat produksi batch di Preparation Log, stok fisik Prep Item sumber di tabel `PreparedIngredient` akan otomatis dipotong, dan dikembalikan (*reverted*) jika log batch dihapus.
- **Proteksi Penghapusan:** Prep Item yang sedang digunakan dalam resep Prep Item lain dilindungi dari penghapusan tidak sengaja.

---

## 2. Latar Belakang dan Keputusan Desain

| Keputusan Desain | Alasan & Rasional |
|---|---|
| **Menambahkan nilai `PREP` pada enum `PrepIngredientSourceType`** | Menjaga konsistensi arsitektur data multi-sourcing yang sudah ada di sistem tanpa memecah struktur tabel baru. |
| **Relasi Foreign Key eksplisit (`source_prep_item_id`) di database** | Menjamin integritas referensial di Postgres dan mendukung query relasional Prisma dengan efisien. |
| **Validasi Anti-Circular Dependency di Backend** | Jika terjadi dependensi melingkar (A butuh B, B butuh A), kalkulasi biaya rekursif akan menyebabkan *Maximum Call Stack Size Exceeded (Stack Overflow)* atau server hang. Validasi di tingkat API menjamin siklus tidak akan pernah tersimpan ke database. |
| **Proteksi Hapus (`onDelete: Restrict`) & Validasi Aplikasi** | Mencegah terhapusnya bahan dasar olahan yang menjadi tumpuan resep turunan. Sistem memberikan pesan peringatan yang informatif bila ada item yang masih digunakan di resep lain. |
| **Pemotongan Stok Riil di `PreparedIngredient`** | Setiap Prep Item memiliki *pool* stok di `PreparedIngredient`. Ketika batch dibuat, stok pool bahan dasar otomatis berkurang, menjaga akurasi kartu inventaris dapur. |
| **Dukungan Konversi Satuan Alternatif** | Jika Prep Item sumber memiliki satuan `ml` atau `gram`, user di form dapat memasukkan kuantitas dalam `L` (liter) atau `kg`, dan sistem akan otomatis mengonversi ke satuan basisnya. |

---

## 3. Perubahan Database (Supabase / PostgreSQL)

File Migrasi: `backend/prisma/migrations/20260930000000_add_prep_as_prep_ingredient_source/migration.sql`

Migrasi ini bersifat **non-destruktif** (hanya menambah tipe enum, kolom nullable baru, dan foreign key constraints):

```sql
-- AlterEnum
ALTER TYPE "PrepIngredientSourceType" ADD VALUE 'PREP';

-- AlterTable
ALTER TABLE "prep_item_ingredients" ADD COLUMN "source_prep_item_id" TEXT;

-- AlterTable
ALTER TABLE "preparation_log_ingredients" ADD COLUMN "prepared_ingredient_id" TEXT;

-- AddForeignKey
ALTER TABLE "preparation_log_ingredients" ADD CONSTRAINT "preparation_log_ingredients_prepared_ingredient_id_fkey" 
  FOREIGN KEY ("prepared_ingredient_id") REFERENCES "prepared_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prep_item_ingredients" ADD CONSTRAINT "prep_item_ingredients_source_prep_item_id_fkey" 
  FOREIGN KEY ("source_prep_item_id") REFERENCES "prep_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
```

**Status Penerapan:**
- Perintah `npx prisma migrate deploy` telah dijalankan dan migrasi sukses diaplikasikan ke database PostgreSQL Supabase.
- Prisma Client telah digenerate ulang (`prisma generate`).

---

## 4. Perubahan Backend

| File | Rincian Perubahan |
|---|---|
| `backend/prisma/schema.prisma` | Menambahkan nilai enum `PREP` pada `PrepIngredientSourceType`, menambahkan foreign key relasi `sourcePrepItemId` pada `PrepItemIngredient`, menambahkan relasi balik `usedInPrepIngredients` pada `PrepItem`, serta relasi `preparedIngredientId` pada `PreparationLogIngredient`. |
| `backend/src/utils/costing.ts` | Memperbarui `PrepItemIngredientCostInput` dan `prepItemCosts()` agar mampu menghitung biaya dari bahan olahan bertingkat (`sourcePrepItem` / `sourcePrepItemCosts`) secara rekursif dengan pelindung `visited` Set. |
| `backend/src/controllers/prepController.ts` | 1. Memperbarui `PREP_ITEM_INCLUDE` untuk menyertakan data relasi `sourcePrepItem` beserta komposisi biayanya.<br>2. Memperbarui `serializePrepItem` untuk menangani `sourceType === 'PREP'` tanpa asumsi biner.<br>3. Mengimplementasikan fungsi `wouldCreateCycle()` untuk mendeteksi siklus melingkar (circular dependency).<br>4. Memperbarui `validatePrepItem` untuk memvalidasi keberadaan bahan `PREP`, memeriksa self-referencing, dan mencegah circular dependency.<br>5. Memperbarui `createPrepItem` dan `updatePrepItem` untuk menyimpan `sourcePrepItemId`.<br>6. Menambahkan pengecekan proteksi hapus di `deletePrepItem` jika item sedang digunakan di resep lain.<br>7. Memperluas query pencarian `getPrepItems` agar dapat mencari berdasarkan nama bahan Prep Item sumber. |
| `backend/src/controllers/prepLogController.ts` | 1. Memperbarui `resolveInputs()` agar mengecek ketersediaan stok fisik Prep Item di `PreparedIngredient` dan melempar error informatif jika stok kurang.<br>2. Menyimpan relasi `preparedIngredientId` ke tabel `preparation_log_ingredients` saat pencatatan batch baru.<br>3. Memperbarui `serializeLog` agar mengenali bahan `PREP`.<br>4. Mendukung pembalikan stok saat batch di Preparation Log dihapus. |
| `backend/src/utils/prepLogStock.ts` | Memperbarui `applyPrepLogInputEffect` untuk memotong dan mengembalikan stok serta `totalCostBasis` pada pool `PreparedIngredient` ketika bahan olahan dikonsumsi. |

---

## 5. Perubahan Frontend

| File | Rincian Perubahan |
|---|---|
| `frontend/src/types/prepItem.ts` | Menambahkan `"PREP"` ke tipe `PrepIngredientSourceType`, menambahkan field opsional `sourcePrepItemId` ke `PrepItemIngredient`, serta melonggarkan filter properties agar fleksibel. |
| `frontend/src/api/prep.ts` | Menyesuaikan fungsi `itemPayload()` untuk mengirimkan `sourcePrepItemId` ke API saat `sourceType === "PREP"`. |
| `frontend/src/components/prepItems/NewPrepItemModal.tsx` | 1. Menambahkan tombol toggle ketiga **Prep Item** lengkap dengan ikon `ChefHat`.<br>2. Mengambil daftar Prep Item aktif saat modal dibuka dan memfilter agar item yang sedang diedit tidak muncul.<br>3. Combobox bahan mendukung pencarian dan pemilihan Prep Item lengkap dengan keterangan yield output.<br>4. Satuan bahan otomatis terisi sesuai satuan output Prep Item yang dipilih dengan dukungan konversi unit.<br>5. Teks ringkasan kalkulasi menampilkan rincian pemakaian bahan Prep Item. |
| `frontend/src/components/prepItems/PrepItemDetailsModal.tsx` | Menambahkan badge penanda khusus berwarna ungu bertuliskan **"Prep Item"** pada daftar komposisi bahan. |

---

## 6. Verifikasi & Pengujian Teknis

1. **Pengecekan Kompilasi TypeScript Backend:**
   ```bash
   npx tsc --noEmit
   # Hasil: 0 errors (Sukses)
   ```
2. **Pengecekan Kompilasi TypeScript Frontend:**
   ```bash
   npx tsc --noEmit
   # Hasil: 0 errors (Sukses)
   ```
3. **Pengecekan Database Migration Status:**
   ```bash
   npx prisma migrate status
   # Hasil: 23 migrations applied, Database schema is up to date!
   ```

---

## 7. Panduan Pengujian Manual bagi Pengguna

Untuk mencoba fitur ini di antarmuka aplikasi:
1. Buka menu **Master Data › Prep Items**.
2. Klik tombol **"+ Add Prep Item"**.
3. Pada bagian *Recipe Ingredients*, perhatikan kini terdapat 3 pilihan tombol:
   * **[Repacked]**
   * **[Stock List]**
   * **[Prep Item]**
4. Pilih **[Prep Item]**, lalu buka dropdown *Search prep item…*.
5. Pilih salah satu Prep Item yang sudah ada (misal: sirup atau konsentrat). Masukkan jumlah yang dibutuhkan.
6. Simpan resep dan periksa perhitungannya pada kartu detail (*Prep Item Details Modal*): bahan olahan akan memiliki badge ungu bertuliskan `PREP ITEM` dan perhitungan biayanya otomatis terakumulasi.
7. Di menu **Inventory › Preparation Log**, coba catat batch untuk resep tersebut. Sistem akan memvalidasi apakah stok Prep Item sumber mencukupi sebelum memproses pembuatan batch.
