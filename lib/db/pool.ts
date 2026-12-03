import { Pool } from 'pg';

// Satu pool koneksi dipakai bersama (aman untuk hot-reload dev & serverless Vercel).
const g = globalThis as any;

export function getPool(): Pool {
  if (!g.__pmsPgPool) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        'DATABASE_URL belum diset. Isi di .env.local (lokal) atau Environment Variables Vercel dengan connection string Postgres (Neon).'
      );
    }
    g.__pmsPgPool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
  }
  return g.__pmsPgPool as Pool;
}
