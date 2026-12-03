// Membuat akun staf. Pemakaian:
//   npm run user:create -- email@hotel.com PasswordRahasia "Nama Lengkap" front_office
// role: owner | gm | admin | front_office | fnb | housekeeping | finance
import './_env.mjs';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const [email, password, fullName, role = 'front_office'] = process.argv.slice(2);
if (!email || !password || !fullName) {
  console.error('Pemakaian: npm run user:create -- <email> <password> "<Nama Lengkap>" [role]');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const hash = await bcrypt.hash(password, 10);
  const u = await pool.query(
    'insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1,$2,$3) returning id',
    [email, hash, JSON.stringify({ full_name: fullName })]
  );
  // profil dibuat oleh trigger; atur role & properti (ikut properti admin pertama)
  await pool.query(
    `update profiles set role = $1::user_role, property_id = (select id from properties order by created_at limit 1) where id = $2`,
    [role, u.rows[0].id]
  );
  console.log(`✓ Akun dibuat: ${email} (${role})`);
} catch (e) {
  console.error('Gagal:', e.message);
  process.exitCode = 1;
} finally { await pool.end(); }
