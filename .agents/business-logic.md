# Aturan Business Logic & Konsep Rantai Pasok Parang Ops

Parang Ops adalah sistem **Supply Chain (Rantai Pasok)** dan **Inventory Management** untuk F&B (Food and Beverage). Fokus utama aplikasi ini adalah melacak pergerakan fisik barang dan mengakumulasi Harga Pokok Penjualan (HPP) secara detail dari hulu hingga hilir.

## 1. Pemisahan Tegas: Master Data vs Inventory

Sistem tidak boleh mencampuradukkan konsep Master Data dan Inventory.

*   **Master Data (Statis/Buku Resep)**: Mendefinisikan apa saja entitas yang ada (Barang, Menu, Kategori). Membuat atau mengedit Master Data **TIDAK BOLEH** mengubah angka stok fisik atau HPP.
*   **Inventory (Dinamis/Operasional)**: Transaksi harian pencatatan fisik (Barang Masuk, Masak/Racik, Pecah Kemasan). Setiap transaksi di sini **WAJIB** mengubah kuantitas stok dan mencatat perpindahan modal (uang).

## 2. Alur 3 Pilar Operasional

Setiap pengembangan fitur harus menyesuaikan tempatnya pada salah satu dari 3 pilar ini:

### Pilar 1: Master Data
*   **Category List**: Induk dari seluruh klasifikasi.
*   **Stock List (Bahan Baku)**: Pendaftaran bahan mentah yang dibeli dari *Supplier*.
*   **Repacked Items (Aturan Pecah Kemasan)**: Aturan cara membongkar bahan mentah dari *Stock List* menjadi kemasan *ready-to-use* (misal: 1 Sak Kopi -> 40 pack @250g).
*   **Prep Items (Resep Olahan)**: Aturan cara meracik bahan setengah jadi (misal: Sirup, Espresso Base).
*   **Products (Menu Akhir)**: Daftar makanan/minuman yang dijual. Resepnya **HANYA** boleh ditarik dari *Repacked Items* atau *Prep Items*.

### Pilar 2: Inventory & Log Fisik
*   **Stock Purchases (Pembelian)**: *Trigger* penambah stok bahan mentah dan penentu harga beli dasar (modal awal).
*   **Repacked Stock (Pecah Kemasan)**: Memotong fisik stok bahan mentah -> menambah fisik stok kemasan -> mendistribusikan modal per unit ke kemasan baru.
*   **Preparation Log (Racikan Dapur)**: Memotong fisik stok kemasan -> menambah fisik stok *Prep Items* -> mengakumulasi modal ke bahan hasil jadi.

### Pilar 3: Penjualan & Keuangan
*   **Sales Log**: Penjualan akan menyedot stok di dapur (berupa barang kemasan atau olahan). Modal dari setiap komponen bahan yang disedot akan dijumlahkan dan dicatat sebagai *Cost of Goods Sold (COGS)* untuk penjualan tersebut.
*   **Dasbor Keuangan**: Mengkalkulasi (Total Penjualan/Revenue) dikurangi (COGS) menghasilkan Laba Kotor.

## 3. Constraint Data & Proteksi Sistem
*   **Traceability**: AI yang menambahkan fitur baru TIDAK BOLEH membuat *bypass* stok. Stok harus masuk dari pembelian, tidak bisa di-*inject* secara manual di tengah jalan.
*   **Proteksi Master Data**: Data pada *Stock List*, *Repacked Items*, *Prep Items*, dan *Products* TIDAK BOLEH dihapus secara permanen (`HARD DELETE`) apabila sudah memiliki riwayat di transaksi *Inventory* atau *Sales*. Gunakan flag `is_active` atau mekanisme `SOFT DELETE` jika diperlukan.
