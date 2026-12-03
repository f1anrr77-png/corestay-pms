// Aman dipakai di Edge (middleware) maupun Node — hanya memakai `jose`.
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'pms_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 hari

function secretKey() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) {
    throw new Error('AUTH_SECRET belum diset (minimal 16 karakter). Buat dengan: openssl rand -base64 32');
  }
  return new TextEncoder().encode(s);
}

export async function signSession(userId: string, email: string, role: string) {
  return new SignJWT({ email, role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(secretKey());
}

export async function verifySession(token: string): Promise<{ id: string; email: string; role: string } | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    // sesi lama tanpa claim role dianggap tidak valid -> user diminta login ulang
    if (!payload.sub || !payload.role) return null;
    return { id: payload.sub, email: String(payload.email ?? ''), role: String(payload.role) };
  } catch {
    return null;
  }
}
