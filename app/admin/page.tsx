'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  getSessionUser, getAllUsersWithCompanies, getAdminCompanies,
  updateUserStatus, deleteUser, promoteToCompanyAdmin, demoteToUser,
  adminCreateCompany, adminUpdateCompany, adminDeleteCompany,
  getAllAdmins, createAdmin, deleteAdmin, logout,
} from '../actions';

// ─── Types ────────────────────────────────────────────────────────────────────

type Company = { id: number; name: string; cnpj: string | null; email: string | null; phone: string | null; address: string | null; createdAt: string };
type UserRow = { id: number; name: string; email: string; role: string; status: string; createdAt: string; company: Company | null };
type AdminRow = { id: number; name: string; email: string; createdAt: string };
type Tab = 'pending' | 'users' | 'companies' | 'admins';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const statusLabel: Record<string, string> = { pending: 'Pendente', active: 'Ativo', suspended: 'Suspenso' };
const statusColor: Record<string, { bg: string; color: string }> = {
  pending:   { bg: '#2d2510', color: '#f0b429' },
  active:    { bg: '#0d2416', color: '#34c875' },
  suspended: { bg: '#2d1010', color: '#f06565' },
};
const roleLabel: Record<string, string> = { user: 'Usuário', admin: 'Admin Empresa' };
const roleColor: Record<string, { bg: string; color: string }> = {
  user:  { bg: '#1a2035', color: '#7da3e0' },
  admin: { bg: '#1e1535', color: '#b07df0' },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function AdminPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('pending');
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);

  const [users, setUsers] = useState<UserRow[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [adminsData, setAdminsData] = useState<AdminRow[]>([]);

  // Company form
  const [companyModal, setCompanyModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [cf, setCf] = useState({ name: '', cnpj: '', email: '', phone: '', address: '' });

  // Admin form
  const [adminModal, setAdminModal] = useState(false);
  const [af, setAf] = useState({ name: '', email: '', password: '' });

  // ── Init ──────────────────────────────────────────────────────────────────

  const showMsg = (msg: string, ok = true) => {
    setFeedback({ msg, ok });
    setTimeout(() => setFeedback(null), 4000);
  };

  const refresh = useCallback(async () => {
    const [u, c, a] = await Promise.all([
      getAllUsersWithCompanies(),
      getAdminCompanies(),
      getAllAdmins(),
    ]);
    setUsers(u as any);
    setCompanies(c);
    setAdminsData(a);
  }, []);

  useEffect(() => {
    async function initDashboard() {
      try {
        const session = await getSessionUser();
        if (!session || session.type !== 'superadmin') {
          router.push('/login');
          return;
        }
        await refresh();
        setReady(true);
      } catch (err) {
        router.push('/login');
      }
    }
    initDashboard();
  }, [refresh]);

  // ── User actions ──────────────────────────────────────────────────────────

  async function handleStatus(id: number, status: 'active' | 'suspended' | 'pending') {
    const res = await updateUserStatus(id, status);
    if ('error' in res) showMsg(res.error as string, false);
    else { showMsg('Status atualizado!'); await refresh(); }
  }

  async function handleDeleteUser(id: number) {
    if (!confirm('Excluir este usuário permanentemente?')) return;
    const res = await deleteUser(id);
    if ('error' in res) showMsg(res.error as string, false);
    else { showMsg('Usuário excluído.'); await refresh(); }
  }

  async function handleRole(id: number, currentRole: string) {
    const res = currentRole === 'admin' ? await demoteToUser(id) : await promoteToCompanyAdmin(id);
    if ('error' in res) showMsg(res.error as string, false);
    else { showMsg(currentRole === 'admin' ? 'Rebaixado para usuário.' : 'Promovido a Admin da Empresa!'); await refresh(); }
  }

  // ── Company actions ───────────────────────────────────────────────────────

  function openCompanyModal(c?: Company) {
    setEditingCompany(c || null);
    setCf(c ? { name: c.name, cnpj: c.cnpj || '', email: c.email || '', phone: c.phone || '', address: c.address || '' } : { name: '', cnpj: '', email: '', phone: '', address: '' });
    setCompanyModal(true);
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    const res = editingCompany
      ? await adminUpdateCompany(editingCompany.id, cf)
      : await adminCreateCompany(cf);
    if ('error' in res) showMsg(res.error as string, false);
    else { showMsg(editingCompany ? 'Empresa atualizada!' : 'Empresa criada!'); setCompanyModal(false); await refresh(); }
  }

  async function handleDeleteCompany(id: number) {
    if (!confirm('Excluir esta empresa? Usuários vinculados serão desvinculados.')) return;
    const res = await adminDeleteCompany(id);
    if ('error' in res) showMsg(res.error as string, false);
    else { showMsg('Empresa excluída.'); await refresh(); }
  }

  // ── Admin actions ─────────────────────────────────────────────────────────

  async function handleCreateAdmin(e: React.FormEvent) {
    e.preventDefault();
    const res = await createAdmin(af);
    if ('error' in res) showMsg(res.error as string, false);
    else { showMsg('Administrador criado!'); setAdminModal(false); setAf({ name: '', email: '', password: '' }); await refresh(); }
  }

  async function handleDeleteAdmin(id: number) {
    if (!confirm('Remover este administrador do sistema?')) return;
    const res = await deleteAdmin(id);
    if ('error' in res) showMsg(res.error as string, false);
    else { showMsg('Administrador removido.'); await refresh(); }
  }

  // ── Derived data ──────────────────────────────────────────────────────────

  const pendingUsers = users.filter(u => u.status === 'pending');
  const activeUsers  = users.filter(u => u.status !== 'pending');

  // ── Render ────────────────────────────────────────────────────────────────

  if (!ready) return (
    <div style={{ display: 'grid', placeItems: 'center', height: '100vh', background: '#0c0f17', color: '#8899bb' }}>
      <div>
        <div style={{ width: 40, height: 40, border: '3px solid #1e2d4a', borderTopColor: '#4a9eff', borderRadius: '50%', margin: '0 auto 12px', animation: 'spin 1s linear infinite' }} />
        <p style={{ textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>Carregando painel...</p>
      </div>
    </div>
  );

  const tabs: { key: Tab; label: string; badge?: number }[] = [
    { key: 'pending',   label: '⏳ Pendentes',  badge: pendingUsers.length },
    { key: 'users',     label: '👥 Usuários',   badge: users.length },
    { key: 'companies', label: '🏢 Empresas',   badge: companies.length },
    { key: 'admins',    label: '🔑 Nossos Admins', badge: adminsData.length },
  ];

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#0c0f17', fontFamily: "'Inter', system-ui, sans-serif", color: '#c8d8f0' }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-track { background: #0c0f17; } ::-webkit-scrollbar-thumb { background: #1e2d4a; border-radius: 3px; }
        .tr-hover:hover { background: rgba(74,158,255,0.04) !important; }
        .btn { cursor: pointer; border: none; border-radius: 6px; font-size: 12px; font-weight: 600; padding: 5px 11px; transition: all .15s; }
        .btn:hover { filter: brightness(1.15); transform: translateY(-1px); }
        .btn-green  { background: #0f4a2a; color: #34c875; border: 1px solid #196b3a; }
        .btn-orange { background: #3a2400; color: #f0a729; border: 1px solid #5a3800; }
        .btn-red    { background: #3a0f0f; color: #f06565; border: 1px solid #5a1a1a; }
        .btn-blue   { background: #0f2a4a; color: #4a9eff; border: 1px solid #1a3a6a; }
        .btn-purple { background: #2a1a4a; color: #b07df0; border: 1px solid #3a2a6a; }
        .btn-ghost  { background: transparent; color: #8899bb; border: 1px solid #1e2d4a; }
        .btn-primary { background: #1a4a8a; color: #ffffff; border: 1px solid #2a5aaa; font-size: 13px; padding: 8px 18px; }
        input, textarea { background: #111827; border: 1px solid #1e2d4a; color: #c8d8f0; border-radius: 7px; padding: 9px 12px; font-size: 14px; width: 100%; outline: none; font-family: inherit; transition: border .15s; }
        input:focus, textarea:focus { border-color: #4a9eff; }
        label { font-size: 11px; font-weight: 600; color: #5a7aaa; letter-spacing: .5px; text-transform: uppercase; display: block; margin-bottom: 5px; }
        .modal-bg { position: fixed; inset: 0; background: rgba(0,0,0,.7); display: grid; place-items: center; z-index: 100; padding: 20px; backdrop-filter: blur(4px); }
        .modal { background: #111827; border: 1px solid #1e2d4a; border-radius: 12px; padding: 28px; width: 100%; max-width: 480px; box-shadow: 0 32px 80px rgba(0,0,0,.5); }
        th { padding: 11px 16px; font-size: 11px; font-weight: 600; color: #5a7aaa; letter-spacing: .5px; text-transform: uppercase; }
        td { padding: 13px 16px; font-size: 13px; border-top: 1px solid #111827; }
        .badge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; border-radius: 9px; font-size: 11px; font-weight: 700; padding: 0 5px; }
      `}</style>

      {/* ── Sidebar ── */}
      <aside style={{ width: 220, background: '#080b12', borderRight: '1px solid #111827', display: 'flex', flexDirection: 'column', padding: '24px 0', flexShrink: 0 }}>
        <div style={{ padding: '0 20px 24px', borderBottom: '1px solid #111827' }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: 'linear-gradient(135deg,#1a4a8a,#0d2a5a)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 16, marginBottom: 10, border: '1px solid #2a5aaa', color: '#fff' }}>R</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#e0eeff' }}>RendeChapa</div>
          <div style={{ fontSize: 11, color: '#3a5a8a', marginTop: 2 }}>Super Admin</div>
        </div>

        <nav style={{ padding: '16px 12px', flex: 1 }}>
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', marginBottom: 4,
                background: tab === t.key ? '#111827' : 'transparent',
                color: tab === t.key ? '#e0eeff' : '#5a7aaa',
                fontSize: 13, fontWeight: tab === t.key ? 600 : 400, transition: 'all .15s',
                textAlign: 'left',
              }}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span className="badge" style={{ background: tab === t.key ? '#1a4a8a' : '#111827', color: tab === t.key ? '#4a9eff' : '#3a5a8a' }}>
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div style={{ padding: '16px 12px', borderTop: '1px solid #111827' }}>
          <button className="btn btn-ghost" style={{ width: '100%' }} onClick={async () => { await logout(); router.push('/login'); }}>
            ← Sair
          </button>
        </div>
      </aside>

      {/* ── Main ── */}
      <main style={{ flex: 1, overflow: 'auto', padding: '32px' }}>

        {/* Feedback toast */}
        {feedback && (
          <div style={{
            position: 'fixed', top: 20, right: 20, zIndex: 200,
            background: feedback.ok ? '#0d2416' : '#2d1010',
            border: `1px solid ${feedback.ok ? '#196b3a' : '#5a1a1a'}`,
            color: feedback.ok ? '#34c875' : '#f06565',
            padding: '12px 20px', borderRadius: 8, fontSize: 13, fontWeight: 600,
            boxShadow: '0 8px 32px rgba(0,0,0,.4)',
          }}>
            {feedback.msg}
          </div>
        )}

        {/* ── Tab: Pendentes ── */}
        {tab === 'pending' && (
          <section>
            <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#e0eeff' }}>Aprovações Pendentes</h2>
            <p style={{ margin: '0 0 24px', color: '#5a7aaa', fontSize: 14 }}>{pendingUsers.length} conta(s) aguardando aprovação</p>

            {pendingUsers.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: '#3a5a8a' }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
                <p style={{ fontSize: 15, fontWeight: 600 }}>Nenhuma aprovação pendente</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {pendingUsers.map(u => (
                  <div key={u.id} style={{ background: '#111827', border: '1px solid #1e2d4a', borderRadius: 10, padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <div>
                      <div style={{ fontWeight: 600, color: '#e0eeff', marginBottom: 4 }}>{u.name}</div>
                      <div style={{ fontSize: 12, color: '#5a7aaa' }}>{u.email}</div>
                      {u.company && <div style={{ fontSize: 12, color: '#3a6aaa', marginTop: 4 }}>🏢 {u.company.name}{u.company.cnpj ? ` — ${u.company.cnpj}` : ''}</div>}
                      <div style={{ fontSize: 11, color: '#2a4a6a', marginTop: 4 }}>Cadastro: {new Date(u.createdAt).toLocaleDateString('pt-BR')}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      <button className="btn btn-green" onClick={() => handleStatus(u.id, 'active')}>✓ Aprovar</button>
                      <button className="btn btn-red" onClick={() => handleDeleteUser(u.id)}>✕ Rejeitar</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ── Tab: Usuários ── */}
        {tab === 'users' && (
          <section>
            <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#e0eeff' }}>Todos os Usuários</h2>
            <p style={{ margin: '0 0 24px', color: '#5a7aaa', fontSize: 14 }}>{users.length} usuário(s) cadastrado(s)</p>

            <div style={{ background: '#111827', border: '1px solid #1e2d4a', borderRadius: 10, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#0c0f17' }}>
                    <th style={{ textAlign: 'left' }}>Nome</th>
                    <th style={{ textAlign: 'left' }}>E-mail</th>
                    <th style={{ textAlign: 'left' }}>Empresa</th>
                    <th style={{ textAlign: 'left' }}>Papel</th>
                    <th style={{ textAlign: 'left' }}>Status</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {users.length === 0 ? (
                    <tr><td colSpan={6} style={{ padding: 32, textAlign: 'center', color: '#3a5a8a' }}>Nenhum usuário cadastrado.</td></tr>
                  ) : users.map(u => (
                    <tr key={u.id} className="tr-hover">
                      <td style={{ fontWeight: 600, color: '#c8d8f0' }}>{u.name}</td>
                      <td style={{ color: '#7a9abb' }}>{u.email}</td>
                      <td>{u.company ? <span style={{ color: '#5a9adf' }}>{u.company.name}</span> : <span style={{ color: '#2a4a6a', fontStyle: 'italic' }}>—</span>}</td>
                      <td>
                        <span className="badge" style={{ ...roleColor[u.role] || roleColor.user, padding: '3px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700 }}>
                          {roleLabel[u.role] || u.role}
                        </span>
                      </td>
                      <td>
                        <span className="badge" style={{ ...statusColor[u.status] || statusColor.pending, padding: '3px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700 }}>
                          {statusLabel[u.status] || u.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          {u.status === 'pending'   && <button className="btn btn-green"  onClick={() => handleStatus(u.id, 'active')}>Aprovar</button>}
                          {u.status === 'active'    && <button className="btn btn-orange" onClick={() => handleStatus(u.id, 'suspended')}>Suspender</button>}
                          {u.status === 'suspended' && <button className="btn btn-green"  onClick={() => handleStatus(u.id, 'active')}>Ativar</button>}
                          <button className={`btn ${u.role === 'admin' ? 'btn-ghost' : 'btn-purple'}`} onClick={() => handleRole(u.id, u.role)}>
                            {u.role === 'admin' ? '↓ Rebaixar' : '↑ Admin Empresa'}
                          </button>
                          <button className="btn btn-red" onClick={() => handleDeleteUser(u.id)}>Excluir</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ── Tab: Empresas ── */}
        {tab === 'companies' && (
          <section>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <div>
                <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#e0eeff' }}>Empresas Clientes</h2>
                <p style={{ margin: 0, color: '#5a7aaa', fontSize: 14 }}>{companies.length} empresa(s) cadastrada(s)</p>
              </div>
              <button className="btn btn-primary" onClick={() => openCompanyModal()}>+ Adicionar Empresa</button>
            </div>

            <div style={{ background: '#111827', border: '1px solid #1e2d4a', borderRadius: 10, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#0c0f17' }}>
                    <th style={{ textAlign: 'left' }}>Empresa</th>
                    <th style={{ textAlign: 'left' }}>CNPJ</th>
                    <th style={{ textAlign: 'left' }}>E-mail</th>
                    <th style={{ textAlign: 'left' }}>Telefone</th>
                    <th style={{ textAlign: 'left' }}>Usuários</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {companies.length === 0 ? (
                    <tr><td colSpan={6} style={{ padding: 32, textAlign: 'center', color: '#3a5a8a' }}>Nenhuma empresa cadastrada.</td></tr>
                  ) : companies.map(c => {
                    const count = users.filter(u => u.company?.id === c.id).length;
                    return (
                      <tr key={c.id} className="tr-hover">
                        <td style={{ fontWeight: 600, color: '#c8d8f0' }}>{c.name}</td>
                        <td style={{ color: '#7a9abb' }}>{c.cnpj || '—'}</td>
                        <td style={{ color: '#7a9abb' }}>{c.email || '—'}</td>
                        <td style={{ color: '#7a9abb' }}>{c.phone || '—'}</td>
                        <td><span className="badge" style={{ background: '#0f2a4a', color: '#4a9eff', padding: '3px 8px', borderRadius: 5, fontSize: 11 }}>{count}</span></td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button className="btn btn-blue" onClick={() => openCompanyModal(c)}>Editar</button>
                            <button className="btn btn-red" onClick={() => handleDeleteCompany(c.id)}>Excluir</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ── Tab: Nossos Admins ── */}
        {tab === 'admins' && (
          <section>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <div>
                <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#e0eeff' }}>Administradores RendeChapa</h2>
                <p style={{ margin: 0, color: '#5a7aaa', fontSize: 14 }}>Equipe interna com acesso total ao sistema</p>
              </div>
              <button className="btn btn-primary" onClick={() => setAdminModal(true)}>+ Novo Admin</button>
            </div>

            <div style={{ display: 'grid', gap: 12 }}>
              {adminsData.map(a => (
                <div key={a.id} style={{ background: '#111827', border: '1px solid #1e2d4a', borderRadius: 10, padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                      <div style={{ width: 32, height: 32, borderRadius: 8, background: 'linear-gradient(135deg,#1a4a8a,#0d2a5a)', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700, color: '#fff', border: '1px solid #2a5aaa' }}>
                        {a.name[0].toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: '#e0eeff' }}>{a.name}</div>
                        <div style={{ fontSize: 12, color: '#5a7aaa' }}>{a.email}</div>
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: '#2a4a6a', marginLeft: 42 }}>Desde: {new Date(a.createdAt).toLocaleDateString('pt-BR')}</div>
                  </div>
                  <button className="btn btn-red" onClick={() => handleDeleteAdmin(a.id)}>Remover</button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* ── Modal: Company ── */}
      {companyModal && (
        <div className="modal-bg" onClick={e => e.target === e.currentTarget && setCompanyModal(false)}>
          <div className="modal">
            <h3 style={{ margin: '0 0 20px', fontSize: 18, fontWeight: 700, color: '#e0eeff' }}>
              {editingCompany ? '✏️ Editar Empresa' : '🏢 Nova Empresa'}
            </h3>
            <form onSubmit={handleSaveCompany} style={{ display: 'grid', gap: 14 }}>
              <div><label>Nome da Empresa *</label><input required value={cf.name} onChange={e => setCf(p => ({ ...p, name: e.target.value }))} placeholder="Ex: Metalúrgica Silva" /></div>
              <div><label>CNPJ</label><input value={cf.cnpj} onChange={e => setCf(p => ({ ...p, cnpj: e.target.value }))} placeholder="00.000.000/0000-00" /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label>E-mail</label><input type="email" value={cf.email} onChange={e => setCf(p => ({ ...p, email: e.target.value }))} placeholder="contato@empresa.com" /></div>
                <div><label>Telefone</label><input value={cf.phone} onChange={e => setCf(p => ({ ...p, phone: e.target.value }))} placeholder="(11) 99999-9999" /></div>
              </div>
              <div><label>Endereço</label><input value={cf.address} onChange={e => setCf(p => ({ ...p, address: e.target.value }))} placeholder="Rua, nº, Cidade - UF" /></div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setCompanyModal(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary">Salvar Empresa</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Admin ── */}
      {adminModal && (
        <div className="modal-bg" onClick={e => e.target === e.currentTarget && setAdminModal(false)}>
          <div className="modal">
            <h3 style={{ margin: '0 0 20px', fontSize: 18, fontWeight: 700, color: '#e0eeff' }}>🔑 Novo Administrador</h3>
            <form onSubmit={handleCreateAdmin} style={{ display: 'grid', gap: 14 }}>
              <div><label>Nome *</label><input required value={af.name} onChange={e => setAf(p => ({ ...p, name: e.target.value }))} placeholder="Ex: João Silva" /></div>
              <div><label>E-mail *</label><input required type="email" value={af.email} onChange={e => setAf(p => ({ ...p, email: e.target.value }))} placeholder="admin@rendechapa.com" /></div>
              <div><label>Senha *</label><input required type="password" value={af.password} onChange={e => setAf(p => ({ ...p, password: e.target.value }))} placeholder="Mínimo 6 caracteres" minLength={6} /></div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setAdminModal(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary">Criar Administrador</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
