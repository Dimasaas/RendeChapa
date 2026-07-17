'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSessionUser, logout } from '../actions';
import Link from 'next/link';

type SessionUser = {
  type: 'user' | 'companyadmin' | 'superadmin';
  user: { id: number; name: string; email: string; status?: string; role?: string };
  company?: { id: number; name: string } | null;
};

export default function DashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    (async () => {
      try {
        const s = await getSessionUser();
        if (!s || s.type === 'superadmin') {
          router.push(s ? '/admin' : '/login');
          return;
        }
        setSession(s as SessionUser);
      } catch {
        router.push('/login');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleLogout() {
    await logout();
    router.push('/login');
  }

  if (loading) return (
    <div style={{ display: 'grid', placeItems: 'center', height: '100vh', background: 'var(--bg)' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 40, height: 40, border: '3px solid var(--border)', borderTopColor: 'var(--accent)', borderRadius: '50%', margin: '0 auto 16px', animation: 'spin 1s linear infinite' }} />
        <p style={{ color: 'var(--text-muted)', fontFamily: 'system-ui' }}>Carregando...</p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } :root { --bg: #f2f3ef; --border: #dce2de; --accent: #1f6048; --text-muted: #68756e; }`}</style>
    </div>
  );

  if (!session) return null;

  const isAdmin = session.type === 'companyadmin';

  return (
    <div className={`theme-${theme}`} style={{ minHeight: '100vh', background: 'var(--bg)', fontFamily: "'Inter', system-ui, sans-serif", color: 'var(--text-main)', transition: 'background 0.3s' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        
        .theme-light {
          --bg: #f2f3ef;
          --card: #ffffff;
          --border: #dce2de;
          --text-main: #17241f;
          --text-muted: #68756e;
          --text-highlight: #17241f;
          --header-border: #c8d1cb;
          --accent: #1f6048;
          --card-hover: #f8f9f6;
          --banner-bg: #e7f0eb;
          --banner-border: #c8d1cb;
        }

        .theme-dark {
          --bg: #0c0f17;
          --card: #111827;
          --border: #1e2d4a;
          --text-main: #c8d8f0;
          --text-muted: #5a7aaa;
          --text-highlight: #e0eeff;
          --header-border: #111827;
          --accent: #4a9eff;
          --card-hover: #141e2d;
          --banner-bg: #0e1626;
          --banner-border: #1a2a47;
        }

        ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }
        .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 24px; transition: all .2s; cursor: pointer; text-decoration: none; display: block; color: inherit; }
        .card:hover { border-color: var(--accent); background: var(--card-hover); transform: translateY(-2px); box-shadow: 0 8px 32px rgba(0,0,0,.05); }
        .stat-card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; display: flex; flex-direction: column; gap: 8px; position: relative; overflow: hidden; }
        .stat-card::after { content: ''; position: absolute; top: 0; left: 0; width: 4px; height: 100%; background: var(--theme-color, var(--accent)); }
        .tag { display: inline-block; padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 700; }
        .btn { cursor: pointer; border: none; border-radius: 7px; font-size: 13px; font-weight: 600; padding: 8px 18px; transition: all .15s; }
        .btn:hover { filter: brightness(1.1); }
      `}</style>

      {/* Top Nav */}
      <header style={{ borderBottom: '1px solid var(--header-border)', background: 'var(--card)', padding: '0 32px', height: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between', transition: 'background 0.3s' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: 'linear-gradient(135deg,#1a4a8a,#0d6a4a)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14, color: '#fff' }}>R</div>
          <div>
            <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-highlight)' }}>RendeChapa</span>
            {session.company && <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 10 }}>— {session.company.name}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} className="btn" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: 16, padding: '4px 10px' }} title="Alternar Tema">
            {theme === 'light' ? '🌙' : '☀️'}
          </button>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Olá, <strong style={{ color: 'var(--text-main)' }}>{session.user.name}</strong></span>
          {isAdmin && (
            <span className="tag" style={{ background: 'var(--border)', color: 'var(--text-main)' }}>Admin da Empresa</span>
          )}
          <button className="btn" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)' }} onClick={handleLogout}>Sair</button>
        </div>
      </header>

      {/* Content */}
      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '48px 32px' }}>

        {/* Welcome */}
        <div style={{ marginBottom: 40, background: 'var(--banner-bg)', border: '1px solid var(--banner-border)', borderRadius: 16, padding: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24, flexWrap: 'wrap', transition: 'background 0.3s' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: '24px' }}>👋</span>
              <h1 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-highlight)' }}>
                Olá, {session.user.name}!
              </h1>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.5 }}>
              Painel de controle para <strong>{session.company?.name || 'sua Marcenaria'}</strong>. Acompanhe os resultados da sua produção de móveis e otimize seus cortes.
            </p>
          </div>
          <Link href="/dashboard/tool" className="btn" style={{ background: 'linear-gradient(135deg, #1f6048, #0d7a4a)', color: '#fff', textDecoration: 'none', padding: '12px 24px', fontSize: '14px', borderRadius: '8px', boxShadow: '0 4px 12px rgba(13,122,74,0.2)', transition: 'transform 0.2s', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            onMouseOver={e => e.currentTarget.style.transform = 'translateY(-1px)'}
            onMouseOut={e => e.currentTarget.style.transform = 'translateY(0)'}>
            <span>✂️</span> Abrir Ferramenta de Corte
          </Link>
        </div>

        {/* Presentation Statistics */}
        <div style={{ marginBottom: 40 }}>
          <h2 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 16 }}>Desempenho da Empresa (Este Mês)</h2>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
            <div className="stat-card" style={{ '--theme-color': '#0d7a4a' } as any}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>Faturamento de Projetos</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#34c875', margin: '4px 0' }}>R$ 14.850,00</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Valores somados dos planos gerados</span>
            </div>

            <div className="stat-card" style={{ '--theme-color': '#1a4a8a' } as any}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>Projetos Concluídos</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-highlight)', margin: '4px 0' }}>18 Projetos</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Planos técnicos finalizados e salvos</span>
            </div>

            <div className="stat-card" style={{ '--theme-color': '#f0a729' } as any}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>Aproveitamento Médio</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#f0a729', margin: '4px 0' }}>85.7%</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Eficiência média de corte calculada</span>
            </div>

            <div className="stat-card" style={{ '--theme-color': '#b07df0' } as any}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>Economia Estimada</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#b07df0', margin: '4px 0' }}>R$ 1.840,00</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Desperdício evitado na otimização</span>
            </div>
          </div>
        </div>

        {/* Secondary tools grid */}
        <div style={{ marginBottom: 40 }}>
          <h2 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 16 }}>Recursos Disponíveis</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
            <Link href="/dashboard/tool" className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 24 }}>✂️</div>
              <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-highlight)' }}>Otimizador de Corte</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>Insira suas chapas, peças e gere o plano de corte técnico otimizado para produção.</div>
              <div style={{ marginTop: 8 }}><span className="tag" style={{ background: 'var(--banner-bg)', color: '#34c875' }}>Disponível</span></div>
            </Link>

            {[
              { icon: '📊', title: 'Relatórios Mensais', desc: 'Histórico detalhado de faturamento e custos por cliente', soon: true },
              { icon: '🗂️', title: 'Biblioteca de Peças', desc: 'Catálogo de peças padrão para armários e gaveteiros', soon: true },
              { icon: '👥', title: 'Usuários da Empresa', desc: 'Gerencie operadores e auxiliares da sua marcenaria', soon: true, adminOnly: true },
            ].filter(t => !t.adminOnly || isAdmin).map((tool) => (
              <div key={tool.title} className="card" style={{ opacity: 0.6, cursor: 'not-allowed' }}
                onClick={e => e.preventDefault()}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>{tool.icon}</div>
                <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-highlight)', marginBottom: 4 }}>{tool.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>{tool.desc}</div>
                <div style={{ marginTop: 8 }}>
                  <span className="tag" style={{ background: 'var(--border)', color: '#f0b429' }}>Em breve</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Subscription notice */}
        <div style={{ background: 'var(--banner-bg)', border: '1px solid var(--banner-border)', borderRadius: 12, padding: '24px 28px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', transition: 'background 0.3s' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-highlight)', marginBottom: 4 }}>Planos de Assinatura ERP</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Este é um protótipo em desenvolvimento. Os planos abaixo estarão disponíveis para faturamento em breve.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ textAlign: 'center', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 18px' }}>
              <div style={{ fontSize: 11, color: '#34c875', fontWeight: 700 }}>30 DIAS</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-highlight)', marginTop: 2 }}>R$ 99</div>
            </div>
            <div style={{ textAlign: 'center', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 18px' }}>
              <div style={{ fontSize: 11, color: '#4a9eff', fontWeight: 700 }}>6 MESES</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-highlight)', marginTop: 2 }}>R$ 499</div>
            </div>
            <div style={{ textAlign: 'center', background: 'var(--card)', border: '2px solid #b07df0', borderRadius: 8, padding: '10px 18px', position: 'relative' }}>
              <div style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', background: '#b07df0', color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 8px', borderRadius: 10 }}>MELHOR</div>
              <div style={{ fontSize: 11, color: '#b07df0', fontWeight: 700 }}>1 ANO</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-highlight)', marginTop: 2 }}>R$ 899</div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

