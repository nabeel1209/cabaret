# Cabaret MCP

MCP membuat tautan impor playlist dari judul lagu dan nama penyanyi yang dipilih asisten. Saat tautan dibuka di Cabaret Web, ekstensi Cabaret memungkinkan pencarian di katalog YouTube Music tanpa login. Anda bisa meninjau hasilnya sebelum menyimpan playlist di browser. Playlist yang tersimpan bisa dibuka lewat **Local Playlists** di sidebar.

> Buatkan playlist 15 lagu untuk hujan malam. Campur indie Indonesia dan jazz lembut, lalu buat tautan impor Cabaret.

## Gunakan dari Cabaret Web

Buka **Settings → Playlist MCP** dan salin URL yang ditampilkan. Tambahkan URL itu di asisten yang mendukung remote MCP dengan tipe **Streamable HTTP**. Panduan di halaman tersebut mencakup Codex dan Claude Code. Setelah asisten membuat tautan playlist, Anda bisa membukanya langsung atau menempelkannya lewat **All Playlists → Import from MCP**.

## Host MCP for all users

Deploy Cabaret Web dan MCP bersama dari direktori utama repo. Gunakan `BITCHORD_WEB_ORIGIN` untuk menentukan alamat Cabaret yang akan dibuka dari tautan impor. Nilai bawaan adalah `https://music.beel.my.id`.

```sh
docker compose --env-file web/app/.env.local -f web/compose.yaml up -d --build --wait
```

Lewat proxy HTTPS web yang sudah ada, koneksi MCP tersedia di `/mcp` pada domain yang sama. Contoh untuk domain bawaan:

```sh
codex mcp add bitchord --url https://music.beel.my.id/mcp
```

Jika hostname `music.beel.my.id` sudah diarahkan lewat Cloudflare Tunnel ke web Cabaret (`http://127.0.0.1:8011`), pakai rute yang sama. Nginx Cabaret meneruskan `/mcp` ke layanan MCP melalui jaringan Docker. Tambahkan hostname atau path sendiri untuk MCP aplikasi lain.

Jika web di-host statis, seperti Cloudflare Pages, jalankan layanan MCP di host yang bisa menjalankan Node atau container. Dari direktori utama, jalankan `npm ci --prefix mcp` dan `npm run start:http --prefix mcp`, atau buat image dengan `docker build -f mcp/Dockerfile -t bitchord-mcp .`. Arahkan proxy HTTPS publik ke layanan pada port 8012. Gunakan `MCP_HOST=0.0.0.0` jika layanan perlu didengar dari luar host proses. Atur `BITCHORD_MCP_ORIGIN` ke origin URL publik MCP jika berbeda dari `BITCHORD_WEB_ORIGIN`, dan atur `VITE_MCP_URL` ke URL penuh seperti `https://mcp.example.com/mcp` saat membangun web.

Endpoint hanya menerima pilihan lagu dari asisten untuk membuat tautan impor. Pencarian lagu dan penyimpanan playlist berjalan di browser pengguna.

## Cloudflare Tunnel dengan hostname MCP terpisah

Contoh ini mengasumsikan `cloudflared` berjalan langsung di host yang menjalankan Docker. Tambahkan nilai berikut ke `web/app/.env.local`, ganti hostname jika perlu, dan pertahankan pengaturan web yang sudah ada.

```dotenv
BITCHORD_WEB_ORIGIN=https://music.beel.my.id
BITCHORD_MCP_ORIGIN=https://mcp.beel.my.id
VITE_MCP_URL=https://mcp.beel.my.id/mcp
```

Jalankan dari direktori utama repo.

```sh
docker compose --env-file web/app/.env.local -f web/compose.yaml -f web/compose.mcp-tunnel.yaml up -d --build --wait
curl --fail http://127.0.0.1:8012/healthz
```

Di Cloudflare, buka **Networking → Tunnels** dan tambahkan rute **Published application** untuk `mcp.beel.my.id`. Isi **Service URL** dengan `http://127.0.0.1:8012`. Jika `cloudflared` berada di container pada jaringan Compose yang sama, gunakan `http://mcp:8012` sebagai Service URL. [Panduan Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/#publish-an-application)

Di **Settings → Playlist MCP**, pengguna akan melihat URL `https://mcp.beel.my.id/mcp`. Untuk menguji dari Codex, tambahkan URL itu sebagai server **Streamable HTTP**, lalu minta Cabaret membuat sebuah tautan impor.

## Setup lokal melalui stdio

Jalankan dari direktori utama repo dengan Node.js 22 atau lebih baru.

1. Jalankan Cabaret Web dari versi repo ini dan gunakan ekstensi Cabaret di browser yang sama. Lihat [setup Cabaret Web](../web/README.md). Tautan publik baru bisa dibuka setelah versi web ini dipasang di alamat tersebut.
2. Instal dependensi MCP dan daftarkan server lokal di Codex. Contoh ini mengarahkan tautan ke web lokal.

   ```sh
   npm ci --prefix mcp
   codex mcp add bitchord --env BITCHORD_WEB_ORIGIN=http://localhost:8011 -- "$(command -v node)" "$PWD/mcp/server.mjs"
   ```

3. Buka sesi baru di Codex, minta playlist sesuai mood, lalu buka tautannya. Di Cabaret, pilih **Find Songs**. Dari pratinjau, pilih **Save in This Browser** atau **Save to YouTube Music**.

Untuk web yang sudah diterbitkan, isi `BITCHORD_WEB_ORIGIN` dengan alamat web tersebut. Jika variabel ini tidak diatur, tautan menggunakan `https://music.beel.my.id`. Untuk klien MCP lain yang mendukung stdio, jalankan Node dengan jalur absolut ke `mcp/server.mjs`.

Satu tautan memuat hingga 100 lagu, dengan batas 16.000 karakter untuk data playlist setelah `#`. Playlist tersimpan di browser dan alamat web tempat Anda mengimpornya. Simpan tautan impor jika ingin membukanya di perangkat lain. Lagu yang gagal dicocokkan ditampilkan di pratinjau.

**Save to YouTube Music** tersedia di pratinjau dan di detail playlist lokal. Langkah ini memakai channel YouTube yang terhubung di Cabaret dan membuat playlist privat. Jika sudah ada salinan lokal, salinan itu tetap tersimpan.

Jalankan `npm test --prefix mcp` untuk menguji koneksi stdio, HTTP, dan format tautan.
