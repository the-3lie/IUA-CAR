'use client';
import { useEffect } from 'react';
import { PastilleStatut, cx } from '@/components/ui';
import { fcfa, separerNom, titreResultat, STATUT_LABEL } from '@/lib/shared';
import type { ScanSortie } from '@/lib/scan';

const FOND = {
  en_regle: 'bg-ok text-white', a_verifier: 'bg-alerte text-encre',
  non_solde: 'bg-danger text-white', non_inscrit: 'bg-danger text-white',
  invalide: 'bg-danger text-white', desactive: 'bg-danger text-white',
} as const;

function bip(ok: boolean) {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = ok ? 880 : 220; o.type = ok ? 'sine' : 'square'; g.gain.value = 0.15;
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (ok ? 0.12 : 0.35));
    setTimeout(() => ctx.close(), 600);
  } catch { /* son indisponible */ }
}

/** Fiche affichée après un scan : photo, identité, car et situation de paiement. Reste à l'écran jusqu'au scan suivant. */
export default function FicheScan({ r, onFermer }: { r: ScanSortie; onFermer: () => void }) {
  const e = r.etudiant;
  const vert = r.resultat === 'en_regle' && !r.doublon;
  useEffect(() => { bip(vert); navigator.vibrate?.(vert ? 80 : [200, 80, 200]); }, [r.client_uid, vert]);
  const { nom, prenoms } = e ? separerNom(e.nom) : { nom: '', prenoms: '' };

  return (
    <div role="status" aria-live="assertive" className="apparition overflow-hidden rounded-2xl border-2 border-encre bg-surface">
      <div className={cx('flex items-center justify-between gap-3 px-4 py-3', FOND[r.resultat])}>
        <p className="font-display text-3xl font-extrabold leading-none">{titreResultat(r.resultat, r.detail)}</p>
        <button onClick={onFermer} aria-label="Fermer la fiche" className="min-h-11 min-w-11 rounded-lg bg-black/20 text-2xl font-bold">×</button>
      </div>
      <div className="p-4">
        {e ? (
          <>
            <div className="flex gap-4">
              {e.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={e.photo} alt={`Photo de ${e.nom}`} className="size-28 shrink-0 rounded-xl border border-trait object-cover" />
              ) : (
                <div className="grid size-28 shrink-0 place-items-center rounded-xl border border-dashed border-trait bg-fond text-center text-xs text-encre-2">Pas de photo</div>
              )}
              <div className="min-w-0">
                <p className="text-sm text-encre-2">Nom</p>
                <p className="break-words text-2xl font-extrabold leading-tight">{nom}</p>
                {prenoms && (<><p className="mt-1 text-sm text-encre-2">Prénoms</p><p className="break-words text-xl font-bold leading-tight">{prenoms}</p></>)}
                <p className="nombres mt-1 text-encre-2">{e.matricule} · {e.car ?? 'Aucun car'}</p>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <PastilleStatut statut={e.statut} label={STATUT_LABEL[e.statut]} />
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-trait pt-3">
              {[['Montant total', e.montant_du], ['Déjà payé', e.total_paye], ['Reste à payer', e.solde]].map(([k, v]) => (
                <div key={k as string}>
                  <dt className="text-xs text-encre-2">{k}</dt>
                  <dd className="nombres text-lg font-extrabold leading-tight">{fcfa(v as number)}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="text-xl font-bold">{r.matricule_lu ? `Matricule ${r.matricule_lu}` : 'Personne non reconnue'}</p>
        )}
        {r.detail && <p className="mt-3 font-semibold">{r.detail}</p>}
        {r.doublon && <p className="mt-3 rounded-xl bg-alerte-clair px-3 py-2 font-bold text-alerte-texte">Déjà scanné il y a moins d’une minute.</p>}
      </div>
    </div>
  );
}
