// Menyiapkan database Postgres (Neon): shim + schema + semua migrasi, berurutan.
// Pemakaian:  npm run db:setup
// Aman diulang: error "sudah ada" diabaikan; error lain dilaporkan di akhir.
import './_env.mjs';
import fs from 'node:fs';
import pg from 'pg';

const FILES = ['neon/database.sql'];
if (process.argv.includes('--sample')) FILES.push('neon/sample_data.sql');
// 42710 objek ada, 42P07 tabel ada, 42701 kolom ada, 42P06 schema ada, 42723 fungsi ada,
// 42P16 PK ganda, 23505 data seed duplikat, 42P01 tabel belum ada (migrasi opsional)
const IGNORE = new Set(['42710', '42P07', '42701', '42P06', '42723', '42P16', '23505']);

function splitSql(sql) {
  const out = []; let cur = ''; let i = 0; let dollar = null; let inS = false;
  while (i < sql.length) {
    const ch = sql[i], nx = sql[i + 1];
    if (dollar) { if (sql.startsWith(dollar, i)) { cur += dollar; i += dollar.length; dollar = null; } else { cur += ch; i++; } continue; }
    if (inS) { cur += ch; if (ch === "'") { if (nx === "'") { cur += nx; i += 2; continue; } inS = false; } i++; continue; }
    if (ch === '-' && nx === '-') { while (i < sql.length && sql[i] !== '\n') i++; continue; }
    if (ch === '/' && nx === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? sql.length : e + 2; continue; }
    if (ch === "'") { inS = true; cur += ch; i++; continue; }
    if (ch === '$') { const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 40)); if (m) { dollar = m[0]; cur += dollar; i += dollar.length; continue; } }
    if (ch === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue; }
    cur += ch; i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const problems = [];
for (const file of FILES) {
  if (!fs.existsSync(file)) { console.log(`- lewati (tidak ada): ${file}`); continue; }
  let ok = 0, skipped = 0;
  for (const stmt of splitSql(fs.readFileSync(file, 'utf8'))) {
    try { await pool.query(stmt); ok++; }
    catch (e) {
      if (IGNORE.has(e.code)) skipped++;
      else problems.push(`${file}: [${e.code}] ${e.message}\n    -> ${stmt.slice(0, 90).replace(/\s+/g, ' ')}...`);
    }
  }
  console.log(`✓ ${file}  (${ok} ok, ${skipped} sudah ada)`);
}
await pool.end();
if (problems.length) {
  console.log(`\n⚠️  ${problems.length} statement gagal:`);
  problems.forEach((p) => console.log('  • ' + p));
  console.log('\nKirim daftar di atas bila perlu dibantu.');
  process.exitCode = 1;
} else console.log('\nSelesai tanpa error. Database siap dipakai.');
