import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { corps, route } from '@/lib/api';
import { sql } from '@/lib/db';
import { journaliser } from '@/lib/audit';
import { getRegle } from '@/lib/regle';
import { normaliserCar } from '@/lib/shared';

/** Tarifs de chaque car (montant annuel + montant exigé à chaque trimestre) et dates des trimestres. */
export const GET = route(['admin'], async () => {
  const [cars, regle] = await Promise.all([
    sql`SELECT c.id, c.nom, c.montant_annuel, c.req_t1, c.req_t2, c.req_t3,
               (SELECT COUNT(*)::int FROM etudiants e WHERE e.car_id = c.id) AS nb_etudiants
          FROM cars c
         ORDER BY NULLIF(regexp_replace(c.nom, '[^0-9]', '', 'g'), '')::int NULLS LAST, c.nom`,
    getRegle(),
  ]);
  return { cars, paliers: regle.paliers };
});

/** Ajoute un ou plusieurs cars (avant même l'import de leurs listes). Aucune limite sur le nombre de cars (200 par envoi). */
export const POST = route(['admin'], async ({ req, session }) => {
  const d = await corps(req, z.union([
    z.object({ nom: z.string().trim().min(1, 'Nom requis.').max(40) }),
    z.object({ noms: z.array(z.string().trim().min(1).max(40)).min(1, 'Aucun car à ajouter.').max(200, '200 cars maximum par ajout.') }),
  ]));
  const brut = 'noms' in d ? d.noms : [d.nom];
  const noms = [...new Set(brut.map((v) => normaliserCar(v)).filter((v): v is string => !!v))];
  if (!noms.length) throw new ApiError(400, 'Nom de car invalide.');

  const crees: string[] = [];
  for (const n of noms) {
    const r = await sql`INSERT INTO cars (nom) VALUES (${n}) ON CONFLICT (nom) DO NOTHING RETURNING id`;
    if (r.length) crees.push(n);
  }
  if (!crees.length) throw new ApiError(409, noms.length > 1 ? 'Ces cars existent déjà.' : 'Ce car existe déjà.');
  await journaliser(session, 'car.cree', crees.length > 5 ? `${crees.length} cars (${crees[0]} … ${crees[crees.length - 1]})` : crees.join(', '));
  return { ok: true, crees: crees.length, existants: noms.length - crees.length };
});

const montant = (nom: string) => z.number({ invalid_type_error: `${nom} : saisissez un nombre.` }).min(0, `${nom} : valeur négative.`).max(100_000_000);

const schema = z.discriminatedUnion('efface', [
  z.object({ efface: z.literal(true), car_id: z.number().int().positive() }),
  z.object({
    efface: z.literal(false), car_id: z.number().int().positive(),
    montant_annuel: montant('Montant annuel'), t1: montant('Trimestre 1'), t2: montant('Trimestre 2'), t3: montant('Trimestre 3'),
  }),
]);

/** Enregistre le tarif d'un car et l'applique à tous ses étudiants. */
export const PUT = route(['admin'], async ({ req, session }) => {
  const d = await corps(req, schema);
  const car = await sql<{ nom: string }>`SELECT nom FROM cars WHERE id = ${d.car_id}`;
  if (!car.length) throw new ApiError(404, 'Car introuvable.');

  if (d.efface) {
    await sql`UPDATE cars SET montant_annuel = NULL, req_t1 = NULL, req_t2 = NULL, req_t3 = NULL WHERE id = ${d.car_id}`;
    await sql`UPDATE etudiants SET req_t1 = NULL, req_t2 = NULL, req_t3 = NULL, maj_le = now() WHERE car_id = ${d.car_id}`;
    await journaliser(session, 'car.tarif_efface', car[0].nom);
    return { ok: true };
  }
  if (d.montant_annuel <= 0) throw new ApiError(400, 'Le montant annuel doit être supérieur à 0.');
  if (!(d.t1 <= d.t2 && d.t2 <= d.t3)) throw new ApiError(400, 'Les montants doivent être croissants : trimestre 1 ≤ trimestre 2 ≤ trimestre 3.');
  if (d.t3 > d.montant_annuel) throw new ApiError(400, 'Le trimestre 3 ne peut pas dépasser le montant annuel.');

  await sql`UPDATE cars SET montant_annuel = ${d.montant_annuel}, req_t1 = ${d.t1}, req_t2 = ${d.t2}, req_t3 = ${d.t3} WHERE id = ${d.car_id}`;
  const n = await sql<{ n: number }>`
    WITH m AS (
      UPDATE etudiants e
         SET montant_du = ${d.montant_annuel}, req_t1 = ${d.t1}, req_t2 = ${d.t2}, req_t3 = ${d.t3},
             solde = GREATEST(0, ${d.montant_annuel} - e.total_paye), maj_le = now()
       WHERE e.car_id = ${d.car_id} RETURNING 1)
    SELECT COUNT(*)::int AS n FROM m`;
  await journaliser(session, 'car.tarif', `${car[0].nom} : ${d.montant_annuel} / ${d.t1} / ${d.t2} / ${d.t3} (${n[0].n} étudiant(s))`);
  return { ok: true, etudiants: n[0].n };
});
