'use server';

import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { put } from '@vercel/blob';
import { getPool } from '@/lib/db/pool';
import { SESSION_COOKIE, SESSION_MAX_AGE, signSession, verifySession } from './token';

async function startSession(userId: string, email: string, role: string) {
  const token = await signSession(userId, email, role);
  cookies().set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE
  });
}

export async function loginAction(email: string, password: string): Promise<{ error?: string }> {
  try {
    const { rows } = await getPool().query(
      `select u.id, u.email, u.encrypted_password, p.role
         from auth.users u left join profiles p on p.id = u.id
        where lower(u.email) = lower($1) limit 1`,
      [String(email || '').trim()]
    );
    const u = rows[0];
    const ok = u?.encrypted_password ? await bcrypt.compare(String(password || ''), u.encrypted_password) : false;
    if (!u || !ok) return { error: 'Email atau password salah.' };
    await startSession(u.id, u.email, u.role ?? 'front_office');
    return {};
  } catch (e: any) {
    return { error: `Gagal login: ${e?.message ?? 'kesalahan server'}` };
  }
}

export async function logoutAction() {
  cookies().delete(SESSION_COOKIE);
}

// Upload logo ke Vercel Blob. Gagal upload tidak membatalkan pendaftaran (sama seperti sebelumnya).
async function uploadLogo(userId: string, file: File | null): Promise<string | null> {
  if (!file || typeof file === 'string' || file.size === 0) return null;
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const ext = (file.name.split('.').pop() || 'png').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'png';
    const blob = await put(`property-logos/${userId}/logo-${Date.now()}.${ext}`, file, { access: 'public' });
    return blob.url;
  } catch {
    return null;
  }
}

export async function registerAction(formData: FormData): Promise<{ error?: string; warning?: string }> {
  const propertyName = String(formData.get('property_name') || '').trim();
  const fullName = String(formData.get('full_name') || '').trim();
  const email = String(formData.get('email') || '').trim();
  const password = String(formData.get('password') || '');
  const logo = formData.get('logo') as File | null;

  if (!propertyName) return { error: 'Nama properti wajib diisi.' };
  if (!fullName) return { error: 'Nama Anda wajib diisi.' };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: 'Format email tidak valid.' };
  if (password.length < 6) return { error: 'Password minimal 6 karakter.' };

  const client = await getPool().connect();
  let userId = '';
  let propertyId = '';
  try {
    await client.query('begin');
    const dup = await client.query('select 1 from auth.users where lower(email) = lower($1)', [email]);
    if (dup.rowCount) {
      await client.query('rollback');
      return { error: 'Email sudah terdaftar. Silakan login.' };
    }
    const hash = await bcrypt.hash(password, 10);
    // trigger handle_new_user otomatis membuat baris profiles (role awal front_office)
    const u = await client.query(
      'insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3) returning id',
      [email, hash, JSON.stringify({ full_name: fullName })]
    );
    userId = u.rows[0].id;
    const p = await client.query('insert into properties (name, owner_id) values ($1, $2) returning id', [propertyName, userId]);
    propertyId = p.rows[0].id;
    await client.query(`update profiles set role = 'owner', property_id = $1, full_name = $2 where id = $3`, [propertyId, fullName, userId]);
    await client.query('commit');
  } catch (e: any) {
    await client.query('rollback').catch(() => {});
    return { error: `Pendaftaran gagal: ${e?.message ?? 'kesalahan server'}` };
  } finally {
    client.release();
  }

  const logoUrl = await uploadLogo(userId, logo);
  if (logoUrl) await getPool().query('update properties set logo_url = $1 where id = $2', [logoUrl, propertyId]);

  await startSession(userId, email, 'owner');
  return logo && logo.size > 0 && !logoUrl
    ? { warning: 'Akun dibuat, tetapi logo belum tersimpan (cek BLOB_READ_WRITE_TOKEN). Logo bisa diunggah ulang nanti.' }
    : {};
}

// Untuk user yang sudah login tapi belum punya properti (halaman /setup-property).
export async function setupPropertyAction(formData: FormData): Promise<{ error?: string }> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const user = token ? await verifySession(token) : null;
  if (!user) return { error: 'Sesi login tidak ditemukan. Silakan login ulang.' };

  const propertyName = String(formData.get('property_name') || '').trim();
  const logo = formData.get('logo') as File | null;
  if (!propertyName) return { error: 'Nama properti wajib diisi.' };

  const client = await getPool().connect();
  let propertyId = '';
  try {
    await client.query('begin');
    const p = await client.query('insert into properties (name, owner_id) values ($1, $2) returning id', [propertyName, user.id]);
    propertyId = p.rows[0].id;
    await client.query(`update profiles set role = 'owner', property_id = $1 where id = $2`, [propertyId, user.id]);
    await client.query('commit');
  } catch (e: any) {
    await client.query('rollback').catch(() => {});
    return { error: e?.message ?? 'Gagal menyimpan properti.' };
  } finally {
    client.release();
  }

  const logoUrl = await uploadLogo(user.id, logo);
  if (logoUrl) await getPool().query('update properties set logo_url = $1 where id = $2', [logoUrl, propertyId]);
  return {};
}
