# RendeChapa na VPS

O RendeChapa usa dois contêineres isolados: a aplicação web e um PostgreSQL exclusivo. O proxy Caddy continua sendo compartilhado com a VPS, mas os dados e a rede interna do projeto são independentes do Engrena.

## 1. Configurar os segredos

Na pasta `/opt/rendechapa`, crie `.env` a partir do exemplo:

```bash
cp .env.example .env
chmod 600 .env
```

Preencha obrigatoriamente:

- `POSTGRES_PASSWORD`: senha longa e aleatória do banco;
- `SUPERADMIN_EMAIL`: normalmente `comercial@rendechapa.com.br`;
- `SUPERADMIN_PASSWORD`: senha inicial forte para o painel superadmin;
- `SMTP_PASSWORD`: senha da caixa `comercial@rendechapa.com.br` na Hostinger.

O SMTP está preparado para `smtp.hostinger.com`, SSL, porta `465`. Nenhum segredo deve ser commitado no Git.

## 2. Subir na VPS atual

Use o complemento de rede do Caddy:

```bash
docker compose -p rendechapa -f docker-compose.yml -f docker-compose.vps.yml up -d --build
```

O banco é criado automaticamente e a conta superadmin é semeada na primeira inicialização quando `SUPERADMIN_PASSWORD` está preenchida.

## 3. Verificar

```bash
docker compose -p rendechapa -f docker-compose.yml -f docker-compose.vps.yml ps
curl -I http://127.0.0.1:3101
```

Verifique no navegador:

- `/` — landing page;
- `/criar-conta` — registro e confirmação;
- `/entrar` — login;
- `/recuperar-senha` — recuperação por e-mail;
- `/painel` — área autenticada;
- `/admin` — painel exclusivo do superadmin;
- `/ferramenta` — otimizador autenticado.

## 4. Atualizar

```bash
git pull
docker compose -p rendechapa -f docker-compose.yml -f docker-compose.vps.yml up -d --build
```

## 5. Backup do banco

Exemplo de backup lógico:

```bash
docker compose -p rendechapa exec -T db pg_dump -U rendechapa rendechapa > rendechapa-backup.sql
```

Para restaurar, valide primeiro o arquivo e use uma janela de manutenção. Não remova o volume `rendechapa_db_data` durante atualizações normais.

## Observações

- Bloquear um usuário encerra as sessões dele imediatamente.
- Tokens de confirmação e recuperação são de uso único e expiram.
- O último superadmin não pode ser rebaixado ou excluído.
- Projetos do otimizador continuam em `localStorage`; a migração para projetos sincronizados é uma evolução separada.
