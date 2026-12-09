import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { corps, route } from '@/lib/api';
import { DEBUT_JOUR_SQL, query, sql } from '@/lib/db';
import { journaliser } from '@/lib/audit';
import { CATEGORIES_INCIDENT, libelleSignalement } from '@/lib/suivi';

const ids = CATEGORIES_INCIDENT.map((c) => c.id) as [string, ...string[]];

const schema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('retard'),
    car_id: z.number().int().positive(),
    minutes: z.number().int().min(1).max(240),
    message: z.string().trim().max(300).optional(),
  }),
  z.object({
    type: z.literal('incident'),
    car_id: z.number().int().positive(),
    categorie: z.enum(ids),
    message: z.string().trim().max(300).optional(),
  }),
]);

/** Signalements du chauffeur connecté pour la journée (les ouverts d'abord). */
export const GET = route(['chauffeur'], async ({ session }) => {
  const signalements = await query(
    `SELECT s.id, s.chauffeur_id, s.car_id, s.type, s.categorie, s.minutes, s.message, s.lat, s.lng,
            s.statut, s.cree_le, s.resolu_le, c.nom AS car, u.nom AS chauffeur
       FROM signalements s
       LEFT JOIN cars c ON c.id = s.car_id
       LEFT JOIN utilisateurs u ON u.id = s.chauffeur_id
      WHERE s.chauffeur_id = $1 AND (s.statut = 'ouvert' OR s.cree_le >= ${DEBUT_JOUR_SQL})
      ORDER BY (s.statut = 'ouvert') DESC, s.cree_le DESC LIMIT 50`,
    [session.uid],
  );
  return { signalements };
});

/** Déclare un retard ou un incident ; la dernière position connue du car est jointe automatiquement. */
export const POST = route(['chauffeur'], async ({ req, session }) => {
  const d = await corps(req, schema);
  const car = await sql`SELECT 1 FROM cars WHERE id = ${d.car_id}`;
  if (car.length === 0) throw new ApiError(400, 'Car inconnu.');
  const pos = await sql<{ lat: number; lng: number }>`SELECT lat, lng FROM positions WHERE chauffeur_id = ${session.uid}`;
  const p = pos[0];
  const r = await sql<{ id: string }>`
    INSERT INTO signalements (chauffeur_id, car_id, type, categorie, minutes, message, lat, lng)
    VALUES (${session.uid}, ${d.car_id}, ${d.type},
            ${d.type === 'incident' ? d.categorie : null}, ${d.type === 'retard' ? d.minutes : null},
            ${d.message || null}, ${p?.lat ?? null}, ${p?.lng ?? null})
    RETURNING id`;
  await journaliser(session, `signalement.${d.type}`, libelleSignalement({
    type: d.type, categorie: d.type === 'incident' ? d.categorie : null, minutes: d.type === 'retard' ? d.minutes : null,
  }));
  return { id: Number(r[0].id) };
});

/** Marque un signalement comme réglé (reprise normale). */
export const PATCH = route(['chauffeur'], async ({ req, session }) => {
  const { id } = await corps(req, z.object({ id: z.number().int().positive() }));
  const r = await sql`
    UPDATE signalements SET statut = 'resolu', resolu_le = now()
     WHERE id = ${id} AND chauffeur_id = ${session.uid} AND statut = 'ouvert' RETURNING id`;
  if (r.length === 0) throw new ApiError(404, 'Signalement introuvable ou déjà réglé.');
  return { ok: true };
});
