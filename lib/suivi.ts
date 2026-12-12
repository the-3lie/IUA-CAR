/** Types et constantes partagés entre le serveur et les écrans de suivi des cars. */

export type TypeSignalement = 'retard' | 'incident';
export const CATEGORIES_INCIDENT = [
  { id: 'panne', label: 'Panne du car' },
  { id: 'accident', label: 'Accident' },
  { id: 'embouteillage', label: 'Embouteillage' },
  { id: 'route_bloquee', label: 'Route bloquée' },
  { id: 'probleme_bord', label: 'Problème à bord' },
  { id: 'autre', label: 'Autre' },
] as const;
export const LABEL_CATEGORIE: Record<string, string> = Object.fromEntries(CATEGORIES_INCIDENT.map((c) => [c.id, c.label]));
export const MINUTES_RETARD = [5, 10, 15, 20, 30, 45, 60] as const;

/** Au-delà de ce délai sans nouvelle position, le car est considéré « signal perdu ». */
export const SIGNAL_PERDU_S = 120;
/** Au-delà, la position n'est plus affichée du tout. */
export const POSITION_PERIMEE_S = 30 * 60;

export type PositionCar = {
  chauffeur_id: number;
  chauffeur: string | null;
  car_id: number | null;
  car: string | null;
  lat: number;
  lng: number;
  precision_m: number | null;
  vitesse: number | null;
  age_s: number;
};

export type Signalement = {
  id: number;
  chauffeur_id: number | null;
  chauffeur: string | null;
  car_id: number | null;
  car: string | null;
  type: TypeSignalement;
  categorie: string | null;
  minutes: number | null;
  message: string | null;
  lat: number | null;
  lng: number | null;
  statut: 'ouvert' | 'resolu';
  cree_le: string;
  resolu_le: string | null;
};

export type ReponseSuivi = {
  positions: PositionCar[]; signalements: Signalement[]; maj: string;
  /** Espace étudiant : nom de sa ligne et identifiant de son car. */
  ligne?: string | null; mon_car_id?: number | null;
};

export function ilYa(secondes: number): string {
  const s = Math.max(0, Math.round(secondes));
  if (s < 10) return 'à l’instant';
  if (s < 60) return `il y a ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  return `il y a ${h} h ${String(m % 60).padStart(2, '0')}`;
}

export function libelleSignalement(s: Pick<Signalement, 'type' | 'categorie' | 'minutes'>): string {
  if (s.type === 'retard') return s.minutes ? `Retard d’environ ${s.minutes} min` : 'Retard';
  return s.categorie ? `Incident : ${LABEL_CATEGORIE[s.categorie] ?? s.categorie}` : 'Incident';
}
