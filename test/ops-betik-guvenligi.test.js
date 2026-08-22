/**
 * OPS BETİKLERİ — denetimde bulunan üç kusurun nöbetçisi.
 *
 * ⚠️⚠️ Bu üç bulgu 2026-08-21 karşıt incelemesinde çıktı ve üçü de "kod
 *    çalışıyor gibi görünüyor ama yanlış anda yanlış şey yapıyor" sınıfından.
 *    Kabuk betikleri süitte çalıştırılamıyor (üretime dokunuyorlar), o yüzden
 *    burada KORUMANIN VARLIĞI sınanıyor; davranış gerekçeleri betiklerin
 *    içinde yazılı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/* ═══════ Bulgu 1: eş zamanlı tatbikat sahte KRİTİK alarm üretiyordu ═══════ */

test('⚠️⚠️ restore-drill: koşan tatbikat varken ÖLDÜRMÜYOR, ama BAYAT artık bloke etmiyor', () => {
  /* İki tur bulgu üst üste:
     08-21: konteyner adı SABİT ve betik başlarken koşulsuz `docker rm -f`
       yapıyordu; cron ile elle çalıştırma çakışınca koşan tatbikatın konteyneri
       ORTASINDA ölüyor ve yedek SAPASAĞLAMKEN kritik alarm gidiyordu.
     08-22: eklenen kontrol yalnız BAKIYOR, kilit ALMIYORDU (TOCTOU) ve daha
       sinsisi, `--keep` ile bırakılan bir konteyner SONSUZA kadar ayakta kalıp
       ondan sonraki HER haftalık turu "atlandı" yapıyordu. Restore tatbikatı
       sessizce durur ve kimse fark etmez.
     Çözüm: karar konteynerin YAŞINA bakıyor. Genç = gerçek tatbikat, atla;
     bayat = artık, temizle ve devam et. */
  const s = oku('scripts/ops/restore-drill.sh');
  const i = s.indexOf('BAYAT_SN');
  const j = s.indexOf('docker rm -f "$KAP"', s.indexOf('─── 3)'));
  assert.ok(i > 0, 'çakışma kontrolü yok: eş zamanlı tatbikat birbirini öldürür');
  assert.ok(i < j, 'çakışma kontrolü `docker rm -f`ten SONRA: koruma işe yaramaz');
  const blok = s.slice(i, i + 1400);
  assert.match(blok, /keep=1/, 'çakışmada `keep` ayarlanmıyor: trap ÖTEKİNİN konteynerini siler');
  assert.match(blok, /exit 0/, 'çakışmada başarısızlıkla çıkılıyor: bu bir arıza değil, atlanacak bir tur');
  assert.match(blok, /yas_sn/, 'yaş kontrolü yok: `--keep` artığı tatbikatı kalıcı olarak susturur');
});

test('⚠️⚠️ tatbikat DOLU HEDEFE yüklemeyi de sınıyor (gerçek kurtarma koşulu)', () => {
  /* KATASTROFİK bulgu (08-22): tatbikat BOŞ bir konteynere yükleme sınıyordu,
     ama belgelenmiş hiçbir geri yükleme hedefi boş DEĞİL: compose api'yi
     `npx prisma migrate deploy && node server.js` ile açıyor, yani servisler
     kalkar kalkmaz 52 tablo kuruluyor. `--clean` taşımayan dump o hedefte
     "relation already exists" ile düşüyor ve müşteri verisinin SIFIR satırı
     geliyordu. Yani elde doğrulanmış restore değil, doğrulanmış BAŞKA BİR ŞEY
     vardı. */
  const s = oku('scripts/ops/restore-drill.sh');
  assert.match(s, /DOLU HEDEFE YÜKLENEMİYOR/,
    'tatbikat dolu hedef koşulunu sınamıyor: gerçek prosedür hiç denenmiyor');
  assert.ok(s.indexOf('ikinci_hata') > s.indexOf('─── 5)'),
    'ikinci yükleme içerik doğrulamasından ÖNCE: sıralama yanlış');
});

test('⚠️⚠️ yedek dump\'ı `--clean --if-exists` ile alınıyor', () => {
  /* Bayraklar olmadan dump YALNIZ boş hedefe yüklenebiliyor; gerçek hedef dolu. */
  const b = oku('scripts/ops/backup-db.sh');
  assert.match(b, /pg_dump --clean --if-exists/,
    'günlük yedek dolu hedefe yüklenemez (felaket kurtarma çalışmaz)');
  const d = oku('scripts/ops/deploy-local.sh');
  assert.match(d, /pg_dump --clean --if-exists/,
    'predeploy dump geri alma hedefine yüklenemez');
});

test('⚠️⚠️ deploy: yedekleme rsync\'i patlarsa DURUYOR (geri alma kaynağı yarım kalmasın)', () => {
  /* Ölçüldü: rsync "No space left on device" döndüğünde hata YUTULUYOR, betik
     devam ediyor ve geri alma yarım kopyayı `--delete` ile üretime yazıp
     ORADA OLMAYAN DOSYALARI SİLİYORDU. Eski çalışan sürüm zaten `rm -rf`
     edilmişti: site komple kapalı, geri dönülecek kopya yok. */
  const s = oku('scripts/ops/deploy-local.sh');
  assert.match(s, /if ! rsync -a[^\n]*"\$PREV\.new"/,
    'yedekleme rsync\'inin çıkış kodu kontrol edilmiyor');
  assert.ok(s.indexOf('"$PREV.new"') < s.indexOf('rm -rf "$PREV"\nmv'),
    'eski kopya, yenisi hazır olmadan siliniyor');
  assert.match(s, /GERİ ALMA İPTAL/, 'geri alma kaynağının bütünlüğü kontrol edilmiyor');
});

test('⚠️⚠️ deploy: `docker compose up` başarısızsa deploy BAŞARILI sayılmıyor', () => {
  /* Ölçüldü: `up` patladığında ESKİ konteynerler ayakta kaldığı için üç sağlık
     kontrolü de yeşil dönüyor ve betik "deploy başarılı" deyip 0 ile çıkıyordu.
     CI yeşil, kod hiç değişmemiş. */
  const s = oku('scripts/ops/deploy-local.sh');
  assert.doesNotMatch(s, /docker compose up -d api landing worker \|\| true/,
    '`|| true` geri gelmiş: başarısız başlatma başarı gibi görünür');
  assert.match(s, /baslatma_hatasi/, 'başlatma hatası izlenmiyor');
  assert.match(s, /sağlık kontrolü atlandı \(konteynerler başlatılamadı\)/,
    'başlatma başarısızken sağlık döngüsü yine koşuyor: eski konteynerlere bakar');
});

test('⚠️ deploy: sağlık jetonu İKİ addan da okunuyor', () => {
  /* `.env`te yalnız `GEO_HEALTH_TOKEN=` aranıyordu ama uygulamanın okuduğu ad
     `HEALTH_CHECK_TOKEN`. Ölçüldü: okunan değer BOŞ, yani /deep bağımlılık
     kontrolü hiç koşmuyordu. RUNBOOK'ta "kapandı" yazan koruma kapalıydı. */
  const s = oku('scripts/ops/deploy-local.sh');
  assert.match(s, /HEALTH_CHECK_TOKEN\|GEO_HEALTH_TOKEN/,
    'jeton yalnız tek addan okunuyor: kontrol sessizce atlanır');
});

test('⚠️⚠️ cron: sırlar crontab satırına GÖMÜLMÜYOR', () => {
  /* cron satırı `/bin/sh -c "<tam satır>"` olarak koşuyor (passphrase `ps`te
     görünür, syslog'a yazılır) ve crontab(5) gereği kaçışlanmamış `%` satır
     sonuna çevriliyor: `%` içeren bir passphrase yedek cron'unu HİÇ
     çalıştırmıyordu. */
  const s = oku('scripts/ops/install-cron.sh');
  assert.doesNotMatch(s, /GEO_BACKUP_ENC_PASSPHRASE='\$GEO_BACKUP_ENC_PASSPHRASE'/,
    'passphrase hâlâ cron satırına gömülüyor');
  assert.match(s, /OPS_ENV/, 'ortam dosyası yok');
  assert.match(s, /install -m 600/, 'ortam dosyası 600 ile yazılmıyor: sır okunabilir');
});

test('⚠️ cron: `.env` okunuyor ve eksik yapılandırma SESSİZ geçmiyor', () => {
  /* RUNBOOK ".env'e ekle, sonra install-cron'u çalıştır" diyor ama betik yalnız
     kabuktan okuyordu: operatör "off-site + şifreli yedek kuruldu" der, sunucudan
     tek bayt çıkmaz ve yedekler düz metin kalırdı. */
  const s = oku('scripts/ops/install-cron.sh');
  assert.match(s, /ortamdan_al/, '.env okunmuyor');
  assert.match(s, /DUZ METIN yazilacak/, 'şifreleme yoksa uyarı verilmiyor');
  assert.match(s, /off-site hedefi YOK/, 'off-site yoksa uyarı verilmiyor');
});

test('⚠️ cron: bozuk işaret kullanıcının kendi satırlarını silmiyor', () => {
  /* `sed "/BEGIN/,/END/d"` END bulunamazsa dosyanın SONUNA kadar siler. */
  const s = oku('scripts/ops/install-cron.sh');
  assert.match(s, /isaretleri bozuk/, 'işaret bütünlüğü kontrol edilmiyor');
});

test('⚠️⚠️ üretim imajı yedekleri TAŞIMIYOR', () => {
  /* `Dockerfile` `COPY . .` yapıyor, build context /opt/geo-saas ve `backups`
     orada duruyor: imajın içinde 14 günlük TAM ÜRETİM DÖKÜMLERİ taşınıyordu.
     `chown -R node:node /app` yüzünden uygulama kullanıcısı da okuyabiliyordu. */
  const s = oku('.dockerignore');
  assert.match(s, /^backups$/m, 'yedekler imaja giriyor: imaj sızıntısı = tüm müşteri veritabanı');
});

test('⚠️ restore-drill üretim veritabanına HİÇ dokunmuyor', () => {
  /* Tatbikatın tek güvencesi bu: `docker compose` üzerinden üretim postgres'ine
     komut gönderen bir satır olsaydı tatbikat, felaket senaryosunun kendisi
     olurdu. */
  const kod = oku('scripts/ops/restore-drill.sh')
    .split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
  assert.doesNotMatch(kod, /docker\s+compose/,
    'restore-drill `docker compose` kullanıyor: üretim postgres\'ine dokunma riski');
});

/* ═══════ Bulgu 2: üretime yazan yol `eval`den geçiyordu ═══════ */

test('⚠️⚠️ bootstrap: üretime yükleme `eval`den GEÇMİYOR', () => {
  /* Üretime veri yazan tek yer orası; `eval` üzerinden geçen bir yol, tırnak
     kırılmasıyla bambaşka bir komuta dönüşebilir. Daha sık yaşanacak hâli:
     içinde apostrof olan bir yol, tam da FELAKET ANINDA komutu bozar. */
  const s = oku('scripts/ops/bootstrap-new-host.sh');
  const bas = s.indexOf('üretime yükleniyor');
  assert.ok(bas > 0, 'üretime yükleme adımı bulunamadı');
  const blok = s.slice(bas, s.indexOf('─── 7)'));
  assert.doesNotMatch(blok, /calistir\s+"[^"]*psql/,
    'üretime yükleme hâlâ `calistir` (eval) üzerinden geçiyor');
  assert.match(blok, /gzip -dc "\$dump"/, 'dump yolu çift tırnakla geçirilmiyor');
});

test('⚠️ bootstrap: dump yolunda kabuk metakarakteri reddediliyor', () => {
  const s = oku('scripts/ops/bootstrap-new-host.sh');
  assert.match(s, /kabuk metakarakteri/,
    'dump yolu doğrulanmıyor: apostrof içeren yol kurtarma sırasında betiği bozar');
});

/* ═══════ Bulgu 3: sağlık kontrolünde fail-open ═══════ */

test('⚠️⚠️ deploy sağlık kontrolü sayısal olmayan boyutta FAIL-OPEN değil', () => {
  /* Önceki hâl `[ ... -lt ... ] 2>/dev/null` idi: sayısal olmayan değerde `[`
     hata veriyor, yönlendirme onu gizliyor, koşul false oluyor ve kontrol
     SESSİZCE GEÇİYORDU. Doğrulayamadığımız şeyi "sağlıklı" saymak, kontrolü
     hiç koymamaktan beter: yanlış güven veriyor. */
  const s = oku('scripts/ops/deploy-local.sh');
  const bas = s.indexOf('size_download');
  const blok = s.slice(bas, bas + 900);
  assert.match(blok, /\*\[!0-9\]\*/,
    'sayısal olmayan boyut reddedilmiyor: kontrol sessizce geçebilir');
  assert.doesNotMatch(blok, /-lt 100000 \] 2>\/dev\/null/,
    'hata gizleyen yönlendirme geri gelmiş: fail-open');
});
