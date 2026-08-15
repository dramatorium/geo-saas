# Okami landing (Next.js) — üretim imajı.
#
# ⚠️⚠️ BU İMAJ `next.config.ts`teki `output: "standalone"` AYARINA BAĞLI.
#    Runner aşaması yalnız `.next/standalone` klasörünü kopyalıyor; o ayar
#    kaldırılırsa build başarılı görünür ama konteyner "Cannot find module"
#    ile açılmaz. İkisini birlikte düşün.
#
# ⚠️ BUILD BAĞLAMI `landing/` KLASÖRÜ, depo kökü DEĞİL (docker-compose'da
#    `context: ./landing`). Kökteki Express'in `package.json`ı buraya
#    karışmasın diye böyle; landing'in kendi lockfile'ı var.
#
# ⚠️ ÇOK AŞAMALI OLMAK ZORUNDA: build aşaması devDependencies + kaynak +
#    `.next` ara çıktılarıyla ~1,5 GB. Tek aşamalı yazılırsa üretim imajı da
#    o boyutta olur ve VPS diski her deploy'da şişer.

# ───────────────────────── 1) bağımlılıklar ─────────────────────────
FROM node:24-alpine AS deps
WORKDIR /app
# Yalnız manifest kopyalanıyor: kaynak değişince bu katman ÖNBELLEKTEN gelir,
# npm ci yeniden çalışmaz. Sıralamayı bozma, deploy süresi ikiye katlanır.
COPY package.json package-lock.json ./
RUN npm ci

# ───────────────────────── 2) build ─────────────────────────
FROM node:24-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# ⚠️⚠️⚠️ `EXPRESS_ORIGIN` BUILD ARG OLMAK ZORUNDA — RUNTIME ENV YETMEZ.
#    Bu tam olarak yaşandı (08-08 cutover, Caddy çevrilmeden önce yakalandı):
#    compose'da `environment:` altında verilmişti, konteynerde değer DOĞRU
#    görünüyordu (`EXPRESS_ORIGIN=http://api:3000`) ama Express'e devredilen
#    HER yol 500 veriyordu — /api/health, /login, /dashboard, /robots.txt,
#    /app.js… hepsi. Sebep:
#      Next `next.config.ts`teki `rewrites()`i BUILD ZAMANINDA çalıştırıp
#      sonucu `.next/routes-manifest.json`a GÖMÜYOR. Build sırasında değişken
#      tanımsız olduğu için varsayılan `http://localhost:3000` gömüldü ve
#      konteyner içinde localhost KENDİSİ demek → ECONNREFUSED 127.0.0.1:3000.
#    ⚠️ Belirtisi kafa karıştırıcı: `docker compose exec landing env` doğru
#       değeri gösteriyor, yine de çalışmıyor. Doğru yer imajın içindeki
#       manifest: `grep -o 'http://[a-z0-9.:]*' .next/routes-manifest.json`.
#    ⚠️ Runtime `environment:` girdisi compose'da DURUYOR ama rewrite'ları o
#       sürmüyor; ikisini birden değiştir, yoksa build ile runtime ayrışır.
ARG EXPRESS_ORIGIN=http://api:3000
ENV EXPRESS_ORIGIN=${EXPRESS_ORIGIN}
ENV NEXT_TELEMETRY_DISABLED=1

# `public/` altındaki ham betiklerden yorumları sil (Next `public/`i olduğu gibi
# kopyalar, yani oradaki her yorum yayınlanır).
# ⚠️⚠️ `next build`ten ÖNCE olmak zorunda değil ama runner aşamasının `public/`i
#    kopyalamasından ÖNCE olmak zorunda; builder aşamasında burası doğru yer.
# ⚠️ `prebuild`e BAĞLANMADI, bilerek: çalışma ağacındaki dosyayı değiştiriyor ve
#    yerelde `npm run build` çalıştıran kişi sıkıştırılmış kopyayı depoya işler.
RUN npm run build:js

RUN npm run build

# ───────────────────────── 3) runner ─────────────────────────
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3100
ENV HOSTNAME=0.0.0.0

# ⚠️ Root DEĞİL. Express tarafı (`docker-compose.yml` → api) da non-root
#    çalışıyor; aynı en-az-yetki kuralı burada da geçerli.
RUN addgroup --system --gid 1001 okami && adduser --system --uid 1001 okami

# ⚠️⚠️ ÜÇ KOPYA DA GEREKLİ, BİRİNİ ATLAMA:
#    · public/      → görseller, videolar, cerez.js, fontlar
#    · .next/static → JS/CSS paketleri (standalone bunları İÇERMEZ)
#    · .next/standalone → sunucunun kendisi + izlenmiş node_modules
#    `.next/static` atlanırsa sayfa HTML olarak gelir ama stilsiz ve
#    etkileşimsiz kalır — sessiz ve kafa karıştırıcı bir hata.
COPY --from=builder --chown=okami:okami /app/public ./public
COPY --from=builder --chown=okami:okami /app/.next/standalone ./
COPY --from=builder --chown=okami:okami /app/.next/static ./.next/static

USER okami
EXPOSE 3100

# ⚠️ Konteyner içi sağlık kontrolü: Caddy'nin arkasında olduğumuz için
#    dışarıdan bakan `deploy.sh` kontrolü tek başına yetmiyor; compose'un
#    "unhealthy" görüp yeniden başlatabilmesi için bu da lazım.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3100/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
