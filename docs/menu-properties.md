# Penjelasan Properti Menu & Sumber Data Parang Ops

Dokumen ini berisi penjelasan menyeluruh mengenai properti (isian/kolom) pada setiap menu utama di Parang Ops beserta sumber datanya (terutama untuk isian *dropdown* yang mengambil data dari menu lain).

---

## 1. MASTER DATA (Data Induk)
Menu-menu di sini berfungsi sebagai fondasi data. Jika Anda membuat data di sini, datanya akan menjadi pilihan *dropdown* di menu lain.

### A. Category List
Pusat pembuatan kategori untuk barang, produk, dan bahan setengah jadi.
*   **Name / Nama Kategori**: Teks bebas.
*   **Inventory Type / Tipe**: *Dropdown* bawaan sistem (contoh: Coffee, Dairy, Syrup, Packaging).
*   **Sumber Dropdown**: Tidak ada, ini adalah menu hulu (sumber data).

### B. Stock List (Bahan Baku / Raw Ingredients)
Daftar seluruh bahan baku mentah yang dibeli dari *supplier*.
*   **Nama Bahan & Brand**: Teks bebas.
*   **Inventory Category**: Kategori bahan baku. **(Sumber: Menu Category List -> Tab Inventory)**
*   **Cost Group**: Pengelompokan untuk laporan COGS/HPP. **(Sumber: Dropdown bawaan/Fixed Enum: Coffee & Dairy, Syrups & Ingredients)**
*   **Unit / Satuan**: Teks satuan dasar (contoh: gram, ml, pcs).
*   **Stock Planned, Trigger Level, Price/Unit**: Angka perencanaan dan ambang batas stok menipis.
*   **Supplier**: Pemasok barang tersebut. **(Sumber: Menu Suppliers)**

### C. Repacked Items (Definisi Barang Kemas Ulang)
Aturan baku untuk memecah bahan baku karungan/galon menjadi kemasan kecil yang siap pakai di bar.
*   **Pack Name**: Nama kemasan (contoh: "Kopi Espresso 250gr").
*   **Source Ingredient**: Bahan baku asal yang akan dipecah. **(Sumber: Menu Stock List)**
*   **Weight per Pack**: Angka berat per kemasan (harus sesuai dengan satuan di Stock List).

### D. Prep Items (Resep Bahan Setengah Jadi)
Definisi dan resep untuk membuat bahan olahan (contoh: *Simple Syrup*, *Cold Brew*).
*   **Prep Item Name**: Nama bahan olahan.
*   **Prep Category**: Kategori olahan. **(Sumber: Menu Category List -> Tab Prep)**
*   **Output Unit & Yield**: Satuan hasil jadi (contoh: Liter) dan rasio hasilnya.
*   **Ingredients (Resep)**: Bahan-bahan pembentuknya. **(Sumber: Menu Repacked Stock atau Prep Items lain)**

### E. Products (Menu Makanan/Minuman)
Daftar produk jadi yang dijual ke pelanggan.
*   **Product Name**: Nama menu — **harus sama persis dengan nama produk di POS Majoo**, karena penjualan dari Majoo dicocokkan ke produk lewat nama (huruf besar/kecil dan spasi berlebih diabaikan). Nama produk wajib unik. SKU tidak dipakai lagi.
*   **Product Category**: Kategori menu di kasir. **(Sumber: Menu Category List -> Tab Product)**
*   **Segment**: Segmen menu untuk laporan penjualan. **(Sumber: Dropdown bawaan/Fixed Enum: Espresso Based, Non-Coffee, Pastry/Food)**
*   **Selling Price & Waste Buffer**: Harga jual dan persentase buangan/toleransi *waste*.
*   **Ingredients (Resep)**: Bahan baku penyusun produk. **(Sumber: Menu Repacked Stock atau Prep Items)**
    *(Catatan: Produk tidak bisa langsung menarik dari Stock List, harus di-repack atau di-prep terlebih dahulu).*

### F. Suppliers
Daftar pemasok atau vendor.
*   **Supplier Name, Contact Person, Phone, Address**: Teks bebas.
*   **Linked Items**: Barang apa saja yang disuplai. **(Sumber: Menu Stock List)**

---

## 2. INVENTORY (Operasional Stok)
Menu-menu di sini mencatat pergerakan fisik barang sehari-hari berdasarkan data dari Master Data.

### A. Stock Purchases (Pembelian Stok)
Mencatat stok masuk atau belanjaan.
*   **Supplier**: Tempat Anda membeli. **(Sumber: Menu Suppliers)**
*   **Items Purchased**: Barang yang dibeli. **(Sumber: Menu Stock List yang terhubung ke Supplier tersebut)**
*   **Quantity & Price**: Angka aktual jumlah yang dibeli dan harga beli total.

### B. Repacked Stock (Log Pengemasan Ulang)
Mencatat aktivitas memecah bahan baku (misal 1 karung kopi dipecah jadi 10 bungkus kecil).
*   **Repacked Item**: Aturan kemasan mana yang akan dibuat. **(Sumber: Menu Repacked Items)**
*   **Quantity Produced**: Berapa bungkus (*pack*) yang dihasilkan. Mengisi ini akan otomatis memotong stok fisik di **Stock List**.

### C. Preparation Log (Log Pembuatan Bahan Setengah Jadi)
Mencatat aktivitas memasak/mengolah bahan (misal membuat sirup).
*   **Prep Item**: Barang apa yang sedang dimasak/dibuat. **(Sumber: Menu Prep Items)**
*   **Inputs (Bahan yang dipakai)**: Bahan baku yang diambil. **(Sumber: Menu Repacked Stock)**
*   **Total Output Quantity**: Hasil akhir setelah dimasak (misal jadi 2 Liter). Mengisi ini akan otomatis memotong stok *Repacked Stock* dan menambah stok *Prep Items*.

---

## 3. STAFF & OPERATIONS (SDM & Log Harian)

### A. Staff (Karyawan)
*   **Full Name, Nickname, PIN**: Teks dan angka bebas.
*   **Position**: Jabatan. **(Sumber: Dropdown bawaan/Fixed Enum: Barista, Head Barista, SPV, Manager, dll)**
*   **Employment Type**: Full Time atau Part Time.
*   **Schedules**: Jadwal kerja per hari dan jam.

### B. Attendance (Absensi)
*   **Staff PIN**: Input angka untuk konfirmasi kehadiran. Sistem akan mencocokkan PIN ini dengan **Menu Staff**.
*   **Shift**: Jam kerja. **(Sumber: Dropdown bawaan/Fixed Enum: Morning, Mid 1, Mid 2, Night)**.

---
**Ringkasan Alur Data:**
Secara garis besar, alur datanya sangat terstruktur. Anda harus membuat **kategori** dulu, lalu membuat **bahan mentah**, lalu diubah menjadi **barang kemasan (repack)** atau **bahan olahan (prep)**, baru terakhir bahan-bahan tersebut bisa digabungkan menjadi resep sebuah **Produk/Menu** yang dijual.
