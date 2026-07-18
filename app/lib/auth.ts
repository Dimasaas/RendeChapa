import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ensureDatabase, getSql, toAppUser, type AppUser, type UserRole } from "./database";
import { createToken, hashToken } from "./security";

export const SESSION_COOKIE = "rendechapa_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export async function createSession(userId: string, ipAddress?: string, userAgent?: string) {
  await ensureDatabase();
  const rawToken = createToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE * 1000);
  await getSql()`
    INSERT INTO sessions (user_id, token_hash, expires_at, ip_address, user_agent)
    VALUES (${userId}, ${tokenHash}, ${expiresAt}, ${ipAddress || null}, ${userAgent || null})
  `;
  return rawToken;
}

export async function destroySession(rawToken?: string) {
  if (!rawToken) return;
  await ensureDatabase();
  await getSql()`DELETE FROM sessions WHERE token_hash = ${hashToken(rawToken)}`;
}

export async function getCurrentUser(): Promise<AppUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token || !process.env.DATABASE_URL) return null;
  await ensureDatabase();
  const rows = await getSql()`
    SELECT u.id, u.name, u.email, u.role, u.status, u.email_verified_at, u.last_login_at, u.access_expires_at, u.created_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now() AND u.status = 'active'
    LIMIT 1
  `;
  return rows.length ? toAppUser(rows[0]) : null;
}

export async function requireUser(returnTo = "/painel") {
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?retorno=${encodeURIComponent(returnTo)}`);
  return user;
}

export async function requireRole(roles: UserRole[], returnTo = "/admin") {
  const user = await requireUser(returnTo);
  if (!roles.includes(user.role)) redirect("/painel");
  return user;
}

export function hasActiveAccess(user: AppUser) {
  return user.role === "superadmin" || Boolean(user.accessExpiresAt && user.accessExpiresAt.getTime() > Date.now());
}

export function accessDaysRemaining(user: AppUser) {
  if (user.role === "superadmin") return null;
  if (!user.accessExpiresAt) return 0;
  return Math.max(0, Math.ceil((user.accessExpiresAt.getTime() - Date.now()) / 86_400_000));
}

export async function requirePaidAccess(returnTo = "/ferramenta") {
  const user = await requireUser(returnTo);
  if (!hasActiveAccess(user)) redirect(`/assinar?retorno=${encodeURIComponent(returnTo)}`);
  return user;
}

export function sessionCookie(token: string) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  };
}
