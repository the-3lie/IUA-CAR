'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Btn, Champ, Message } from '@/components/ui';
import { Marque } from '@/components/Marque';
import BoutonTheme from '@/components/BoutonTheme';
import { api, ErreurApi } from '@/lib/client';

export type Espace = 'etudiant' | 'admin' | 'controleur' | 'chauffeur';

const TEXTES: Record<Espace, { titre: string; accroche: string; detail: string }> = {
  etudiant: {
    titre: 'Connexion',
    accroche: 'Montez dans le car avec votre QR, rien d’autre.',
    detail: 'Le contrôleur scanne, le résultat s’affiche en une seconde : en règle, à vérifier ou non inscrit.',
  },
  admin: {
    titre: 'Espace administration',
    accroche: 'Pilotez les paiements, les lignes et les cars.',
    detail: 'Import des étudiants, suivi des cars en direct, rapports et comptes du personnel.',
  },
  controleur: {
    titre: 'Espace contrôleur',
    accroche: 'Scannez, vérifiez, c’est tout.',
    detail: 'Contrôle des cartes et des QR codes, même sans réseau.',
  },
  chauffeur: {
    titre: 'Espace chauffeur',
    accroche: 'Partagez la position du car, scannez les étudiants.',
    detail: 'Signalez un retard ou un incident en un geste.',
  },
};

export default function FormulaireConnexion({ espace = 'etudiant' }: { espace?: Espace }) {
  const t = TEXTES[espace];
  const [identifiant, setIdentifiant] = useState('');
  const [mdp, setMdp] = useState('');
  const [voir, setVoir] = useState(false);
  const [erreur, setErreur] = useState<ErreurApi | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      const r = await api<{ redirection: string }>('/api/auth/connexion', {
        corps: { identifiant, mot_de_passe: mdp, espace },
      });
      window.location.href = r.redirection;
    } catch (err) {
      setErreur(err as ErreurApi);
      setEnvoi(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-profond p-12 text-white lg:flex">
        {/* Illustration en arrière-plan : le car quitte l'IUA pour la route */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/fond-connexion.jpg" alt="Un car quitte l’Institut Universitaire d’Abidjan pour la route" className="absolute inset-0 size-full object-cover object-top" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-profond via-profond/80 to-transparent" />
        <div aria-hidden className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-profond/70 to-transparent" />
        <div className="relative z-10 flex items-center justify-between">
          <Marque clair />
          <BoutonTheme sur="bleu" />
        </div>
        <div className="relative z-10 space-y-8">
          <div className="max-w-md">
            <p className="font-display text-4xl font-extrabold leading-[1.05] xl:text-5xl">{t.accroche}</p>
            <p className="mt-4 text-lg text-white/80">{t.detail}</p>
          </div>
          <div className="livree h-3 w-full rounded-full" />
        </div>
      </aside>

      <section className="flex flex-col">
        <div className="flex items-center justify-between bg-profond px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))] lg:hidden">
          <Marque clair />
          <BoutonTheme sur="bleu" />
        </div>
        <div className="livree h-2 lg:hidden" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/illustration-depart.png" alt="Un car quitte l’Institut Universitaire d’Abidjan pour la route" className="mx-5 mt-5 rounded-2xl shadow-md lg:hidden" />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-8">
          <h1 className="font-display text-3xl font-extrabold">{t.titre}</h1>


          <form onSubmit={soumettre} className="mt-8 space-y-4">
            <Champ
              label={espace === 'etudiant' ? 'Matricule' : 'Identifiant'}
              value={identifiant}
              onChange={(e) => setIdentifiant(e.target.value)}
              autoComplete="username"
              autoCapitalize="characters"
              inputMode="text"
              required
            />
            <div>
              <Champ
                label="Mot de passe"
                type={voir ? 'text' : 'password'}
                value={mdp}
                onChange={(e) => setMdp(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button type="button" onClick={() => setVoir(!voir)} className="mt-1.5 text-sm font-semibold text-encre-2 underline underline-offset-4">
                {voir ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              </button>
            </div>

            {erreur && (
              <Message>
                {erreur.message}
                {erreur.code === 'non_active' && (
                  <>
                    {' '}<Link href="/activation" className="underline">Activer mon compte</Link>
                  </>
                )}
              </Message>
            )}

            <Btn type="submit" variante="jaune" grand chargement={envoi} className="w-full">Se connecter</Btn>
          </form>

          {espace === 'etudiant' ? (
            <div className="mt-8 rounded-xl border border-trait bg-surface p-4">
              <p className="font-semibold">Première connexion ?</p>
              <p className="mt-1 text-[15px] text-encre-2">
                Votre matricule doit figurer sur la liste des étudiants ayant payé le car.
              </p>
              <Link href="/activation" className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                Activer mon compte
              </Link>
              <p className="mt-2 text-sm text-encre-2">Mot de passe oublié : demandez sa réinitialisation à l’administration.</p>
            </div>
          ) : (
            <p className="mt-8 text-sm text-encre-2">
              {espace === 'admin' ? 'Accès réservé à l’administration.' : 'Votre compte est créé par l’administration. Mot de passe oublié : demandez sa réinitialisation.'}
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
