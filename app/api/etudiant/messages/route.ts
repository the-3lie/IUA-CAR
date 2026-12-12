import { route } from '@/lib/api';
import { sql } from '@/lib/db';

/**
 * Messages d'arrivée pour l'étudiant : un car vient d'arriver à un arrêt d'une ligne desservie par son car.
 * `?apres=<id>` ne renvoie que les nouveaux messages. Fenêtre de 6 heures.
 */
export const GET = route(['etudiant'], async ({ req, session }) => {
  const apres = Math.max(0, parseInt(new URL(req.url).searchParams.get('apres') ?? '0', 10) || 0);
  const messages = await sql<{ id: number; car: string; arret: string; ligne: string; cree_le: string; mon_car: boolean }>`
    SELECT v.id, c.nom AS car, a.nom AS arret, l.nom AS ligne, v.cree_le, (c.id = e.car_id) AS mon_car
      FROM etudiants e
      JOIN car_lignes mine ON mine.car_id = e.car_id
      JOIN arrets a ON a.ligne_id = mine.ligne_id
      JOIN arrivees_arrets v ON v.arret_id = a.id
      JOIN lignes l ON l.id = a.ligne_id
      JOIN cars c ON c.id = v.car_id
     WHERE e.id = ${session.uid} AND v.id > ${apres} AND v.cree_le > now() - interval '6 hours'
     ORDER BY v.id DESC LIMIT 20`;
  return { messages };
});
