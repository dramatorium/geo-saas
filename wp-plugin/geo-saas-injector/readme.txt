=== Okami Injector ===
Contributors: okami
Tags: geo, ai, seo, llms.txt, schema, json-ld, generative engine optimization
Requires at least: 5.0
Tested up to: 6.6
Requires PHP: 7.4
Stable tag: 1.16.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Okami hesabınızda üretilen AI görünürlük varlıklarını (JSON-LD schema + llms.txt) sitenize SUNUCU TARAFINDA otomatik enjekte eder.

== Description ==

Bu eklenti, sitenizi yapay zeka motorlarında (ChatGPT, Gemini, Perplexity, Google AI Overviews) daha görünür kılmak için Okami hesabınıza bağlanır ve:

* Üretilen **JSON-LD schema** bloklarını `wp_head` ile sayfanızın `<head>`'ine sunucu tarafında ekler (AI tarayıcıları JS çalıştırmadan görür).
* **/llms.txt** ve **/.well-known/llms.txt** adreslerinden AI-okunur Markdown künyenizi sunar.
* **AI Site Copilot** panelinde Okami ölçümünü "neden alıntılanmadınız?" teşhisine ve somut içerik aksiyonlarına çevirir.
* **AI-kaynaklı trafik atfı**: ChatGPT, Perplexity, Gemini, Copilot gibi AI motorlarından sitenize gelen ziyaretleri sunucu tarafında (gelen isteğin Referer'ı) saptayıp Okami panelinize raporlar — "GEO bana ziyaretçi getiriyor mu?" sorusunun cevabı. Gizlilik: yalnız motor + landing sayfası + yönlendiren host gönderilir; IP, tarayıcı bilgisi veya tam referrer (sorgu metni) ASLA gönderilmez. Beacon non-blocking'dir, sayfa hızını etkilemez.
* **AI tarayıcı izleme**: GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot gibi AI tarayıcılarının sitenizi gerçekten taradığını User-Agent'tan saptayıp Okami paneline raporlar — "AI motorları beni tarıyor mu?" sorusunun öncü göstergesi (tarama → indeksleme → atıf/trafik). Gizlilik: yalnız bot User-Agent'ı + çekilen sayfa path'i gönderilir; IP veya başka başlık gönderilmez. Botu sunucu yetkili olarak belirler; User-Agent beyandır (taklit edilebilir), kesin ölçüm olarak sunulmaz.
* Okami panelinde onaylanan grounded H2, kısa cevap, FAQ ve hizmet kapsamı taslaklarını WordPress'te tek tıkla yayınlar.
* Varlıkları kısa süreli önbelleğe alır; API erişilemezse sitenizi ASLA bozmaz (zarif degrade).

Tüm içerik Okami panelinde üretilir; eklenti sadece güvenli biçimde çeker ve sunar.

== Installation ==

1. `geo-saas-injector` klasörünü `/wp-content/plugins/` altına yükleyin (veya zip olarak Eklentiler ekranından yükleyin).
2. Eklentiyi etkinleştirin.
3. **Ayarlar > Okami** sayfasına gidin.
4. **API Adresi**, **Tenant ID** ve **Edge Anahtarı** (panelden bu tenant için oluşturduğunuz `x-edge-key`) alanlarını girin.
5. **Etkin** kutusunu işaretleyip kaydedin. "Bağlantı Durumu" yeşil olmalı.

== Frequently Asked Questions ==

= API kapanırsa siteme ne olur? =
Hiçbir şey. Eklenti zarif degrade eder: varlık eklemez, site normal çalışır.

= Verim ne sıklıkla güncellenir? =
Varlıklar 5 dakikalık önbellekle çekilir; panelde güncelleme yaptıkça otomatik yenilenir.

== Changelog ==

= 1.16.0 =
* Sayfa içi düzeltmelerin SONUCU Okami'ye bildiriliyor: bir düzeltme
  uygulanmadıysa (sayfa değişmiş, düzeltme zaten var) sebebi panelde görünüyor.
  Eklenti bu sebepleri zaten üretiyordu ama hiçbir yere göndermiyordu; kullanıcı
  "uygula" dedikten sonra sitesinde neden bir şey değişmediğini göremiyordu.
* Bildirim yalnız SONUÇ DEĞİŞİNCE ve engellemeyen bir istekle gidiyor; sayfanın
  basılması onu beklemiyor.

= 1.15.0 =
* Eklenti artık sayfa GÖVDESİNE de yazabiliyor. Bugüne kadar yalnız `<head>` ve sayfa başlığına dokunabiliyordu; gövdeye yazmak için tüm belgenin tamponlanması (`ob_start`) gerekiyordu ve o yol hiç yoktu. Yeni ayar "Gövde değişikliklerini uygula" VARSAYILAN KAPALI: tüm belgeyi tamponlamak gerçek bir maliyet ve gerçek bir risk.
* Dönüşüm eklentide YAPILMIYOR. HTML dönüşümünün tek uygulaması sunucuda; eklenti yalnız sunucunun hesapladığı, tam metin eşleşmeli değişiklikleri uyguluyor. İkinci bir dönüştürücü yazmak, iki uygulamanın zamanla ayrışması ve müşterinin sayfasının sunucunun sandığından farklı görünmesi demek olurdu.
* Tampon geri çağrısı tamamen savunmalı: her yol bir dize döndürüyor, hata durumunda orijinal çıktı aynen geri veriliyor. Bir `ob_start` geri çağrısı patlarsa WordPress hiçbir şey basmaz ve ziyaretçi beyaz sayfa görür; "değişikliği uygulayamadık" kabul edilebilir, "sayfa açılmıyor" değil.
* Yönetim paneli, REST, AJAX, besleme, robots ve GET olmayan istekler tamponlanmıyor. Sonuç akla yatkın değilse (belge kısaldıysa ya da kapanış etiketi kaybolduysa) değişiklikler atılıp orijinal sayfa basılıyor.

= 1.14.2 =
* Studio SEO alanları veritabanına BOZULARAK yazılıyordu. WordPress meta API'si yazarken `wp_unslash()` uyguluyor, `wp_json_encode` ise ters bölülü kaçışlar üretiyor; ikisi arka arkaya gelince Türkçe karakterler `u00d6` biçimine dönüşüyor, bir alan çift tırnak içeriyorsa JSON tamamen bozuluyordu. Sonuç: schema bloğu sayfaya SESSİZCE hiç basılmıyor ve eklentinin çevrimdışı geri dönüş noktası (`_okami_last_known_good`) kalıcı olarak ölüyordu. Dört yazma yolu da `wp_slash` ile düzeltildi.
* Editör kutusundaki "Geri donus noktasi" göstergesi ham metne bakıyordu ve bozuk bir yedekte bile "var" yazıp düğmeyi aktif gösteriyordu; artık yedeğin gerçekten çözülebildiğine bakıyor.
* AI önerili içerik blokları artık YALNIZ TASLAK oluşturuyor; "Hemen yayınla" seçeneği kaldırıldı. Şablon gövdesindeki site sahibine yazılmış talimatlar ("gerçek Google yorumlarından alıntı ekleyin", "Uydurma yorum yazmayın") sayfa metninden çıkarıldı ve yönetim ekranındaki karta taşındı; gövdede yalnız yayınlanabilir iskelet kalıyor.

= 1.14.1 =
* Studio teslimi hiç çalışmıyordu, iki ayrı sebeple: (a) paylaşılan sır eklentiye girilemiyordu (ayar alanı yoktu, seçenek yalnız okunuyordu) ve istek 403 `okami_not_configured` alıyordu; (b) imza sözleşmesi iki dilde ayrışmıştı. Kanonik dize `tenantId`/`documentId`/`revisionId` içeriyor; Node bunları gerçek değerlerle imzalarken gövdede MANIFEST İÇİNDE gönderiyordu, PHP tarafı `get_param()` ile üst düzey okuyup üçünü de boş dize sanıyordu ve her teslim 401 `okami_bad_signature` alıyordu. Üç alan artık her iki gövdede de üst düzeyde.
* Sürüm sabiti (`GEO_SAAS_VERSION`) eklenti başlığıyla hizalandı. Sabit makbuzda `plugin.version` olarak sunucuya gidiyor; ayrışıkken sunucu her kurulumun bir eski sürüm çalıştırdığını sanıyordu.

= 1.14.0 =
* Connector v2: tenant anahtarı yalnız HTTPS kimlik başlığında taşınır; manifest istekleri ve STORED receipt'leri ayrıca HMAC-SHA256 ile imzalanır. Timestamp + nonce replay koruması eklendi.
* Manifest asset'leri site origin'i, protokol, izinli tip, byte boyutu ve SHA-256 özeti doğrulanmadan uygulanmaz.
* API hatasında son doğrulanmış manifest korunur; o da yoksa mevcut legacy asset uçlarıyla geriye uyumlu çalışma devam eder.
* ETag/If-None-Match desteği, kalıcı installation UUID'si, capability/SEO eklentisi envanteri ve idempotent receipt tekrar kuyruğu eklendi.
* HowTo meta-kutusu kaydetme düzeltildi; AI botlarının /llms.txt çekimleri yanıt sonlanmadan raporlanır.

= 1.11.0 =
* Meta AI trafik/dönüşüm atfı: meta.ai'dan gelen ziyaret ve dönüşümler artık AI-kaynaklı olarak tanınır (referrer listesi genişletildi). Grok (grok.com) zaten destekleniyordu.

= 1.10.0 =
* AI dönüşüm izleme (ROI ölçümü): AI motorundan (ChatGPT/Perplexity/Gemini…) gelen ziyaretçi sonradan form gönderdiğinde, telefon/e-posta bağlantısına tıkladığında veya WooCommerce'te satın alma yaptığında bu dönüşüm AI'a atfedilir. "AI'dan gelen trafik gelir getiriyor mu?" sorusunun cevabını ölçer.
* İlişkilendirme oturum içi first-touch çerezle (geo_ai_ref, 30 gün) yapılır; dönüşüm motoru SUNUCU tarafından belirlenir.
* GÜVENLİK: edge API anahtarı istemciye (tarayıcıya) ASLA sızmaz — JS dönüşüm olayları admin-ajax üzerinden geçer, beacon'ı sunucu atar. GİZLİLİK: yalnız motor + dönüşüm türü + (varsa sipariş) değeri + sayfa yolu gönderilir; IP/kişisel veri yok.
* Dönüşüm dinleyici JS yalnız AI-atıflı ziyaretçilere yüklenir (diğer ziyaretçiye sıfır ek yük). Contact Form 7, WPForms, Gravity Forms başarı olayları + tel:/mailto: tıkları + data-geo-conversion ile opt-in formlar desteklenir.

= 1.9.0 =
* BreadcrumbList şeması: ana sayfa hariç tüm tekil sayfalara, sayfanın GERÇEK hiyerarşisinden (ana sayfa → üst sayfalar → mevcut sayfa) otomatik eklenir. AI motorlarına sayfa konumu/bağlamı sinyali verir.
* HowTo şeması (yeni sayfa türü): bir sayfayı "HowTo (adım adım rehber)" olarak işaretleyince, içerikteki GERÇEK sıralı listeden (<ol>) HowToStep adımları üretilir. En az 2 gerçek adım yoksa basılmaz — uydurma adım YOKTUR.
* Şema türü meta-kutusuna "HowTo" seçeneği eklendi.

= 1.8.1 =
* Doğrulama paneli: Edge anahtarı 403 yanıtı artık plan reddi ile anahtar reddini AYIRIR. Plan injector'a izin vermiyorsa (PRO/AGENCY gerekir) "Plan" uyarısı gösterilir ve "anahtarı değiştirme, planı yükselt" denir — eskiden yanıltıcı şekilde "anahtar geçersiz" deniyordu.

= 1.8.0 =
* SEO meta etiketleri (opt-in): "Ayarlar > Okami"ta açılınca, ana sayfada Okami'ın ürettiği optimize başlık (title) + meta açıklama + Open Graph (og:title/description/image) uygulanır. Edge API'den (assets payload'ındaki meta) çekilir.
* Yalnız ANA SAYFADA uygulanır — üretilen meta site geneli içindir; iç sayfalara basmak yinelenen başlık/açıklama (kötü SEO) yaratır.
* Varsayılan KAPALI. Yoast/Rank Math gibi bir SEO eklentin varsa kapalı bırak (yinelenen etiket oluşmasın); SEO eklentin yoksa açarak ücretsiz optimize meta kazan.
* Meta yalnız doğrulanmış işletme verisinden üretilir (ad, hizmet alanları, şehir, gerçek Google yorumu); uydurma fiyat/iddia/görsel yoktur.

= 1.7.0 =
* AI tarayıcı izleme eklendi: GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, PerplexityBot, Perplexity-User, Meta-ExternalAgent, Bytespider, CCBot, Amazonbot, YouBot, cohere-ai, Diffbot (+ UA'da görünürse Google-Extended/Applebot-Extended) çekimleri saptanır ve Okami panelindeki "AI tarayıcıları" paneline raporlanır.
* /llms.txt ve robots.txt çekimleri dahil tüm ön-yüz GET istekleri izlenir (path kayıtta görünür); botu sunucu User-Agent'tan yetkili olarak belirler, genel Googlebot AI tarayıcısı sayılmaz.
* Gizlilik öncelikli: yalnız bot User-Agent'ı (300 karaktere kısaltılır) + çekilen path gönderilir; IP veya başka başlık gönderilmez. Beacon non-blocking'dir, yanıt hızı etkilenmez.
* Dürüstlük notu: User-Agent taklit edilebilir — panelde bu veri "beyan" olarak etiketlenir, kesin ölçüm olarak sunulmaz.

= 1.6.0 =
* AI-kaynaklı trafik atfı eklendi: ChatGPT, Perplexity, Gemini, Claude, Copilot, DeepSeek, Le Chat, Grok, You.com ve Poe yönlendirmeleri sunucu tarafında (Referer host) saptanır ve Okami panelindeki "AI'dan gelen trafik" paneline raporlanır.
* Gizlilik öncelikli: yalnız motor + sitenizin landing path'i + yönlendiren host gönderilir; IP, user-agent veya tam referrer URL (sorgu metni) saklanmaz/gönderilmez.
* Beacon non-blocking (fire-and-forget) gönderilir; admin/AJAX/cron/REST/feed/robots ve GET olmayan istekler hariç tutulur, sayfa hızı etkilenmez.

= 1.5.1 =
* Onaylı taslaklar yeni üretim sırasında korunur ve aynı sorgu için ikinci yayın onayı engellenir.
* Önerilen hedef sayfa Okami ve WordPress onay ekranlarında görünür hale getirildi.
* Yayın callback'i tenant websitesi ve ilk WordPress post ID kaydıyla sınırlandırıldı.

= 1.5.0 =
* Başarısız sorgular için gerçek website metnine dayalı H2, kısa cevap, FAQ ve hizmet kapsamı taslakları eklendi.
* Yalnız Okami panelinde onaylanan taslaklar WordPress'e açılır ve tek tıkla yeni sayfa olarak yayınlanabilir.
* Aynı taslağın iki kez yayınlanması önlendi; yayınlanan WordPress post ID/URL bilgisi Okami'a bildirilir.

= 1.4.5 =
* Kurulum Doğrulama paneline "Crawl & Index" sinyalleri: robots.txt'in AI tarayıcılarını (GPTBot, ClaudeBot, Google-Extended, PerplexityBot, CCBot vb.) engelleyip engellemediği canlı kontrol edilir; tüm-site veya AI-bot engeli kırmızı gösterilir.
* Sitemap tespiti (WP core / Yoast / Rank Math): sitemap bulunur, girdi sayısı raporlanır; yoksa uyarı.
* Ayarlar sayfasında /llms.txt artık tıklanabilir link + "aç" butonu.

= 1.4.4 =
* Ayar kaydında LiteSpeed Cache API, LiteSpeed action, WP Rocket, W3 Total Cache ve WP Super Cache purge denenir; başarı/başarısızlık açıkça gösterilir.
* Opsiyonel Cloudflare Zone ID + API Token ile Cloudflare purge API desteği eklendi.
* Purge başarısızsa "Cache temizlenmedi, kaynak kod eski olabilir" uyarısı ve Kurulum Doğrulama panelinde son purge sonucu gösterilir.

= 1.4.3 =
* Rank Math/Yoast SEO uyum modu güçlendirildi: Organization, WebSite, Article ve FAQPage SEO eklentisine bırakılır; Okami yalnız eksik GEO-özel düğümleri güçlendirir.
* Kurulum Doğrulama paneline canlı duplicate schema, Organization name/url/logo/@id çakışması ve SEO uyum modu kontrolleri eklendi.

= 1.4.2 =
* AI önerili içerik blokları eklendi: FAQ, hizmet bölgesi, "Neden bizi seçmelisiniz?", yorum/güven sinyali ve yerel hizmet açıklaması.
* Her blok WordPress'e varsayılan olarak taslak sayfa şeklinde eklenir; kullanıcı isterse açıkça "hemen yayınla" seçebilir.

= 1.4.1 =
* AI Site Copilot paneli WordPress editör yapılacaklarıyla güçlendirildi: zayıf sorgular, önerilen H2 başlıkları, FAQ eksikleri, sameAs profil eksikleri ve Google yorum sinyali doğrudan WordPress admin içinde görünür.
* Somut içerik aksiyonları hedef sorgu, efor, beklenen etki ve H2 önerileriyle daha uygulanabilir hale getirildi.

= 1.4.0 =
* Sayfa-türüne göre JSON-LD: anasayfa Organization/LocalBusiness, blog Article, SSS FAQPage, hizmet Service, iletişim ContactPoint.
* Düğümler @id ile birbirine bağlanır (entity graph); aktif SEO eklentisi (Yoast/Rank Math) veya WooCommerce'in ürettiği tipler çift schema olmaması için atlanır.
* Ayarlara opsiyonel işletme bilgileri (telefon/e-posta/adres) → ContactPoint/LocalBusiness.
* Her yazı/sayfaya şema tipi override meta-box'u.

= 1.3.0 =
* Kurulum Doğrulama paneli: API bağlantısı, Edge anahtarı, /llms.txt erişimi, kaynak kodda JSON-LD, Rank Math/Yoast çakışması ve sayfa-cache durumu canlı test edilir; her biri kırmızı/sarı/yeşil gösterilir.

= 1.2.0 =
* AI Site Copilot paneli eklendi: tenant edge anahtarıyla teşhis, zayıf sorgular ve içerik aksiyonları gösterilir.
* Copilot cache temizliği eklendi.

= 1.1.2 =
* Eklenti site linki kaldırıldı; kurulum sonrası kullanım yolu Ayarlar > Okami.

= 1.1.1 =
* JSON-LD enjeksiyonu daha geç wp_head priority ile güçlendirildi; cache purge desteği eklendi.

= 1.0.0 =
* İlk sürüm: JSON-LD enjeksiyonu + llms.txt servisi + admin ayar paneli.
