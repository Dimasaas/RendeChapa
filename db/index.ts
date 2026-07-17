import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

let migrationPromise: Promise<void> | null = null;

async function ensureTables(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS \`admins\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`name\` text NOT NULL,
      \`email\` text NOT NULL,
      \`password_hash\` text NOT NULL,
      \`created_at\` text DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS \`admins_email_unique\` ON \`admins\` (\`email\`)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS \`companies\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`name\` text NOT NULL,
      \`cnpj\` text,
      \`email\` text,
      \`phone\` text,
      \`address\` text,
      \`created_at\` text DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS \`companies_cnpj_unique\` ON \`companies\` (\`cnpj\`)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS \`users\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`name\` text NOT NULL,
      \`email\` text NOT NULL,
      \`password_hash\` text NOT NULL,
      \`company_id\` integer REFERENCES \`companies\`(\`id\`),
      \`role\` text DEFAULT 'user' NOT NULL,
      \`status\` text DEFAULT 'pending' NOT NULL,
      \`created_at\` text DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS \`users_email_unique\` ON \`users\` (\`email\`)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS \`sessions\` (
      \`id\` text PRIMARY KEY NOT NULL,
      \`user_id\` integer REFERENCES \`users\`(\`id\`),
      \`admin_id\` integer REFERENCES \`admins\`(\`id\`),
      \`expires_at\` integer NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS \`cutting_plans\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`company_id\` integer NOT NULL REFERENCES \`companies\`(\`id\`),
      \`created_by\` integer REFERENCES \`users\`(\`id\`),
      \`name\` text NOT NULL,
      \`status\` text DEFAULT 'draft' NOT NULL,
      \`material_type\` text,
      \`sheet_width\` integer,
      \`sheet_height\` integer,
      \`notes\` text,
      \`created_at\` text DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS \`cut_pieces\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`plan_id\` integer NOT NULL REFERENCES \`cutting_plans\`(\`id\`),
      \`label\` text,
      \`width\` integer NOT NULL,
      \`height\` integer NOT NULL,
      \`quantity\` integer DEFAULT 1 NOT NULL,
      \`sort_order\` integer DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS \`subscription_plans\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`name\` text NOT NULL,
      \`duration_days\` integer NOT NULL,
      \`price_reais\` integer NOT NULL,
      \`description\` text,
      \`is_active\` integer DEFAULT 1 NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS \`company_subscriptions\` (
      \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      \`company_id\` integer NOT NULL REFERENCES \`companies\`(\`id\`),
      \`plan_id\` integer NOT NULL REFERENCES \`subscription_plans\`(\`id\`),
      \`starts_at\` text NOT NULL,
      \`expires_at\` text NOT NULL,
      \`status\` text DEFAULT 'active' NOT NULL,
      \`created_at\` text DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
  ]);

  // Migration: add role column if it doesn't exist (for pre-existing DBs)
  try {
    await db.prepare(`ALTER TABLE \`users\` ADD COLUMN \`role\` text DEFAULT 'user' NOT NULL`).run();
  } catch {
    // Column already exists — safe to ignore
  }

  // Seed default subscription plans if none exist
  const existingPlans = await db.prepare(`SELECT COUNT(*) as cnt FROM \`subscription_plans\``).first<{ cnt: number }>();
  if (!existingPlans || existingPlans.cnt === 0) {
    await db.batch([
      db.prepare(`INSERT INTO \`subscription_plans\` (\`name\`, \`duration_days\`, \`price_reais\`, \`description\`) VALUES (?, ?, ?, ?)`)
        .bind('30 Dias', 30, 9900, 'Acesso completo à ferramenta de corte por 30 dias'),
      db.prepare(`INSERT INTO \`subscription_plans\` (\`name\`, \`duration_days\`, \`price_reais\`, \`description\`) VALUES (?, ?, ?, ?)`)
        .bind('6 Meses', 180, 49900, 'Acesso completo à ferramenta de corte por 6 meses — economize 15%'),
      db.prepare(`INSERT INTO \`subscription_plans\` (\`name\`, \`duration_days\`, \`price_reais\`, \`description\`) VALUES (?, ?, ?, ?)`)
        .bind('1 Ano', 365, 89900, 'Acesso completo à ferramenta de corte por 1 ano — melhor custo-benefício'),
    ]);
    console.log("Seed: Planos de assinatura criados (30d / 6m / 1 ano).");
  }

  console.log("Banco de dados local inicializado com sucesso.");
}

export async function getDb() {
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Set the `d1` field in .openai/hosting.json to `DB` or let your control plane inject the real binding values before using the database."
    );
  }

  if (!migrationPromise) {
    migrationPromise = ensureTables(env.DB).catch((err) => {
      migrationPromise = null;
      throw err;
    });
  }

  await migrationPromise;

  return drizzle(env.DB, { schema });
}
