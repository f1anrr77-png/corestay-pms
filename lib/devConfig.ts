// ⚠️ DEV MODE SWITCH — satu-satunya tempat untuk mengaktifkan/menonaktifkan login.
//
// Saat false:
//  - Middleware tidak akan redirect ke /login
//  - Server otomatis "menyamar" sebagai admin (bypass Row Level Security) supaya
//    semua data (kamar, reservasi, dll) tetap muncul walau belum login
//  - Butuh SUPABASE_SERVICE_ROLE_KEY di .env.local (lihat .env.example)
//  - RISIKO: kalau SUPABASE_SERVICE_ROLE_KEY lupa diisi, semua simpan data akan
//    gagal (lihat CHANGELOG V.16) — karena itu direkomendasikan tetap true kecuali
//    benar-benar sedang develop UI dan tidak butuh simpan data sungguhan.
//
// UBAH KE true SEBELUM DEPLOY KE PRODUCTION / dipakai orang lain.
export const AUTH_ENABLED = true;
