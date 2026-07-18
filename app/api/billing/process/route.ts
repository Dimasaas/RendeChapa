import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../lib/auth";
import {
  BillingConfigurationError,
  getAppBaseUrl,
  isTrustedAppRequest,
  mercadoPagoPayment,
  PLAN_AMOUNT,
  PLAN_AMOUNT_CENTS,
  PLAN_CURRENCY,
  PLAN_DURATION_DAYS,
  processMercadoPagoPayment,
} from "../../../lib/billing";
import { ensureDatabase, getSql } from "../../../lib/database";

type BrickFormData = {
  token?: unknown;
  issuer_id?: unknown;
  payment_method_id?: unknown;
  installments?: unknown;
  payer?: {
    identification?: { type?: unknown; number?: unknown };
    first_name?: unknown;
    last_name?: unknown;
  };
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cleanText(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function safePaymentResponse(payment: Awaited<ReturnType<ReturnType<typeof mercadoPagoPayment>["create"]>>) {
  const transactionData = payment.point_of_interaction?.transaction_data;
  return {
    paymentId: payment.id == null ? null : String(payment.id),
    status: payment.status || "pending",
    statusDetail: payment.status_detail || null,
    pix: transactionData?.qr_code ? {
      qrCode: transactionData.qr_code,
      qrCodeBase64: transactionData.qr_code_base64 || null,
      ticketUrl: transactionData.ticket_url || null,
    } : null,
  };
}

export async function POST(request: Request) {
  try {
    if (!isTrustedAppRequest(request)) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Entre na sua conta para continuar." }, { status: 401 });
    const requestId = request.headers.get("x-client-request-id")?.trim() || "";
    if (!UUID_PATTERN.test(requestId)) return NextResponse.json({ error: "Identificador da tentativa inválido." }, { status: 400 });
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 40_000) return NextResponse.json({ error: "Dados de pagamento acima do limite." }, { status: 413 });

    const formData = await request.json() as BrickFormData;
    const paymentMethodId = cleanText(formData.payment_method_id, 40);
    const token = cleanText(formData.token, 300);
    if (!paymentMethodId) return NextResponse.json({ error: "Escolha uma forma de pagamento válida." }, { status: 400 });
    if (paymentMethodId !== "pix" && !token) return NextResponse.json({ error: "Os dados do cartão não foram tokenizados." }, { status: 400 });

    await ensureDatabase();
    const sql = getSql();
    await sql`
      INSERT INTO billing_orders (id, user_id, amount_cents, currency, duration_days, external_reference)
      VALUES (${requestId}, ${user.id}, ${PLAN_AMOUNT_CENTS}, ${PLAN_CURRENCY}, ${PLAN_DURATION_DAYS}, ${requestId})
      ON CONFLICT (id) DO NOTHING
    `;
    const orders = await sql`SELECT user_id FROM billing_orders WHERE id = ${requestId} LIMIT 1`;
    if (!orders.length || String(orders[0].userId) !== user.id) return NextResponse.json({ error: "Tentativa de pagamento inválida." }, { status: 409 });

    const previous = await sql`
      SELECT provider_payment_id
      FROM billing_payments
      WHERE order_id = ${requestId}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    if (previous[0]?.providerPaymentId) {
      const payment = await mercadoPagoPayment().get({ id: String(previous[0].providerPaymentId) });
      await processMercadoPagoPayment(payment);
      return NextResponse.json(safePaymentResponse(payment));
    }

    const identificationType = cleanText(formData.payer?.identification?.type, 12).toUpperCase();
    const identificationNumber = cleanText(formData.payer?.identification?.number, 24).replace(/[^0-9a-z]/gi, "");
    const issuerId = Number(formData.issuer_id);
    const baseUrl = getAppBaseUrl();
    const payment = await mercadoPagoPayment().create({
      body: {
        transaction_amount: PLAN_AMOUNT,
        token: token || undefined,
        payment_method_id: paymentMethodId,
        issuer_id: Number.isInteger(issuerId) && issuerId > 0 ? issuerId : undefined,
        installments: 1,
        payer: {
          email: user.email,
          first_name: cleanText(formData.payer?.first_name, 60) || user.name.split(" ")[0],
          last_name: cleanText(formData.payer?.last_name, 80) || user.name.split(" ").slice(1).join(" ") || undefined,
          identification: identificationType && identificationNumber ? { type: identificationType, number: identificationNumber } : undefined,
        },
        description: "RendeChapa — acesso profissional por 30 dias",
        external_reference: requestId,
        statement_descriptor: "RENDECHAPA",
        notification_url: `${baseUrl}/api/billing/webhook`,
        capture: true,
        binary_mode: false,
        metadata: { billing_order_id: requestId, user_id: user.id, access_days: PLAN_DURATION_DAYS },
        additional_info: {
          ip_address: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
          items: [{
            id: "rendechapa-acesso-30-dias",
            title: "RendeChapa — 30 dias",
            description: "Acesso profissional ao planejador de corte.",
            category_id: "services",
            quantity: 1,
            unit_price: PLAN_AMOUNT,
          }],
        },
      },
      requestOptions: { idempotencyKey: requestId },
    });
    await processMercadoPagoPayment(payment);
    return NextResponse.json(safePaymentResponse(payment), { status: 201 });
  } catch (error) {
    if (error instanceof BillingConfigurationError) return NextResponse.json({ error: "O Mercado Pago ainda está sendo configurado." }, { status: 503 });
    console.error("billing_process_error", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "O pagamento não pôde ser processado. Revise os dados e tente novamente." }, { status: 502 });
  }
}
