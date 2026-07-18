import type { ReactNode } from "react";
import SiteHeader from "./site-header";

export default function AuthShell({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  return (
    <div className="marketing-shell enterprise-auth-shell">
      <SiteHeader compact />
      <main className="auth-page enterprise-auth-page">
        <section className="auth-card enterprise-auth-card">
          <div className="auth-copy">
            <span className="marketing-kicker">{eyebrow}</span>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {children}
          <p className="auth-security-note"><span aria-hidden="true">✓</span> Ambiente protegido para os seus projetos.</p>
        </section>

        <aside className="auth-aside enterprise-auth-aside">
          <div className="auth-aside-content">
            <span className="marketing-kicker light">PLANEJAMENTO PROFISSIONAL</span>
            <h2>Do orçamento à oficina, com um plano claro.</h2>
            <p>Centralize os parâmetros do corte e reduza decisões no improviso.</p>
            <div className="auth-proof-list">
              <div className="auth-proof"><b>01</b><span><strong>Configure o material</strong>Chapa, margens, serra e custos.</span></div>
              <div className="auth-proof"><b>02</b><span><strong>Organize as peças</strong>Medidas, quantidade e rotação.</span></div>
              <div className="auth-proof"><b>03</b><span><strong>Leve para a produção</strong>Plano cotado e projeto exportável.</span></div>
            </div>
          </div>
          <div className="auth-plan-note"><strong>R$ 49,90</strong><span>30 dias · pagamento único</span></div>
        </aside>
      </main>
    </div>
  );
}
