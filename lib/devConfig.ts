// ⚠️ DEV MODE SWITCH — satu-satunya tempat untuk mengaktifkan/menonaktifkan login.
//
// Saat false:
//  - Middleware tidak akan redirect ke /login
//  - Halaman memakai profil admin sintetis supaya semua menu tampil tanpa login
//  - Data tetap dibaca/ditulis ke database (DATABASE_URL)
//
// UBAH KE true SEBELUM DEPLOY KE PRODUCTION / dipakai orang lain.
export const AUTH_ENABLED = true;
