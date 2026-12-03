# Kasir, kuitansi, golongan obat

## Setup
Gunakan branch fitur baru dari snapshot develop 27 November. Pastikan `.env` menunjuk database pengembangan, bukan produksi. Jalankan `npm ci`, `npx prisma migrate dev`, `npx prisma generate`, `npm run typecheck`, `npm run test`, lalu `npm run dev`. Jangan reset database yang berisi data penting.

## Alur pengujian manual
1. Login sebagai dokter, selesaikan pemeriksaan dengan resep. Farmasi memproses dan menyerahkan obat. Login sebagai staf CASHIER; tagihan muncul di `/staf/kasir`.
2. Isi biaya konsultasi dan tindakan (0 jika tidak ada), cek subtotal obat dan total. Pilih Tunai/Transfer/QRIS; konfirmasi hanya jika dana benar-benar diterima. Simpan. Tagihan pindah ke riwayat pembayaran. Pastikan pembayaran kedua untuk rekam medis yang sama tidak tercipta.
3. Uji pasien tanpa resep: tagihan dapat dibayar langsung setelah pemeriksaan selesai.
4. Buka/cetak struk dari riwayat kasir dengan Ctrl+P. Unduh kuitansi HTML (dapat disimpan sebagai PDF melalui dialog cetak). Login sebagai pasien pemilik akun, buka `/pasien/riwayat`, unduh kuitansi. Uji akun pasien berbeda tidak bisa membuka URL kuitansi (404); staf non-kasir ditolak (403).
5. Login farmasi, buka `/staf/farmasi/obat`, tambah/edit golongan obat dan pastikan tersimpan. Obat lama tanpa klasifikasi tetap kosong sampai diverifikasi petugas.

## Batasan
Tarif konsultasi/tindakan diisi kasir karena belum ada master tarif tindakan pada snapshot. Harga obat berasal dari master obat saat transaksi dicatat dan disimpan sebagai snapshot pada item pembayaran. QRIS/transfer adalah pencatatan pembayaran manual, bukan integrasi gateway. Kuitansi HTML, bukan PDF langsung. Tidak mengubah tugas modul dokter milik Ravy. Pengujian runtime membutuhkan dependency dan MySQL lokal.
