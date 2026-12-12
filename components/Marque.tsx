/**
 * Logo Contrôle Car : un car vu de face surmonté d'une toque universitaire (transport des étudiants).
 * Couleurs de la charte IUA (bleu #2170E4 / bleu profond #014F8C). Même dessin que public/logo.svg.
 * `clair` : pastille blanche, pour les fonds bleus.
 */
export function IconeCar({ className = 'size-10', clair = false }: { className?: string; clair?: boolean }) {
  const fond = clair ? '#014F8C' : '#ffffff';
  const trait = clair ? '#ffffff' : '#014F8C';
  const accent = '#ffb020';
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="logo-degrade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2170E4" />
          <stop offset="1" stopColor="#014F8C" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={clair ? '#ffffff' : 'url(#logo-degrade)'} />
      {/* toque */}
      <polygon points="32,6 51,14 32,22 13,14" fill={fond} />
      <path d="M22 18.6v4.2c0 2.6 20 2.6 20 0v-4.2l-10 4.4z" fill={fond} />
      <path d="M51 14v8" stroke={fond} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="51" cy="23.4" r="2" fill={accent} />
      {/* car */}
      <rect x="11.5" y="32" width="3.5" height="8" rx="1.5" fill={fond} />
      <rect x="49" y="32" width="3.5" height="8" rx="1.5" fill={fond} />
      <rect x="15" y="26" width="34" height="24" rx="5.5" fill={fond} />
      <rect x="19" y="30" width="26" height="11" rx="2.5" fill={trait} />
      <path d="M32 30v11" stroke={fond} strokeWidth="1.6" />
      <circle cx="22" cy="45.5" r="2.6" fill={accent} />
      <circle cx="42" cy="45.5" r="2.6" fill={accent} />
      <rect x="27" y="44" width="10" height="3.2" rx="1.6" fill={trait} />
      <rect x="18" y="49" width="7" height="5" rx="1.8" fill={trait} stroke={fond} strokeWidth="1.2" />
      <rect x="39" y="49" width="7" height="5" rx="1.8" fill={trait} stroke={fond} strokeWidth="1.2" />
    </svg>
  );
}

export function Marque({ clair = false }: { clair?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3">
      {/* Logo IUA (public/logo-iua.png) ; en blanc sur fond bleu */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-iua.png" alt="IUA" className={`h-11 w-auto ${clair ? 'brightness-0 invert' : ''}`} />
      <span className={`font-display text-2xl font-extrabold leading-none tracking-tight ${clair ? 'text-white' : 'text-encre'}`}>
        Contrôle Car
      </span>
    </span>
  );
}
