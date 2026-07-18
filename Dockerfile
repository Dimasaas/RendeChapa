# syntax=docker/dockerfile:1

# Compila o RendeChapa com as dependências fixadas no package-lock.json.
FROM node:22-bookworm-slim AS builder
WORKDIR /app

ARG NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY
ENV NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=${NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY}

COPY package.json package-lock.json ./
RUN npm ci

COPY . ./
RUN npm run build

# Imagem final mínima para uma VPS. Não contém o código-fonte nem ferramentas de build.
FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

RUN groupadd --system rendechapa && useradd --system --gid rendechapa --create-home rendechapa

COPY --from=builder --chown=rendechapa:rendechapa /app/dist/standalone ./dist/standalone
COPY --from=builder --chown=rendechapa:rendechapa /app/dist/client ./dist/client

USER rendechapa
EXPOSE 3000

CMD ["node", "dist/standalone/server.js"]
