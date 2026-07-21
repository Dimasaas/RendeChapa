import Link from "next/link";
import LogoutButton from "../components/logout-button";
import SiteHeader from "../components/site-header";
import { accessDaysRemaining, hasActiveAccess, requireUser } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser("/painel");
  const accessActive = hasActiveAccess(user);
  const expiry = user.accessExpiresAt;
  const remainingDays = accessDaysRemaining(user);
  const nearExpiry = accessActive && remainingDays != null && remainingDays <= 5;

  return <div className="account-shell enterprise-account-shell">
    <SiteHeader user={user} compact />
    <main className="account-main enterprise-account-main">
      {nearExpiry && <section className="expiry-banner"><div><b>Seu acesso termina em {remainingDays} dia(s).</b><span>Renove agora e os novos 30 dias serão somados ao período atual.</span></div><Link className="site-button" href="/assinar">Renovar acesso</Link></section>}
      <section className="account-welcome enterprise-welcome">
        <div><span className="marketing-kicker">VISÃO GERAL</span><h1>Olá, {user.name.split(" ")[0]}.</h1><p>Acompanhe seu acesso e abra o ambiente técnico de planejamento.</p></div>
        <div className="welcome-actions" style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
          {accessActive ? <Link className="site-button large" href="/ferramenta">Abrir otimizador <span>→</span></Link> : <Link className="site-button large" href="/assinar">Liberar 30 dias · R$ 49,90</Link>}
          <a className="site-button ghost large" href="#conta">Ver conta</a>
        </div>
      </section>

      <section className="dashboard-access-card">
        <div className="access-card-status"><span className={`access-status-dot ${accessActive ? "active" : "expired"}`} /><div><small>ACESSO À FERRAMENTA</small><h2>{accessActive ? "Acesso ativo" : expiry ? "Acesso vencido" : "Aguardando pagamento"}</h2></div></div>
        <div className="access-card-date"><small>{user.role === "superadmin" ? "TIPO DE ACESSO" : "VALIDADE"}</small><b>{user.role === "superadmin" ? "Acesso administrativo" : expiry ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(expiry) : "Ainda não iniciado"}</b>{remainingDays != null && accessActive && <span>{remainingDays} dia(s) restante(s)</span>}</div>
        <div className="access-card-action">{accessActive ? <><Link className="site-button" href="/ferramenta">Novo plano de corte</Link>{user.role !== "superadmin" && <Link className="site-link" href="/assinar">Adicionar 30 dias</Link>}</> : <><Link className="site-button" href="/assinar">Comprar acesso</Link><span>Pagamento único · sem renovação automática</span></>}</div>
      </section>

      <section className="account-grid enterprise-account-grid">
        <article className="account-primary-card"><span className="card-number">01</span><div><h2>Planejamento técnico</h2><p>Cadastre chapas e peças, configure a rotação e gere a sequência de produção.</p>{accessActive ? <Link className="inline-cta" href="/ferramenta">Abrir ferramenta →</Link> : <Link className="inline-cta" href="/assinar">Conhecer o acesso →</Link>}</div></article>
        <article className="account-info-card" id="conta"><span>CONTA</span><h3>{user.name}</h3><p>{user.email}</p><dl><div><dt>Situação da conta</dt><dd>Ativa</dd></div><div><dt>Acesso comercial</dt><dd>{accessActive ? "Vigente" : "Inativo"}</dd></div><div><dt>Perfil</dt><dd>{user.role === "superadmin" ? "Superadmin" : user.role === "admin" ? "Administrador" : user.role === "subscriber" ? "Assinante" : "Usuário"}</dd></div><div><dt>Membro desde</dt><dd>{new Intl.DateTimeFormat("pt-BR").format(user.createdAt)}</dd></div></dl>{user.role === "superadmin" && <Link className="site-button ghost full" href="/admin">Abrir painel superadmin</Link>}<LogoutButton /></article>
      </section>
    </main>
  </div>;
}
