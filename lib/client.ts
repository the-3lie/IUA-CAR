'use client';

export class ErreurApi extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api<T = any>(url: string, opts: { method?: string; corps?: unknown; delai?: number } = {}): Promise<T> {
  const ctrl = new AbortController();
  const minuteur = opts.delai ? setTimeout(() => ctrl.abort(), opts.delai) : null;
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? (opts.corps !== undefined ? 'POST' : 'GET'),
      headers: opts.corps !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.corps !== undefined ? JSON.stringify(opts.corps) : undefined,
      signal: ctrl.signal,
      cache: 'no-store',
    });
  } catch {
    throw new ErreurApi('Connexion impossible. Vérifiez votre réseau.', 0, 'reseau');
  } finally {
    if (minuteur) clearTimeout(minuteur);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && data?.code === 'session' && typeof window !== 'undefined') {
      if (!navigator.onLine) throw new ErreurApi('Hors-ligne.', 0, 'reseau');
      window.location.href = pageConnexion();
    }
    throw new ErreurApi(data?.erreur ?? 'Une erreur est survenue.', res.status, data?.code);
  }
  return data as T;
}

/** Page de connexion de l'espace où se trouve l'utilisateur (chaque espace a la sienne). */
export function pageConnexion(): string {
  const p = typeof window !== 'undefined' ? window.location.pathname : '';
  if (p.startsWith('/admin')) return '/connexion/admin';
  if (p.startsWith('/controleur')) return '/connexion/controleur';
  if (p.startsWith('/chauffeur')) return '/connexion/chauffeur';
  return '/connexion';
}

/** Déconnexion : efface le cookie ET toutes les données stockées sur l'appareil. */
export async function deconnecter() {
  try { await fetch('/api/auth/deconnexion', { method: 'POST' }); } catch { /* hors-ligne : on nettoie quand même */ }
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('cc_')).forEach((k) => localStorage.removeItem(k));
    indexedDB.deleteDatabase('controle-car');
    if ('caches' in window) (await caches.keys()).forEach((k) => caches.delete(k));
  } catch { /* ignore */ }
  window.location.href = pageConnexion();
}

/** Réduit une photo (≈ 320 px de côté max) et la renvoie en data URL JPEG légère (environ 15 à 30 Ko). */
export async function redimensionnerPhoto(fichier: File, cote = 320): Promise<string> {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error('Image illisible.'));
      i.src = url;
    });
    const k = Math.min(1, cote / Math.max(img.width, img.height));
    const toile = document.createElement('canvas');
    toile.width = Math.round(img.width * k);
    toile.height = Math.round(img.height * k);
    toile.getContext('2d')!.drawImage(img, 0, 0, toile.width, toile.height);
    return toile.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}
