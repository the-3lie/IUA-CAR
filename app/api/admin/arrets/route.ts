import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { corps, route } from '@/lib/api';
import { sql } from '@/lib/db';
import { journaliser } from '@/lib/audit';

/**
 * Arrêts = points de ramassage d'une ligne (ligne « Yopougon – 2ᵉ pont » → arrêts « Carrefour », « Pharmacie »…).
 * Un car qui dessert la ligne dessert automatiquement tous ses arrêts. La position GPS sert à prévenir les étudiants à l'arrivée du car.
 */
const coord = z.number().finite();
const champs = {
  nom: z.string().trim().min(2, 'Nom de l’arrêt requis.').max(80),
  lat: coord.min(-90).max(90).nullable(), lng: coord.min(-180).max(180).nullable(),
  rayon_m: z.number().int().min(30, 'Rayon : 30 m minimum.').max(1000, 'Rayon : 1 000 m maximum.'),
};
const gps = (d: { lat: number | null; lng: number | null }) => {
  if ((d.lat === null) !== (d.lng === null)) throw new ApiError(400, 'Renseignez la latitude et la longitude ensemble.');
};

export const POST = route(['admin'], async ({ req, session }) => {
  const d = await corps(req, z.object({ ligne_id: z.number().int().positive(), ...champs }));
  gps(d);
  const l = await sql<{ nom: string }>`SELECT nom FROM lignes WHERE id = ${d.ligne_id}`;
  if (!l.length) throw new ApiError(404, 'Ligne introuvable.');
  const r = await sql`
    INSERT INTO arrets (ligne_id, nom, lat, lng, rayon_m, ordre)
    VALUES (${d.ligne_id}, ${d.nom}, ${d.lat}, ${d.lng}, ${d.rayon_m}, COALESCE((SELECT MAX(ordre) + 1 FROM arrets WHERE ligne_id = ${d.ligne_id}), 0))
    ON CONFLICT (ligne_id, nom) DO NOTHING RETURNING id`;
  if (!r.length) throw new ApiError(409, 'Cet arrêt existe déjà sur cette ligne.');
  await journaliser(session, 'arret.cree', `${l[0].nom} : ${d.nom}`);
  return { ok: true };
});

export const PUT = route(['admin'], async ({ req, session }) => {
  const d = await corps(req, z.object({ id: z.number().int().positive(), ...champs }));
  gps(d);
  const r = await sql`UPDATE arrets SET nom = ${d.nom}, lat = ${d.lat}, lng = ${d.lng}, rayon_m = ${d.rayon_m} WHERE id = ${d.id} RETURNING id`;
  if (!r.length) throw new ApiError(404, 'Arrêt introuvable.');
  await journaliser(session, 'arret.modifie', d.nom);
  return { ok: true };
});

export const DELETE = route(['admin'], async ({ req, session }) => {
  const { id } = await corps(req, z.object({ id: z.number().int().positive() }));
  const r = await sql`DELETE FROM arrets WHERE id = ${id} RETURNING nom`;
  if (!r.length) throw new ApiError(404, 'Arrêt introuvable.');
  await journaliser(session, 'arret.supprime', (r[0] as any).nom);
  return { ok: true };
});
