import { NextResponse } from "next/server";
import { consumeAccountToken } from "../../../lib/account-tokens";
import { ensureDatabase, getSql } from "../../../lib/database";
import { hashPassword, validatePassword } from "../../../lib/security";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; password?: string };
    const passwordError = validatePassword(body.password || "");
    if (!body.token || passwordError) return NextResponse.json({ error: passwordError || "Link inválido." }, { status: 400 });
    const userId = await consumeAccountToken(body.token, "reset_password");
    if (!userId) return NextResponse.json({ error: "Este link expirou ou já foi utilizado." }, { status: 400 });
    await ensureDatabase();
    const sql = getSql();
    const passwordHash = await hashPassword(body.password || "");
    await sql.begin(async (transaction) => {
      await transaction`UPDATE users SET password_hash = ${passwordHash}, status = 'active', email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = ${userId}`;
      await transaction`DELETE FROM sessions WHERE user_id = ${userId}`;
    });
    return NextResponse.json({ ok: true, message: "Senha atualizada. Sua conta está pronta para uso." });
  } catch (error) {
    console.error("reset_password_error", error);
    return NextResponse.json({ error: "Não foi possível redefinir a senha." }, { status: 500 });
  }
}
