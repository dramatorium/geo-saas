# GEO SaaS — Node (API + worker aynı image, farklı komut çalıştırır)
# Node 24: CI verify (setup-node 24) + local dev (24.x) + prod runtime hizalı.
FROM node:24-slim

# Prisma openssl gerektirir; cmake+g++ Okami site graph motorunu derler.
#
# ⚠️⚠️ DERLEME ARAÇLARI İMAJDA KALIYOR (çok aşamalı yapı DEĞİL) ve bu bilinçli
#    bir taviz: motor tek bir statik ikili üretiyor, ama Node imajı zaten
#    ~400 MB ve build-essential ~200 MB ekliyor. Çok aşamalı yapıya geçmek
#    doğru olurdu; bunu YAPMADIK çünkü aynı imaj hem API hem worker olarak
#    koşuyor ve iki aşama arasında `npm ci` katmanını paylaşmanın karmaşası,
#    bugünkü ölçekte kazandıracağı yerden fazla. Görüntü boyutu sorun olursa
#    ilk optimizasyon adımı burasıdır.
# ⚠️ `--no-install-recommends`: cmake dolaylı olarak koca bir bağımlılık
#    ağacı çekiyor; bayrak olmadan imaj bir kat daha şişiyor.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        openssl ca-certificates cmake g++ make \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Bağımlılıklar (prisma CLI devDependency'de → generate + migrate deploy için
# tam kurulum gerekir; bu yüzden npm ci NODE_ENV=production'dan ÖNCE çalışır).
COPY package*.json ./
RUN npm ci

# Okami Site Graph & Similarity Core (C++20).
#
# ⚠️⚠️ `COPY . .` ÜSTÜNDE, BİLEREK (08-17'de taşındı). Aşağıya konulduğunda
#    HERHANGİ bir kaynak değişikliği (bir panel satırı, bir test) katmanı
#    geçersiz kılıyor ve 3.048 satırlık C++20 çekirdeği + cmake configure +
#    8 CTest paketi HER DEPLOY'da baştan koşuyordu. Motorun girdisi yalnız
#    `site-graph-core/`; başka hiçbir dosyayla ilgisi yok. Bu sırayla katman
#    yalnız motorun KENDİ kaynağı değişince yeniden kuruluyor.
#    (`deploy-local.sh` npm katmanını korumak için `docker builder prune
#     --keep-storage` kullanıyor; C++ katmanı eski sırada zaten hiç isabet
#     etmiyordu, yani o önlem bu adımı hiç kurtaramıyordu.)
#
# ⚠️⚠️ DERLEME BAŞARISIZ OLURSA İMAJ YAPILMAZ (`&&` zinciri, `|| true` YOK).
#    Sessizce atlamak, motoru olmayan bir imajın üretime gitmesi ve her site
#    graph koşusunun `engine_unavailable` ile degraded dönmesi demekti; belirtisi
#    "özellik çalışmıyor ama hata da vermiyor" olurdu. Derleme kırıldıysa
#    öğrenmenin doğru yeri CI, canlı değil.
# ⚠️ TESTLER DE KOŞUYOR: motor determinizm sözü veriyor ve o söz derleyiciye
#    bağlı (farklı optimizasyon, farklı kayan nokta davranışı). İmajda koşan
#    ikilinin golden vektörü geçtiğini burada doğruluyoruz.
# ⚠️ `services/sitegraph/engineClient.js` ikiliyi bu yolda arıyor; ikisi
#    birlikte değişmek zorunda.
COPY site-graph-core/ ./site-graph-core/
RUN npm run sitegraph:configure \
    && npm run sitegraph:build \
    && npm run sitegraph:test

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
