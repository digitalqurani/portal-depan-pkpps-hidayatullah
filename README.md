PAKET PERBAIKAN PORTAL TERPADU HIDAYATULLAH
=============================================

Isi:
- portal.html : UI portal; mapel memakai daftar master MAPEL dan tabel input memuat Nilai Syafahi.
- portal.js   : Vercel API proxy; meneruskan format { action, args } ke Apps Script.
- Code.gs     : Apps Script backend; penyelarasan pencocokan kelas/santri dan penyimpanan Nilai Syafahi.

Pemasangan:
1. Cadangkan file aktif sebelum mengganti apa pun.
2. Ganti portal.html pada repositori GitHub/Vercel dengan portal.html dari paket ini.
3. Ganti file API proxy yang digunakan oleh route /api/portal dengan portal.js dari paket ini.
4. Ganti Code.gs di proyek Apps Script dengan Code.gs dari paket ini.
5. Pastikan deployment Apps Script tetap sebagai Web App dan URL GAS_WEB_APP_URL di Vercel menunjuk ke deployment yang aktif.
6. Deploy ulang Apps Script, lalu deploy ulang Vercel.
7. Uji dengan akun Guru: pilih kelas, pilih mapel, input nilai biasa dan (untuk mapel yang didukung) Nilai Syafahi, simpan, muat ulang, lalu pastikan nilainya tetap ada.

Catatan:
- Perbaikan UI menampilkan seluruh mapel pada master MAPEL. Batas kelas yang dapat diakses Guru tetap ditegakkan oleh backend melalui GURU_MAPEL.
- Nilai Syafahi dibatasi 0–100, disimpan di kolom "Nilai Syafahi", dan tidak mengubah rumus nilai akhir Tugas 30%, PTS 30%, PAS 40%.
- Nilai Syafahi hanya aktif untuk Bahasa Arab, Bahasa Inggris, Fathul Qorib, Ta'lim Muta'allim, dan Tahfidzul Qur'an.
- Kode ini belum dapat diuji terhadap spreadsheet produksi karena akses ke deployment dan data Google Sheets aktif tidak tersedia dari sini. Lakukan uji di akun Guru sebelum dipakai untuk input nilai massal.
