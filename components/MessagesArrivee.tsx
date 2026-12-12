'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Btn, Carte } from '@/components/ui';
import { api } from '@/lib/client';

type Msg = { id: number; car: string; arret: string; ligne: string; cree_le: string; mon_car: boolean };
const CLE = 'cc_msg_vu';

/**
 * Messages « le car est arrivé à l'arrêt … » pour les étudiants de la ligne.
 * Interrogé toutes les 15 s tant que l'application est ouverte ; notification du navigateur si autorisée.
 */
export default function MessagesArrivee() {
  const [liste, setListe] = useState<Msg[]>([]);
  const [nouveaux, setNouveaux] = useState(0);
  const [permission, setPermission] = useState<NotificationPermission | 'indispo'>('indispo');
  const dernier = useRef(0);
  const premier = useRef(true);

  const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const charger = useCallback(async () => {
    try {
      const vu = Number(localStorage.getItem(CLE) || 0);
      const r = await api<{ messages: Msg[] }>(`/api/etudiant/messages?apres=0`, { delai: 8000 });
      const nv = r.messages.filter((m) => m.id > Math.max(vu, dernier.current));
      setListe(r.messages);
      if (!premier.current && nv.length && 'Notification' in window && Notification.permission === 'granted') {
        const m = nv[0];
        new Notification(`${m.car} est arrivé`, { body: `Arrêt « ${m.arret} » · ligne ${m.ligne} · ${heure(m.cree_le)}`, icon: '/icons/icon-192.png', tag: `car-${m.id}` });
      }
      if (r.messages.length) dernier.current = Math.max(dernier.current, r.messages[0].id);
      setNouveaux(r.messages.filter((m) => m.id > vu).length);
      premier.current = false;
    } catch { /* réseau indisponible : on garde la liste */ }
  }, []);

  useEffect(() => {
    if ('Notification' in window) setPermission(Notification.permission);
    charger();
    const t = setInterval(() => document.visibilityState === 'visible' && charger(), 15000);
    return () => clearInterval(t);
  }, [charger]);

  function vuTout() {
    if (liste.length) { try { localStorage.setItem(CLE, String(liste[0].id)); } catch { /* ignoré */ } }
    setNouveaux(0);
  }
  async function activer() {
    if ('Notification' in window) setPermission(await Notification.requestPermission());
  }

  if (!liste.length && permission !== 'default') return null;
  return (
    <Carte className="mx-5 mb-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-display text-lg font-extrabold">
          🚌 Arrivées des cars {nouveaux > 0 && <span className="ml-1 rounded-full bg-danger px-2 py-0.5 align-middle text-xs text-white">{nouveaux} nouveau{nouveaux > 1 ? 'x' : ''}</span>}
        </p>
        {nouveaux > 0 && <Btn variante="discret" onClick={vuTout}>Marquer comme lu</Btn>}
      </div>
      {liste.length === 0 && <p className="mt-1 text-sm text-encre-2">Aucune arrivée récente. Vous serez prévenu dès qu’un car arrive à un arrêt de votre ligne.</p>}
      <ul className="mt-2 space-y-1.5">
        {liste.slice(0, 4).map((m) => (
          <li key={m.id} className="text-[15px]">
            <strong>{m.car}</strong>{m.mon_car ? ' (votre car)' : ''} est arrivé à l’arrêt « {m.arret} » <span className="text-encre-2">(ligne {m.ligne})</span> <span className="text-encre-2">· {heure(m.cree_le)}</span>
          </li>
        ))}
      </ul>
      {permission === 'default' && <Btn variante="contour" onClick={activer} className="mt-3">Activer les notifications</Btn>}
    </Carte>
  );
}
