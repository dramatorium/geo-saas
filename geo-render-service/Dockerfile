# GEO Render Service — Playwright/Chromium (browser + sistem bağımlılıkları hazır).
# Sürüm package.json'daki playwright ile BİREBİR aynı olmalı.
FROM mcr.microsoft.com/playwright:v1.49.1-jammy

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

ENV NODE_ENV=production \
    PORT=3000

# Playwright imajındaki hazır non-root kullanıcı (pwuser, uid 1000).
RUN chown -R pwuser:pwuser /app
USER pwuser

EXPOSE 3000
CMD ["node", "server.js"]
