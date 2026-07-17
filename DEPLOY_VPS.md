# RendeChapa na VPS

Este projeto está preparado para ser executado em uma VPS Linux com Docker. Não há banco de dados, credenciais ou variáveis obrigatórias: os projetos ficam salvos somente no navegador de cada usuário.

## Requisitos da VPS

- Ubuntu 22.04+ ou outra distribuição Linux com Docker Engine e Docker Compose Plugin;
- porta 80/443 liberada no firewall para o proxy reverso;
- pelo menos 1 GB de RAM para compilar a imagem na própria VPS. Para menos memória, construa a imagem em outra máquina e envie-a ao servidor.

## Subir com Docker

1. Copie o projeto para a VPS.
2. Na pasta do projeto, escolha a porta externa em `.env` (opcional):

   ```bash
   cp .env.example .env
   ```

3. Inicie o serviço:

   ```bash
   docker compose -p rendechapa up -d --build
   ```

4. Verifique o serviço:

   ```bash
   docker compose -p rendechapa ps
   curl http://127.0.0.1:3101
   ```

5. Configure o domínio planejado `rendechapa.com.br`:

   - crie um registro DNS `A` para `rendechapa.com.br` apontando para o IP público da VPS;
   - crie outro registro `A` para `www.rendechapa.com.br` apontando para o mesmo IP;
   - copie `deploy/nginx-rendechapa.com.br.conf` para `/etc/nginx/sites-available/rendechapa.com.br`;
   - habilite o arquivo com um link em `/etc/nginx/sites-enabled/` e recarregue o Nginx;
   - depois que o DNS estiver propagado, emita o HTTPS com Certbot:

     ```bash
     sudo certbot --nginx -d rendechapa.com.br -d www.rendechapa.com.br
     ```

   O arquivo Nginx encaminha o tráfego HTTPS/HTTP ao RendeChapa no slot isolado `http://127.0.0.1:3101`. Isso evita alterar ou disputar a porta usada pelo `engrena.online`.

Para atualizar uma versão já instalada:

```bash
docker compose -p rendechapa up -d --build

### VPS compartilhada com o proxy Caddy

Quando a VPS já possui o Caddy no Docker (como na infraestrutura atual), use
também o complemento `docker-compose.vps.yml`. Ele conecta somente o serviço
RendeChapa à rede externa do proxy, sem alterar os containers existentes:

```bash
docker compose -p rendechapa -f docker-compose.yml -f docker-compose.vps.yml up -d --build
```
```

## Executar sem Docker

É necessário Node.js 22.13 ou superior.

```bash
npm ci
npm run build
PORT=3000 HOST=0.0.0.0 npm start
```

O servidor Node gerado fica em `dist/standalone/server.js`. O comando `npm run start:vinext` continua disponível como alternativa de teste do runtime vinext.

## Executar em localhost

Para desenvolvimento com atualização automática:

```bash
npm install
npm run dev
```

Para testar a mesma saída de produção que será usada na VPS:

```bash
npm run build
npm start
```

Abra `http://localhost:3000`.

## Limites atuais de infraestrutura

- Não há autenticação, banco de dados ou armazenamento compartilhado.
- Projetos salvos são armazenados via `localStorage`: cada navegador/dispositivo possui sua própria lista.
- O projeto ainda inclui os arquivos de Sites/Cloudflare para manter compatibilidade com a publicação atual. Eles não são necessários para Docker/VPS.
- O runtime `vinext` é experimental; antes de um lançamento comercial amplo, mantenha monitoramento, backups do repositório e um ambiente de homologação.
