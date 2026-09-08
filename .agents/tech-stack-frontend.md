# Aturan Tech Stack & Pedoman Frontend (Frontend Guidelines)

File ini mengatur standardisasi pengembangan Frontend di sistem Parang Ops. Agen AI yang ditugaskan di bagian UI/UX WAJIB mematuhi spesifikasi ini.

## 1. Teknologi Utama
*   **Framework**: React 18 dengan Vite sebagai *bundler* utama.
*   **Bahasa Pemrograman**: TypeScript (Wajib mendeklarasikan tipe/interface untuk *props* komponen dan data *state*).
*   **Styling**: Tailwind CSS dan PostCSS.
*   **Iconography**: Lucide React.
*   **Library Ekstra**: `xlsx` untuk data Excel, `jspdf` dan `jspdf-autotable` untuk export PDF.

## 2. Struktur Komponen & UI
*   **Pendekatan Modular**: Jangan membuat file React (*.tsx*) yang panjangnya lebih dari 300-400 baris. Pecah fungsionalitas UI yang rumit menjadi *sub-components* (misal: Tabel terpisah dari Modal *Form*, Form terpisah dari *Layout* utama).
*   **Manajemen State**: Jika fungsionalitasnya hanya di dalam komponen, gunakan `useState` dan `useReducer`. Untuk fungsionalitas data panjang/global (seperti List Master Data), pertimbangkan pengelompokan yang rapi dengan *Custom Hooks*.

## 3. Standar Styling (Tailwind CSS)
*   **Jangan buat CSS Custom**: Gunakan *utility classes* Tailwind semaksimal mungkin di atribut `className`. Hindari penggunaan file CSS tambahan kecuali sangat mendesak.
*   **Desain Responsif & Rapi**: Karena Parang Ops banyak berurusan dengan *Dashboard* dan Tabel Data, pastikan *layout* aman digunakan di desktop/tablet.
*   **Indikator Loading & Error**: Semua proses *fetch* data dari Backend WAJIB diiringi oleh status *loading* di antarmuka, dan memberikan umpan balik (*toast/alert*) apabila terjadi *error*.

## 4. Format Laporan (Export PDF & Excel)
*   Fitur ekspor dokumen sangat penting bagi pengguna. Saat membuat komponen Tabel atau Laporan, pastikan Anda juga menyertakan tombol fungsi untuk mengkonversinya ke dalam format PDF/Excel menggunakan library bawaan (`jspdf` atau `xlsx`) dengan *styling* yang rapi di hasil ekspornya.
