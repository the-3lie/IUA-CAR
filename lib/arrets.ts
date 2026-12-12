import { sql } from '@/lib/db';

/** Distance en mètres entre deux points GPS. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Pause minimale entre deux messages pour le même car et le même arrêt (évite les rafales quand le car stationne). */
export const PAUSE_AUTO_MIN = 15;
export const PAUSE_MANUEL_MIN = 2;

/** Enregistre l'arrivée d'un car à un arrêt (→ message aux étudiants de la ligne). Renvoie false si un message vient d'être envoyé. */
export async function enregistrerArrivee(carId: number, arretId: number, mode: 'auto' | 'manuel'): Promise<boolean> {
  const pause = mode === 'auto' ? PAUSE_AUTO_MIN : PAUSE_MANUEL_MIN;
  const r = await sql`
    INSERT INTO arrivees_arrets (car_id, arret_id, mode)
    SELECT ${carId}, ${arretId}, ${mode}
     WHERE NOT EXISTS (SELECT 1 FROM arrivees_arrets WHERE car_id = ${carId} AND arret_id = ${arretId}
                          AND cree_le > now() - (${pause} || ' minutes')::interval)
    RETURNING id`;
  return r.length > 0;
}
