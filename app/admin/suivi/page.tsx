'use client';
import SuiviCars from '@/components/SuiviCars';

export default function Suivi() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-3xl font-extrabold">Suivi des cars en direct</h1>
        <p className="text-encre-2">Chaque chauffeur connecté qui active sa localisation apparaît ici. Actualisation toutes les 10 secondes.</p>
      </div>
      <SuiviCars mode="complet" />
    </div>
  );
}
