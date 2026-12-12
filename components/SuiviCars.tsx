'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Carte, Message, Vide, cx } from '@/components/ui';
import CarteLeaflet, { type Marqueur } from '@/components/CarteLeaflet';
import { api } from '@/lib/client';
import { SIGNAL_PERDU_S, ilYa, libelleSignalement, type ReponseSuivi } from '@/lib/suivi';
import { formatHeure } from '@/lib/shared';

const COULEUR = { ok: '#0d7a3a', retard: '#ffb020', incident: '#c4262e', perdu: '#6b7a8c' };

/**
 * Carte en direct des cars + signalements.
 * mode « complet » : administrateurs et contrôleurs (tous les cars) ; mode « etudiant » : compact, uniquement son car.
 */
export default function SuiviCars({ mode }: { mode: 'complet' | 'etudiant' }) {
  const [d, setD] = useState<(ReponseSuivi & { sans_car?: boolean }) | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try { setD(await api('/api/suivi', { delai: 8000 })); setErreur(null); }
    catch (e) { setErreur((e as Error).message); }
  }, []);

  useEffect(() => {
    charger();
    const t = setInterval(() => document.visibilityState === 'visible' && charger(), 10000);
    const v = () => document.visibilityState === 'visible' && charger();
    document.addEventListener('visibilitychange', v);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); };
  }, [charger]);

  const etatCar = useMemo(() => {
    const m = new Map<number | null, 'incident' | 'retard'>();
    for (const s of d?.signalements ?? []) {
      if (s.statut !== 'ouvert') continue;
      if (s.type === 'incident') m.set(s.car_id, 'incident');
      else if (m.get(s.car_id) !== 'incident') m.set(s.car_id, 'retard');
    }
    return m;
  }, [d]);

  const marqueurs: Marqueur[] = useMemo(() => (d?.positions ?? []).map((p) => {
    const e = p.age_s > SIGNAL_PERDU_S ? 'perdu' : etatCar.get(p.car_id) ?? 'ok';
    // Espace étudiant : son propre car en vert, les autres cars de sa ligne en bleu.
    const autre = d?.mon_car_id != null && p.car_id !== d.mon_car_id && e === 'ok';
    return {
      id: String(p.chauffeur_id), lat: p.lat, lng: p.lng, etiquette: p.car ?? 'Car',
      couleur: autre ? '#1d5fd1' : COULEUR[e], sombre: e === 'retard',
    };
  }), [d, etatCar]);

  const hauteur = mode === 'etudiant' ? 'h-60' : 'h-[55vh] min-h-72';
  const ouverts = (d?.signalements ?? []).filter((s) => s.statut === 'ouvert');

  if (mode === 'etudiant') {
    if (d?.sans_car) return <Message type="info">Aucun car ne vous est attribué pour le moment.</Message>;
    const nb = d?.positions.length ?? 0;
    return (
      <Carte className="p-4">
        <h2 className="font-display text-xl font-extrabold">Où est mon car ?</h2>
        {d?.ligne && <p className="text-sm text-encre-2">Arrêt : {d.ligne}. Vous pouvez monter dans n’importe quel car de la liste, ils passent à votre arrêt.</p>}
        {erreur && !d && <p className="mt-2 text-sm text-encre-2">Suivi indisponible hors-ligne.</p>}
        {d && (
          <>
            {ouverts.map((s) => (
              <div key={s.id} className="mt-3"><Message type={s.type === 'incident' ? 'erreur' : 'attention'}>{libelleSignalement(s)}</Message></div>
            ))}
            {nb > 0 ? (
              <>
                <CarteLeaflet marqueurs={marqueurs} className={cx('mt-3', hauteur)} />
                <ul className="mt-3 divide-y divide-trait">
                  {d!.positions.map((p) => (
                    <li key={p.chauffeur_id} className="flex items-center justify-between gap-3 py-2">
                      <span className="font-bold">{p.car ?? 'Car'}{p.car_id === d!.mon_car_id ? <span className="ml-2 text-sm font-normal text-encre-2">(mon car)</span> : null}</span>
                      <span className="text-sm text-encre-2">{p.age_s > SIGNAL_PERDU_S ? 'signal perdu, ' : ''}{ilYa(p.age_s)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="mt-2 text-encre-2">{d?.ligne ? 'Aucun car de votre arrêt n’est en route pour le moment.' : 'Votre car n’est pas en route pour le moment.'}</p>}
          </>
        )}
      </Carte>
    );
  }

  return (
    <div className="space-y-5">
      {erreur && <Message type="attention">Actualisation impossible : {erreur}</Message>}
      <CarteLeaflet marqueurs={marqueurs} focus={focus} className={hauteur} />
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-encre-2">
        {[['ok', 'En route'], ['retard', 'Retard'], ['incident', 'Incident'], ['perdu', 'Signal perdu']].map(([k, l]) => (
          <span key={k} className="inline-flex items-center gap-1.5"><i className="size-3 rounded-full" style={{ background: COULEUR[k as keyof typeof COULEUR] }} />{l}</span>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Carte>
          <h2 className="px-5 pt-5 font-display text-lg font-extrabold">Cars en route ({d?.positions.length ?? 0})</h2>
          {!d?.positions.length ? <Vide>Aucun chauffeur n’a activé sa localisation.</Vide> : (
            <ul className="mt-2 divide-y divide-trait">
              {d.positions.map((p) => {
                const perdu = p.age_s > SIGNAL_PERDU_S;
                const e = etatCar.get(p.car_id);
                return (
                  <li key={p.chauffeur_id}>
                    <button onClick={() => { setFocus(null); setTimeout(() => setFocus(String(p.chauffeur_id)), 0); }} className="flex min-h-14 w-full items-center gap-3 px-5 py-3 text-left hover:bg-fond">
                      <i className="size-3.5 shrink-0 rounded-full" style={{ background: COULEUR[perdu ? 'perdu' : e ?? 'ok'] }} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{p.car ?? 'Car'} <span className="font-normal text-encre-2">· {p.chauffeur}</span></span>
                        <span className="block text-sm text-encre-2">
                          {perdu ? 'Signal perdu, ' : ''}{ilYa(p.age_s)}{p.vitesse != null && !perdu ? ` · ${Math.round(p.vitesse * 3.6)} km/h` : ''}
                        </span>
                      </span>
                      <span className="text-sm font-semibold underline underline-offset-4">Voir</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>

        <Carte>
          <h2 className="px-5 pt-5 font-display text-lg font-extrabold">Retards et incidents ({ouverts.length} en cours)</h2>
          {!d?.signalements.length ? <Vide>Aucun signalement.</Vide> : (
            <ul className="mt-2 divide-y divide-trait">
              {d.signalements.map((s) => (
                <li key={s.id} className={cx('px-5 py-3', s.statut === 'resolu' && 'opacity-60')}>
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    <span className={cx('rounded-full px-2.5 py-0.5 text-xs', s.statut === 'resolu' ? 'bg-ok-clair text-ok' : s.type === 'incident' ? 'bg-danger text-white' : 'bg-alerte text-nuit')}>
                      {s.statut === 'resolu' ? 'Réglé' : s.type === 'incident' ? 'Incident' : 'Retard'}
                    </span>
                    {s.car ?? 'Car'} <span className="font-normal text-encre-2">· {s.chauffeur}</span>
                  </p>
                  <p>{libelleSignalement(s)}</p>
                  {s.message && <p className="text-sm text-encre-2">« {s.message} »</p>}
                  <p className="nombres text-sm text-encre-2">
                    {formatHeure(s.cree_le)}
                    {s.lat != null && s.lng != null && (
                      <> · <a className="underline underline-offset-4" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=17/${s.lat}/${s.lng}`}>Lieu</a></>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Carte>
      </div>
    </div>
  );
}
