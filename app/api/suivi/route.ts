import { route } from '@/lib/api';
import { query, sql } from '@/lib/db';
import { POSITION_PERIMEE_S, type PositionCar, type Signalement } from '@/lib/suivi';

/**
 * Suivi en direct des cars : positions récentes + signalements ouverts (et ceux réglés depuis moins d'une heure).
 * Administrateurs et contrôleurs voient tous les cars ; un étudiant ne voit que le sien.
 */
export const GET = route(['admin', 'controleur', 'etudiant'], async ({ session }) => {
  let carIds: number[] | null = null;
  let monCar: number | null = null;
  let ligne: string | null = null;
  if (session.role === 'etudiant') {
    const r = await sql<{ car_id: number | null }>`SELECT car_id FROM etudiants WHERE id = ${session.uid}`;
    monCar = r[0]?.car_id ?? null;
    if (!monCar) return { positions: [], signalements: [], maj: new Date().toISOString(), sans_car: true };
    // Tous les cars qui passent à un arrêt de son car (à défaut d'arrêt : son car seulement).
    const l = await sql<{ id: number }>`
      SELECT DISTINCT b.car_id AS id FROM car_lignes a JOIN car_lignes b ON b.ligne_id = a.ligne_id WHERE a.car_id = ${monCar}`;
    carIds = l.length ? [...new Set([monCar, ...l.map((x) => x.id)])] : [monCar];
    const n = await sql<{ ligne: string | null }>`
      SELECT string_agg(li.nom, ' · ' ORDER BY li.nom) AS ligne FROM car_lignes cl JOIN lignes li ON li.id = cl.ligne_id WHERE cl.car_id = ${monCar}`;
    ligne = n[0]?.ligne ?? null;
  }
  const filtre = carIds ? 'AND p.car_id = ANY($2::int[])' : '';
  const filtreS = carIds ? 'AND s.car_id = ANY($1::int[])' : '';
  const prive = session.role === 'etudiant'; // un étudiant n'a pas besoin du nom du chauffeur

  const positions = await query<PositionCar>(
    `SELECT p.chauffeur_id, ${prive ? 'NULL' : 'u.nom'} AS chauffeur, p.car_id, c.nom AS car, p.lat, p.lng, p.precision_m, p.vitesse,
            EXTRACT(EPOCH FROM (now() - p.maj_le))::int AS age_s
       FROM positions p
       JOIN utilisateurs u ON u.id = p.chauffeur_id AND u.actif
       LEFT JOIN cars c ON c.id = p.car_id
      WHERE p.maj_le > now() - ($1 || ' seconds')::interval ${filtre}
      ORDER BY c.nom`,
    carIds ? [String(POSITION_PERIMEE_S), carIds] : [String(POSITION_PERIMEE_S)],
  );

  const signalements = await query<Signalement>(
    `SELECT s.id, s.chauffeur_id, ${prive ? 'NULL' : 'u.nom'} AS chauffeur, s.car_id, c.nom AS car, s.type, s.categorie, s.minutes,
            ${prive ? 'NULL' : 's.message'} AS message, s.lat, s.lng, s.statut, s.cree_le, s.resolu_le
       FROM signalements s
       LEFT JOIN cars c ON c.id = s.car_id
       LEFT JOIN utilisateurs u ON u.id = s.chauffeur_id
      WHERE (s.statut = 'ouvert' OR s.resolu_le > now() - interval '1 hour') ${filtreS}
      ORDER BY (s.statut = 'ouvert') DESC, s.cree_le DESC LIMIT 60`,
    carIds ? [carIds] : [],
  );
  return { positions, signalements, maj: new Date().toISOString(), ligne, mon_car_id: monCar };
});
