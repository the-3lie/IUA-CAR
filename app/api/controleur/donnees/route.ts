import { route } from '@/lib/api';
import { sql } from '@/lib/db';
import { getRegle } from '@/lib/regle';

/** Liste complète téléchargée avant le trajet, pour le mode hors-ligne (stockée dans IndexedDB). */
export const GET = route(['controleur'], async () => {
  const [cars, regle, etudiants] = await Promise.all([
    sql`SELECT c.id, c.nom, COALESCE(array_agg(cl.ligne_id) FILTER (WHERE cl.ligne_id IS NOT NULL), '{}') AS lignes
            FROM cars c LEFT JOIN car_lignes cl ON cl.car_id = c.id GROUP BY c.id
           ORDER BY NULLIF(regexp_replace(c.nom, '[^0-9]', '', 'g'), '')::int NULLS LAST, c.nom`,
    getRegle(),
    sql`SELECT id, matricule, nom, car_id, montant_du, total_paye, solde, req_t1, req_t2, req_t3, actif, jeton_qr AS jeton FROM etudiants`,
  ]);
  return { cars, regle, etudiants, telecharge_le: new Date().toISOString() };
});
