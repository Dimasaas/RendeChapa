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
    <div style={{ display: 'grid', placeItems: 'center', height: '100vh', background: '#0c0f17' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 40, height: 40, border: '3px solid #1e2d4a', borderTopColor: '#4a9eff', borderRadius: '50%', margin: '0 auto 16px', animation: 'spin 1s linear infinite' }} />
        <p style={{ color: '#5a7aaa', fontFamily: 'system-ui' }}>Carregando...</p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  if (!session) return null;

  const isAdmin = session.type === 'companyadmin';

  return (
    <div style={{ minHeight: '100vh', background: '#0c0f17', fontFamily: "'Inter', system-ui, sans-serif", color: '#c8d8f0' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-thumb { background: #1e2d4a; border-radius: 3px; }
        .card { background: #111827; border: 1px solid #1e2d4a; border-radius: 12px; padding: 24px; transition: all .2s; cursor: pointer; text-decoration: none; display: block; color: inherit; }
        .card:hover { border-color: #2a4a7a; background: #141e2d; transform: translateY(-2px); box-shadow: 0 8px 32px rgba(0,0,0,.3); }
        .stat-card { background: #111827; border: 1px solid #1e2d4a; border-radius: 12px; padding: 20px; display: flex; flex-direction: column; gap: 8px; position: relative; overflow: hidden; }
        .stat-card::after { content: ''; position: absolute; top: 0; left: 0; width: 4px; height: 100%; background: var(--theme-color, #1a4a8a); }
        .tag { display: inline-block; padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 700; }
        .btn { cursor: pointer; border: none; border-radius: 7px; font-size: 13px; font-weight: 600; padding: 8px 18px; transition: all .15s; }
        .btn:hover { filter: brightness(1.1); }
      `}</style>

      {/* Top Nav */}
      <header style={{ borderBottom: '1px solid #111827', padding: '0 32px', height: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: 'linear-gradient(135deg,#1a4a8a,#0d6a4a)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14, color: '#fff', border: '1px solid #2a5a7a' }}>R</div>
          <div>
            <span style={{ fontWeight: 700, fontSize: 15, color: '#e0eeff' }}>RendeChapa</span>
            {session.company && <span style={{ fontSize: 12, color: '#3a5a8a', marginLeft: 10 }}>— {session.company.name}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 13, color: '#5a7aaa' }}>Olá, <strong style={{ color: '#c8d8f0' }}>{session.user.name}</strong></span>
          {isAdmin && (
            <span className="tag" style={{ background: '#1e1535', color: '#b07df0' }}>Admin da Empresa</span>
          )}
          <button className="btn" style={{ background: 'transparent', border: '1px solid #1e2d4a', color: '#5a7aaa' }} onClick={handleLogout}>Sair</button>
        </div>
      </header>

      {/* Content */}
      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '48px 32px' }}>

        {/* Welcome */}
        <div style={{ marginBottom: 40, background: 'linear-gradient(135deg, #0e1626, #090e17)', border: '1px solid #1a2a47', borderRadius: 16, padding: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: '24px' }}>👋</span>
              <h1 style={{ fontSize: 24, fontWeight: 800, color: '#e0eeff' }}>
                Olá, {session.user.name}!
              </h1>
            </div>
            <p style={{ color: '#8899bb', fontSize: 14, lineHeight: 1.5 }}>
              Painel de controle para <strong>{session.company?.name || 'sua Marcenaria'}</strong>. Acompanhe os resultados da sua produção de móveis e otimize seus cortes.
            </p>
          </div>
          <Link href="/dashboard/tool" className="btn" style={{ background: 'linear-gradient(135deg, #1a5aaa, #0d7a4a)', color: '#fff', textDecoration: 'none', padding: '12px 24px', fontSize: '14px', borderRadius: '8px', boxShadow: '0 4px 12px rgba(13,122,74,0.2)', transition: 'transform 0.2s', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            onMouseOver={e => e.currentTarget.style.transform = 'translateY(-1px)'}
            onMouseOut={e => e.currentTarget.style.transform = 'translateY(0)'}>
            <span>✂️</span> Abrir Ferramenta de Corte
          </Link>
        </div>

        {/* Presentation Statistics */}
        <div style={{ marginBottom: 40 }}>
          <h2 style={{ fontSize: 13, fontWeight: 600, color: '#3a5a8a', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 16 }}>Desempenho da Empresa (Este Mês)</h2>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
            <div className="stat-card" style={{ '--theme-color': '#0d7a4a' } as any}>
              <span style={{ fontSize: 12, color: '#8899bb', fontWeight: 500 }}>Faturamento de Projetos</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#34c875', margin: '4px 0' }}>R$ 14.850,00</span>
              <span style={{ fontSize: 11, color: '#5a7aaa' }}>Valores somados dos planos gerados</span>
            </div>

            <div className="stat-card" style={{ '--theme-color': '#1a4a8a' } as any}>
              <span style={{ fontSize: 12, color: '#8899bb', fontWeight: 500 }}>Projetos Concluídos</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#e0eeff', margin: '4px 0' }}>18 Projetos</span>
              <span style={{ fontSize: 11, color: '#5a7aaa' }}>Planos técnicos finalizados e salvos</span>
            </div>

            <div className="stat-card" style={{ '--theme-color': '#f0a729' } as any}>
              <span style={{ fontSize: 12, color: '#8899bb', fontWeight: 500 }}>Aproveitamento Médio</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#f0a729', margin: '4px 0' }}>85.7%</span>
              <span style={{ fontSize: 11, color: '#5a7aaa' }}>Eficiência média de corte calculada</span>
            </div>

            <div className="stat-card" style={{ '--theme-color': '#b07df0' } as any}>
              <span style={{ fontSize: 12, color: '#8899bb', fontWeight: 500 }}>Economia Estimada</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#b07df0', margin: '4px 0' }}>R$ 1.840,00</span>
              <span style={{ fontSize: 11, color: '#5a7aaa' }}>Desperdício evitado na otimização</span>
            </div>
          </div>
        </div>

        {/* Secondary tools grid */}
        <div style={{ marginBottom: 40 }}>
          <h2 style={{ fontSize: 13, fontWeight: 600, color: '#3a5a8a', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 16 }}>Recursos Disponíveis</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
            <Link href="/dashboard/tool" className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 24 }}>✂️</div>
              <div style={{ fontWeight: 600, fontSize: 15, color: '#c8d8f0' }}>Otimizador de Corte</div>
              <div style={{ fontSize: 12, color: '#5a7aaa', lineHeight: 1.5 }}>Insira suas chapas, peças e gere o plano de corte técnico otimizado para produção.</div>
              <div style={{ marginTop: 8 }}><span className="tag" style={{ background: '#0d2416', color: '#34c875' }}>Disponível</span></div>
            </Link>

            {[
              { icon: '📊', title: 'Relatórios Mensais', desc: 'Histórico detalhado de faturamento e custos por cliente', soon: true },
              { icon: '🗂️', title: 'Biblioteca de Peças', desc: 'Catálogo de peças padrão para armários e gaveteiros', soon: true },
              { icon: '👥', title: 'Usuários da Empresa', desc: 'Gerencie operadores e auxiliares da sua marcenaria', soon: true, adminOnly: true },
            ].filter(t => !t.adminOnly || isAdmin).map((tool) => (
              <div key={tool.title} className="card" style={{ opacity: 0.6, cursor: 'not-allowed' }}
                onClick={e => e.preventDefault()}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>{tool.icon}</div>
                <div style={{ fontWeight: 600, fontSize: 15, color: '#c8d8f0', marginBottom: 4 }}>{tool.title}</div>
                <div style={{ fontSize: 12, color: '#3a5a8a', lineHeight: 1.5 }}>{tool.desc}</div>
                <div style={{ marginTop: 8 }}>
                  <span className="tag" style={{ background: '#2d2510', color: '#f0b429' }}>Em breve</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Subscription notice */}
        <div style={{ background: 'linear-gradient(135deg, #0f1e35, #0a1a28)', border: '1px solid #1e3a5a', borderRadius: 12, padding: '24px 28px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#e0eeff', marginBottom: 4 }}>Planos de Assinatura ERP</div>
            <div style={{ fontSize: 13, color: '#5a7aaa' }}>
              Este é um protótipo em desenvolvimento. Os planos abaixo estarão disponíveis para faturamento em breve.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ textAlign: 'center', background: '#0d2416', border: '1px solid #196b3a', borderRadius: 8, padding: '10px 18px' }}>
              <div style={{ fontSize: 11, color: '#34c875', fontWeight: 700 }}>30 DIAS</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#e0eeff', marginTop: 2 }}>R$ 99</div>
            </div>
            <div style={{ textAlign: 'center', background: '#0f2a4a', border: '1px solid #1a4a8a', borderRadius: 8, padding: '10px 18px' }}>
              <div style={{ fontSize: 11, color: '#4a9eff', fontWeight: 700 }}>6 MESES</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#e0eeff', marginTop: 2 }}>R$ 499</div>
            </div>
            <div style={{ textAlign: 'center', background: '#1e1535', border: '1px solid #3a2a6a', borderRadius: 8, padding: '10px 18px', position: 'relative' }}>
              <div style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', background: '#b07df0', color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 8px', borderRadius: 10 }}>MELHOR</div>
              <div style={{ fontSize: 11, color: '#b07df0', fontWeight: 700 }}>1 ANO</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#e0eeff', marginTop: 2 }}>R$ 899</div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

