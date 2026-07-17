'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { login } from '../actions';
import Link from 'next/link';

export default function LoginPage() {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    try {
      const res = await login(formData);
      if (res?.error) {
        setError(res.error);
      } else if (res?.success) {
        if (res.type === 'superadmin') {
          router.push('/admin');
        } else {
          router.push('/dashboard');
        }
        router.refresh();
      }
    } catch (err) {
      setError('Ocorreu um erro ao tentar fazer login.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--paper)',
      padding: '24px',
      color: 'var(--ink)'
    }}>
      <style>{`
        input::placeholder { color: var(--muted); opacity: 0.6; }
        input:focus { border-color: var(--forest) !important; outline: none; box-shadow: 0 0 0 3px rgba(52, 200, 117, 0.15); }
      `}</style>
      <div style={{
        width: '100%',
        maxWidth: '420px',
        background: 'var(--surface)',
        padding: '36px',
        borderRadius: '12px',
        boxShadow: 'var(--shadow)',
        border: '1px solid var(--line)'
      }}>
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <div style={{
            width: '48px',
            height: '48px',
            background: 'var(--forest-dark)',
            color: '#fff',
            borderRadius: '9px',
            display: 'grid',
            placeItems: 'center',
            fontSize: '20px',
            fontWeight: 850,
            margin: '0 auto 16px'
          }}>R</div>
          <h2 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.02em', color: 'var(--ink)' }}>
            Acessar o ERP
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: '14px', margin: 0 }}>
            Insira suas credenciais para continuar
          </p>
        </div>

        {error && (
          <div style={{
            background: 'var(--danger-pale)',
            color: 'var(--danger)',
            border: '1px solid rgba(240, 101, 101, 0.3)',
            borderLeft: '4px solid var(--danger)',
            padding: '12px 14px',
            borderRadius: '7px',
            fontSize: '13px',
            marginBottom: '20px',
            fontWeight: 500
          }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '16px' }}>
          <div style={{ display: 'grid', gap: '6px' }}>
            <label htmlFor="email" style={{
              fontSize: '11px',
              fontWeight: 760,
              color: 'var(--muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.035em'
            }}>
              Endereço de E-mail
            </label>
            <input
              type="email"
              id="email"
              name="email"
              required
              placeholder="seuemail@exemplo.com"
              style={{
                width: '100%',
                height: '42px',
                padding: '0 12px',
                border: '1px solid var(--line)',
                borderRadius: '7px',
                background: 'var(--surface-soft)',
                color: 'var(--ink)',
                transition: 'all 0.15s ease'
              }}
            />
          </div>

          <div style={{ display: 'grid', gap: '6px' }}>
            <label htmlFor="password" style={{
              fontSize: '11px',
              fontWeight: 760,
              color: 'var(--muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.035em'
            }}>
              Senha
            </label>
            <input
              type="password"
              id="password"
              name="password"
              required
              placeholder="••••••••"
              style={{
                width: '100%',
                height: '42px',
                padding: '0 12px',
                border: '1px solid var(--line)',
                borderRadius: '7px',
                background: 'var(--surface-soft)',
                color: 'var(--ink)',
                transition: 'all 0.15s ease'
              }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="button primary"
            style={{
              width: '100%',
              minHeight: '44px',
              marginTop: '10px',
              background: 'var(--forest)',
              borderColor: 'var(--forest)',
              color: '#fff',
              cursor: 'pointer'
            }}
          >
            {loading ? 'Entrando...' : 'Entrar no Painel'}
          </button>
        </form>

      </div>
    </div>
  );
}
