'use client';
import { useEffect, useState } from 'react';

type Mode = 'auto' | 'clair' | 'sombre';
const CLE = 'cc-theme';
const SUIVANT: Record<Mode, Mode> = { auto: 'clair', clair: 'sombre', sombre: 'auto' };
const LABEL: Record<Mode, string> = { auto: 'Thème : automatique', clair: 'Thème : clair', sombre: 'Thème : sombre' };

function appliquer(m: Mode) {
  const r = document.documentElement;
  if (m === 'auto') r.removeAttribute('data-theme');
  else r.setAttribute('data-theme', m);
}

/** Bascule clair / sombre / automatique (réglage du système). Mémorisé sur l'appareil. */
export default function BoutonTheme({ sur = 'page', className = '' }: { sur?: 'page' | 'bleu'; className?: string }) {
  const [mode, setMode] = useState<Mode>('auto');

  useEffect(() => {
    try {
      const v = localStorage.getItem(CLE);
      if (v === 'clair' || v === 'sombre') setMode(v);
    } catch { /* stockage indisponible : on reste en automatique */ }
  }, []);

  function changer() {
    const m = SUIVANT[mode];
    setMode(m);
    appliquer(m);
    try { m === 'auto' ? localStorage.removeItem(CLE) : localStorage.setItem(CLE, m); } catch { /* ignoré */ }
  }

  const couleurs = sur === 'bleu' ? 'text-white hover:bg-white/15' : 'text-encre-2 hover:bg-encre/10';
  return (
    <button
      type="button"
      onClick={changer}
      aria-label={LABEL[mode]}
      title={LABEL[mode]}
      className={`inline-grid size-11 shrink-0 place-items-center rounded-full ${couleurs} ${className}`}
    >
      {mode === 'clair' && (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      )}
      {mode === 'sombre' && (
        <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden><path d="M21 14.5A9 9 0 0 1 9.5 3a9 9 0 1 0 11.5 11.5Z" /></svg>
      )}
      {mode === 'auto' && (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" />
        </svg>
      )}
    </button>
  );
}
