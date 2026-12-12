import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { corps, route } from '@/lib/api';
import { sql } from '@/lib/db';
import { journaliser } from '@/lib/audit';

/** Lignes (ex. « Yopougon – 2ᵉ pont »), leurs arrêts (points de ramassage) et les cars, avec les lignes desservies par chaque car. */
export const GET = route(['admin'], async () => {
  const lignes = await sql`SELECT id, nom FROM lignes ORDER BY nom`;
  const cars = await sql`
    SELECT c.id, c.nom, COALESCE(array_agg(cl.ligne_id ORDER BY cl.ligne_id) FILTER (WHERE cl.ligne_id IS NOT NULL), '{}') AS lignes
      FROM cars c LEFT JOIN car_lignes cl ON cl.car_id = c.id
     GROUP BY c.id
     ORDER BY NULLIF(regexp_replace(c.nom, '[^0-9]', '', 'g'), '')::int NULLS LAST, c.nom`;
  const arrets = await sql`SELECT id, ligne_id, nom, lat, lng, rayon_m FROM arrets ORDER BY ligne_id, ordre, nom`;
  return { lignes, cars, arrets };
});

export const POST = route(['admin'], async ({ req, session }) => {
  const { nom } = await corps(req, z.object({ nom: z.string().trim().min(2, 'Nom requis.').max(80) }));
  const ex = await sql`SELECT 1 FROM lignes WHERE lower(nom) = lower(${nom})`;
  if (ex.length) throw new ApiError(409, 'Cette ligne existe déjà.');
  await sql`INSERT INTO lignes (nom) VALUES (${nom})`;
  await journaliser(session, 'ligne.creee', nom);
  return { ok: true };
});

/** Définit la liste des arrêts desservis par un car (liste vide = aucun arrêt). */
export const PATCH = route(['admin'], async ({ req, session }) => {
  const d = await corps(req, z.object({ car_id: z.number().int().positive(), ligne_ids: z.array(z.number().int().positive()).max(200) }));
  const ids = [...new Set(d.ligne_ids)];
  if (ids.length) {
    const l = await sql<{ n: number }>`SELECT COUNT(*)::int AS n FROM lignes WHERE id = ANY(${ids}::int[])`;
    if (l[0].n !== ids.length) throw new ApiError(404, 'Ligne introuvable.');
  }
  const car = await sql<{ nom: string }>`SELECT nom FROM cars WHERE id = ${d.car_id}`;
  if (!car.length) throw new ApiError(404, 'Car introuvable.');
  await sql`DELETE FROM car_lignes WHERE car_id = ${d.car_id}`;
  if (ids.length) await sql`INSERT INTO car_lignes (car_id, ligne_id) SELECT ${d.car_id}, unnest(${ids}::int[])`;
  await journaliser(session, 'ligne.car', `${car[0].nom} → ${ids.length} arrêt(s)`);
  return { ok: true };
});

export const DELETE = route(['admin'], async ({ req, session }) => {
  const { id } = await corps(req, z.object({ id: z.number().int().positive() }));
  const r = await sql`DELETE FROM lignes WHERE id = ${id} RETURNING nom`;
  if (!r.length) throw new ApiError(404, 'Ligne introuvable.');
  await journaliser(session, 'ligne.supprimee', (r[0] as any).nom);
  return { ok: true };
});
