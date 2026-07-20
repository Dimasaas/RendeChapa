"use client";

import { FormEvent, useMemo, useState } from "react";

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: "user" | "subscriber" | "admin" | "superadmin";
  status: "pending" | "active" | "blocked";
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  accessExpiresAt: string | null;
  accessActive: boolean;
  createdAt: string;
};

type AdminTotals = { total: number; activeAccess: number; blocked: number; newThisMonth: number };

const statusLabel = { pending: "Aguardando ativação", active: "Ativo", blocked: "Bloqueado" };
const date = (value: string | null) => value
  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value))
  : "Nunca";

export default function AdminPanel({ currentUserId, initialUsers, initialTotals }: { currentUserId: string; initialUsers: AdminUser[]; initialTotals: AdminTotals }) {
  const [users, setUsers] = useState(initialUsers);
  const [totals, setTotals] = useState(initialTotals);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const filtered = useMemo(() => users.filter((user) => {
    const matchesQuery = `${user.name} ${user.email}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (statusFilter === "all" || user.status === statusFilter);
  }), [users, query, statusFilter]);

  async function refresh(message?: string) {
    const response = await fetch("/api/admin/users", { cache: "no-store" });
    const data = await response.json() as { users?: AdminUser[]; totals?: AdminTotals };
    if (response.ok && data.users && data.totals) {
      setUsers(data.users);
      setTotals(data.totals);
    }
    if (message) {
      setNotice(message);
      window.setTimeout(() => setNotice(""), 3000);
    }
  }

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setBusyId("create");
    const body = Object.fromEntries(new FormData(formElement).entries());
    const response = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json() as { error?: string; message?: string };
    setBusyId(null);
    if (!response.ok) {
      setError(data.error || "Não foi possível criar.");
      return;
    }
    formElement.reset();
    setShowCreate(false);
    await refresh(data.message);
  }

  async function updateUser(userId: string, changes: Record<string, string>) {
    setError("");
    setBusyId(userId);
    const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, ...changes }) });
    const data = await response.json() as { error?: string; message?: string };
    setBusyId(null);
    if (!response.ok) {
      setError(data.error || "Não foi possível atualizar.");
      return;
    }
    await refresh(data.message || "Conta atualizada.");
  }

  async function deleteUser(user: AdminUser) {
    if (!window.confirm(`Excluir definitivamente a conta de ${user.name} (${user.email})? Esta ação não pode ser desfeita.`)) return;
    setError("");
    setBusyId(user.id);
    const response = await fetch("/api/admin/users", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: user.id }) });
    const data = await response.json() as { error?: string };
    setBusyId(null);
    if (!response.ok) {
      setError(data.error || "Não foi possível excluir.");
      return;
    }
    await refresh("Conta excluída.");
  }

  return <>
    {notice && <div className="admin-toast">{notice}</div>}
    <section className="admin-heading">
      <div><span className="marketing-kicker">GESTÃO DE ACESSOS</span><h1>Painel superadmin</h1><p>Crie contas, controle permissões e interrompa acessos imediatamente.</p></div>
      <button className="site-button" onClick={() => setShowCreate(true)}>+ Criar conta</button>
    </section>
    <section className="admin-stats">
      <article><span>Contas cadastradas</span><b>{totals.total}</b></article>
      <article><span>Acessos vigentes</span><b>{totals.activeAccess}</b></article>
      <article><span>Bloqueados</span><b>{totals.blocked}</b></article>
      <article><span>Novos neste mês</span><b>{totals.newThisMonth}</b></article>
    </section>
    <section className="admin-card">
      <div className="admin-toolbar">
        <div><h2>Usuários</h2><span>{filtered.length} resultado(s)</span></div>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome ou e-mail" aria-label="Buscar usuários" />
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filtrar por situação"><option value="all">Todas as situações</option><option value="active">Ativos</option><option value="pending">Aguardando ativação</option><option value="blocked">Bloqueados</option></select>
      </div>
      {error && <div className="form-alert error admin-error">{error}</div>}
      <div className="user-table-wrap">
        <table className="user-table">
          <thead><tr><th>Conta</th><th>Situação</th><th>Acesso comercial</th><th>Permissão</th><th>Último acesso</th><th>Ações</th></tr></thead>
          <tbody>{filtered.map((user) => {
            const accessState = user.role === "superadmin" ? "admin" : user.accessActive ? "active" : user.accessExpiresAt ? "expired" : "pending";
            return <tr key={user.id}>
              <td><div className="user-identity"><span>{user.name.slice(0, 2).toUpperCase()}</span><div><b>{user.name}</b><small>{user.email}</small></div></div></td>
              <td><span className={`status-badge ${user.status}`}>{statusLabel[user.status]}</span></td>
              <td><span className={`access-badge ${accessState}`}>{accessState === "admin" ? "Administrativo" : accessState === "active" ? `Até ${date(user.accessExpiresAt)}` : accessState === "expired" ? "Vencido" : "Sem pagamento"}</span></td>
              <td><select disabled={busyId === user.id || user.id === currentUserId} value={user.role} onChange={(event) => updateUser(user.id, { role: event.target.value })}><option value="user">Usuário</option><option value="subscriber">Assinante</option><option value="admin">Administrador</option><option value="superadmin">Superadmin</option></select></td>
              <td><span className="table-date">{date(user.lastLoginAt)}</span></td>
              <td><div className="table-actions">{user.status === "blocked" ? <button disabled={busyId === user.id} onClick={() => updateUser(user.id, { status: "active" })}>Desbloquear</button> : <button disabled={busyId === user.id || user.id === currentUserId} onClick={() => updateUser(user.id, { status: "blocked" })}>Bloquear</button>}<button className="danger-link" disabled={busyId === user.id || user.id === currentUserId} onClick={() => deleteUser(user)}>Excluir</button></div></td>
            </tr>;
          })}</tbody>
        </table>
        {!filtered.length && <div className="empty-users">Nenhuma conta encontrada.</div>}
      </div>
    </section>
    {showCreate && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCreate(false); }}>
      <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="create-title">
        <div className="modal-heading"><div><span className="marketing-kicker">NOVO ACESSO</span><h2 id="create-title">Criar conta</h2></div><button onClick={() => setShowCreate(false)} aria-label="Fechar">×</button></div>
        <p>O usuário receberá um convite para definir a senha e ativar a conta.</p>
        <form className="auth-form" onSubmit={createUser}>
          <label><span>Nome completo</span><input name="name" required minLength={2} /></label>
          <label><span>E-mail</span><input name="email" type="email" required /></label>
          <label><span>Permissão inicial</span><select name="role" defaultValue="user"><option value="user">Usuário</option><option value="subscriber">Assinante</option><option value="admin">Administrador</option><option value="superadmin">Superadmin</option></select></label>
          {error && <div className="form-alert error">{error}</div>}
          <div className="modal-actions"><button type="button" className="site-button ghost" onClick={() => setShowCreate(false)}>Cancelar</button><button className="site-button" disabled={busyId === "create"}>{busyId === "create" ? "Criando..." : "Criar e enviar convite"}</button></div>
        </form>
      </section>
    </div>}
  </>;
}
