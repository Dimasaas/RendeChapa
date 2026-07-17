import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { hashPassword, normalizeEmail } from "./security";

type SqlValue = string | number | boolean | Date | null | undefined;
type SqlClient = {
  (strings: TemplateStringsArray, ...values: SqlValue[]): Promise<Record<string, unknown>[]>;
  begin<T>(callback: (transaction: SqlClient) => Promise<T>): Promise<T>;
  json(value: unknown): string;
};

declare global {
  var rendechapaPool: Pool | undefined;
  var rendechapaSql: SqlClient | undefined;
  var rendechapaDbReady: Promise<void> | undefined;
}

export type UserRole = "user" | "admin" | "superadmin";
export type UserStatus = "pending" | "active" | "blocked";

export type AppUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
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
      role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'superadmin')),
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'blocked')),
      email_verified_at timestamptz,
      last_login_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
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
  await sql`CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id)`;
  await sql`CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at)`;
  await sql`CREATE INDEX IF NOT EXISTS account_tokens_lookup_idx ON account_tokens(token_hash, type)`;
  await sql`CREATE INDEX IF NOT EXISTS users_created_at_idx ON users(created_at DESC)`;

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
    createdAt: new Date(String(row.createdAt)),
  };
}
