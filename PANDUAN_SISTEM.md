# Panduan Sistem Parang Ops: Alur Rantai Pasok (Supply Chain)

Dokumen ini berfungsi sebagai petunjuk cara kerja sistem operasional Parang Ops, dari hulu (pembelian bahan baku) hingga hilir (penjualan produk), beserta kaitan antara menu-menu yang tersedia.

## Konsep Dasar: Master Data vs Inventory

Sistem Parang Ops dibagi menjadi dua bagian utama: **Master Data** dan **Inventory**. Anda harus memahami perbedaannya agar sistem dapat berjalan dengan baik.

### 1. Master Data (Kamus & Definisi)
Master Data adalah tempat pendaftaran semua hal yang ada di dalam bisnis Anda. Ini adalah cetak biru (blueprint) yang **statis**.
- Menambahkan data di Master Data **tidak akan mengubah stok** (tidak menambah atau mengurangi fisik barang).
- **Menu-menu Master Data:**
  - **Suppliers:** Pihak/vendor tempat Anda kulakan bahan baku.
  - **Category List:** Pengelompokan barang (Kategori untuk bahan mentah atau untuk menu).
  - **Stock List (Raw Ingredients):** Daftar bahan mentah atau bahan dasar (*bulk*). Contoh: Gula 50kg, Biji Kopi 10kg.
  - **Repacked Items:** Definisi cara memecah bahan mentah ke dalam kemasan kecil. Contoh: Aturan memecah Gula 50kg menjadi Gula Pack 1kg.
  - **Prep Items:** Daftar resep racikan bahan setengah jadi. Contoh: Resep Sirup Vanilla, Resep Espresso Base.
  - **Products (Menu):** Daftar menu akhir yang dijual kepada pelanggan, lengkap dengan racikan bahan yang diambil dari Repacked Items atau Prep Items.

### 2. Inventory (Operasional & Transaksi)
Inventory adalah tempat mencatat **kejadian fisik** sehari-hari. Bagian ini bersifat **dinamis** dan akan terus bertambah.
- Semua aktivitas di sini **akan memengaruhi angka stok dan HPP (Harga Pokok Penjualan)**.
- Transaksi di Inventory tidak bisa dijalankan jika Anda belum mengatur Master Data (Inventory membutuhkan Master Data).
- **Menu-menu Inventory:**
  - **Stock Purchases:** Mencatat aktivitas belanja/kulakan.
  - **Repacked Stock:** Mencatat aktivitas memecah barang besar menjadi kemasan kecil.
  - **Preparation Log:** Mencatat aktivitas meracik bahan setengah jadi di dapur/bar.

---

## Alur Kerja Sistem (Step-by-Step)

Pergerakan fisik barang harus mengikuti urutan rantai pasok agar pelacakan stok dan perhitungan harga modal (*cost*) tidak kacau.

### Step 1: Belanja Bahan Baku (Stock Purchases)
- **Aktivitas:** Anda kulakan bahan mentah dari supplier.
- **Efek Sistem:** Sistem mencatat masuknya stok fisik ke **Stock List (Raw Ingredient)** dan mencatat **Harga Beli** terbaru.
- *Contoh: Beli Biji Kopi 10kg dari Supplier A seharga Rp1.000.000.*

### Step 2: Pecah Kemasan (Repacked Stock)
- **Aktivitas:** Karyawan gudang/bar memecah bahan mentah besar menjadi kemasan kecil yang siap pakai.
- **Efek Sistem (Aturan Pemotongan):** Sistem **memotong stok di Stock List (Raw Ingredient)** dan **menambah stok di Packed Stock**. Harga modal diturunkan secara proporsional.
- *Contoh: Biji Kopi 10kg tadi di-repack menjadi kemasan 250gr sebanyak 40 packs. Stok kopi 10kg berkurang, stok kemasan 250gr bertambah 40.*

### Step 3: Produksi Bahan Setengah Jadi (Preparation Log)
- **Aktivitas:** Karyawan bar mengekstrak biji kopi (Repacked Stock) menjadi cairan *Espresso Base* (Prep Items).
- **Efek Sistem (Aturan Konsumsi):** Pembuatan log prep ini **hanya bisa memakai bahan dari Repacked Stock**, bukan dari bahan mentah karungan (karena harus terukur). Saat disimpan, sistem akan **memotong stok Repacked Stock** dan **menambah stok Prepared Ingredient**. Harga modalnya diakumulasi ke dalam hasil akhir.
- *Contoh: Menggunakan Biji Kopi kemasan 250gr sebanyak 4 pack untuk menghasilkan Espresso Base sebanyak 2 Liter.*

### Step 4: Penjualan & Kasir (Sales Log & Navigation)
- **Aktivitas:** Pelanggan membeli minuman, transaksi dicatat melalui POS (Majoo) atau di-input manual di Sales Log.
- **Efek Sistem:** Sistem mengecek resep produk di **Products (Menu)**. Berdasarkan resep tersebut, sistem akan **otomatis memotong** stok **Repacked Stock** (misal: pengeluaran susu 1 pack) ATAU stok **Prepared Ingredient** (misal: pengeluaran Espresso Base 30ml).
- **Efek Keuangan:** HPP/Cost Basis dari bahan-bahan yang terpotong tadi dikalkulasikan sebagai *Cost of Goods Sold (COGS)* dari penjualan tersebut.

---

## Ringkasan Kaitan Harga Modal (Cost Flow)

1. **Uang Keluar:** Harga Beli dicatat saat **Stock Purchases**.
2. **Turun ke Kemasan:** Modal didistribusikan dari *Raw Ingredient* menjadi modal satuan di **Packed Stock**.
3. **Turun ke Olahan:** Modal satuan kemasan tadi diakumulasikan menjadi nilai modal racikan baru di **Prepared Ingredient**.
4. **Jadi Beban Penjualan (HPP):** Saat produk dibeli pelanggan, modal dari *Packed Stock* atau *Prepared Ingredient* yang masuk ke dalam cangkir dihitung otomatis sebagai *Cost* penjualan di **Sales Log**. Selisih antara harga jual (Revenue) dan nilai HPP ini tampil sebagai laba (*Gross Profit*) di **Dashboard**.

> **Catatan Penting:** 
> - Jangan mencoba membuat menu atau transaksi jika belum mendaftarkan bahan bakunya di Master Data.
> - Sistem ini melindungi pencatatan dengan cara mencegah penghapusan Master Data (seperti Supplier atau Category) apabila data tersebut sedang digunakan oleh Inventory.
