import { NextResponse } from "next/server";
import { createSession, sessionCookie } from "../../../lib/auth";
import { ensureDatabase, getSql } from "../../../lib/database";
import { normalizeEmail, verifyPassword } from "../../../lib/security";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string; password?: string };
    const email = normalizeEmail(body.email || "");
    await ensureDatabase();
    const sql = getSql();
    const rows = await sql`SELECT id, password_hash, status FROM users WHERE email = ${email} LIMIT 1`;
    const user = rows[0];
    if (!user || !(await verifyPassword(body.password || "", String(user.passwordHash)))) {
      return NextResponse.json({ error: "E-mail ou senha incorretos." }, { status: 401 });
    }
    if (user.status === "pending") return NextResponse.json({ error: "Confirme seu e-mail antes de entrar." }, { status: 403 });
    if (user.status === "blocked") return NextResponse.json({ error: "Seu acesso foi bloqueado. Fale com o suporte." }, { status: 403 });

    const token = await createSession(String(user.id), request.headers.get("x-forwarded-for")?.split(",")[0], request.headers.get("user-agent") || undefined);
    await sql`UPDATE users SET last_login_at = now(), updated_at = now() WHERE id = ${String(user.id)}`;
    const response = NextResponse.json({ ok: true });
    response.cookies.set(sessionCookie(token));
    return response;
  } catch (error) {
    console.error("login_error", error);
    return NextResponse.json({ error: "Não foi possível entrar agora." }, { status: 500 });
  }
}
