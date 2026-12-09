import { route } from '@/lib/api';
import { query, sql } from '@/lib/db';
import { POSITION_PERIMEE_S, type PositionCar, type Signalement } from '@/lib/suivi';

/**
 * Suivi en direct des cars : positions récentes + signalements ouverts (et ceux réglés depuis moins d'une heure).
 * Administrateurs et contrôleurs voient tous les cars ; un étudiant ne voit que le sien.
 */
export const GET = route(['admin', 'controleur', 'etudiant'], async ({ session }) => {
  let carId: number | null = null;
  if (session.role === 'etudiant') {
    const r = await sql<{ car_id: number | null }>`SELECT car_id FROM etudiants WHERE id = ${session.uid}`;
    carId = r[0]?.car_id ?? null;
    if (!carId) return { positions: [], signalements: [], maj: new Date().toISOString(), sans_car: true };
  }
  const filtre = carId ? 'AND p.car_id = $2' : '';
  const filtreS = carId ? 'AND s.car_id = $1' : '';
  const prive = session.role === 'etudiant'; // un étudiant n'a pas besoin du nom du chauffeur

  const positions = await query<PositionCar>(
    `SELECT p.chauffeur_id, ${prive ? 'NULL' : 'u.nom'} AS chauffeur, p.car_id, c.nom AS car, p.lat, p.lng, p.precision_m, p.vitesse,
            EXTRACT(EPOCH FROM (now() - p.maj_le))::int AS age_s
       FROM positions p
       JOIN utilisateurs u ON u.id = p.chauffeur_id AND u.actif
       LEFT JOIN cars c ON c.id = p.car_id
      WHERE p.maj_le > now() - ($1 || ' seconds')::interval ${filtre}
      ORDER BY c.nom`,
    carId ? [String(POSITION_PERIMEE_S), carId] : [String(POSITION_PERIMEE_S)],
  );

  const signalements = await query<Signalement>(
    `SELECT s.id, s.chauffeur_id, ${prive ? 'NULL' : 'u.nom'} AS chauffeur, s.car_id, c.nom AS car, s.type, s.categorie, s.minutes,
            ${prive ? 'NULL' : 's.message'} AS message, s.lat, s.lng, s.statut, s.cree_le, s.resolu_le
       FROM signalements s
       LEFT JOIN cars c ON c.id = s.car_id
       LEFT JOIN utilisateurs u ON u.id = s.chauffeur_id
      WHERE (s.statut = 'ouvert' OR s.resolu_le > now() - interval '1 hour') ${filtreS}
      ORDER BY (s.statut = 'ouvert') DESC, s.cree_le DESC LIMIT 60`,
    carId ? [carId] : [],
  );
  return { positions, signalements, maj: new Date().toISOString() };
});
