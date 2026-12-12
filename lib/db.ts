import { neon } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';
import { ConfigError } from './errors';

export type Row = Record<string, any>;

type Client = ReturnType<typeof neon>;
let client: Client | null = null;
let prete: Promise<void> | null = null;

function getClient(): Client {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new ConfigError('DATABASE_URL est manquante (voir .env.example).');
    client = neon(url);
  }
  return client;
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Une erreur SQL (code SQLSTATE) n'est pas réessayée ; une erreur réseau/réveil de Neon, oui. */
function estErreurSql(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code);
}

/** Neon met la base en veille : la première requête peut échouer ou être lente. On réessaie proprement. */
async function avecReessai<T>(fn: () => Promise<T>): Promise<T> {
  const delais = [500, 1200, 2500, 4000];
  let derniere: unknown;
  for (let i = 0; i <= delais.length; i++) {
    try {
      return await fn();
    } catch (e) {
      derniere = e;
      if (estErreurSql(e) || e instanceof ConfigError || i === delais.length) break;
      await attendre(delais[i]);
    }
  }
  throw derniere;
}

const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS utilisateurs (
    id SERIAL PRIMARY KEY,
    identifiant TEXT NOT NULL UNIQUE,
    nom TEXT NOT NULL,
    mot_de_passe_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','controleur')),
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS cars (
    id SERIAL PRIMARY KEY,
    nom TEXT NOT NULL UNIQUE
  )`,
  `CREATE TABLE IF NOT EXISTS etudiants (
    id SERIAL PRIMARY KEY,
    matricule TEXT NOT NULL UNIQUE,
    nom TEXT NOT NULL,
    nom_normalise TEXT NOT NULL,
    car_id INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    montant_du DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_paye DOUBLE PRECISION NOT NULL DEFAULT 0,
    solde DOUBLE PRECISION NOT NULL DEFAULT 0,
    modalites TEXT,
    jeton_qr TEXT NOT NULL UNIQUE,
    code_activation TEXT,
    mot_de_passe_hash TEXT,
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    date_activation TIMESTAMPTZ,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
    maj_le TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_etudiants_car ON etudiants(car_id)`,
  `CREATE INDEX IF NOT EXISTS idx_etudiants_nom ON etudiants(nom_normalise)`,
  `CREATE TABLE IF NOT EXISTS passages (
    id BIGSERIAL PRIMARY KEY,
    etudiant_id INTEGER REFERENCES etudiants(id) ON DELETE SET NULL,
    nom_saisi TEXT,
    car_id INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK (type IN ('montee','descente')),
    resultat TEXT NOT NULL CHECK (resultat IN ('en_regle','a_verifier','non_solde','non_inscrit','invalide','desactive')),
    detail TEXT,
    doublon BOOLEAN NOT NULL DEFAULT FALSE,
    annule BOOLEAN NOT NULL DEFAULT FALSE,
    controleur_id INTEGER REFERENCES utilisateurs(id) ON DELETE SET NULL,
    client_uid TEXT UNIQUE,
    horodatage TIMESTAMPTZ NOT NULL DEFAULT now(),
    synchronise_le TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_passages_horodatage ON passages(horodatage DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_passages_etudiant ON passages(etudiant_id, horodatage DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_passages_controleur ON passages(controleur_id, horodatage DESC)`,
  `CREATE TABLE IF NOT EXISTS parametres (
    cle TEXT PRIMARY KEY,
    valeur TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS journal (
    id BIGSERIAL PRIMARY KEY,
    action TEXT NOT NULL,
    utilisateur_id INTEGER,
    utilisateur_nom TEXT,
    detail TEXT,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS tentatives (
    cle TEXT PRIMARY KEY,
    nb INTEGER NOT NULL DEFAULT 0,
    debut TIMESTAMPTZ NOT NULL DEFAULT now(),
    bloque_jusqua TIMESTAMPTZ
  )`,
];

/** Évolutions du schéma pour les bases déjà créées (rôle chauffeur, positions, signalements, photos). Rejouable sans risque. */
const MIGRATIONS: string[] = [
  `ALTER TABLE utilisateurs DROP CONSTRAINT IF EXISTS utilisateurs_role_check`,
  `ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_role_check CHECK (role IN ('admin','controleur','chauffeur'))`,
  `ALTER TABLE etudiants ADD COLUMN IF NOT EXISTS photo TEXT`,
  `CREATE TABLE IF NOT EXISTS positions (
    chauffeur_id INTEGER PRIMARY KEY REFERENCES utilisateurs(id) ON DELETE CASCADE,
    car_id INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    precision_m DOUBLE PRECISION,
    vitesse DOUBLE PRECISION,
    maj_le TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS signalements (
    id BIGSERIAL PRIMARY KEY,
    chauffeur_id INTEGER REFERENCES utilisateurs(id) ON DELETE SET NULL,
    car_id INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK (type IN ('retard','incident')),
    categorie TEXT,
    minutes INTEGER,
    message TEXT,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    statut TEXT NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert','resolu')),
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolu_le TIMESTAMPTZ
  )`,
  // Dernier élément : sert de témoin (s'il existe, tout ce qui précède est en place).
  `CREATE INDEX IF NOT EXISTS idx_signalements_cree ON signalements(cree_le DESC)`,
];

/** Lignes : plusieurs cars peuvent desservir la même ligne. */
const MIGRATIONS_LIGNES: string[] = [
  `CREATE TABLE IF NOT EXISTS lignes (id SERIAL PRIMARY KEY, nom TEXT NOT NULL UNIQUE)`,
  `ALTER TABLE cars ADD COLUMN IF NOT EXISTS ligne_id INTEGER REFERENCES lignes(id) ON DELETE SET NULL`,
  `CREATE INDEX IF NOT EXISTS idx_cars_ligne ON cars(ligne_id)`,
];

/** Tarifs par car (montant annuel + montant exigé à chaque trimestre) et arrêts desservis par plusieurs cars. */
const MIGRATIONS_TARIFS: string[] = [
  `ALTER TABLE cars ADD COLUMN IF NOT EXISTS montant_annuel DOUBLE PRECISION`,
  `ALTER TABLE cars ADD COLUMN IF NOT EXISTS req_t1 DOUBLE PRECISION`,
  `ALTER TABLE cars ADD COLUMN IF NOT EXISTS req_t2 DOUBLE PRECISION`,
  `ALTER TABLE cars ADD COLUMN IF NOT EXISTS req_t3 DOUBLE PRECISION`,
  `ALTER TABLE etudiants ADD COLUMN IF NOT EXISTS req_t1 DOUBLE PRECISION`,
  `ALTER TABLE etudiants ADD COLUMN IF NOT EXISTS req_t2 DOUBLE PRECISION`,
  `ALTER TABLE etudiants ADD COLUMN IF NOT EXISTS req_t3 DOUBLE PRECISION`,
  `CREATE TABLE IF NOT EXISTS car_lignes (
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    ligne_id INTEGER NOT NULL REFERENCES lignes(id) ON DELETE CASCADE,
    PRIMARY KEY (car_id, ligne_id)
  )`,
  `INSERT INTO car_lignes (car_id, ligne_id) SELECT id, ligne_id FROM cars WHERE ligne_id IS NOT NULL ON CONFLICT DO NOTHING`,
  // Dernier élément : témoin de cette migration.
  `CREATE INDEX IF NOT EXISTS idx_car_lignes_ligne ON car_lignes(ligne_id)`,
];

/**
 * Arrêts = points de ramassage d'une ligne (ex. ligne « Yopougon – 2ᵉ pont » → arrêts « Carrefour », « Pharmacie »…).
 * Un car qui dessert une ligne dessert tous ses arrêts. `arrivees_arrets` : un car est arrivé à un arrêt (message aux étudiants).
 */
const MIGRATIONS_ARRETS: string[] = [
  // nettoyage d'une version intermédiaire où les lignes portaient elles-mêmes les coordonnées
  `DROP TABLE IF EXISTS arrivees`,
  `ALTER TABLE lignes DROP COLUMN IF EXISTS par_defaut`,
  `ALTER TABLE lignes DROP COLUMN IF EXISTS lat`,
  `ALTER TABLE lignes DROP COLUMN IF EXISTS lng`,
  `ALTER TABLE lignes DROP COLUMN IF EXISTS rayon_m`,
  `CREATE TABLE IF NOT EXISTS arrets (
    id SERIAL PRIMARY KEY,
    ligne_id INTEGER NOT NULL REFERENCES lignes(id) ON DELETE CASCADE,
    nom TEXT NOT NULL,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    rayon_m INTEGER NOT NULL DEFAULT 100,
    ordre INTEGER NOT NULL DEFAULT 0,
    UNIQUE (ligne_id, nom)
  )`,
  `CREATE TABLE IF NOT EXISTS arrivees_arrets (
    id BIGSERIAL PRIMARY KEY,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    arret_id INTEGER NOT NULL REFERENCES arrets(id) ON DELETE CASCADE,
    mode TEXT NOT NULL DEFAULT 'auto',
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  // Dernier élément : témoin de cette migration.
  `CREATE INDEX IF NOT EXISTS idx_arrivees_arrets ON arrivees_arrets(arret_id, cree_le DESC)`,
];

async function brut<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return avecReessai(() => getClient().query(text, params as any[]) as unknown as Promise<T[]>);
}

async function initialiser(): Promise<void> {
  // La dernière table sert de témoin : si elle existe, tout le schéma est en place.
  const temoin = await brut(`SELECT to_regclass('public.tentatives') AS t`);
  if (!temoin[0]?.t) {
    for (const stmt of SCHEMA) await brut(stmt);
  }
  const migre = await brut(`SELECT to_regclass('public.idx_signalements_cree') AS t`);
  if (!migre[0]?.t) {
    for (const stmt of MIGRATIONS) await brut(stmt);
  }
  const migreLignes = await brut(`SELECT to_regclass('public.idx_cars_ligne') AS t`);
  if (!migreLignes[0]?.t) {
    for (const stmt of MIGRATIONS_LIGNES) await brut(stmt);
  }
  const migreTarifs = await brut(`SELECT to_regclass('public.idx_car_lignes_ligne') AS t`);
  if (!migreTarifs[0]?.t) {
    for (const stmt of MIGRATIONS_TARIFS) await brut(stmt);
  }
  const migreArrets = await brut(`SELECT to_regclass('public.idx_arrivees_arrets') AS t`);
  if (!migreArrets[0]?.t) {
    for (const stmt of MIGRATIONS_ARRETS) await brut(stmt);
  }
  await creerAdmin();
}

/** Crée le compte administrateur initial ; ADMIN_PASSWORD fait foi à chaque démarrage. */
async function creerAdmin(): Promise<void> {
  const identifiant = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const motDePasse = process.env.ADMIN_PASSWORD || '';
  if (!identifiant || !motDePasse) return;
  const rows = await brut(`SELECT id, mot_de_passe_hash FROM utilisateurs WHERE identifiant = $1`, [identifiant]);
  if (rows.length === 0) {
    const hash = await bcrypt.hash(motDePasse, 10);
    await brut(
      `INSERT INTO utilisateurs (identifiant, nom, mot_de_passe_hash, role) VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (identifiant) DO NOTHING`,
      [identifiant, 'Administrateur', hash],
    );
  } else if (!(await bcrypt.compare(motDePasse, rows[0].mot_de_passe_hash))) {
    const hash = await bcrypt.hash(motDePasse, 10);
    await brut(`UPDATE utilisateurs SET mot_de_passe_hash = $1, role = 'admin', actif = TRUE WHERE id = $2`, [hash, rows[0].id]);
  }
}

/** Les tables se créent toutes seules au premier appel (une seule fois par instance serveur). */
export async function assurerSchema(): Promise<void> {
  if (!prete) {
    prete = initialiser().catch(async (e) => {
      // Deux instances qui démarrent en même temps peuvent se marcher dessus : on retente une fois.
      prete = null;
      await attendre(400);
      prete = initialiser();
      try {
        await prete;
      } catch (e2) {
        prete = null;
        throw e2;
      }
      void e;
    });
  }
  return prete;
}

export async function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  await assurerSchema();
  return brut<T>(text, params);
}

/** Gabarit SQL : sql`SELECT * FROM x WHERE id = ${id}` (valeurs toujours paramétrées). */
export async function sql<T = Row>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> {
  let text = '';
  strings.forEach((s, i) => {
    text += s;
    if (i < values.length) text += `$${i + 1}`;
  });
  return query<T>(text, values);
}

/** Début de la journée courante (Abidjan, UTC+0) sous forme d'expression SQL. */
export const DEBUT_JOUR_SQL = `(date_trunc('day', now() AT TIME ZONE 'Africa/Abidjan') AT TIME ZONE 'Africa/Abidjan')`;
