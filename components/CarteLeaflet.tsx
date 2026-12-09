'use client';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui';

export type Marqueur = {
  id: string; lat: number; lng: number; etiquette: string; couleur: string;
  sombre?: boolean; precision?: number | null; moi?: boolean;
};

/** Leaflet est chargé à la demande depuis un CDN : aucune dépendance à installer, et la carte n'alourdit pas les autres écrans. */
const BASE = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4';
let promesse: Promise<any> | null = null;
function chargerLeaflet(): Promise<any> {
  const w = window as any;
  if (w.L) return Promise.resolve(w.L);
  if (promesse) return promesse;
  promesse = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-leaflet]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = `${BASE}/leaflet.css`; l.setAttribute('data-leaflet', '1');
      document.head.appendChild(l);
    }
    const s = document.createElement('script');
    s.src = `${BASE}/leaflet.js`; s.async = true;
    s.onload = () => resolve((window as any).L);
    s.onerror = () => { promesse = null; reject(new Error('Carte indisponible')); };
    document.head.appendChild(s);
  });
  return promesse;
}

const echapper = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const ABIDJAN: [number, number] = [5.3484, -4.0305];

export default function CarteLeaflet({
  marqueurs, focus, suivre, className,
}: { marqueurs: Marqueur[]; focus?: string | null; suivre?: boolean; className?: string }) {
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<any>(null);
  const reperes = useRef(new Map<string, { m: any; c: any | null }>());
  const dernierIds = useRef('');
  const [etat, setEtat] = useState<'chargement' | 'pret' | 'erreur'>('chargement');

  useEffect(() => {
    let mort = false;
    chargerLeaflet().then((L) => {
      if (mort || !conteneur.current) return;
      const m = L.map(conteneur.current).setView(ABIDJAN, 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      carte.current = m;
      setEtat('pret');
      setTimeout(() => m.invalidateSize(), 50);
    }).catch(() => !mort && setEtat('erreur'));
    return () => {
      mort = true;
      carte.current?.remove();
      carte.current = null;
      reperes.current.clear();
      dernierIds.current = '';
    };
  }, []);

  useEffect(() => {
    if (etat !== 'pret' || !carte.current) return;
    const L = (window as any).L;
    const m = carte.current;
    const vus = new Set<string>();
    for (const q of marqueurs) {
      vus.add(q.id);
      const icone = L.divIcon({
        className: 'cc-marq', iconSize: [0, 0],
        html: `<div class="cc-marq-in${q.sombre ? ' sombre' : ''}${q.moi ? ' moi' : ''}" style="background:${q.couleur}"><span>${echapper(q.etiquette)}</span></div>`,
      });
      const ex = reperes.current.get(q.id);
      if (ex) {
        ex.m.setLatLng([q.lat, q.lng]).setIcon(icone);
        if (ex.c) { ex.c.setLatLng([q.lat, q.lng]); if (q.precision) ex.c.setRadius(q.precision); }
      } else {
        const mk = L.marker([q.lat, q.lng], { icon: icone, zIndexOffset: q.moi ? 1000 : 0 }).addTo(m);
        const c = q.precision
          ? L.circle([q.lat, q.lng], { radius: q.precision, color: q.couleur, weight: 1, fillOpacity: 0.08 }).addTo(m)
          : null;
        reperes.current.set(q.id, { m: mk, c });
      }
    }
    for (const [id, r] of reperes.current) {
      if (!vus.has(id)) { r.m.remove(); r.c?.remove(); reperes.current.delete(id); }
    }
    const cle = [...vus].sort().join('|');
    if (cle !== dernierIds.current && marqueurs.length) {
      dernierIds.current = cle;
      if (marqueurs.length === 1) m.setView([marqueurs[0].lat, marqueurs[0].lng], 16);
      else m.fitBounds(L.latLngBounds(marqueurs.map((q) => [q.lat, q.lng])), { padding: [50, 50], maxZoom: 16 });
    } else if (suivre && marqueurs.length === 1) {
      m.panTo([marqueurs[0].lat, marqueurs[0].lng]);
    }
  }, [marqueurs, etat, suivre]);

  useEffect(() => {
    if (etat !== 'pret' || !focus) return;
    const r = reperes.current.get(focus);
    if (r) carte.current.setView(r.m.getLatLng(), 16);
  }, [focus, etat]);

  return (
    <div className={cx('relative overflow-hidden rounded-2xl border border-trait bg-fond', className)}>
      <div ref={conteneur} className="absolute inset-0" />
      {etat === 'chargement' && <p className="absolute inset-0 grid place-items-center text-encre-2">Chargement de la carte…</p>}
      {etat === 'erreur' && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-encre-2">
          Carte indisponible (connexion réseau requise). Les positions restent enregistrées.
        </p>
      )}
    </div>
  );
}
