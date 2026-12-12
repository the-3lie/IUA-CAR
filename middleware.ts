import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, verifier, type Role } from '@/lib/jwt';

const ESPACES: { prefixe: string; role: Role; connexion: string }[] = [
  { prefixe: '/etudiant', role: 'etudiant', connexion: '/connexion' },
  { prefixe: '/controleur', role: 'controleur', connexion: '/connexion/controleur' },
  { prefixe: '/chauffeur', role: 'chauffeur', connexion: '/connexion/chauffeur' },
  { prefixe: '/admin', role: 'admin', connexion: '/connexion/admin' },
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const espace = ESPACES.find((e) => pathname === e.prefixe || pathname.startsWith(e.prefixe + '/'));
  if (!espace) return NextResponse.next();
  const session = await verifier(req.cookies.get(COOKIE)?.value);
  if (!session || session.role !== espace.role) {
    const url = req.nextUrl.clone();
    url.pathname = espace.connexion;
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/etudiant/:path*', '/controleur/:path*', '/chauffeur/:path*', '/admin/:path*'] };
