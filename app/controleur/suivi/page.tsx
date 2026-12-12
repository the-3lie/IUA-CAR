'use client';
import Link from 'next/link';
import SuiviCars from '@/components/SuiviCars';
import { Marque } from '@/components/Marque';
import BoutonTheme from '@/components/BoutonTheme';

export default function SuiviControleur() {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-4 pb-10">
      <header className="flex items-center justify-between pb-1 pt-[max(1rem,env(safe-area-inset-top))]">
        <Marque />
        <span className="flex items-center gap-1">
          <BoutonTheme />
          <Link href="/controleur" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Retour au scan</Link>
        </span>
      </header>
      <h1 className="font-display text-3xl font-extrabold">Suivi des cars en direct</h1>
      <SuiviCars mode="complet" />
    </main>
  );
}
