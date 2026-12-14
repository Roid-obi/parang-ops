# Pembaruan: Login Username + Password dan Struktur Akun

Tanggal: 14 Desember 2026
Branch: `feat/auth-password`
Status: belum di-commit, belum di-deploy, belum ada perubahan di database Supabase.

---

## 1. Ringkasan

PIN 4 angka diganti dengan **username + password untuk semua orang**. Setiap akun punya peran (OWNER, ADMIN, OPS) yang menentukan menu apa saja yang bisa dibuka. Staf absen dengan masuk ke akunnya sendiri, sehingga tidak bisa mengabsenkan orang lain.

---

## 2. Yang berubah

### Cara masuk
- PIN dihapus. Semua orang masuk dengan username dan password.
- Akun terkunci 15 menit setelah 5 kali salah password.
- Satu alamat internet dibatasi kalau terlalu banyak percobaan gagal (20 kali dalam 15 menit).
- Pesan error tidak memberi tahu apakah username-nya ada.
- Password disimpan dalam bentuk acak (hash scrypt), bukan teks biasa.

### Sesi
- Keluar otomatis setelah **15 menit** tidak dipakai.
- Sesi paling lama **12 jam**, setelah itu harus masuk lagi.
- Di bawah sidebar ada tombol **Ganti password** dan **Keluar**.

### Peran dan akses

| Peran | Untuk posisi | Akses |
|---|---|---|
| OWNER | CEO, COO | Semua menu, termasuk menu **Pengguna** |
| ADMIN | Accounting, Purchasing, Head Inventory | Menu operasional, Dashboard, Analytics, laporan bahan |
| OPS | Posisi lainnya | Menu operasional saja |

Batasan ini dicek juga di server, jadi tidak bisa ditembus dengan mengetik alamat langsung. Owner bisa mengubah peran setiap akun.

### Menu Pengguna (khusus owner)
- Membuat akun dan memberi password sementara (ada tombol **Salin**).
- Reset password, menonaktifkan atau mengaktifkan akun.
- Melihat riwayat login.
- Pemilik akun **wajib mengganti password sementara** saat pertama masuk.

### Absen
- Staf masuk dengan akunnya sendiri, lalu menekan **Absen**.
- Tidak ada lagi pilih nama + PIN.

### Data staf
- Hanya owner yang bisa menambah staf atau mengubah posisi dan jenis kerja.
- Menghapus staf harus dikonfirmasi dengan password.
- Owner terakhir tidak bisa dihapus.

### Catatan aktivitas
- Nama pelaku diambil dari akun yang sedang login, jadi tidak bisa dipalsukan.

### Untuk developer
- Skrip `accountCli` untuk membuat owner pertama, me-reset password owner yang lupa, dan melihat daftar akun.
- Tidak ada "pintu belakang" di aplikasi. Pemulihan akun owner hanya lewat skrip ini.

### Perbaikan tampilan
- Ikon mata ganda di kolom password (bawaan Microsoft Edge) sudah dihilangkan.

---

## 3. Hasil uji

| Uji | Hasil |
|---|---|
| Pemeriksaan TypeScript backend dan frontend | Lolos |
| Build frontend | Lolos |
| Uji server (login, kunci akun, peran, reset, absen, catatan aktivitas) | 49/49 lolos |
| Uji keluar otomatis setelah 15 menit | Lolos |
| Uji browser di HP (390×844), tablet landscape dan portrait | 16/16 lolos, tidak ada yang meluber |
| Kolom password di Microsoft Edge | Satu ikon mata |

Catatan: semua uji tampilan adalah simulasi di browser, **belum dicoba di tablet asli di kedai**.

---

## 4. Kondisi sekarang

- Di database percobaan (Docker di komputer developer) sudah ada 5 akun untuk dicoba:

  | Nama | Username | Peran |
  |---|---|---|
  | Akun dummy | `dummy` | OWNER |
  | Alif Farrel Raditya | `alif` | ADMIN |
  | RD RBH | `roid` | ADMIN |
  | Viora Adelian Putri Azahra | `viora` | ADMIN |
  | Staf Kedai (baru) | `staf` | OPS |

  Password sementaranya hanya berlaku di database percobaan. Saat dibuat di Supabase, password baru akan dibuat.

- Supabase **belum punya tabel akun**. Selama migrasi belum dijalankan, backend yang tersambung ke Supabase menjawab error 500 saat login.

