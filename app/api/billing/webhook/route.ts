import { createHash, randomUUID } from "node:crypto";
import { InvalidWebhookSignatureError, WebhookSignatureValidator } from "mercadopago";
import { NextResponse } from "next/server";
import {
  BillingConfigurationError,
  BillingValidationError,
  mercadoPagoPayment,
  processMercadoPagoPayment,
} from "../../../lib/billing";
import { ensureDatabase, getSql } from "../../../lib/database";

type WebhookBody = {
  id?: string | number;
  action?: string;
  type?: string;
  topic?: string;
  data?: { id?: string | number };
};

export async function POST(request: Request) {
  let eventRowId: string | null = null;
  try {
    const rawBody = await request.text();
    let body: WebhookBody;
    try {
      body = JSON.parse(rawBody) as WebhookBody;
    } catch {
      return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
    }

    const requestUrl = new URL(request.url);
    const dataId = requestUrl.searchParams.get("data.id") || (body.data?.id == null ? "" : String(body.data.id));
    const eventType = body.type || body.topic || "unknown";
    if (eventType !== "payment") return NextResponse.json({ ok: true, ignored: true });
    if (!dataId || !/^\d+$/.test(dataId)) return NextResponse.json({ error: "Pagamento inválido." }, { status: 400 });

    const webhookSecret = process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim();
    if (!webhookSecret && process.env.NODE_ENV === "production") {
      throw new BillingConfigurationError("Segredo do webhook não configurado.");
    }
    if (webhookSecret) {
      WebhookSignatureValidator.validate({
        xSignature: request.headers.get("x-signature"),
        xRequestId: request.headers.get("x-request-id"),
        dataId,
        secret: webhookSecret,
        toleranceSeconds: 300,
      });
    }

    await ensureDatabase();
    const sql = getSql();
    const requestId = request.headers.get("x-request-id");
    const providerEventId = body.id == null ? null : String(body.id);
    const fallbackKey = createHash("sha256").update(`${rawBody}:${dataId}`).digest("hex");
    const deduplicationKey = requestId || providerEventId || fallbackKey || randomUUID();
    const payload = sql.json({ id: body.id, action: body.action, type: eventType, data: body.data });
    const events = await sql`
      INSERT INTO webhook_events (deduplication_key, provider_event_id, resource_id, event_type, payload, attempts)
      VALUES (${deduplicationKey}, ${providerEventId}, ${dataId}, ${eventType}, ${payload}, 1)
      ON CONFLICT (deduplication_key) DO UPDATE SET
        attempts = webhook_events.attempts + 1,
        updated_at = now()
      RETURNING id, processed_at
    `;
    eventRowId = String(events[0].id);
    if (events[0].processedAt) return NextResponse.json({ ok: true, duplicate: true });

    const payment = await mercadoPagoPayment().get({ id: dataId });
    await processMercadoPagoPayment(payment);
    await sql`UPDATE webhook_events SET processed_at = now(), last_error = NULL, updated_at = now() WHERE id = ${eventRowId}`;
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InvalidWebhookSignatureError) {
      console.warn("billing_webhook_invalid_signature", { reason: error.reason, requestId: error.requestId });
      return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
    }
    if (error instanceof BillingConfigurationError) {
      console.error("billing_webhook_configuration_error", error.message);
      return NextResponse.json({ error: "Webhook indisponível." }, { status: 503 });
    }
    if (error instanceof BillingValidationError) {
      if (eventRowId) {
        const sql = getSql();
        await sql`UPDATE webhook_events SET processed_at = now(), last_error = ${error.message}, updated_at = now() WHERE id = ${eventRowId}`;
      }
      console.warn("billing_webhook_validation_error", error.message);
      return NextResponse.json({ ok: true, quarantined: true });
    }
    if (eventRowId) {
      try {
        await getSql()`UPDATE webhook_events SET last_error = ${error instanceof Error ? error.message.slice(0, 500) : "unknown"}, updated_at = now() WHERE id = ${eventRowId}`;
      } catch {}
    }
    console.error("billing_webhook_error", error);
    return NextResponse.json({ error: "Falha temporária." }, { status: 500 });
  }
}
