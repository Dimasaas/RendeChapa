'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { registerUser } from '../actions';
import Link from 'next/link';

export default function RegisterPage() {
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    try {
      const res = await registerUser(formData);
      if (res?.error) {
        setError(res.error);
      } else if (res?.success) {
        setSuccess(res.message || 'Cadastro realizado com sucesso!');
        event.currentTarget.reset();
      }
    } catch (err) {
      setError('Ocorreu um erro ao processar o cadastro.');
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
      padding: '24px'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '480px',
        background: 'var(--surface)',
        padding: '36px',
        borderRadius: '12px',
        boxShadow: 'var(--shadow)',
        border: '1px solid var(--line)'
      }}>
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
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
          <h2 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.02em' }}>
            Cadastrar sua Empresa
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: '14px', margin: 0 }}>
            Insira suas informações de empresa e contato
          </p>
        </div>

        {error && (
          <div style={{
            background: 'var(--danger-pale)',
            color: '#76332e',
            border: '1px solid #e4b8b4',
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

        {success && (
          <div style={{
            background: 'var(--forest-pale)',
            color: 'var(--forest-dark)',
            border: '1px solid #c4d9cd',
            borderLeft: '4px solid var(--forest)',
            padding: '12px 14px',
            borderRadius: '7px',
            fontSize: '13px',
            marginBottom: '20px',
            fontWeight: 500
          }}>
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '14px' }}>
            <h4 style={{ fontSize: '12px', color: 'var(--forest)', fontWeight: 800, textTransform: 'uppercase', borderBottom: '1px solid var(--line)', paddingBottom: '6px', margin: '0 0 4px' }}>
              Dados da Empresa
            </h4>
            
            <div style={{ display: 'grid', gap: '6px' }}>
              <label htmlFor="companyName" style={{
                fontSize: '11px',
                fontWeight: 760,
                color: '#65716b',
                textTransform: 'uppercase',
                letterSpacing: '0.035em'
              }}>
                Nome da Empresa / Fantasia
              </label>
              <input
                type="text"
                id="companyName"
                name="companyName"
                required
                placeholder="Ex: Marcenaria Rápida"
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 12px',
                  border: '1px solid var(--line-strong)',
                  borderRadius: '7px',
                  background: '#fff',
                  color: 'var(--ink)'
                }}
              />
            </div>

            <div style={{ display: 'grid', gap: '6px' }}>
              <label htmlFor="cnpj" style={{
                fontSize: '11px',
                fontWeight: 760,
                color: '#65716b',
                textTransform: 'uppercase',
                letterSpacing: '0.035em'
              }}>
                CNPJ (Opcional)
              </label>
              <input
                type="text"
                id="cnpj"
                name="cnpj"
                placeholder="Ex: 00.000.000/0001-00"
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 12px',
                  border: '1px solid var(--line-strong)',
                  borderRadius: '7px',
                  background: '#fff',
                  color: 'var(--ink)'
                }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '14px', marginTop: '10px' }}>
            <h4 style={{ fontSize: '12px', color: 'var(--forest)', fontWeight: 800, textTransform: 'uppercase', borderBottom: '1px solid var(--line)', paddingBottom: '6px', margin: '0 0 4px' }}>
              Responsável / Acesso
            </h4>

            <div style={{ display: 'grid', gap: '6px' }}>
              <label htmlFor="name" style={{
                fontSize: '11px',
                fontWeight: 760,
                color: '#65716b',
                textTransform: 'uppercase',
                letterSpacing: '0.035em'
              }}>
                Seu Nome Completo
              </label>
              <input
                type="text"
                id="name"
                name="name"
                required
                placeholder="Ex: Dimas Silva"
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 12px',
                  border: '1px solid var(--line-strong)',
                  borderRadius: '7px',
                  background: '#fff',
                  color: 'var(--ink)'
                }}
              />
            </div>

            <div style={{ display: 'grid', gap: '6px' }}>
              <label htmlFor="email" style={{
                fontSize: '11px',
                fontWeight: 760,
                color: '#65716b',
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
                  border: '1px solid var(--line-strong)',
                  borderRadius: '7px',
                  background: '#fff',
                  color: 'var(--ink)'
                }}
              />
            </div>

            <div style={{ display: 'grid', gap: '6px' }}>
              <label htmlFor="password" style={{
                fontSize: '11px',
                fontWeight: 760,
                color: '#65716b',
                textTransform: 'uppercase',
                letterSpacing: '0.035em'
              }}>
                Escolha uma Senha
              </label>
              <input
                type="password"
                id="password"
                name="password"
                required
                placeholder="Mínimo 6 caracteres"
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 12px',
                  border: '1px solid var(--line-strong)',
                  borderRadius: '7px',
                  background: '#fff',
                  color: 'var(--ink)'
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="button primary"
            style={{
              width: '100%',
              minHeight: '44px',
              marginTop: '16px'
            }}
          >
            {loading ? 'Processando...' : 'Concluir Cadastro'}
          </button>
        </form>

        <div style={{
          marginTop: '28px',
          textAlign: 'center',
          fontSize: '13px',
          color: 'var(--muted)',
          borderTop: '1px solid var(--line)',
          paddingTop: '20px'
        }}>
          Já possui uma conta?{' '}
          <Link href="/login" style={{ color: 'var(--forest)', fontWeight: 700, textDecoration: 'none' }}>
            Faça Login
          </Link>
        </div>
      </div>
    </div>
  );
}
