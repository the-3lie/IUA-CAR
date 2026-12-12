import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { corps, route } from '@/lib/api';
import { sql } from '@/lib/db';
import { distanceM, enregistrerArrivee } from '@/lib/arrets';

type Arret = { id: number; nom: string; ligne: string; lat: number | null; lng: number | null; rayon_m: number };

/** Arrêts (points de ramassage) des lignes desservies par un car. */
const arretsDuCar = (carId: number) => sql<Arret>`
  SELECT a.id, a.nom, l.nom AS ligne, a.lat, a.lng, a.rayon_m
    FROM car_lignes cl JOIN lignes l ON l.id = cl.ligne_id JOIN arrets a ON a.ligne_id = l.id
   WHERE cl.car_id = ${carId} ORDER BY l.nom, a.ordre, a.nom`;

export const GET = route(['chauffeur', 'admin'], async ({ req }) => {
  const carId = Number(new URL(req.url).searchParams.get('car_id'));
  if (!Number.isInteger(carId) || carId <= 0) throw new ApiError(400, 'Car invalide.');
  return { arrets: await arretsDuCar(carId) };
});

const schema = z.object({
  car_id: z.number().int().positive(),
  arret_id: z.number().int().positive().optional(), // fourni = signalement manuel du chauffeur
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

/**
 * Arrivée d'un car à un arrêt : crée un message pour les étudiants de la ligne.
 * - avec `arret_id` : le chauffeur l'a signalé lui-même ;
 * - sinon, détection automatique : la position (lat/lng) est dans le rayon d'un arrêt d'une ligne du car.
 */
export const POST = route(['chauffeur', 'admin'], async ({ req }) => {
  const d = await corps(req, schema);
  const arrets = await arretsDuCar(d.car_id);

  if (d.arret_id) {
    const a = arrets.find((x) => x.id === d.arret_id);
    if (!a) throw new ApiError(404, 'Cet arrêt n’est pas sur une ligne desservie par ce car.');
    return { arret: a.nom, ligne: a.ligne, envoye: await enregistrerArrivee(d.car_id, a.id, 'manuel') };
  }
  if (d.lat === undefined || d.lng === undefined) return { arret: null, ligne: null, envoye: false };
  const pos = { lat: d.lat, lng: d.lng };
  const proches = arrets
    .filter((a) => a.lat !== null && a.lng !== null)
    .map((a) => ({ a, m: distanceM(pos, { lat: a.lat!, lng: a.lng! }) }))
    .filter((x) => x.m <= x.a.rayon_m)
    .sort((x, y) => x.m - y.m);
  if (!proches.length) return { arret: null, ligne: null, envoye: false };
  const { a } = proches[0];
  return { arret: a.nom, ligne: a.ligne, envoye: await enregistrerArrivee(d.car_id, a.id, 'auto') };
});
