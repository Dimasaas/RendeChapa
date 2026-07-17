import { NextResponse } from "next/server";
import { consumeAccountToken } from "../../../lib/account-tokens";
import { ensureDatabase, getSql } from "../../../lib/database";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string };
    if (!body.token) return NextResponse.json({ error: "Link inválido." }, { status: 400 });
    const userId = await consumeAccountToken(body.token, "verify_email");
    if (!userId) return NextResponse.json({ error: "Este link expirou ou já foi utilizado." }, { status: 400 });
    await ensureDatabase();
    await getSql()`UPDATE users SET status = 'active', email_verified_at = now(), updated_at = now() WHERE id = ${userId} AND status = 'pending'`;
    return NextResponse.json({ ok: true, message: "E-mail confirmado. Agora você já pode entrar." });
  } catch (error) {
    console.error("verify_email_error", error);
    return NextResponse.json({ error: "Não foi possível confirmar o e-mail." }, { status: 500 });
  }
}
