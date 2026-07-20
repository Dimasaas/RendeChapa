import { MercadoPagoConfig, Payment } from "mercadopago";
import { ensureDatabase, getSql, type SqlClient } from "./database";
import { calculateAccessWindow } from "./access-period";

export const PLAN_AMOUNT_CENTS = 4_990;
export const PLAN_AMOUNT = PLAN_AMOUNT_CENTS / 100;
export const PLAN_CURRENCY = "BRL";
export const PLAN_DURATION_DAYS = 30;

type MercadoPagoPayment = {
  id?: number | string;
  status?: string;
  status_detail?: string;
  transaction_amount?: number;
  currency_id?: string;
  date_approved?: string;
  date_created?: string;
  date_last_updated?: string;
  external_reference?: string;
  collector_id?: number | string;
  live_mode?: boolean;
  payment_method_id?: string;
  payment_type_id?: string;
};

const KNOWN_PAYMENT_STATUSES = new Set([
  "pending", "approved", "authorized", "in_process", "in_mediation",
  "rejected", "cancelled", "refunded", "charged_back",
]);

export class BillingConfigurationError extends Error {}
export class BillingValidationError extends Error {}

export function getAppBaseUrl() {
  const value = (process.env.APP_BASE_URL || "https://rendechapa.com.br").trim().replace(/\/$/, "");
  const url = new URL(value);
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new BillingConfigurationError("APP_BASE_URL precisa usar HTTPS em produção.");
  }
  return url.origin;
}

export function isTrustedAppRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === getAppBaseUrl();
  } catch {
    return false;
  }
}

export function getMercadoPagoClient() {
  const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();
  if (!accessToken) throw new BillingConfigurationError("Mercado Pago ainda não foi configurado.");
  return new MercadoPagoConfig({ accessToken, options: { timeout: 10_000 } });
}

export function mercadoPagoPayment() {
  return new Payment(getMercadoPagoClient());
}

function normalizedStatus(status?: string) {
  return status && KNOWN_PAYMENT_STATUSES.has(status) ? status : "quarantined";
}

function paymentSnapshot(payment: MercadoPagoPayment) {
  return {
    id: payment.id,
    status: payment.status,
    statusDetail: payment.status_detail,
    transactionAmount: payment.transaction_amount,
    currencyId: payment.currency_id,
    dateApproved: payment.date_approved,
    dateCreated: payment.date_created,
    dateLastUpdated: payment.date_last_updated,
    externalReference: payment.external_reference,
    collectorId: payment.collector_id,
    liveMode: payment.live_mode,
    paymentMethodId: payment.payment_method_id,
    paymentTypeId: payment.payment_type_id,
  };
}

function validDate(value?: string) {
  const parsed = value ? new Date(value) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

async function rebuildAccessSchedule(
  transaction: SqlClient,
  userId: string,
) {
  await transaction`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
  const grants = await transaction`
    SELECT g.id, p.approved_at, o.duration_days
    FROM access_grants g
    JOIN billing_payments p ON p.id = g.payment_id
    JOIN billing_orders o ON o.id = g.order_id
    WHERE g.user_id = ${userId} AND g.revoked_at IS NULL AND p.status = 'approved'
    ORDER BY p.approved_at ASC, g.created_at ASC
  `;
  let expiresAt: Date | null = null;
  for (const grant of grants) {
    const approvedAt = new Date(String(grant.approvedAt));
    const { startsAt, endsAt } = calculateAccessWindow(expiresAt, approvedAt, Number(grant.durationDays));
    await transaction`UPDATE access_grants SET starts_at = ${startsAt}, ends_at = ${endsAt}, updated_at = now() WHERE id = ${String(grant.id)}`;
    expiresAt = endsAt;
  }
  await transaction`UPDATE users SET access_expires_at = ${expiresAt}, updated_at = now() WHERE id = ${userId}`;
  return expiresAt;
}

export async function processMercadoPagoPayment(payment: MercadoPagoPayment) {
  const providerPaymentId = payment.id == null ? "" : String(payment.id);
  const externalReference = payment.external_reference?.trim() || "";
  if (!providerPaymentId || !externalReference) {
    throw new BillingValidationError("Pagamento sem identificadores de conciliação.");
  }

  await ensureDatabase();
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const orders = await transaction`
      SELECT id, user_id, amount_cents, currency, duration_days, status
      FROM billing_orders
      WHERE external_reference = ${externalReference}
      LIMIT 1
      FOR UPDATE
    `;
    if (!orders.length) throw new BillingValidationError("Pedido não encontrado.");
    const order = orders[0];

    const previousPayments = await transaction`
      SELECT id, order_id, status
      FROM billing_payments
      WHERE provider_payment_id = ${providerPaymentId}
      LIMIT 1
      FOR UPDATE
    `;
    if (previousPayments.length && String(previousPayments[0].orderId) !== String(order.id)) {
      throw new BillingValidationError("Pagamento já associado a outro pedido.");
    }

    const amountCents = Math.round(Number(payment.transaction_amount || 0) * 100);
    const expectedCollector = process.env.MERCADO_PAGO_COLLECTOR_ID?.trim();
    const expectedLiveMode = (process.env.MERCADO_PAGO_LIVE_MODE || "true").toLowerCase() === "true";
    const validationErrors = [
      amountCents !== Number(order.amountCents) ? "amount" : "",
      payment.currency_id !== String(order.currency) ? "currency" : "",
      expectedCollector && String(payment.collector_id || "") !== expectedCollector ? "collector" : "",
      payment.live_mode != null && payment.live_mode !== expectedLiveMode ? "live_mode" : "",
    ].filter(Boolean);
    const status = validationErrors.length ? "quarantined" : normalizedStatus(payment.status);
    const approvedAt = payment.date_approved ? validDate(payment.date_approved) : null;
    const rawPayload = transaction.json(paymentSnapshot(payment));

    const paymentRows = await transaction`
      INSERT INTO billing_payments (
        order_id, provider_payment_id, status, status_detail, amount_cents, currency,
        collector_id, live_mode, approved_at, raw_payload
      ) VALUES (
        ${String(order.id)}, ${providerPaymentId}, ${status}, ${payment.status_detail || null},
        ${amountCents}, ${payment.currency_id || ""}, ${payment.collector_id == null ? null : String(payment.collector_id)},
        ${payment.live_mode == null ? null : payment.live_mode}, ${approvedAt}, ${rawPayload}
      )
      ON CONFLICT (provider_payment_id) DO UPDATE SET
        status = EXCLUDED.status,
        status_detail = EXCLUDED.status_detail,
        amount_cents = EXCLUDED.amount_cents,
        currency = EXCLUDED.currency,
        collector_id = EXCLUDED.collector_id,
        live_mode = EXCLUDED.live_mode,
        approved_at = COALESCE(EXCLUDED.approved_at, billing_payments.approved_at),
        raw_payload = EXCLUDED.raw_payload,
        updated_at = now()
      RETURNING id
    `;
    const paymentId = String(paymentRows[0].id);
    await transaction`UPDATE billing_orders SET status = ${status}, updated_at = now() WHERE id = ${String(order.id)}`;

    let accessExpiresAt: Date | null = null;
    const userId = order.userId ? String(order.userId) : null;
    if (status === "approved" && userId) {
      const existingGrant = await transaction`SELECT id FROM access_grants WHERE order_id = ${String(order.id)} LIMIT 1`;
      if (!existingGrant.length) {
        const users = await transaction`SELECT access_expires_at FROM users WHERE id = ${userId} LIMIT 1 FOR UPDATE`;
        if (users.length) {
          const paidAt = approvedAt || new Date();
          const currentExpiry = users[0].accessExpiresAt ? new Date(String(users[0].accessExpiresAt)) : null;
          const { startsAt, endsAt } = calculateAccessWindow(currentExpiry, paidAt, Number(order.durationDays));
          await transaction`
            INSERT INTO access_grants (user_id, order_id, payment_id, starts_at, ends_at)
            VALUES (${userId}, ${String(order.id)}, ${paymentId}, ${startsAt}, ${endsAt})
          `;
          await transaction`UPDATE users SET access_expires_at = ${endsAt}, updated_at = now() WHERE id = ${userId}`;
          await transaction`
            INSERT INTO audit_logs (actor_user_id, action, target_user_id, metadata)
            VALUES (${userId}, 'billing.access_granted', ${userId}, ${transaction.json({ orderId: order.id, providerPaymentId, endsAt: endsAt.toISOString() })})
          `;
          accessExpiresAt = endsAt;
        }
      } else {
        const users = await transaction`SELECT access_expires_at FROM users WHERE id = ${userId} LIMIT 1`;
        accessExpiresAt = users[0]?.accessExpiresAt ? new Date(String(users[0].accessExpiresAt)) : null;
      }
      await transaction`
        UPDATE users
        SET role = CASE WHEN role = 'user' THEN 'subscriber' ELSE role END,
            updated_at = now()
        WHERE id = ${userId}
      `;
    } else if ((status === "refunded" || status === "charged_back") && userId) {
      await transaction`
        UPDATE access_grants
        SET revoked_at = COALESCE(revoked_at, now()), revocation_reason = ${status}, updated_at = now()
        WHERE order_id = ${String(order.id)}
      `;
      accessExpiresAt = await rebuildAccessSchedule(transaction, userId);
      await transaction`
        INSERT INTO audit_logs (action, target_user_id, metadata)
        VALUES ('billing.access_revoked', ${userId}, ${transaction.json({ orderId: order.id, providerPaymentId, reason: status })})
      `;
    } else if (userId) {
      const users = await transaction`SELECT access_expires_at FROM users WHERE id = ${userId} LIMIT 1`;
      accessExpiresAt = users[0]?.accessExpiresAt ? new Date(String(users[0].accessExpiresAt)) : null;
    }

    if (validationErrors.length) {
      console.error("billing_payment_quarantined", { providerPaymentId, orderId: order.id, validationErrors });
    }
    return { status, accepted: !validationErrors.length, accessExpiresAt };
  });
}

export async function getBillingStatus(userId: string) {
  await ensureDatabase();
  const rows = await getSql()`
    SELECT access_expires_at
    FROM users
    WHERE id = ${userId}
    LIMIT 1
  `;
  const expiresAt = rows[0]?.accessExpiresAt ? new Date(String(rows[0].accessExpiresAt)) : null;
  return { expiresAt, active: Boolean(expiresAt && expiresAt.getTime() > Date.now()) };
}
