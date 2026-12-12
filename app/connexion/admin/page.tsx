import { redirect } from 'next/navigation';
import { ACCUEIL, sessionCourante } from '@/lib/session';
import FormulaireConnexion from '../FormulaireConnexion';

// Page non référencée : l'accès au personnel n'est pas annoncé sur la page de connexion des étudiants.
export const metadata = { title: 'Connexion Administration', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function ConnexionAdministration() {
  const s = await sessionCourante();
  if (s) redirect(ACCUEIL[s.role]);
  return <FormulaireConnexion espace="admin" />;
}
