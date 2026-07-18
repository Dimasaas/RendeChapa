import { NextResponse } from "next/server";
import { issueAccountToken } from "../../../lib/account-tokens";
import { ensureDatabase, getSql } from "../../../lib/database";
import { sendVerificationEmail } from "../../../lib/mail";
import { hashPassword, normalizeEmail, validatePassword } from "../../../lib/security";
import { getAppBaseUrl } from "../../../lib/billing";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { name?: string; email?: string; password?: string; acceptTerms?: boolean };
    const name = body.name?.trim() || "";
    const email = normalizeEmail(body.email || "");
    const password = body.password || "";
    const passwordError = validatePassword(password);
    if (name.length < 2) return NextResponse.json({ error: "Informe seu nome." }, { status: 400 });
    if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
    if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
    if (!body.acceptTerms) return NextResponse.json({ error: "Aceite os termos para continuar." }, { status: 400 });

    await ensureDatabase();
    const sql = getSql();
    const existing = await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`;
    if (existing.length) return NextResponse.json({ error: "Já existe uma conta com este e-mail." }, { status: 409 });

    const passwordHash = await hashPassword(password);
    const inserted = await sql`
      INSERT INTO users (name, email, password_hash, status)
      VALUES (${name}, ${email}, ${passwordHash}, 'pending')
      RETURNING id
    `;
    const token = await issueAccountToken(String(inserted[0].id), "verify_email", 24);
    const actionUrl = `${getAppBaseUrl()}/verificar-email?token=${encodeURIComponent(token)}`;
    const emailSent = await sendVerificationEmail({ to: email, name, actionUrl });
    return NextResponse.json({
      ok: true,
      emailSent,
      message: emailSent ? "Conta criada. Confira seu e-mail para ativá-la." : "Conta criada, mas o serviço de e-mail ainda não está configurado.",
      ...(process.env.NODE_ENV !== "production" && !emailSent ? { developmentUrl: actionUrl } : {}),
    }, { status: 201 });
  } catch (error) {
    console.error("register_error", error);
    return NextResponse.json({ error: "Não foi possível criar a conta agora." }, { status: 500 });
  }
}
