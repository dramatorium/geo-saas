# GEO SaaS — Node (API + worker aynı image, farklı komut çalıştırır)
FROM node:22-slim

# Prisma openssl gerektirir
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Bağımlılıklar (prisma CLI dahil -> generate + db push için tam kurulum)
COPY package*.json ./
RUN npm ci

# Kaynak + Prisma client üret
COPY . .
RUN npx prisma generate

ENV NODE_ENV=production
EXPOSE 3000

# Varsayılan: API. Worker docker-compose'da komutu override eder.
CMD ["node", "server.js"]
