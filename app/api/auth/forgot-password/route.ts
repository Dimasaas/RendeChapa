import { NextResponse } from "next/server";
import { issueAccountToken } from "../../../lib/account-tokens";
import { ensureDatabase, getSql } from "../../../lib/database";
import { sendPasswordResetEmail } from "../../../lib/mail";
import { normalizeEmail } from "../../../lib/security";
import { getAppBaseUrl } from "../../../lib/billing";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string };
    const email = normalizeEmail(body.email || "");
    await ensureDatabase();
    const rows = await getSql()`SELECT id, name FROM users WHERE email = ${email} AND status <> 'blocked' LIMIT 1`;
    if (rows.length) {
      const token = await issueAccountToken(String(rows[0].id), "reset_password", 1);
      await sendPasswordResetEmail({ to: email, name: String(rows[0].name), actionUrl: `${getAppBaseUrl()}/redefinir-senha?token=${encodeURIComponent(token)}` });
    }
    return NextResponse.json({ ok: true, message: "Se a conta existir, enviaremos as instruções para o e-mail informado." });
  } catch (error) {
    console.error("forgot_password_error", error);
    return NextResponse.json({ error: "Não foi possível processar a solicitação." }, { status: 500 });
  }
}
