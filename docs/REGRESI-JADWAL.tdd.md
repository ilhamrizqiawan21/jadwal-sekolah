# Verifikasi enam perbaikan jadwal

Skenario berasal dari enam temuan saat penelusuran bug. Pada checkpoint `685c4a2`, `npm test -- schedule-regressions` menghasilkan delapan kegagalan dan satu tes lulus. `npm test -- window-close` gagal karena penanganan pembatalan penutupan belum ada.

| Kasus | Jaminan yang diuji | Bukti setelah perbaikan |
| --- | --- | --- |
| 01 | Perubahan saat menyimpan tetap ditandai dan ikut disimpan pada interval berikutnya. Pembatalan, kegagalan, dan pergantian proyek aman. | 3 tes di `tests/schedule-regressions.test.ts` lulus |
| 02 | Sesi satu JP menghitung input dan data lama sekali saja. | Tes 02 lulus |
| 03 | Dua tim yang memakai tiga guru untuk empat kelas serentak memicu bentrok. JP terpisah tetap valid. | Tes 03 lulus, termasuk pratinjau |
| 04 | Proyek wizard tanpa berkas ditandai belum tersimpan. Menutup jendela memerlukan pilihan eksplisit untuk membuang perubahan. | Tes 04 dan `tests/window-close.test.ts` lulus |
| 05 | Perubahan kode memperbarui kedua JP dalam satu langkah undo. Kode yang masih dimiliki guru lain tetap ada. | Kedua tes 05 lulus |
| 06 | Tempel tanpa salinan mempertahankan isi dan riwayat. | Tes 06 lulus |

`npm test` lulus 108 dari 108 tes dalam 24 berkas. `npm run typecheck`, `npm run build` dan `git diff --check` lulus. Proyek tidak menyediakan skrip lint.

Uji Electron Linux dengan profil sementara dan data demo memakai pilihan dialog yang disimulasikan. Ctrl+V mempertahankan sel, Kembali membatalkan penutupan, dan Keluar tanpa menyimpan menutup jendela. Saat sel masih diedit, dialog penutupan muncul dan Ctrl+S pada pengujian terpisah menulis kode baru ke berkas. Pengujian desktop ini dilakukan di luar Vitest. Windows belum diuji.

Pengukuran cakupan paralel awal mencatat 15,14 ms untuk beban normal dengan batas 15 ms. Pengujian biasa mencatat 8,35 ms. Pengukuran ulang secara serial dengan `npm test -- --coverage --no-file-parallelism '--coverage.include=src/**/*.{ts,vue}' --coverage.reportsDirectory=/tmp/jadwal-src-coverage` mencatat 8,16 ms dan 108 tes lulus. Cakupan baris mencapai 95,16% di checker, 84,19% di scheduleStore dan 100% di auto-save. Seluruh src mencapai 26,74%, masih di bawah target 80%. Vitest belum mengukur interaksi komponen Vue pada uji desktop.
