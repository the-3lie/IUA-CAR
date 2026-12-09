import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { corps, route } from '@/lib/api';
import { sql } from '@/lib/db';

const schema = z.object({
  car_id: z.number().int().positive(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  precision_m: z.number().min(0).max(100000).nullish(),
  vitesse: z.number().min(0).max(100).nullish(),
});

/** Le téléphone du chauffeur envoie sa position toutes les quelques secondes : on ne garde que la dernière. */
export const POST = route(['chauffeur'], async ({ req, session }) => {
  const d = await corps(req, schema);
  const car = await sql`SELECT 1 FROM cars WHERE id = ${d.car_id}`;
  if (car.length === 0) throw new ApiError(400, 'Car inconnu.');
  await sql`
    INSERT INTO positions (chauffeur_id, car_id, lat, lng, precision_m, vitesse, maj_le)
    VALUES (${session.uid}, ${d.car_id}, ${d.lat}, ${d.lng}, ${d.precision_m ?? null}, ${d.vitesse ?? null}, now())
    ON CONFLICT (chauffeur_id) DO UPDATE
      SET car_id = EXCLUDED.car_id, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
          precision_m = EXCLUDED.precision_m, vitesse = EXCLUDED.vitesse, maj_le = now()`;
  return { ok: true };
});

/** Fin de trajet : le car disparaît de la carte. */
export const DELETE = route(['chauffeur'], async ({ session }) => {
  await sql`DELETE FROM positions WHERE chauffeur_id = ${session.uid}`;
  return { ok: true };
});
