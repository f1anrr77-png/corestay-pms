'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { getPool } from '@/lib/db/pool';
import { SESSION_COOKIE, verifySession } from '@/lib/auth/token';
import { ASSIGNABLE_ROLES, isFullAccess } from '@/lib/access';

// Hanya Owner / GM / Admin yang boleh mengelola akses pengguna.
async function requireManager() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const me = token ? await verifySession(token) : null;
  if (!me || !isFullAccess(me.role)) throw new Error('Anda tidak punya akses untuk mengelola pengguna.');
  return me;
}

// Hanya Owner yang boleh membuat / mengubah akun Owner.
function assertCanTouchRole(meRole: string, ...roles: string[]) {
  if (roles.includes('owner') && meRole !== 'owner') throw new Error('Hanya Owner yang boleh membuat atau mengubah akun Owner.');
}

export async function createStaff(formData: FormData) {
  const me = await requireManager();
  const fullName = String(formData.get('full_name') || '').trim();
  const email = String(formData.get('email') || '').trim();
  const password = String(formData.get('password') || '');
  const role = String(formData.get('role') || '');

  if (!fullName) throw new Error('Nama lengkap wajib diisi.');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Format email tidak valid.');
  if (password.length < 6) throw new Error('Password minimal 6 karakter.');
  if (!ASSIGNABLE_ROLES.includes(role)) throw new Error('Role tidak valid.');
  assertCanTouchRole(me.role, role);

  const client = await getPool().connect();
  try {
    await client.query('begin');
    const dup = await client.query('select 1 from auth.users where lower(email) = lower($1)', [email]);
    if (dup.rowCount) throw new Error('Email sudah terdaftar.');
    const prop = await client.query('select property_id from profiles where id = $1', [me.id]);
    const hash = await bcrypt.hash(password, 10);
    const u = await client.query(
      'insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3) returning id',
      [email, hash, JSON.stringify({ full_name: fullName })]
    );
    await client.query(
      'update profiles set role = $1::user_role, property_id = $2, full_name = $3 where id = $4',
      [role, prop.rows[0]?.property_id ?? null, fullName, u.rows[0].id]
    );
    await client.query('commit');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  revalidatePath('/pengguna');
}

export async function changeStaffRole(userId: string, formData: FormData) {
  const me = await requireManager();
  const role = String(formData.get('role') || '');
  if (!ASSIGNABLE_ROLES.includes(role)) throw new Error('Role tidak valid.');
  if (userId === me.id) throw new Error('Anda tidak bisa mengubah role akun sendiri (mencegah terkunci).');

  const cur = await getPool().query('select role from profiles where id = $1', [userId]);
  if (!cur.rowCount) throw new Error('Pengguna tidak ditemukan.');
  assertCanTouchRole(me.role, role, cur.rows[0].role);

  await getPool().query('update profiles set role = $1::user_role where id = $2', [role, userId]);
  revalidatePath('/pengguna');
}

export async function resetStaffPassword(userId: string, formData: FormData) {
  const me = await requireManager();
  const password = String(formData.get('password') || '');
  if (password.length < 6) throw new Error('Password baru minimal 6 karakter.');

  const cur = await getPool().query('select role from profiles where id = $1', [userId]);
  if (!cur.rowCount) throw new Error('Pengguna tidak ditemukan.');
  assertCanTouchRole(me.role, cur.rows[0].role);

  await getPool().query('update auth.users set encrypted_password = $1 where id = $2', [await bcrypt.hash(password, 10), userId]);
  revalidatePath('/pengguna');
}
