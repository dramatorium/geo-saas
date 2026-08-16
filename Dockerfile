# GEO SaaS — Node (API + worker aynı image, farklı komut çalıştırır)
# Node 24: CI verify (setup-node 24) + local dev (24.x) + prod runtime hizalı.
FROM node:24-slim

# Prisma openssl gerektirir
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Bağımlılıklar (prisma CLI devDependency'de → generate + migrate deploy için
# tam kurulum gerekir; bu yüzden npm ci NODE_ENV=production'dan ÖNCE çalışır).
COPY package*.json ./
RUN npm ci

# Kaynak + Prisma client üret
COPY . .
RUN npx prisma generate

# Tailwind statik CSS derle (Play CDN yerine → CSP script-src 'self'). tailwindcss
# devDependency, npm ci ile (NODE_ENV=production'dan ÖNCE) kuruldu → burada erişilebilir.
RUN npm run build:css

# Servis edilen betiklerden yorumları sil (esbuild devDependency, npm ci ile kuruldu).
# ⚠️⚠️ BU ADIM YALNIZ İMAJIN İÇİNDE ÇALIŞIR ve öyle kalmalı. Depodaki ve CI
#    checkout'undaki panel kaynağı okunaklı kalıyor; onlarca nöbetçi test onu
#    DÜZ METİN olarak okuyor (fonksiyon var mı, rota listede mi diye) ve
#    ajanlar da okuyor. Bunu `prebuild`e ya da CI verify adımına bağlarsan
#    testler sıkıştırılmış kaynağı okumaya başlar ve toplu hâlde kırılır.
# ⚠️ Panel kaynağı 08-16'da `panel/` altında dokuz parçaya bölündü; bu adım
#    parçaların HER BİRİNİ ayrı ayrı temizliyor (`scripts/build-js.mjs`
#    HEDEFLER listesi). Sunucu açılışta birleştirip `/app.js` olarak veriyor,
#    yani birleşim de yorumsuz çıkıyor. Parça eklersen listeye de ekle.
# ⚠️ `build:css`ten SONRA: sıra önemli değil ama ikisi de `chown`dan ve
#    NODE_ENV=production'dan ÖNCE olmak zorunda (devDependency'ler gerekiyor).
# ⚠️ `?v=` damgasına dokunmaya gerek yok: `server.js` -> `assetVer()` SHA1'i
#    sunucu açılışında hesaplıyor, yani sıkıştırılmış dosyayı görüyor.
RUN npm run build:js

# Non-root çalıştırma: node:24-slim'de hazır 'node' (uid 1000) kullanıcısı var.
# /app sahipliğini ona devret — runtime'da config/mockStore.json yazımı ve
# açılışta `npx prisma migrate deploy` (node_modules/.bin) için gerekli.
RUN chown -R node:node /app

ENV NODE_ENV=production
USER node
EXPOSE 3000

# Varsayılan: API. Worker docker-compose'da komutu override eder.
CMD ["node", "server.js"]
