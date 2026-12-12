# Kantor KCSH 3D (v3)

Kantor 3D interaktif: 13 ruangan, 14 agen dengan karakter ber-rig dan 14 klip animasi, 72 model furnitur, chat ke backend AI lewat proxy server.

## Jalankan
```bash
npm ci
npm run dev        # http://localhost:5173
npm run build      # hasil di dist/
```
Tanpa server Vercel, `/api/*` tidak ada. Situs tetap jalan dan chip status menampilkan "AI tidak tersedia".

## Struktur
```
index.html, vite.config.js, vercel.json
api/            chat.js, health.js, _lib.js   (Vercel Functions, token di env server)
public/data/    map.json, staff.json, tasks.json, divisions.json, skills.json, room-categories.json
public/assets/  characters/*.glb (+rig_clips.glb), furniture/*.glb, manifest.json
scripts/        optimize-assets.mjs
src/
  integration/  bridge.js           lapisan 1: panggilan /api, event nyata
  state/        store.js, skills.js lapisan 2: state, rencana manual, klasifikasi skill
  behavior/     nav.js, agents.js   lapisan 3: A*, reservasi tile, FSM, jadwal ambient
  scene/        renderer, camera, environment, furniture, characters, screens   lapisan 4
  ui/           shell.js, skillsBrowser.js, styles.css                          lapisan 5
  main.js       bootstrap, loop tunggal, picking, keyboard, deep link
```

## Kontrol
Seret: putar. Klik kanan / dua jari: geser. Scroll / cubit: zoom. Klik agen: detail. Klik lantai ruangan: info ruangan (klik ganda: fokus).
Keyboard: `/` cari, `Q` `E` putar 45 derajat, `R` reset, `F` ikuti agen terpilih, `S` browser skill, `1`-`9` ruangan, `Tab` agen berikutnya, `Esc` tutup.
Deep link: `#char=qa_head`, `#room=lab_qa`.

## Sumber status
| Tampilan | Sumber |
|---|---|
| Chip "AI terhubung/offline" | `GET /api/health` tiap 30 detik (nyata) |
| Titik di avatar, "AI backend: Memproses/Membalas/Gagal" | Kejadian chat nyata |
| "Di kantor: ..." | Rutinitas simulasi, diberi label SIMULASI |
| Rencana kerja | Data contoh `tasks.json`, centang manual di browser |
| Angka di papan skill ruangan | `skills.json` + aturan `room-categories.json` (estimasi) |

Dokumen lain: `../docs/`.

## Uji API lokal

Jalankan `npm test` dari `website-v3` dengan Node 20 atau lebih baru.
Tes memakai data sintetis dan tidak memerlukan kunci provider.
Batas chat 64.000 byte berlaku pada UTF-8 mentah atau serialisasi JSON
jika platform sudah mengurai body. Ukuran yang berlebihan menghasilkan
HTTP 413, sedangkan JSON rusak menghasilkan 400. Tetapkan juga batas
di gateway untuk membatasi alokasi sebelum platform mengurai body.

### Perilaku provider chat

Handler memakai anggaran 55 detik untuk permintaan ke provider sejak awal handler.
Jika bridge dan Gemini sama-sama dikonfigurasi, bridge mendapat hingga 35 detik.
Setiap percobaan Gemini mendapat maksimal 20 detik atau sisa anggaran yang lebih kecil.
Kegagalan jaringan, 408 atau 5xx dapat mengalihkan pesan ke Gemini. Aktifkan
kedua provider hanya bila pengiriman pesan ke keduanya diizinkan. Penolakan
akses atau kuota dari bridge menghentikan percobaan. Pastikan model yang
dikonfigurasi tersedia sebelum pengujian staging.

Pantau log JSON `chat_result` setelah percobaan provider. Field `backend`,
`fallback`, `status` dan `duration_ms` membantu membedakan kegagalan server
(502), kuota (429) dan timeout (504). Isi chat, kredensial dan detail error
provider tidak disertakan. Penolakan input sebelum pemanggilan provider tidak
menghasilkan event ini.

Snapshot ini berbeda dari deployment CLI kantor-kcsh yang diamati pada
12 Desember 2026. Jangan gunakan snapshot sebagai pengganti kode produksi.
