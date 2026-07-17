import AdminPanel from "../components/admin-panel";
import LogoutButton from "../components/logout-button";
import SiteHeader from "../components/site-header";
import { requireRole } from "../lib/auth";
import { ensureDatabase, getSql } from "../lib/database";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const currentUser = await requireRole(["superadmin"]);
  await ensureDatabase();
  const sql = getSql();
  const [users, totals] = await Promise.all([
    sql`SELECT id, name, email, role, status, email_verified_at, last_login_at, created_at FROM users ORDER BY created_at DESC`,
    sql`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'active')::int AS active, count(*) FILTER (WHERE status = 'blocked')::int AS blocked, count(*) FILTER (WHERE created_at >= date_trunc('month', now()))::int AS new_this_month FROM users`,
  ]);
  const iso = (value: unknown) => value instanceof Date ? value.toISOString() : value ? new Date(String(value)).toISOString() : null;
  const serializedUsers = users.map((user) => ({ ...user, emailVerifiedAt: iso(user.emailVerifiedAt), lastLoginAt: iso(user.lastLoginAt), createdAt: iso(user.createdAt) || new Date().toISOString() }));
  return <div className="admin-shell"><SiteHeader user={currentUser} compact /><main className="admin-main"><AdminPanel currentUserId={currentUser.id} initialUsers={serializedUsers as never[]} initialTotals={totals[0] as never} /></main><div className="admin-logout"><LogoutButton /></div></div>;
}
