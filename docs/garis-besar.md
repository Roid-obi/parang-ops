Mari kita lihat "Peta Besar" dari sistem aplikasi Parang Ops ini. Aplikasi ini pada dasarnya adalah sistem Supply Chain (Rantai Pasok) dan Inventory Management yang dirancang untuk mengawal pergerakan barang dan menjaga keakuratan harga modal (HPP) dari hulu (pembelian) hingga hilir (penjualan).

Sistem ini terbagi menjadi 3 pilar utama yang berjalan secara berurutan:

Pilar 1: Master Data (Buku Panduan/Resep)
Di tahap ini, Anda hanya membuat aturan main, belum ada perpindahan barang fisik sama sekali. Jika diibaratkan, ini adalah buku resep dan daftar menu Anda.

Stock List & Suppliers: Anda mendaftarkan semua bahan mentah yang dibeli (misal: Biji Kopi 25kg, Gula 50kg, Tisu).
Repacked Items: Anda membuat aturan cara memecah barang besar (misal: Biji Kopi 25kg akan dipecah menjadi kemasan 1kg).
Prep Items: Anda membuat resep racikan bahan setengah jadi (misal: Cara membuat 2 Liter Espresso Base).
Products: Anda membuat daftar menu akhir untuk pelanggan (misal: "Es Kopi Susu") lengkap dengan resep bahan-bahannya.
Pilar 2: Inventory (Aktivitas Fisik & Operasional)
Di sinilah staf Anda bekerja sehari-hari. Setiap tindakan di sini akan menambah atau mengurangi stok fisik dan memindahkan nilai uang/modal antar barang.

Stock Purchases (Barang Masuk): Staf mencatat belanjaan. (Efek: Stok bahan mentah naik, modal uang terikat di bahan tersebut).
Repacked Stock (Pecah Kemasan): Staf membongkar karung 25kg menjadi 25 bungkus @1kg. (Efek: Stok karungan habis, berubah menjadi stok kemasan. Modal per bungkus dihitung otomatis).
Preparation Log (Produksi Dapur/Bar): Barista meracik Sirup Vanilla atau mengekstrak Espresso. (Efek: Stok gula/kopi kemasan berkurang, berubah menjadi stok cairan/olahan. Modal diakumulasi).
Waste & Usage Log (Fitur Baru Kita Nanti): Karyawan mencatat jika ada susu basi, gelas pecah, atau pemakaian tisu harian. (Efek: Stok berkurang tanpa ada uang masuk. Dicatat sebagai kerugian operasional murni).
Pilar 3: Hilir & Keuangan (Sales & Dashboard)
Ini adalah tahap akhir di mana barang keluar dari toko Anda dan berubah menjadi uang (pendapatan).

Sales Log (Impor Majoo): Anda mengimpor data dari mesin kasir Majoo. Aplikasi Parang Ops akan membaca "Menu apa saja yang laku hari ini?". Berdasarkan buku resep (Pilar 1), sistem akan otomatis menyedot stok kemasan dan stok olahan dari dapur (Pilar 2).
Dashboard (Hasil Akhir): Di sini Anda bisa melihat hasilnya. Sistem akan membandingkan: Uang Masuk dari Majoo dikurangi Modal Bahan Baku (COGS) dikurangi Kerugian (Waste) = Laba Bersih (Net Margin).
Kesimpulannya: Aplikasi Parang Ops memastikan bahwa setiap tetes susu dan setiap gram kopi bisa dilacak. Tidak ada barang yang bisa tiba-tiba muncul di dapur tanpa dibeli (Purchases), dan tidak ada barang yang bisa keluar tanpa alasan yang jelas (terjual di Sales, dipakai produksi di Prep, atau terbuang di Waste).
