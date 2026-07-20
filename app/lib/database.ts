import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { hashPassword, normalizeEmail } from "./security";

type SqlValue = string | number | boolean | Date | null | undefined;
export type SqlClient = {
  (strings: TemplateStringsArray, ...values: SqlValue[]): Promise<Record<string, unknown>[]>;
  begin<T>(callback: (transaction: SqlClient) => Promise<T>): Promise<T>;
  json(value: unknown): string;
};

declare global {
  var rendechapaPool: Pool | undefined;
  var rendechapaSql: SqlClient | undefined;
  var rendechapaDbReady: Promise<void> | undefined;
}

export const USER_ROLES = ["user", "subscriber", "admin", "superadmin"] as const;
export type UserRole = (typeof USER_ROLES)[number];
export type UserStatus = "pending" | "active" | "blocked";

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && USER_ROLES.includes(value as UserRole);
}

export type AppUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  accessExpiresAt: Date | null;
  createdAt: Date;
};

function camelCaseRow(row: QueryResultRow) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]));
}

function createSqlClient(executor: Pool | PoolClient): SqlClient {
  const query = (async (strings: TemplateStringsArray, ...values: SqlValue[]) => {
    let text = strings[0];
    for (let index = 0; index < values.length; index += 1) text += `$${index + 1}${strings[index + 1]}`;
    const result = await executor.query(text, values);
    return result.rows.map(camelCaseRow);
  }) as SqlClient;
  query.json = (value: unknown) => JSON.stringify(value);
  query.begin = async <T,>(callback: (transaction: SqlClient) => Promise<T>) => {
    if (!(executor instanceof Pool)) throw new Error("Nested transactions are not supported.");
    const connection = await executor.connect();
    try {
      await connection.query("BEGIN");
      const result = await callback(createSqlClient(connection));
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  };
  return query;
}

function client() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL não configurada.");
  if (!globalThis.rendechapaPool) {
    globalThis.rendechapaPool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  if (!globalThis.rendechapaSql) globalThis.rendechapaSql = createSqlClient(globalThis.rendechapaPool);
  return globalThis.rendechapaSql;
}

export function getSql() {
  return client();
}

async function initialize() {
  const sql = client();
  await sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`;
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      email text NOT NULL UNIQUE,
      password_hash text NOT NULL,
      role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'subscriber', 'admin', 'superadmin')),
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'blocked')),
      email_verified_at timestamptz,
      last_login_at timestamptz,
      access_expires_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS access_expires_at timestamptz`;
  await sql`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'users'::regclass
          AND conname = 'users_role_check'
          AND pg_get_constraintdef(oid) LIKE '%subscriber%'
      ) THEN
        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
        ALTER TABLE users ADD CONSTRAINT users_role_check
          CHECK (role IN ('user', 'subscriber', 'admin', 'superadmin'));
      END IF;
    END $$
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash text NOT NULL UNIQUE,
      expires_at timestamptz NOT NULL,
      ip_address text,
      user_agent text,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS account_tokens (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash text NOT NULL UNIQUE,
      type text NOT NULL CHECK (type IN ('verify_email', 'reset_password')),
      expires_at timestamptz NOT NULL,
      used_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id bigserial PRIMARY KEY,
      actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      action text NOT NULL,
      target_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS billing_orders (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      amount_cents integer NOT NULL CHECK (amount_cents > 0),
      currency text NOT NULL CHECK (currency = 'BRL'),
      duration_days integer NOT NULL CHECK (duration_days > 0),
      status text NOT NULL DEFAULT 'created' CHECK (status IN (
        'created', 'preference_created', 'pending', 'approved', 'authorized',
        'in_process', 'in_mediation', 'rejected', 'cancelled', 'expired',
        'refunded', 'charged_back', 'error', 'quarantined'
      )),
      external_reference text NOT NULL UNIQUE,
      provider_preference_id text UNIQUE,
      checkout_url text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS billing_payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id uuid NOT NULL REFERENCES billing_orders(id) ON DELETE RESTRICT,
      provider_payment_id text NOT NULL UNIQUE,
      status text NOT NULL CHECK (status IN (
        'pending', 'approved', 'authorized', 'in_process', 'in_mediation',
        'rejected', 'cancelled', 'refunded', 'charged_back', 'quarantined'
      )),
      status_detail text,
      amount_cents integer NOT NULL,
      currency text NOT NULL,
      collector_id text,
      live_mode boolean,
      approved_at timestamptz,
      raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS access_grants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      order_id uuid NOT NULL UNIQUE REFERENCES billing_orders(id) ON DELETE RESTRICT,
      payment_id uuid NOT NULL UNIQUE REFERENCES billing_payments(id) ON DELETE RESTRICT,
      starts_at timestamptz NOT NULL,
      ends_at timestamptz NOT NULL,
      revoked_at timestamptz,
      revocation_reason text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CHECK (ends_at > starts_at)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS webhook_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      provider text NOT NULL DEFAULT 'mercado_pago',
      deduplication_key text NOT NULL UNIQUE,
      provider_event_id text,
      resource_id text NOT NULL,
      event_type text NOT NULL,
      payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      attempts integer NOT NULL DEFAULT 0,
      processed_at timestamptz,
      last_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id)`;
  await sql`CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at)`;
  await sql`CREATE INDEX IF NOT EXISTS account_tokens_lookup_idx ON account_tokens(token_hash, type)`;
  await sql`CREATE INDEX IF NOT EXISTS users_created_at_idx ON users(created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS billing_orders_user_id_idx ON billing_orders(user_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS billing_orders_status_idx ON billing_orders(status, updated_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS billing_payments_order_id_idx ON billing_payments(order_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS access_grants_user_id_idx ON access_grants(user_id, ends_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS webhook_events_pending_idx ON webhook_events(processed_at, created_at)`;
  await sql`
    UPDATE users u
    SET role = 'subscriber', updated_at = now()
    WHERE u.role = 'user'
      AND EXISTS (
        SELECT 1
        FROM access_grants g
        JOIN billing_payments p ON p.id = g.payment_id
        WHERE g.user_id = u.id
          AND g.revoked_at IS NULL
          AND p.status = 'approved'
      )
  `;
  await sql`
    UPDATE users
    SET access_expires_at = now() + interval '30 days', updated_at = now()
    WHERE role = 'subscriber' AND access_expires_at IS NULL
  `;

  const adminEmail = normalizeEmail(process.env.SUPERADMIN_EMAIL || "comercial@rendechapa.com.br");
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  if (adminPassword) {
    const existing = await sql`SELECT id FROM users WHERE email = ${adminEmail} LIMIT 1`;
    if (!existing.length) {
      const passwordHash = await hashPassword(adminPassword);
      await sql`
        INSERT INTO users (name, email, password_hash, role, status, email_verified_at)
        VALUES ('Administrador RendeChapa', ${adminEmail}, ${passwordHash}, 'superadmin', 'active', now())
      `;
    }
  }
}

export async function ensureDatabase() {
  if (!globalThis.rendechapaDbReady) globalThis.rendechapaDbReady = initialize();
  return globalThis.rendechapaDbReady;
}

export function toAppUser(row: Record<string, unknown>): AppUser {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role: row.role as UserRole,
    status: row.status as UserStatus,
    emailVerifiedAt: row.emailVerifiedAt ? new Date(String(row.emailVerifiedAt)) : null,
    lastLoginAt: row.lastLoginAt ? new Date(String(row.lastLoginAt)) : null,
    accessExpiresAt: row.accessExpiresAt ? new Date(String(row.accessExpiresAt)) : null,
    createdAt: new Date(String(row.createdAt)),
  };
}
