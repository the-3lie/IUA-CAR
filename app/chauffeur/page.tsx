'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Btn, Carte, Chargement, Message, Selection, cx } from '@/components/ui';
import { Marque } from '@/components/Marque';
import BoutonTheme from '@/components/BoutonTheme';
import Lecteur from '@/components/controleur/Lecteur';
import CarteLeaflet from '@/components/CarteLeaflet';
import FicheScan from '@/components/chauffeur/FicheScan';
import { api, deconnecter, ErreurApi } from '@/lib/client';
import { CATEGORIES_INCIDENT, MINUTES_RETARD, ilYa, libelleSignalement, type Signalement } from '@/lib/suivi';
import { formatHeure, TYPE_LABEL, type TypePassage } from '@/lib/shared';
import type { ScanSortie } from '@/lib/scan';

type Pos = { lat: number; lng: number; precision: number | null; vitesse: number | null; t: number };
type Gps = { statut: 'inactif' | 'attente' | 'ok' | 'refuse' | 'erreur' | 'indispo'; envoye?: number; echecEnvoi?: boolean };
type Onglet = 'carte' | 'scanner' | 'signaler';
type Msg = { type: 'erreur' | 'attention' | 'succes'; texte: string } | null;

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `u${Date.now()}${Math.random().toString(36).slice(2, 10)}`);
const CLE_CAR = 'cc_chauffeur_car';

export default function Chauffeur() {
  const [ctx, setCtx] = useState<{ cars: { id: number; nom: string }[]; car_id_actuel: number | null } | null>(null);
  const [erreurCtx, setErreurCtx] = useState<string | null>(null);
  const [carId, setCarId] = useState<number | null>(null);
  const [enRoute, setEnRoute] = useState(false);
  const [gps, setGps] = useState<Gps>({ statut: 'inactif' });
  const [pos, setPos] = useState<Pos | null>(null);
  const [onglet, setOnglet] = useState<Onglet>('carte');
  const [arrets, setArrets] = useState<{ id: number; nom: string; ligne: string }[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [maintenant, setMaintenant] = useState(Date.now());

  // scanner
  const [type, setType] = useState<TypePassage>('montee');
  const [camera, setCamera] = useState(false);
  const [fiche, setFiche] = useState<ScanSortie | null>(null);
  const [compte, setCompte] = useState({ ok: 0, refus: 0 });
  const scanEnCours = useRef(false);

  // signalements
  const [sigs, setSigs] = useState<Signalement[]>([]);
  const [minutes, setMinutes] = useState<number>(15);
  const [categorie, setCategorie] = useState<string>('panne');
  const [note, setNote] = useState('');
  const [envoi, setEnvoi] = useState(false);

  // gps (refs : les callbacks du navigateur ne doivent pas se recréer)
  const carRef = useRef<number | null>(null);
  const derniere = useRef<Pos | null>(null);
  const dernierEnvoi = useRef(0);
  const watchId = useRef<number | null>(null);
  const battement = useRef<ReturnType<typeof setInterval> | null>(null);
  const verrou = useRef<any>(null);
  carRef.current = carId;

  /* ---------- démarrage : liste des cars ---------- */
  useEffect(() => {
    (async () => {
      try {
        const c = await api<{ cars: { id: number; nom: string }[]; car_id_actuel: number | null }>('/api/chauffeur/contexte', { delai: 15000 });
        setCtx(c);
        const memo = Number(localStorage.getItem(CLE_CAR));
        setCarId(c.car_id_actuel ?? (c.cars.some((x) => x.id === memo) ? memo : null));
      } catch (e) { setErreurCtx((e as ErreurApi).message); }
    })();
    const t = setInterval(() => setMaintenant(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const chargerSigs = useCallback(async () => {
    try { setSigs((await api<{ signalements: Signalement[] }>('/api/chauffeur/signalement', { delai: 8000 })).signalements); } catch { /* garde la liste */ }
  }, []);
  useEffect(() => { if (enRoute) chargerSigs(); }, [enRoute, chargerSigs]);
  useEffect(() => {
    if (!enRoute || !carId) return;
    api<{ arrets: { id: number; nom: string; ligne: string }[] }>(`/api/chauffeur/arrivee?car_id=${carId}`, { delai: 10000 }).then((r) => setArrets(r.arrets)).catch(() => {});
  }, [enRoute, carId]);
  async function arriveeManuelle(arretId: number, nom: string) {
    try {
      const r = await api<{ envoye: boolean }>('/api/chauffeur/arrivee', { delai: 10000, corps: { car_id: carId, arret_id: arretId } });
      setMsg(r.envoye ? { type: 'succes', texte: `Arrivée à « ${nom} » : les étudiants ont été prévenus.` } : { type: 'attention', texte: `Les étudiants ont déjà été prévenus pour « ${nom} » il y a un instant.` });
    } catch (e) { setMsg({ type: 'erreur', texte: (e as ErreurApi).message }); }
  }

  /* ---------- localisation ---------- */
  const envoyer = useCallback(async (force = false) => {
    const p = derniere.current; const c = carRef.current;
    if (!p || !c) return;
    if (!force && Date.now() - dernierEnvoi.current < 8000) return;
    dernierEnvoi.current = Date.now();
    try {
      await api('/api/chauffeur/position', { delai: 8000, corps: { car_id: c, lat: p.lat, lng: p.lng, precision_m: p.precision, vitesse: p.vitesse } });
      setGps((g) => ({ ...g, envoye: Date.now(), echecEnvoi: false }));
      // Arrivée à un arrêt (détection automatique) → message aux étudiants de la ligne
      api<{ arret: string | null; envoye: boolean }>('/api/chauffeur/arrivee', { delai: 8000, corps: { car_id: c, lat: p.lat, lng: p.lng } })
        .then((r) => { if (r.arret && r.envoye) setMsg({ type: 'succes', texte: `Arrivée à « ${r.arret} » : les étudiants ont été prévenus.` }); })
        .catch(() => {});
    } catch (e) {
      if ((e as ErreurApi).status === 401) return; // api() redirige déjà vers la connexion
      setGps((g) => ({ ...g, echecEnvoi: true }));
    }
  }, []);

  const arreterSuivi = useCallback(() => {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    if (battement.current) clearInterval(battement.current);
    battement.current = null;
    verrou.current?.release?.().catch?.(() => {});
    verrou.current = null;
  }, []);

  const demarrer = useCallback(() => {
    setMsg(null);
    if (!carId) { setMsg({ type: 'attention', texte: 'Choisissez d’abord votre car.' }); return; }
    if (!('geolocation' in navigator)) { setGps({ statut: 'indispo' }); return; }
    localStorage.setItem(CLE_CAR, String(carId));
    setGps({ statut: 'attente' });
    arreterSuivi();
    let premiere = true;
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        const n: Pos = { lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy ?? null, vitesse: p.coords.speed ?? null, t: Date.now() };
        derniere.current = n;
        setPos(n);
        setGps((g) => ({ ...g, statut: 'ok' }));
        if (premiere) { premiere = false; setEnRoute(true); envoyer(true); } else envoyer();
      },
      (err) => {
        if (err.code === 1) { arreterSuivi(); setEnRoute(false); setGps({ statut: 'refuse' }); }
        else setGps((g) => ({ ...g, statut: g.statut === 'ok' ? 'ok' : 'erreur' }));
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    );
    // Immobile, le navigateur peut ne rien renvoyer : on répète la dernière position (si elle est récente) pour ne pas passer en « signal perdu ».
    battement.current = setInterval(() => {
      if (derniere.current && Date.now() - derniere.current.t < 90000 && Date.now() - dernierEnvoi.current > 12000) envoyer(true);
    }, 15000);
    (navigator as any).wakeLock?.request?.('screen').then((l: any) => { verrou.current = l; }).catch(() => {});
  }, [carId, envoyer, arreterSuivi]);

  // le verrou d'écran saute quand l'app passe en arrière-plan : on le reprend au retour
  useEffect(() => {
    const v = () => {
      if (document.visibilityState === 'visible' && enRoute && !verrou.current) {
        (navigator as any).wakeLock?.request?.('screen').then((l: any) => { verrou.current = l; }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', v);
    return () => document.removeEventListener('visibilitychange', v);
  }, [enRoute]);
  useEffect(() => () => arreterSuivi(), [arreterSuivi]);

  async function terminer() {
    arreterSuivi();
    try { await api('/api/chauffeur/position', { method: 'DELETE' }); } catch { /* le car disparaîtra de lui-même */ }
    setEnRoute(false); setCamera(false); setGps({ statut: 'inactif' }); setPos(null); derniere.current = null; setFiche(null);
  }

  /* ---------- scan ---------- */
  async function surCode(texte: string) {
    if (scanEnCours.current || !carId) return;
    scanEnCours.current = true;
    try {
      const r = await api<ScanSortie>('/api/controleur/scan', { delai: 10000, corps: { jeton: texte, car_id: carId, type, client_uid: uid() } });
      setFiche(r);
      setCompte((c) => (r.resultat === 'en_regle' ? { ...c, ok: c.ok + 1 } : { ...c, refus: c.refus + 1 }));
    } catch (e) {
      setMsg({ type: 'erreur', texte: `Scan non enregistré : ${(e as ErreurApi).message}` });
    }
    scanEnCours.current = false;
  }

  /* ---------- signalements ---------- */
  async function signaler(corps: object, ok: string) {
    setEnvoi(true); setMsg(null);
    try {
      await api('/api/chauffeur/signalement', { corps, delai: 10000 });
      setNote('');
      setMsg({ type: 'succes', texte: ok });
      await chargerSigs();
    } catch (e) { setMsg({ type: 'erreur', texte: (e as ErreurApi).message }); }
    setEnvoi(false);
  }
  async function regler(id: number) {
    try { await api('/api/chauffeur/signalement', { method: 'PATCH', corps: { id } }); setMsg({ type: 'succes', texte: 'Marqué comme réglé. Reprise normale.' }); await chargerSigs(); }
    catch (e) { setMsg({ type: 'erreur', texte: (e as ErreurApi).message }); }
  }

  /* ---------- affichage ---------- */
  if (!ctx) {
    return <main className="mx-auto max-w-md px-5 pt-10">{erreurCtx ? <Message>{erreurCtx}</Message> : <Chargement />}</main>;
  }
  const nomCar = ctx.cars.find((c) => c.id === carId)?.nom ?? '';
  const ouverts = sigs.filter((s) => s.statut === 'ouvert');
  const ageEnvoi = gps.envoye ? (maintenant - gps.envoye) / 1000 : null;
  const gpsBon = gps.statut === 'ok' && !gps.echecEnvoi && ageEnvoi !== null && ageEnvoi < 40;

  const entete = (
    <header className="flex items-center justify-between px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
      <Marque />
      <BoutonTheme className="ml-auto" />
      <button onClick={deconnecter} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-encre-2 underline underline-offset-4">Déconnexion</button>
    </header>
  );

  /* écran de départ */
  if (!enRoute) {
    return (
      <main className="mx-auto max-w-lg pb-10">
        {entete}
        <div className="space-y-5 px-4">
          <div>
            <h1 className="font-display text-3xl font-extrabold">Bonjour</h1>
            <p className="text-encre-2">Choisissez votre car, puis activez la localisation pour démarrer le trajet.</p>
          </div>
          {msg && <Message type={msg.type}>{msg.texte}</Message>}
          <Carte className="space-y-4 p-5">
            <Selection label="Mon car" value={carId ?? ''} onChange={(e) => setCarId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">— Choisir —</option>
              {ctx.cars.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </Selection>
            <Btn grand variante="jaune" className="w-full" onClick={demarrer} chargement={gps.statut === 'attente'} disabled={!carId}>
              {ctx.car_id_actuel && ctx.car_id_actuel === carId ? 'Reprendre le trajet' : 'Activer la localisation et démarrer'}
            </Btn>
            {gps.statut === 'attente' && <p className="text-sm text-encre-2">Recherche du signal GPS… Acceptez la demande d’autorisation de localisation si elle s’affiche.</p>}
            {gps.statut === 'refuse' && (
              <Message type="erreur">Localisation refusée. Autorisez-la pour ce site dans les réglages du navigateur (et activez le GPS de l’appareil), puis réessayez.</Message>
            )}
            {gps.statut === 'indispo' && <Message type="erreur">Cet appareil ne permet pas la géolocalisation.</Message>}
            {gps.statut === 'erreur' && <Message type="attention">Signal GPS introuvable pour l’instant. Placez l’appareil près d’une vitre ou à l’extérieur.</Message>}
          </Carte>
          <p className="text-sm text-encre-2">Gardez cette page ouverte et l’écran allumé pendant le trajet : le navigateur coupe la localisation quand l’application passe en arrière-plan.</p>
        </div>
      </main>
    );
  }

  /* tableau de bord en route */
  const marq = pos ? [{ id: 'moi', lat: pos.lat, lng: pos.lng, etiquette: nomCar || 'Mon car', couleur: ouverts.length ? '#c4262e' : '#0d7a3a', precision: pos.precision, moi: true }] : [];
  return (
    <main className="mx-auto max-w-2xl pb-10">
      {entete}
      <div className="space-y-4 px-4">
        <div className={cx('flex items-center justify-between gap-3 rounded-2xl px-4 py-3', gpsBon ? 'bg-ok-clair text-ok' : 'bg-alerte-clair text-alerte-texte')}>
          <div>
            <p className="font-display text-xl font-extrabold leading-tight">{nomCar} · {gpsBon ? 'Localisation active' : gps.echecEnvoi ? 'Envoi impossible' : 'Signal GPS faible'}</p>
            <p className="text-sm font-medium">
              {ageEnvoi !== null ? `Position envoyée ${ilYa(ageEnvoi)}` : 'En attente du premier envoi…'}
              {pos?.precision ? ` · précision ${Math.round(pos.precision)} m` : ''}
            </p>
          </div>
          <Btn variante="contour" onClick={terminer} className="shrink-0 !min-h-11 !px-3 text-sm">Terminer</Btn>
        </div>

        {gps.echecEnvoi && <Message type="attention">Réseau indisponible : la position reprend dès le retour de la connexion.</Message>}
        {msg && <Message type={msg.type}>{msg.texte}</Message>}
        {ouverts.map((s) => (
          <Message key={s.id} type={s.type === 'incident' ? 'erreur' : 'attention'}>{libelleSignalement(s)} signalé à {formatHeure(s.cree_le)}</Message>
        ))}

        <div role="tablist" className="grid grid-cols-3 rounded-xl bg-trait/60 p-1">
          {([['carte', 'Carte'], ['scanner', 'Scanner'], ['signaler', 'Signaler']] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={onglet === k} onClick={() => setOnglet(k)}
              className={cx('min-h-12 rounded-lg text-base font-bold', onglet === k ? 'bg-iua text-white' : 'text-encre-2')}>{l}</button>
          ))}
        </div>

        {onglet === 'carte' && (
          <>
            {pos ? <CarteLeaflet marqueurs={marq} suivre className="h-[55vh] min-h-72" /> : <Chargement texte="En attente de la position…" />}
            {arrets.length > 0 && (
              <Carte className="mt-3 p-4">
                <p className="font-display text-lg font-extrabold">Je suis arrivé à l’arrêt…</p>
                <p className="text-sm text-encre-2">Prévient les étudiants de la ligne. (Fait aussi automatiquement quand le GPS de l’arrêt est renseigné.)</p>
                {[...new Set(arrets.map((a) => a.ligne))].map((ligne) => (
                  <div key={ligne} className="mt-3">
                    <p className="text-sm font-bold text-encre-2">Ligne {ligne}</p>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {arrets.filter((a) => a.ligne === ligne).map((a) => <Btn key={a.id} variante="contour" onClick={() => arriveeManuelle(a.id, a.nom)}>{a.nom}</Btn>)}
                    </div>
                  </div>
                ))}
              </Carte>
            )}
          </>
        )}

        {onglet === 'scanner' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 rounded-xl bg-trait/60 p-1">
              {(['montee', 'descente'] as const).map((t) => (
                <button key={t} aria-pressed={type === t} onClick={() => setType(t)} className={cx('min-h-12 rounded-lg font-bold', type === t ? 'bg-car text-encre' : 'text-encre-2')}>{TYPE_LABEL[t]}</button>
              ))}
            </div>
            {fiche && <FicheScan r={fiche} onFermer={() => setFiche(null)} />}
            {camera ? (
              <>
                <Lecteur onCode={surCode} />
                <p className="text-center text-sm text-encre-2">Présentez la carte ou le QR code de l’étudiant · {compte.ok} en règle · {compte.refus} à vérifier ou refusé(s)</p>
                <Btn variante="contour" className="w-full" onClick={() => setCamera(false)}>Arrêter la caméra</Btn>
              </>
            ) : (
              <Btn grand variante="jaune" className="w-full" onClick={() => setCamera(true)}>Activer la caméra et scanner</Btn>
            )}
          </div>
        )}

        {onglet === 'signaler' && (
          <div className="space-y-4">
            <Carte className="space-y-3 p-5">
              <h2 className="font-display text-xl font-extrabold">Je suis en retard</h2>
              <div className="flex flex-wrap gap-2">
                {MINUTES_RETARD.map((m) => (
                  <button key={m} aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={cx('min-h-12 min-w-16 rounded-xl border-2 px-3 font-bold', minutes === m ? 'border-iua bg-car' : 'border-trait bg-surface')}>{m} min</button>
                ))}
              </div>
              <Btn variante="jaune" className="w-full" chargement={envoi} onClick={() => signaler({ type: 'retard', car_id: carId, minutes, message: note || undefined }, `Retard de ${minutes} min signalé à l’administration.`)}>Signaler le retard</Btn>
            </Carte>

            <Carte className="space-y-3 p-5">
              <h2 className="font-display text-xl font-extrabold">Incident ou difficulté</h2>
              <div className="grid grid-cols-2 gap-2">
                {CATEGORIES_INCIDENT.map((c) => (
                  <button key={c.id} aria-pressed={categorie === c.id} onClick={() => setCategorie(c.id)} className={cx('min-h-12 rounded-xl border-2 px-3 text-left font-bold', categorie === c.id ? 'border-iua bg-car' : 'border-trait bg-surface')}>{c.label}</button>
                ))}
              </div>
              <Btn variante="danger" className="w-full" chargement={envoi} onClick={() => signaler({ type: 'incident', car_id: carId, categorie, message: note || undefined }, 'Incident signalé à l’administration.')}>Signaler l’incident</Btn>
            </Carte>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">Précision (facultatif, valable pour le retard ou l’incident)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="Ex. : pneu crevé au carrefour de…" className="w-full rounded-xl border-2 border-trait bg-surface p-3 text-base focus:border-iua focus:outline-none" />
            </label>

            {sigs.length > 0 && (
              <Carte>
                <h2 className="px-5 pt-5 font-display text-lg font-extrabold">Aujourd’hui</h2>
                <ul className="mt-2 divide-y divide-trait">
                  {sigs.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{libelleSignalement(s)}</p>
                        <p className="nombres text-sm text-encre-2">{formatHeure(s.cree_le)}{s.message ? ` · ${s.message}` : ''}{s.statut === 'resolu' ? ' · réglé' : ''}</p>
                      </div>
                      {s.statut === 'ouvert' && <Btn variante="contour" className="!min-h-11 shrink-0 !px-3 text-sm" onClick={() => regler(s.id)}>Réglé</Btn>}
                    </li>
                  ))}
                </ul>
              </Carte>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
