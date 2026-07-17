import { ensureDatabase, getSql } from "./database";
import { createToken, hashToken } from "./security";

export type AccountTokenType = "verify_email" | "reset_password";

export async function issueAccountToken(userId: string, type: AccountTokenType, hours: number) {
  await ensureDatabase();
  const token = createToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
  const sql = getSql();
  await sql`DELETE FROM account_tokens WHERE user_id = ${userId} AND type = ${type} AND used_at IS NULL`;
  await sql`
    INSERT INTO account_tokens (user_id, token_hash, type, expires_at)
    VALUES (${userId}, ${tokenHash}, ${type}, ${expiresAt})
  `;
  return token;
}

export async function consumeAccountToken(token: string, type: AccountTokenType) {
  await ensureDatabase();
  const rows = await getSql()`
    UPDATE account_tokens
    SET used_at = now()
    WHERE token_hash = ${hashToken(token)} AND type = ${type} AND used_at IS NULL AND expires_at > now()
    RETURNING user_id
  `;
  return rows.length ? String(rows[0].userId) : null;
}
