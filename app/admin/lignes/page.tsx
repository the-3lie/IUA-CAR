'use client';
import { useState } from 'react';
import { Btn, Carte, Champ, Chargement, Message, Vide, cx } from '@/components/ui';
import { api, ErreurApi } from '@/lib/client';
import { useApi } from '@/lib/useApi';

type Arret = { id: number; ligne_id: number; nom: string; lat: number | null; lng: number | null; rayon_m: number };
type Donnees = {
  lignes: { id: number; nom: string }[];
  cars: { id: number; nom: string; lignes: number[] }[];
  arrets: Arret[];
};
type Agir = (fn: () => Promise<unknown>, ok: string) => Promise<void>;
const nombre = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

export default function Lignes() {
  const { data, erreur, chargement, recharger } = useApi<Donnees>('/api/admin/lignes');
  const [nom, setNom] = useState('');
  const [msg, setMsg] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const [occupe, setOccupe] = useState(false);

  const agir: Agir = async (fn, ok) => {
    setMsg(null);
    try { await fn(); setMsg({ type: 'succes', texte: ok }); recharger(); }
    catch (e) { setMsg({ type: 'erreur', texte: (e as ErreurApi).message }); }
  };
  async function creer(e: React.FormEvent) {
    e.preventDefault(); setOccupe(true);
    await agir(async () => { await api('/api/admin/lignes', { corps: { nom } }); setNom(''); }, 'Ligne créée.');
    setOccupe(false);
  }
  function basculer(carId: number, ligneId: number, actuelles: number[]) {
    const ids = actuelles.includes(ligneId) ? actuelles.filter((x) => x !== ligneId) : [...actuelles, ligneId];
    const car = data!.cars.find((c) => c.id === carId)!;
    return agir(() => api('/api/admin/lignes', { method: 'PATCH', corps: { car_id: carId, ligne_ids: ids } }), `${car.nom} mis à jour.`);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold">Lignes et arrêts</h1>
        <p className="max-w-3xl text-encre-2">
          Une <strong>ligne</strong> est une zone desservie, par exemple « Yopougon – 2ᵉ pont ». Plusieurs cars peuvent desservir la même ligne : un étudiant
          rattaché au car 5 peut monter dans <strong>n’importe quel car de la même ligne</strong> (accepté, sans alerte). Les <strong>arrêts</strong> sont les
          <strong> points de ramassage</strong> de la ligne : un car qui dessert une ligne dessert automatiquement tous ses arrêts, et les étudiants de la ligne
          sont prévenus quand il arrive à l’un d’eux.
        </p>
      </div>
      {msg && <Message type={msg.type}>{msg.texte}</Message>}
      {chargement && !data ? <Chargement /> : erreur ? <Message>{erreur}</Message> : (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <Carte>
            <h2 className="px-5 pt-5 font-display text-lg font-extrabold">2. Lignes desservies par chaque car</h2>
            {data!.cars.length === 0 ? <Vide>Aucun car. Ajoutez-en dans « Tarifs des cars » ou importez les étudiants.</Vide>
              : data!.lignes.length === 0 ? <Vide>Créez d’abord au moins une ligne.</Vide> : (
              <ul className="mt-2 divide-y divide-trait">
                {data!.cars.map((c) => (
                  <li key={c.id} className="px-5 py-3">
                    <p className="font-bold">{c.nom}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {data!.lignes.map((l) => {
                        const on = c.lignes.includes(l.id);
                        return (
                          <button key={l.id} type="button" aria-pressed={on} onClick={() => basculer(c.id, l.id, c.lignes)}
                            className={cx('min-h-11 rounded-full border-2 px-4 text-sm font-semibold', on ? 'border-iua bg-iua text-white' : 'border-trait bg-surface text-encre-2')}>
                            {on ? '✓ ' : ''}{l.nom}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Carte>

          <div className="space-y-6">
            <Carte className="h-fit p-5">
              <h2 className="font-display text-lg font-extrabold">1. Créer une ligne</h2>
              <form onSubmit={creer} className="mt-4 space-y-4">
                <Champ label="Nom de la ligne" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. : Yopougon – 2ᵉ pont" />
                <Btn type="submit" chargement={occupe} className="w-full" disabled={nom.trim().length < 2}>Créer la ligne</Btn>
              </form>
            </Carte>

            <Carte>
              <h2 className="px-5 pt-5 font-display text-lg font-extrabold">3. Arrêts de chaque ligne ({data!.lignes.length} ligne{data!.lignes.length > 1 ? 's' : ''})</h2>
              {data!.lignes.length === 0 ? <Vide>Aucune ligne pour l’instant.</Vide> : (
                <ul className="mt-2 divide-y divide-trait">
                  {data!.lignes.map((l) => (
                    <BlocLigne key={l.id} ligne={l} arrets={data!.arrets.filter((a) => a.ligne_id === l.id)}
                      cars={data!.cars.filter((c) => c.lignes.includes(l.id))} agir={agir} />
                  ))}
                </ul>
              )}
            </Carte>
          </div>
        </div>
      )}
    </div>
  );
}

function BlocLigne({ ligne, arrets, cars, agir }: { ligne: { id: number; nom: string }; arrets: Arret[]; cars: { id: number; nom: string }[]; agir: Agir }) {
  const [ajout, setAjout] = useState(false);
  return (
    <li className="px-5 py-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-extrabold">{ligne.nom}</p>
          <p className="text-sm text-encre-2">{cars.length ? cars.map((c) => c.nom).join(', ') : 'Aucun car'} · {arrets.length} arrêt{arrets.length > 1 ? 's' : ''}</p>
        </div>
        <Btn variante="discret" onClick={() => { if (confirm(`Supprimer la ligne « ${ligne.nom} » et ses arrêts ? Les cars ne seront pas supprimés.`)) agir(() => api('/api/admin/lignes', { method: 'DELETE', corps: { id: ligne.id } }), 'Ligne supprimée.'); }}>Supprimer</Btn>
      </div>

      <ul className="mt-2 space-y-1">
        {arrets.map((a) => <LigneArret key={a.id} arret={a} agir={agir} />)}
      </ul>
      {arrets.length === 0 && !ajout && <p className="mt-2 text-sm text-encre-2">Aucun arrêt : ajoutez les points de ramassage de cette ligne.</p>}

      {ajout
        ? <FormArret init={null} onValider={(f) => agir(() => api('/api/admin/arrets', { corps: { ligne_id: ligne.id, ...f } }), 'Arrêt ajouté.').then(() => setAjout(false))} onAnnuler={() => setAjout(false)} />
        : <Btn variante="contour" className="mt-3" onClick={() => setAjout(true)}>+ Ajouter un arrêt</Btn>}
    </li>
  );
}

function LigneArret({ arret, agir }: { arret: Arret; agir: Agir }) {
  const [edition, setEdition] = useState(false);
  if (edition) {
    return (
      <li><FormArret init={arret} onAnnuler={() => setEdition(false)}
        onValider={(f) => agir(() => api('/api/admin/arrets', { method: 'PUT', corps: { id: arret.id, ...f } }), 'Arrêt enregistré.').then(() => setEdition(false))} /></li>
    );
  }
  return (
    <li className="flex items-center gap-2 rounded-lg bg-fond px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">📍 {arret.nom}</p>
        <p className="text-xs text-encre-2">{arret.lat === null ? '⚠ sans position GPS (pas de message automatique)' : `GPS ✓ · rayon ${arret.rayon_m} m`}</p>
      </div>
      <Btn variante="discret" onClick={() => setEdition(true)}>Modifier</Btn>
      <Btn variante="discret" onClick={() => { if (confirm(`Supprimer l’arrêt « ${arret.nom} » ?`)) agir(() => api('/api/admin/arrets', { method: 'DELETE', corps: { id: arret.id } }), 'Arrêt supprimé.'); }}>Supprimer</Btn>
    </li>
  );
}

type Valeurs = { nom: string; lat: number | null; lng: number | null; rayon_m: number };
/** Formulaire d'un arrêt : nom, position GPS (pour prévenir les étudiants à l'arrivée du car) et rayon d'arrivée. */
function FormArret({ init, onValider, onAnnuler }: { init: Arret | null; onValider: (v: Valeurs) => unknown; onAnnuler: () => void }) {
  const [f, setF] = useState({ nom: init?.nom ?? '', lat: init?.lat == null ? '' : String(init.lat), lng: init?.lng == null ? '' : String(init.lng), rayon: String(init?.rayon_m ?? 100) });
  const [attente, setAttente] = useState(false);
  function ici() {
    if (!('geolocation' in navigator)) return;
    setAttente(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setF((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })); setAttente(false); },
      () => setAttente(false), { enableHighAccuracy: true, timeout: 20000 });
  }
  return (
    <div className="mt-3 space-y-3 rounded-xl border-2 border-trait p-4">
      <Champ label="Nom de l’arrêt (point de ramassage)" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder="Ex. : Carrefour de la pharmacie" />
      <div className="grid grid-cols-2 gap-2">
        <Champ label="Latitude" inputMode="decimal" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} placeholder="5.3364" />
        <Champ label="Longitude" inputMode="decimal" value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} placeholder="-4.0267" />
      </div>
      <Btn type="button" variante="contour" onClick={ici} chargement={attente} className="w-full">Utiliser ma position actuelle (sur place)</Btn>
      <Champ label="Rayon d’arrivée (mètres)" inputMode="numeric" value={f.rayon} onChange={(e) => setF({ ...f, rayon: e.target.value })} aide="Le car est « arrivé » quand il est à moins de cette distance de l’arrêt." />
      <div className="flex gap-2">
        <Btn disabled={f.nom.trim().length < 2} onClick={() => onValider({ nom: f.nom.trim(), lat: nombre(f.lat), lng: nombre(f.lng), rayon_m: Number(f.rayon) || 100 })}>Enregistrer</Btn>
        <Btn variante="discret" onClick={onAnnuler}>Annuler</Btn>
      </div>
    </div>
  );
}
