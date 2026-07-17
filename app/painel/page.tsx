import Link from "next/link";
import LogoutButton from "../components/logout-button";
import SiteHeader from "../components/site-header";
import { requireUser } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser("/painel");
  return <div className="account-shell"><SiteHeader user={user} compact /><main className="account-main"><section className="account-welcome"><div><span className="marketing-kicker">ÁREA DO CLIENTE</span><h1>Olá, {user.name.split(" ")[0]}.</h1><p>Seu espaço para planejar, revisar e levar cortes precisos para a produção.</p></div><Link className="site-button large" href="/ferramenta">Novo plano de corte <span>→</span></Link></section><section className="account-grid"><article className="account-primary-card"><span className="card-number">01</span><div><h2>Abrir o otimizador</h2><p>Informe a chapa e as peças para calcular a melhor distribuição.</p><Link className="inline-cta" href="/ferramenta">Começar projeto →</Link></div></article><article className="account-info-card"><span>CONTA</span><h3>{user.name}</h3><p>{user.email}</p><dl><div><dt>Situação</dt><dd>Ativa</dd></div><div><dt>Perfil</dt><dd>{user.role === "superadmin" ? "Superadmin" : user.role === "admin" ? "Administrador" : "Usuário"}</dd></div><div><dt>Membro desde</dt><dd>{new Intl.DateTimeFormat("pt-BR").format(user.createdAt)}</dd></div></dl>{user.role === "superadmin" && <Link className="site-button ghost full" href="/admin">Abrir painel superadmin</Link>}<LogoutButton /></article></section></main></div>;
}
