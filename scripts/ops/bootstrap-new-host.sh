#!/usr/bin/env bash
# GEO SaaS — SIFIRDAN YENİ MAKİNEDE AYAĞA KALDIRMA (felaket kurtarma).
#
# ⚠️⚠️ NE İÇİN VAR: üretim VPS'i tamamen gittiğinde (disk arızası, sağlayıcı
#    hesabı kapanması, silinme) sistemi temiz bir Ubuntu sunucuda geri getirmek.
#    08-21'e kadar bu yol HİÇ YAZILMAMIŞTI; sistemin nasıl kurulduğu yalnız
#    kurucunun hafızasındaydı ve `deploy.sh` var olan bir kurulumu GÜNCELLİYOR,
#    sıfırdan kurmuyor.
#
# ⚠️⚠️ BU BETİK HER ŞEYİ YAPAMAZ VE YAPTIĞINI İDDİA ETMİYOR. Üç şey insan ister:
#      1. `.env`  — sırlar depoda YOK. Parola yöneticisinden ya da off-site
#         kopyadan gelmeli. ⚠️ Bu dosyanın sunucu DIŞINDA bir kopyası yoksa
#         sistem geri gelmez; yedek stratejisinin en kırılgan noktası burası.
#      2. DNS     — alan adının yeni IP'ye çevrilmesi.
#      3. Veri    — off-site yedekten indirilmesi (--dump ile ver).
#    Betik bu üçünü ADIM ADIM sorar ve eksikse DURUR; "kurulmuş gibi" görünüp
#    yarım bir sistem bırakmaz.
#
# Kullanım (yeni sunucuda, root):
#   bash bootstrap-new-host.sh                          # yalnız altyapı + kod
#   bash bootstrap-new-host.sh --dump /yol/yedek.sql.gz # veriyle birlikte
#   bash bootstrap-new-host.sh --dump <eski.sql.gz> --sifirla  # 08-22 öncesi biçim
#   bash bootstrap-new-host.sh --dry-run                # ne yapacağını yaz, yapma
set -uo pipefail

DEPO="${GEO_REPO_URL:-https://github.com/dramatorium/geo-saas.git}"
DIZIN="${GEO_PROJECT_DIR:-/opt/geo-saas}"
DAL="${GEO_BRANCH:-main}"
dump=""
kuru=0
sifirla=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dump) dump="${2:-}"; shift 2 ;;
    # ⚠️⚠️ ESKİ BİÇİM YEDEK (2026-08-22 öncesi, `--clean --if-exists` taşımayan).
    #    Hedef BOŞ değilse (bu betik ikinci kez koşuyorsa ya da postgres
    #    volume'ü duruyorsa) böyle bir dump "relation already exists" ile düşer.
    #    Bu bayrak, yüklemeden ÖNCE şemayı düşürüyor. RUNBOOK 4.1 ile aynı adım.
    #    ⚠️ VERİ SİLER: yalnız felaket kurtarmada, hedefin atılabilir olduğunu
    #       bilerek kullan.
    --sifirla) sifirla=1; shift ;;
    --dry-run) kuru=1; shift ;;
    *) echo "bilinmeyen argüman: $1" >&2; exit 2 ;;
  esac
done

# ⚠️⚠️ DUMP YOLU MUTLAKLAŞTIRILIYOR (2026-08-22 ikinci denetim). Yol göreliyse
#    ilk kontrol (`[ -f "$dump" ]`) betiğin CWD'sine göre bakıyor, ama tatbikat
#    `cd "$DIZIN"` sonrasına göre bakıyordu. Ölçüldü: `--dump ./yedek.sql.gz`
#    ilk kontrolden GEÇİYOR, tatbikatta "geri yüklenecek yedek bulunamadı" ile
#    kritik alarm verip `dur` çağırıyor. Yani felaket kurtarma, operatör göreli
#    yol yazdığı için duruyordu.
if [ -n "$dump" ]; then
  case "$dump" in
    /*) : ;;
    *) dump="$(cd "$(dirname "$dump")" 2>/dev/null && pwd)/$(basename "$dump")" ;;
  esac
fi

yaz() { printf '\n\033[1m→ %s\033[0m\n' "$*"; }
dur() { printf '\n\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
calistir() { if [ "$kuru" -eq 1 ]; then echo "   [kuru] $*"; else eval "$@"; fi; }

[ "$(id -u)" = "0" ] || dur "root olarak çalıştır (docker kurulumu gerekiyor)."

# ─── 1) Docker ───
yaz "[1/7] Docker"
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "   zaten kurulu: $(docker --version)"
else
  calistir "curl -fsSL https://get.docker.com | sh"
  calistir "systemctl enable --now docker"
fi

# ─── 2) Kod ───
yaz "[2/7] Kod"
if [ -d "$DIZIN/.git" ]; then
  echo "   mevcut kopya güncelleniyor"
  calistir "git -C '$DIZIN' fetch --depth 1 origin '$DAL' && git -C '$DIZIN' reset --hard 'origin/$DAL'"
else
  calistir "mkdir -p '$DIZIN'"
  calistir "git clone --depth 1 --branch '$DAL' '$DEPO' '$DIZIN'"
fi

# ─── 3) .env ───
# ⚠️ EN KRİTİK ADIM. Buradan sonrası .env olmadan anlamsız: veritabanı parolası,
#    JWT sırrı, şifreleme anahtarı, sağlayıcı anahtarları hep orada. Özellikle
#    `GSC_TOKEN_ENC_KEY` kaybolursa şifreli sırlar ÇÖZÜLEMEZ ve yedekten dönmek
#    bile yetmez; o yüzden burada uyarı var.
yaz "[3/7] .env"
if [ -f "$DIZIN/.env" ]; then
  echo "   .env bulundu ($(wc -c < "$DIZIN/.env") bayt)"
else
  cat <<'BILGI'
   .env YOK.

   ⚠️ Sırlar depoda tutulmuyor, bu bilinçli. Şimdi yapman gereken:
      1. Parola yöneticisinden / off-site kopyadan .env dosyasını al
      2. Bu sunucuda $DIZIN/.env olarak yaz (chmod 600)
      3. Bu betiği tekrar çalıştır

   ⚠️ Eski .env'i kaybettiysen ŞUNLAR YENİDEN ÜRETİLEMEZ ve veri erişilemez olur:
      · GSC_TOKEN_ENC_KEY    (şifreli sağlayıcı jetonları çözülemez)
      · GEO_BACKUP_ENC_PASSPHRASE (şifreli yedekler açılamaz)
   Diğerleri (JWT sırrı, DB parolası) yenilenebilir ama oturumlar düşer.
BILGI
  dur ".env eksik; kurulum durduruldu."
fi
calistir "chmod 600 '$DIZIN/.env'"

# ─── 4) Servisler ───
# ⚠️⚠️ VERİ VARSA ÖNCE YALNIZ POSTGRES (2026-08-22 ikinci denetim, KATASTROFİK
#    bulgu). Eskiden burada TÜM servisler kalkıyordu; `docker-compose.yml` api'yi
#    `sh -c "npx prisma migrate deploy && node server.js"` ile açtığı için o an
#    52 tablonun tamamı kuruluyor ve [6/7] adımındaki dump BOŞ OLMAYAN bir
#    hedefe yükleniyordu. Ölçüldü (PostgreSQL 16):
#      ERROR:  relation "User" already exists
#      psql çıkış kodu 3 -> "üretime yükleme BAŞARISIZ"
#      User satır sayısı: 0
#    Yani felaket kurtarmanın tek yolu, tam da felaket anında çalışmıyordu.
#    Sıra artık: postgres tek başına -> dump yüklenir -> tüm servisler açılır
#    (migration zaten dump'ın içinde geldiği için `migrate deploy` no-op olur).
if [ -n "$dump" ]; then
  yaz "[4/7] Servisler (önce YALNIZ postgres: veri, uygulamadan ÖNCE yüklenmeli)"
  calistir "cd '$DIZIN' && docker compose up -d --build postgres" \
    || dur "postgres başlatılamadı."
else
  yaz "[4/7] Servisler"
  calistir "cd '$DIZIN' && docker compose up -d --build" \
    || dur "servisler başlatılamadı."
fi

# ─── 5) Postgres hazır mı ───
yaz "[5/7] Postgres bekleniyor"
if [ "$kuru" -eq 0 ]; then
  hazir=0
  for _ in $(seq 1 120); do
    if docker compose -f "$DIZIN/docker-compose.yml" exec -T postgres pg_isready -U geosaas -d geosaas >/dev/null 2>&1; then
      hazir=1; break
    fi
    sleep 1
  done
  [ "$hazir" -eq 1 ] || dur "Postgres 120 sn içinde hazır olmadı."
  echo "   hazır"
fi

# ─── 6) Veri ───
yaz "[6/7] Veri"
if [ -n "$dump" ]; then
  [ -f "$dump" ] || dur "dump dosyası yok: $dump"
  # ⚠️⚠️ YOL DOĞRULAMASI (08-21 denetim bulgusu). Aşağıdaki komutlar `eval`den
  #    geçiyordu ve yol TEK TIRNAK içine gömülüyordu: içinde apostrof olan bir
  #    yol tırnağı kırıp komutu bozuyordu. Bu, tam da FELAKET ANINDA, elle yol
  #    yazarken patlayan bir hata. Kabuk metakarakterleri reddediliyor; geri
  #    yükleme yolları zaten sade dosya adları.
  case "$dump" in
    *[\'\"\`\$\;\|\&\<\>\(\)]*|*' '*)
      dur "dump yolunda kabuk metakarakteri ya da boşluk var; güvenli değil: $dump" ;;
  esac
  # ⚠️ ÖNCE TATBİKAT, SONRA ÜRETİM. Doğrulanmamış bir dump'ı yeni sisteme
  #    yüklemek, felaketin üstüne ikinci bir felaket koymaktır.
  yaz "   yedek önce tatbikatla doğrulanıyor (üretime dokunmadan)"
  calistir "cd '$DIZIN' && scripts/ops/restore-drill.sh --file '$dump'" \
    || dur "yedek restore tatbikatından GEÇEMEDİ; bu dosyayla devam etme."
  yaz "   üretime yükleniyor"
  # ⚠️⚠️ BU ADIM `eval`DEN GEÇMİYOR, bilerek (08-21 denetim bulgusu). Üretime
  #    veri yazan tek yer burası; `eval` üzerinden geçen bir yol, tırnak
  #    kırılmasıyla bambaşka bir komuta dönüşebilir. Doğrudan boru hattı
  #    kullanılıyor ve `"$dump"` çift tırnak içinde, yani kabuk onu tek
  #    argüman olarak görüyor.
  if [ "$kuru" -eq 1 ]; then
    echo "   [kuru] $dump -> üretim veritabanına yüklenecekti"
    [ "$sifirla" -eq 1 ] && echo "   [kuru] önce DROP SCHEMA public CASCADE koşacaktı"
  else
    if [ "$sifirla" -eq 1 ]; then
      yaz "   --sifirla verildi: şema düşürülüyor (VERİ SİLİNİYOR)"
      docker compose -f "$DIZIN/docker-compose.yml" exec -T postgres \
        psql -v ON_ERROR_STOP=1 -U geosaas -d geosaas \
        -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;' \
        || dur "şema düşürülemedi; yükleme yapılmadı."
    fi
    case "$dump" in
      *.enc)
        [ -n "${GEO_BACKUP_ENC_PASSPHRASE:-}" ] || dur "şifreli dump için GEO_BACKUP_ENC_PASSPHRASE gerekli."
        openssl enc -d -aes-256-cbc -pbkdf2 -pass env:GEO_BACKUP_ENC_PASSPHRASE -in "$dump" \
          | gzip -dc \
          | docker compose -f "$DIZIN/docker-compose.yml" exec -T postgres psql -v ON_ERROR_STOP=1 -U geosaas -d geosaas \
          || dur "üretime yükleme BAŞARISIZ; veritabanı yarım kalmış olabilir."
        ;;
      *)
        gzip -dc "$dump" \
          | docker compose -f "$DIZIN/docker-compose.yml" exec -T postgres psql -v ON_ERROR_STOP=1 -U geosaas -d geosaas \
          || dur "üretime yükleme BAŞARISIZ; veritabanı yarım kalmış olabilir."
        ;;
    esac
  fi
else
  echo "   dump verilmedi; BOŞ veritabanıyla devam ediliyor."
  echo "   ⚠️ Müşteri verisi GELMEYECEK. Felaket kurtarmadaysan --dump ile yedeği ver."
  # ⚠️⚠️ HATA YUTULMUYOR (2026-08-22 ikinci denetim). `calistir` çıktısı hiç
  #    kontrol edilmiyordu ve `set -e` yok: migration çökse betik [7/7]'ye geçip
  #    "Kurulum bitti" diyordu. Operatör kurulmuş sanır, şema YOKTUR.
  calistir "cd '$DIZIN' && docker compose exec -T api npx prisma migrate deploy" \
    || dur "prisma migrate deploy BAŞARISIZ; şema kurulmadı, kurulum yarım."
fi

# ─── 6.5) Veri yüklendiyse KALAN servisleri şimdi aç ───
# ⚠️ Bu adım [4/7]'de bilerek ertelendi: api açılışta `prisma migrate deploy`
#    koşuyor ve dump'tan ÖNCE açılsaydı hedef dolu olurdu (bkz. [4/7] notu).
if [ -n "$dump" ]; then
  yaz "[6.5/7] Kalan servisler"
  calistir "cd '$DIZIN' && docker compose up -d --build" \
    || dur "servisler başlatılamadı (veri yüklendi, uygulama ayağa kalkmadı)."
fi

# ─── 7) Doğrulama ───
yaz "[7/7] Sağlık"
if [ "$kuru" -eq 0 ]; then
  sleep 5
  if curl -sf -m 10 http://localhost:3000/api/health >/dev/null 2>&1; then
    echo "   API ayakta"
  else
    echo "   ⚠️ API /api/health yanıt vermiyor; 'docker compose logs api' ile bak." >&2
  fi
  docker compose -f "$DIZIN/docker-compose.yml" ps
fi

cat <<'SON'

────────────────────────────────────────────────────────
Kurulum bitti. ⚠️ İNSAN GEREKTİREN ADIMLAR KALDI:

  1. DNS: www.okamihub.com A kaydını bu sunucunun IP'sine çevir.
     (Caddy sertifikayı DNS yayıldıktan sonra kendisi alır.)
  2. Cron: scripts/ops/install-cron.sh
     ⚠️ Off-site ve şifreleme değişkenleri kabukta TANIMLI iken çalıştır,
        yoksa cron satırları onlarsız yazılır.
  3. İlk yedeği hemen al ve tatbikat yap:
       scripts/ops/backup-db.sh && scripts/ops/restore-drill.sh
  4. RUNBOOK.md §5'teki off-site yapılandırmasını doğrula.
────────────────────────────────────────────────────────
SON
