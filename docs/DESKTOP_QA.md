# Pemeriksaan desktop — 8 November 2026

## Perbaikan

- Ukuran jendela AWT memakai satuan logis tanpa pengalian ulang skala Retina.
- Ukuran awal maksimal 1220 × 780, dibatasi area kerja layar setelah menu/Dock/taskbar.
- Ukuran minimum tidak boleh melebihi layar; posisi dan ukuran disesuaikan ketika area monitor berubah.
- Panel antrean/lirik tampil di atas halaman pada lebar di bawah 1180 agar konten utama tidak terjepit.
- Animasi player mengikuti tinggi jendela saat ukuran berubah.

## Hasil verifikasi

- 535 tes otomatis: 371 aplikasi desktop, 42 UI desktop, 122 shared; tanpa kegagalan.
- Tes geometri mencakup 800×600, 1024×768, 1280×720, 1366×768, 1440×900,
  1920×1080, 2560×1440, 3840×2160, menu/Dock/taskbar, dan monitor dengan koordinat negatif.
- macOS Apple Silicon: aplikasi terbaru berhasil dibuka; ukuran jendela Retina terverifikasi
  berubah dari 2440×1560 menjadi 1220×780 satuan logis. Ini setara tangkapan 2440×1560 piksel pada skala 2×.
- Halaman Home memuat data dan halaman Settings dapat dibuka.
- Paket DMG dibangun ulang setelah perbaikan.

## Batas pemeriksaan

Tes geometri bukan pemeriksaan visual di setiap resolusi. Pemeriksaan UI lanjutan terhenti
karena layanan tangkapan layar mengalami kegagalan capture. Login akun, keluaran audio yang
benar-benar terdengar, instalasi dan interaksi desktop Linux, serta perpindahan monitor fisik
belum diverifikasi end-to-end. Hasil ini bukan audit keamanan menyeluruh.

## Perbaikan Now Playing macOS

Bridge MediaPlayer native ditambahkan setelah ditemukan bahwa integrasi kontrol media
sebelumnya hanya tersedia untuk Windows dan Linux. Tes native macOS lulus untuk metadata
Unicode, posisi/durasi dalam detik, kecepatan playback, status play/pause dan pembersihan data.
Perintah remote diarahkan ke aksi player yang sama; aturan Listen Together tetap digunakan.
Tampilan kartu Control Center belum terkonfirmasi karena akses UI ke Control Center timeout.

## Perbaikan drag ke tepi layar

Penanganan snap ditambahkan untuk bingkai macOS kustom: atas mengisi area kerja,
kiri/kanan memakai setengah area, dan drag menjauh memulihkan ukuran sebelumnya.
Tes regresi mencakup ukuran setengah layar laptop, Dock samping, monitor di kiri
(koordinat negatif), lebar ganjil, serta pemulihan ukuran. Perubahan style AppKit
saat runtime yang memicu crash selama percobaan telah dibatalkan. Build berikutnya
berhasil membuka jendela kembali. Pengujian drag otomatis melalui CUA belum dapat
dikonfirmasi karena layanan UI mengembalikan `noWindowsAvailable`.

## Perhalusan snap

Snap memakai transisi ease-out 220 ms berbasis waktu, dengan frame yang dikoaleskan
agar tidak menumpuk saat UI sibuk. Drag baru menghentikan animasi. Titik pegangan
restore mengikuti kursor tanpa clamp posisi yang membuat jendela meloncat. Tes
mencakup posisi akhir yang tepat, tidak overshoot, perlambatan, dan pegangan restore.
Kelancaran subjektif saat drag belum terkonfirmasi langsung lewat layanan UI.

## Listen Together mobile ↔ desktop

Konfigurasi default desktop yang kosong telah disamakan dengan service mobile melalui
satu nilai pada build root. GET health server berhasil. Uji live dengan transport Ktor CIO
dan model protokol bersama lulus: satu party, dua identitas sintetis, WebSocket welcome,
setTrack, pause dari guest, dan seek dari host. Kedua keanggotaan dilepas pada akhir tes.
Uji ini tidak memakai akun pengguna atau memutar audio. Belum ada tes dua perangkat fisik
Android dan macOS secara bersamaan. Timeout desktop disesuaikan untuk cold start server.

## Koreksi server produksi setelah uji mobile nyata

Party aktif yang dibagikan dari mobile berhasil ditemukan melalui preview di
`https://api.bitchord.kushagrasingh.in` (HTTP 200), sementara kode yang sama tidak
ada pada deployment Render lama (HTTP 404 `no_such_party`). Jadi kedua endpoint
memiliki penyimpanan party terpisah. Default root diperbaiki ke server produksi
tersebut. Uji live dua klien (buat/join, setTrack, pause, seek, cleanup) di endpoint
produksi juga lulus. Pengguna dengan custom server lama perlu menggantinya atau
memilih Use built-in pada build yang sudah diperbarui.

## Perapihan visual dan optimasi artwork — 9 November 2026

- Sorotan Recents dibatasi rounded clipping dengan inset horizontal dan jarak antarrow;
  tombol more tidak lagi menggantung ke luar baris compact.
- Sidebar: hover lebih ringan daripada selected, tanpa indikasi klik ganda, dan ada jarak
  antarpill. Halaman Settings/playlist tidak membuat dua tujuan tampak selected.
- Navigasi dan playlist berbagi satu LazyColumn; pencarian dan Settings tetap berada di luar
  area scroll. Render penuh ditinjau pada tinggi 400 dan 700.
- Baris daftar lagu, pencarian dan dialog memakai clipping konsisten; efek hover berlapis
  pada daftar desktop dihapus untuk mengurangi state dan pekerjaan gambar yang berulang.
- Artwork: mutex berjumlah tetap mencegah download/decode ganda untuk URL yang sama;
  semaphore membatasi pemuatan aktif ke empat; cache tetap memakai budget byte yang ada.
- Tes lokal: 24 pemanggilan artwork URL sama menghasilkan satu HTTP request; 12 URL berbeda
  selesai dengan peak empat request aktif. Tidak ada benchmark CPU/RAM keseluruhan.
- Tes render memakai komponen Compose produksi, menghasilkan PNG di
  `desktopApp/build/reports/visual/`, termasuk judul panjang pada lebar 320, 640, 980,
  hover rounded, jarak sidebar, dan sidebar lengkap pada dua tinggi.

Verifikasi ini mencakup komponen yang diubah, bukan audit visual setiap layar atau
pengujian instalasi Linux fisik.

Hasil rangkaian lengkap setelah perbaikan visual: shared 122/122, desktop UI 42/42,
aplikasi desktop 371 lulus dan 1 tes live opt-in dilewati. Fokus keyboard sidebar
menggunakan outline tersendiri, tanpa mengembalikan hover berlapis.
