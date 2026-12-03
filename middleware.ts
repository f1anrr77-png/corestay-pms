import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_ENABLED } from '@/lib/devConfig';
import { SESSION_COOKIE, verifySession } from '@/lib/auth/token';
import { canAccessPath } from '@/lib/access';

export async function middleware(request: NextRequest) {
  if (!AUTH_ENABLED) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = token ? await verifySession(token) : null;

  const path = request.nextUrl.pathname;
  const isPublicPage = path.startsWith('/login') || path.startsWith('/register');

  if (!user && !isPublicPage) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  if (user && isPublicPage) {
    const url = request.nextUrl.clone();
    url.pathname = '/beranda';
    return NextResponse.redirect(url);
  }
  // Pembatasan halaman per departemen (Owner/GM/Admin = full akses)
  if (user && !isPublicPage && !canAccessPath(user.role, path)) {
    const url = request.nextUrl.clone();
    url.pathname = '/beranda';
    url.search = '?akses=ditolak';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/public|api/webhooks).*)']
};
