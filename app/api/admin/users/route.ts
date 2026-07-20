import { NextResponse } from "next/server";
import { requireRole } from "../../../lib/auth";
import { issueAccountToken } from "../../../lib/account-tokens";
import { ensureDatabase, getSql, isUserRole, type UserRole, type UserStatus } from "../../../lib/database";
import { sendAccountInviteEmail } from "../../../lib/mail";
import { hashPassword, normalizeEmail, createToken } from "../../../lib/security";
import { getAppBaseUrl, PLAN_DURATION_DAYS } from "../../../lib/billing";

export async function GET() {
  try {
    await requireRole(["superadmin"]);
    await ensureDatabase();
    const sql = getSql();
    const [users, totals] = await Promise.all([
      sql`SELECT id, name, email, role, status, email_verified_at, last_login_at, access_expires_at, (role = 'superadmin' OR access_expires_at > now()) AS access_active, created_at FROM users ORDER BY created_at DESC`,
      sql`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'active' AND (role = 'superadmin' OR access_expires_at > now()))::int AS active_access, count(*) FILTER (WHERE status = 'blocked')::int AS blocked, count(*) FILTER (WHERE created_at >= date_trunc('month', now()))::int AS new_this_month FROM users`,
    ]);
    return NextResponse.json({ users, totals: totals[0] });
  } catch {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 403 });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireRole(["superadmin"]);
    const body = await request.json() as { name?: string; email?: string; role?: UserRole };
    const name = body.name?.trim() || "";
    const email = normalizeEmail(body.email || "");
    const role: UserRole = isUserRole(body.role) ? body.role : "user";
    if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "Preencha nome e e-mail válidos." }, { status: 400 });
    await ensureDatabase();
    const sql = getSql();
    if ((await sql`SELECT id FROM users WHERE email = ${email}`).length) return NextResponse.json({ error: "Já existe uma conta com este e-mail." }, { status: 409 });
    const placeholderHash = await hashPassword(createToken());
    const accessExpiresAt = role === "subscriber" ? new Date(Date.now() + PLAN_DURATION_DAYS * 86_400_000) : null;
    const rows = await sql`
      INSERT INTO users (name, email, password_hash, role, status, access_expires_at)
      VALUES (${name}, ${email}, ${placeholderHash}, ${role}, 'pending', ${accessExpiresAt})
      RETURNING id
    `;
    const userId = String(rows[0].id);
    const token = await issueAccountToken(userId, "reset_password", 48);
    const actionUrl = `${getAppBaseUrl()}/redefinir-senha?token=${encodeURIComponent(token)}`;
    const emailSent = await sendAccountInviteEmail({ to: email, name, actionUrl });
    await sql`INSERT INTO audit_logs (actor_user_id, action, target_user_id, metadata) VALUES (${actor.id}, 'user.created', ${userId}, ${sql.json({ email, role, emailSent, accessExpiresAt })})`;
    const baseMessage = emailSent ? "Conta criada e convite enviado." : "Conta criada. Configure o SMTP para enviar o convite.";
    return NextResponse.json({ ok: true, emailSent, message: accessExpiresAt ? `${baseMessage} Acesso de 30 dias concedido.` : baseMessage }, { status: 201 });
  } catch (error) {
    console.error("admin_create_user_error", error);
    return NextResponse.json({ error: "Não foi possível criar a conta." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireRole(["superadmin"]);
    const body = await request.json() as { userId?: string; status?: UserStatus; role?: UserRole };
    if (!body.userId) return NextResponse.json({ error: "Usuário inválido." }, { status: 400 });
    const userId = body.userId;
    if (userId === actor.id && (body.status === "blocked" || (body.role && body.role !== "superadmin"))) {
      return NextResponse.json({ error: "Você não pode bloquear ou rebaixar sua própria conta." }, { status: 400 });
    }
    await ensureDatabase();
    const sql = getSql();
    const target = await sql`SELECT role, access_expires_at FROM users WHERE id = ${userId} LIMIT 1`;
    if (!target.length) return NextResponse.json({ error: "Conta não encontrada." }, { status: 404 });
    if (target[0].role === "superadmin" && body.role && body.role !== "superadmin") {
      const count = await sql`SELECT count(*)::int AS total FROM users WHERE role = 'superadmin' AND status <> 'blocked'`;
      if (Number(count[0].total) <= 1) return NextResponse.json({ error: "É necessário manter pelo menos um superadmin ativo." }, { status: 400 });
    }
    const status: UserStatus | null = body.status && ["pending", "active", "blocked"].includes(body.status) ? body.status : null;
    const role: UserRole | null = isUserRole(body.role) ? body.role : null;
    if (!status && !role) return NextResponse.json({ error: "Nenhuma alteração válida." }, { status: 400 });
    const currentExpiry = target[0].accessExpiresAt ? new Date(String(target[0].accessExpiresAt)) : null;
    const accessExpiresAt = role === "subscriber" && (!currentExpiry || currentExpiry.getTime() <= Date.now())
      ? new Date(Date.now() + PLAN_DURATION_DAYS * 86_400_000)
      : null;
    await sql.begin(async (transaction) => {
      if (status) await transaction`UPDATE users SET status = ${status}, updated_at = now() WHERE id = ${userId}`;
      if (role && accessExpiresAt) await transaction`UPDATE users SET role = ${role}, access_expires_at = ${accessExpiresAt}, updated_at = now() WHERE id = ${userId}`;
      else if (role) await transaction`UPDATE users SET role = ${role}, updated_at = now() WHERE id = ${userId}`;
      if (status === "blocked") await transaction`DELETE FROM sessions WHERE user_id = ${userId}`;
      await transaction`INSERT INTO audit_logs (actor_user_id, action, target_user_id, metadata) VALUES (${actor.id}, 'user.updated', ${userId}, ${transaction.json({ status, role, accessExpiresAt })})`;
    });
    return NextResponse.json({ ok: true, message: accessExpiresAt ? "Assinante definido e acesso de 30 dias concedido." : "Conta atualizada." });
  } catch (error) {
    console.error("admin_update_user_error", error);
    return NextResponse.json({ error: "Não foi possível atualizar a conta." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await requireRole(["superadmin"]);
    const body = await request.json() as { userId?: string };
    if (!body.userId) return NextResponse.json({ error: "Usuário inválido." }, { status: 400 });
    const userId = body.userId;
    if (userId === actor.id) return NextResponse.json({ error: "Você não pode excluir sua própria conta." }, { status: 400 });
    await ensureDatabase();
    const sql = getSql();
    const target = await sql`SELECT role, email FROM users WHERE id = ${userId} LIMIT 1`;
    if (!target.length) return NextResponse.json({ error: "Conta não encontrada." }, { status: 404 });
    if (target[0].role === "superadmin") {
      const count = await sql`SELECT count(*)::int AS total FROM users WHERE role = 'superadmin'`;
      if (Number(count[0].total) <= 1) return NextResponse.json({ error: "O último superadmin não pode ser excluído." }, { status: 400 });
    }
    await sql.begin(async (transaction) => {
      await transaction`INSERT INTO audit_logs (actor_user_id, action, metadata) VALUES (${actor.id}, 'user.deleted', ${transaction.json({ deletedUserId: userId, email: target[0].email })})`;
      await transaction`DELETE FROM users WHERE id = ${userId}`;
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("admin_delete_user_error", error);
    return NextResponse.json({ error: "Não foi possível excluir a conta." }, { status: 500 });
  }
}
