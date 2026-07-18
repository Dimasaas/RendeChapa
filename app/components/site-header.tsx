import Link from "next/link";
import type { AppUser } from "../lib/database";
import { hasActiveAccess } from "../lib/auth";
import BrandMark from "./brand-mark";

export default function SiteHeader({ user, compact = false }: { user?: AppUser | null; compact?: boolean }) {
  return (
    <header className={`site-header enterprise-header ${compact ? "compact" : ""}`}>
      <Link className="site-brand" href="/" aria-label="RendeChapa — início">
        <BrandMark className="site-brand-mark" />
        <span><b>RendeChapa</b><small>Planejamento de corte</small></span>
      </Link>

      {!compact && (
        <nav className="site-nav" aria-label="Navegação principal">
          <a href="#como-funciona">Como funciona</a>
          <a href="#recursos">Recursos</a>
          <a href="#preco">Preço</a>
          <a href="#duvidas">Dúvidas</a>
        </nav>
      )}

      <div className="site-header-actions">
        {user ? (
          <>
            {user.role === "superadmin" && <Link className="site-link" href="/admin">Superadmin</Link>}
            <Link className="site-link" href="/painel">Minha conta</Link>
            <Link className="site-button small" href={hasActiveAccess(user) ? "/ferramenta" : "/assinar"}>{hasActiveAccess(user) ? "Abrir ferramenta" : "Contratar acesso"}</Link>
          </>
        ) : (
          <>
            <Link className="site-link" href="/entrar">Entrar</Link>
            <Link className="site-button small" href="/criar-conta">Criar conta</Link>
          </>
        )}
      </div>
    </header>
  );
}
