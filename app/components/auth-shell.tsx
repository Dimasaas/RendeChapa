import type { ReactNode } from "react";
import SiteHeader from "./site-header";

export default function AuthShell({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  return <div className="marketing-shell"><SiteHeader compact /><main className="auth-page"><section className="auth-card"><div className="auth-copy"><span className="marketing-kicker">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{children}</section><aside className="auth-aside"><span className="marketing-kicker light">FEITO PARA A MARCENARIA</span><h2>Menos improviso.<br />Mais chapa aproveitada.</h2><div className="auth-proof"><b>Plano técnico preciso</b><span>Medidas, sequência de cortes e identificação de peças.</span></div><div className="auth-proof"><b>Projetos organizados</b><span>Continue seu trabalho em uma área protegida.</span></div><div className="auth-proof"><b>Decisão explicada</b><span>Entenda por que o plano escolhido é o mais eficiente.</span></div></aside></main></div>;
}
