import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../lib/auth";
import {
  BillingConfigurationError,
  isTrustedAppRequest,
  mercadoPagoPayment,
  processMercadoPagoPayment,
} from "../../../lib/billing";
import { ensureDatabase, getSql } from "../../../lib/database";

export async function POST(request: Request) {
  try {
    if (!isTrustedAppRequest(request)) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
    const body = await request.json() as { paymentId?: string | number };
    const paymentId = body.paymentId == null ? "" : String(body.paymentId);
    if (!/^\d+$/.test(paymentId)) return NextResponse.json({ error: "Pagamento inválido." }, { status: 400 });

    const payment = await mercadoPagoPayment().get({ id: paymentId });
    const externalReference = payment.external_reference?.trim() || "";
    await ensureDatabase();
    const orders = await getSql()`
      SELECT id
      FROM billing_orders
      WHERE external_reference = ${externalReference} AND user_id = ${user.id}
      LIMIT 1
    `;
    if (!orders.length) return NextResponse.json({ error: "Pagamento não encontrado." }, { status: 404 });
    const result = await processMercadoPagoPayment(payment);
    return NextResponse.json({
      status: result.status,
      active: user.role === "superadmin" || Boolean(result.accessExpiresAt && result.accessExpiresAt.getTime() > Date.now()),
      expiresAt: result.accessExpiresAt?.toISOString() || null,
    });
  } catch (error) {
    if (error instanceof BillingConfigurationError) {
      return NextResponse.json({ error: "O pagamento ainda está sendo configurado." }, { status: 503 });
    }
    console.error("billing_sync_error", error);
    return NextResponse.json({ error: "Não foi possível confirmar o pagamento agora." }, { status: 500 });
  }
}
