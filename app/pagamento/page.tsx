import SiteHeader from "../components/site-header";
import PaymentStatus from "../components/payment-status";
import { requireUser } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ payment_id?: string; collection_id?: string; retorno?: string }> }) {
  const user = await requireUser("/pagamento");
  const params = await searchParams;
  const candidate = params.payment_id || params.collection_id;
  const paymentId = candidate && /^\d+$/.test(candidate) ? candidate : undefined;
  return <div className="account-shell payment-return-shell"><SiteHeader user={user} compact /><main className="payment-return-page"><PaymentStatus paymentId={paymentId} returnStatus={params.retorno} /><p className="payment-security-note">O retorno do navegador não libera o acesso. A confirmação é feita diretamente com o Mercado Pago.</p></main></div>;
}
