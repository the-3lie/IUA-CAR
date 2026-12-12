'use client';
import { useEffect, useState } from 'react';
import { Btn, Carte, Champ, Chargement, Message, Vide } from '@/components/ui';
import { api, ErreurApi } from '@/lib/client';
import { useApi } from '@/lib/useApi';
import { fcfa, normaliserCar, type Paliers } from '@/lib/shared';

type CarTarif = { id: number; nom: string; montant_annuel: number | null; req_t1: number | null; req_t2: number | null; req_t3: number | null; nb_etudiants: number };
type Donnees = { cars: CarTarif[]; paliers: Paliers };

const mois = (md: string) => new Date(Date.UTC(2001, Number(md.split('-')[0]) - 1, 1)).toLocaleDateString('fr-FR', { month: 'long' });
const long = (md: string) => `${Number(md.split('-')[1])} ${mois(md)}`;
const nombre = (s: string) => Number(s.replace(/[\s\u00a0]/g, '').replace(',', '.'));
const texte = (v: number | null) => (v === null || v === undefined ? '' : String(v));

export default function Tarifs() {
  const { data, erreur, chargement, recharger } = useApi<Donnees>('/api/admin/tarifs');
  const [nouveau, setNouveau] = useState('');
  const [msg, setMsg] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const [occupe, setOccupe] = useState(false);

  const [mode, setMode] = useState<'un' | 'plage' | 'liste'>('un');
  const [de, setDe] = useState('');
  const [a, setA] = useState('');
  const [liste, setListe] = useState('');

  /** Noms de cars à créer selon le mode choisi. */
  const noms: string[] = (() => {
    if (mode === 'un') return nouveau.trim() ? [nouveau.trim()] : [];
    if (mode === 'plage') {
      const x = parseInt(de, 10), y = parseInt(a, 10);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 1 || y < x) return [];
      return Array.from({ length: Math.min(y - x + 1, 200) }, (_, i) => `CAR ${x + i}`);
    }
    return liste.split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean);
  })();
  const existants = new Set((data?.cars ?? []).map((c) => c.nom));
  const nouveaux = noms.filter((n) => !existants.has(normaliserCar(n) ?? n));

  async function ajouter(e: React.FormEvent) {
    e.preventDefault(); setOccupe(true); setMsg(null);
    try {
      const r = await api<{ crees: number; existants: number }>('/api/admin/tarifs', { corps: { noms } });
      setNouveau(''); setDe(''); setA(''); setListe(''); recharger();
      setMsg({ type: 'succes', texte: r.crees > 1 || r.existants > 0 ? `${r.crees} car(s) ajouté(s)${r.existants ? `, ${r.existants} existaient déjà` : ''}.` : 'Car ajouté.' });
    }
    catch (err) { setMsg({ type: 'erreur', texte: (err as ErreurApi).message }); }
    setOccupe(false);
  }

  if (chargement && !data) return <Chargement />;
  if (erreur) return <Message>{erreur}</Message>;
  const p = data!.paliers;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold">Tarifs des cars</h1>
        <p className="mt-1 max-w-3xl text-encre-2">
          Pour chaque car : le <strong>montant annuel</strong> que l’étudiant doit verser, puis le <strong>cumul à avoir payé</strong> pour être « à jour » à chaque trimestre.
          Le contrôle au scan se fait avec ces montants, selon le car de l’étudiant. Un car sans tarif utilise la règle par défaut des Paramètres.
        </p>
      </div>

      <Carte className="p-5 text-[15px]">
        <p className="font-semibold">Dates des trimestres (modifiables dans Paramètres)</p>
        <ul className="mt-1.5 space-y-0.5">
          <li><strong>Trimestre 1</strong> : du {long(p.reinit)} au {long(p.bascule1)} (veille)</li>
          <li><strong>Trimestre 2</strong> : du {long(p.bascule1)} au {long(p.bascule2)} (veille)</li>
          <li><strong>Trimestre 3</strong> : du {long(p.bascule2)} au {long(p.reinit)} (veille)</li>
        </ul>
      </Carte>

      {msg && <Message type={msg.type}>{msg.texte}</Message>}

      <Carte className="p-5">
        <h2 className="font-display text-lg font-extrabold">Ajouter des cars</h2>
        <p className="mt-1 text-sm text-encre-2">
          Il n’y a pas de limite : vous pouvez enregistrer autant de cars que nécessaire ({data!.cars.length} enregistré{data!.cars.length > 1 ? 's' : ''} pour l’instant).
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Façon d’ajouter">
          {([['un', 'Un car'], ['plage', 'Plusieurs à la suite'], ['liste', 'Liste de noms']] as const).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={`min-h-11 rounded-full border-2 px-4 text-sm font-semibold ${mode === k ? 'border-iua bg-iua text-white' : 'border-trait bg-surface'}`}>{t}</button>
          ))}
        </div>
        <form onSubmit={ajouter} className="mt-3 flex flex-wrap items-end gap-3">
          {mode === 'un' && <Champ label="Nom du car" value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Ex. : CAR 23" className="w-56" />}
          {mode === 'plage' && (<>
            <Champ label="Du car n°" inputMode="numeric" value={de} onChange={(e) => setDe(e.target.value)} placeholder="23" className="w-32" />
            <Champ label="Au car n°" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} placeholder="40" className="w-32" />
          </>)}
          {mode === 'liste' && (
            <div className="w-full max-w-md">
              <label htmlFor="liste-cars" className="mb-1.5 block text-sm font-semibold">Un car par ligne (ou séparés par des virgules)</label>
              <textarea id="liste-cars" rows={5} value={liste} onChange={(e) => setListe(e.target.value)} placeholder={'CAR 23\nCAR 24\n25'}
                className="w-full rounded-xl border-2 border-trait bg-surface p-3.5 text-base focus:border-iua focus:outline-none" />
            </div>
          )}
          <Btn type="submit" chargement={occupe} disabled={nouveaux.length === 0}>
            {nouveaux.length > 1 ? `Ajouter ${nouveaux.length} cars` : 'Ajouter'}
          </Btn>
        </form>
        {mode !== 'un' && noms.length > 0 && (
          <p className="mt-2 text-sm text-encre-2">
            {nouveaux.length} nouveau(x) : {nouveaux.slice(0, 6).join(', ')}{nouveaux.length > 6 ? ` … ${nouveaux[nouveaux.length - 1]}` : ''}
            {noms.length > nouveaux.length ? ` · ${noms.length - nouveaux.length} déjà enregistré(s), ignoré(s)` : ''}
          </p>
        )}
      </Carte>

      {data!.cars.length === 0 ? <Vide>Aucun car pour l’instant. Ajoutez-en un ci-dessus, ou importez une liste d’étudiants.</Vide> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data!.cars.map((c) => <LigneCar key={c.id} car={c} onFait={recharger} />)}
        </div>
      )}
    </div>
  );
}

function LigneCar({ car, onFait }: { car: CarTarif; onFait: () => void }) {
  const [f, setF] = useState({ an: texte(car.montant_annuel), t1: texte(car.req_t1), t2: texte(car.req_t2), t3: texte(car.req_t3) });
  const [msg, setMsg] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { setF({ an: texte(car.montant_annuel), t1: texte(car.req_t1), t2: texte(car.req_t2), t3: texte(car.req_t3) }); }, [car]);
  const regle = car.montant_annuel !== null;

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault(); setOccupe(true); setMsg(null);
    try {
      const r = await api<{ etudiants: number }>('/api/admin/tarifs', { method: 'PUT', corps: { efface: false, car_id: car.id, montant_annuel: nombre(f.an), t1: nombre(f.t1), t2: nombre(f.t2), t3: nombre(f.t3) } });
      setMsg({ type: 'succes', texte: `Enregistré. Appliqué à ${r.etudiants} étudiant(s). Les contrôleurs le reçoivent au prochain rafraîchissement de la liste.` });
      onFait();
    } catch (err) { setMsg({ type: 'erreur', texte: (err as ErreurApi).message }); }
    setOccupe(false);
  }
  async function effacer() {
    if (!confirm(`Retirer le tarif de ${car.nom} ? Ce car reprendra la règle par défaut.`)) return;
    setOccupe(true); setMsg(null);
    try { await api('/api/admin/tarifs', { method: 'PUT', corps: { efface: true, car_id: car.id } }); onFait(); }
    catch (err) { setMsg({ type: 'erreur', texte: (err as ErreurApi).message }); }
    setOccupe(false);
  }

  return (
    <Carte className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold">{car.nom}</h2>
          <p className="text-sm text-encre-2">{car.nb_etudiants} étudiant{car.nb_etudiants > 1 ? 's' : ''}{regle ? ` · ${fcfa(car.montant_annuel)} par an` : ' · tarif non défini'}</p>
        </div>
        {regle && <Btn variante="discret" onClick={effacer} disabled={occupe}>Retirer</Btn>}
      </div>
      <form onSubmit={enregistrer} className="mt-4 grid gap-3 sm:grid-cols-2">
        <Champ label="Montant annuel (FCFA)" inputMode="numeric" value={f.an} onChange={(e) => setF({ ...f, an: e.target.value })} className="sm:col-span-2" />
        <Champ label="À avoir payé au trimestre 1" inputMode="numeric" value={f.t1} onChange={(e) => setF({ ...f, t1: e.target.value })} />
        <Champ label="À avoir payé au trimestre 2" inputMode="numeric" value={f.t2} onChange={(e) => setF({ ...f, t2: e.target.value })} />
        <Champ label="À avoir payé au trimestre 3" inputMode="numeric" value={f.t3} onChange={(e) => setF({ ...f, t3: e.target.value })} aide="Souvent égal au montant annuel (soldé)." />
        <div className="flex items-end"><Btn type="submit" chargement={occupe} disabled={!f.an || !f.t1 || !f.t2 || !f.t3} className="w-full">Enregistrer</Btn></div>
      </form>
      {msg && <div className="mt-3"><Message type={msg.type}>{msg.texte}</Message></div>}
    </Carte>
  );
}
