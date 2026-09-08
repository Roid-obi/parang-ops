# Aturan Tech Stack & Pedoman Backend (Backend Guidelines)

File ini mengatur standardisasi pengembangan Backend di sistem Parang Ops. Agen AI yang ditugaskan di bagian Backend WAJIB mematuhi spesifikasi ini.

## 1. Teknologi Utama
*   **Runtime & Framework**: Node.js dengan framework Express.js.
*   **Bahasa Pemrograman**: TypeScript (Selalu gunakan *strict typing*).
*   **ORM**: Prisma (`@prisma/client`).
*   **Database**: PostgreSQL.
*   **Development Server**: `ts-node-dev`.

## 2. Struktur Arsitektur & Folder
Backend menggunakan arsitektur *Service-Oriented* atau minimal pemisahan antara Route (Controller) dan Service (Business Logic).
*   `/src/routes`: File *routing* Express. Hanya mengatur penerimaan Request (Validasi input dasar) dan pengembalian Response (JSON).
*   `/src/services`: File tempat menyimpan inti kalkulasi *business logic* (Kalkulasi HPP, pengurangan stok, pemrosesan COGS). Jangan taruh *business logic* yang rumit di Route.
*   `/src/server.ts` (atau `app.ts`): Konfigurasi utama Express (Middleware, CORS, Body Parser).

## 3. Aturan Pengkodean (Coding Rules)
*   **Validasi Data**: Karena ini aplikasi Rantai Pasok/Akuntansi, PASTIKAN tipe data kuantitas dan harga (harga satuan, HPP, dll) menggunakan *Decimal* atau tipe angka presisi tinggi jika memungkinkan.
*   **Transaksi Database (ACID)**: Untuk proses *Inventory* (seperti `Repacked Stock` atau `Preparation Log`), di mana terjadi pemotongan stok di satu tabel dan penambahan stok di tabel lain, **WAJIB** menggunakan `Prisma Transactions` (`prisma.$transaction`). Jangan sampai ada stok yang berkurang tanpa penambahan di pihak penerima jika terjadi *error/crash* di tengah jalan.
*   **Penanganan Error (Error Handling)**: Gunakan standar *HTTP Status Codes*. `400` untuk validasi yang salah dari klien, `404` untuk entitas tidak ditemukan, `500` untuk *server crash*.

## 4. Prisma ORM
*   **Schema**: File utama ada di `prisma/schema.prisma`.
*   **Migration**: Selalu jalankan `npx prisma migrate dev --name <nama_migrasi>` setelah merubah skema.
*   **Jangan gunakan Prisma secara eksplisit untuk tipe relasi di klien**: Biasakan me-return data yang sudah di-format, jangan langsung *dump* hasil *query* Prisma ke response JSON.
