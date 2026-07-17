import Link from "next/link";
import type { AppUser } from "../lib/database";

export default function SiteHeader({ user, compact = false }: { user?: AppUser | null; compact?: boolean }) {
  return (
    <header className={`site-header ${compact ? "compact" : ""}`}>
      <Link className="site-brand" href="/" aria-label="RendeChapa — início">
        <span className="site-brand-mark">RC</span>
        <span><b>RendeChapa</b><small>Plano de corte profissional</small></span>
      </Link>
      {!compact && <nav className="site-nav" aria-label="Navegação principal">
        <a href="#como-funciona">Como funciona</a>
        <a href="#recursos">Recursos</a>
        <a href="#resultado">Resultado</a>
      </nav>}
      <div className="site-header-actions">
        {user ? <>
          {user.role === "superadmin" && <Link className="site-link" href="/admin">Superadmin</Link>}
          <Link className="site-link" href="/painel">Minha conta</Link>
          <Link className="site-button small" href="/ferramenta">Abrir ferramenta</Link>
        </> : <>
          <Link className="site-link" href="/entrar">Entrar</Link>
          <Link className="site-button small" href="/criar-conta">Criar conta</Link>
        </>}
      </div>
    </header>
  );
}
