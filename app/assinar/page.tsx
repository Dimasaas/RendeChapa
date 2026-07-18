import Link from "next/link";
import PaymentBrick from "../components/payment-brick";
import SiteHeader from "../components/site-header";
import { accessDaysRemaining, hasActiveAccess, requireUser } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function SubscribePage() {
  const user = await requireUser("/assinar");
  const active = hasActiveAccess(user);
  const expiry = user.accessExpiresAt;
  const remainingDays = accessDaysRemaining(user) || 0;

  return <div className="account-shell billing-shell">
    <SiteHeader user={user} compact />
    <main className="billing-page">
      <section className="billing-copy">
        <span className="marketing-kicker">ACESSO PROFISSIONAL</span>
        <h1>{active ? "Acrescente mais 30 dias ao seu acesso." : "Ative o RendeChapa por 30 dias."}</h1>
        <p>Pagamento único, sem mensalidade e sem renovação automática. Ao final do período, a conta permanece salva e apenas o otimizador fica bloqueado até uma nova compra.</p>
        <div className="billing-assurances"><span>✓ Checkout seguro do Mercado Pago</span><span>✓ Liberação após pagamento aprovado</span><span>✓ Seus dias restantes são preservados na renovação</span></div>
        <Link className="site-link back-link" href="/painel">← Voltar ao painel</Link>
      </section>
      <section className="pricing-card enterprise-pricing brick-pricing">
        <div className="pricing-card-head"><span>PLANO ÚNICO</span>{active && <b className="access-badge active">Acesso ativo · {remainingDays} dia(s)</b>}</div>
        <h2>Acesso profissional</h2>
        <div className="price-line"><small>R$</small><strong>49,90</strong></div>
        <p className="price-period">30 dias de acesso</p>
        <ul><li>Planos de corte ilimitados no período</li><li>Otimização com rotação e perda da serra</li><li>Desenho técnico, cotas e sequência de cortes</li><li>Download do projeto para produção</li></ul>
        {active && expiry && <div className="renewal-note"><b>Válido até {new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(expiry)}</b><span>A renovação será somada ao final do período atual.</span></div>}
        <div className="brick-heading"><b>{active ? "Renovar por mais 30 dias" : "Escolha como pagar"}</b><span>Cartão ou PIX</span></div>
        <PaymentBrick payerEmail={user.email} />
        <small className="pricing-legal">Pagamento único de R$ 49,90. Não existe cobrança automática.</small>
      </section>
    </main>
  </div>;
}
