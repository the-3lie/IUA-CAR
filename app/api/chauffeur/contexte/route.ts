import { route } from '@/lib/api';
import { sql } from '@/lib/db';

/** Données de départ de l'écran chauffeur : la liste des cars. */
export const GET = route(['chauffeur'], async ({ session }) => {
  const cars = await sql<{ id: number; nom: string }>`
    SELECT id, nom FROM cars ORDER BY NULLIF(regexp_replace(nom, '[^0-9]', '', 'g'), '')::int NULLS LAST, nom`;
  const derniere = await sql<{ car_id: number | null }>`SELECT car_id FROM positions WHERE chauffeur_id = ${session.uid}`;
  return { cars, car_id_actuel: derniere[0]?.car_id ?? null, nom: session.nom };
});
