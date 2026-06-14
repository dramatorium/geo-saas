# GELİŞTİRİLECEKLER — geo-saas yol haritası

> 2026-06-14, bu oturumun **prod incelemesine** dayalı, **kaldıraca göre** sıralı.
> İlke (claude_task.md §7 + CONTEXT "BUSINESS REALITY"): **ham backend derinliği
> darboğaz DEĞİL — darboğaz ticari KANIT + ajans kanalı.** Liste ona göre dizildi.
> Etiket: 🔴 kodda doğrulanmış boşluk · 🟡 fikir/değerlendir · ⏳ bekliyor.
>
> ✅ **2026-06-14 TAMAMLANDI — Tier 1 (#1–4) + Tier 2 (#5–6) + Tier 3 (#7–8)**: hepsi
> commit + test-yeşil (565) + deploy (commit'ler: a95141c→c8f2c1c). Detay CONTEXT.md
> "2026-06-14 — TİCARİ KAMA" bölümü. **Tier 4/5 + ❌ açık** (aşağıdaki sıra geçerli).
> Tier 4 #10 observability: kod hazır (`services/observability/sentry.js`+alerts), yalnız
> prod `SENTRY_DSN`/`ALERT_WEBHOOK_URL` gerek (dış). Tier 5 #13 NER: ağır ML (python
> `geo-semantic-service`), bilinçli ertelendi.

---

## Tier 0 — Şu an akan (geliştirme değil, TAKİP)
- ⏳ **Self-pilot verdict (~21 Haz)** — "test" tenant boost `cmqb89c90`, baseline ≈ %32.
  İlk gerçek önce/sonra. **Sonuç Tier 1'in önceliğini belirler** (pozitif → kanıt
  varlıkları; düz/negatif → önce ölçüm güveni/hipotez).

## Tier 1 — TİCARİ KAMA (en yüksek kaldıraç: kanıt + ajans kanalı)
1. 🔴 **White-label paylaşılabilir rapor (#13)** — Rapor markası sabit `'GEO SaaS'`
   (`sharedReport.js:83` + `server.js`); `Workspace`'te marka alanı yok. →
   `Workspace.brandName/brandLogoUrl` (migration) + snapshot'a DONDUR + render'da
   logo + panelde ayar + test. *One-pager'daki "kendi logonuzla" vaadini gerçeğe çevirir.*
2. 🔴 **Ajans portföy panosu** — AGENCY planında çok-müşteri tek-ekran YOK. Tüm
   tenant'lar: GEO skoru, trend, son tarama, uyarı, hızlı erişim. *Ajansın günlük
   kullanım yüzeyi + retention.*
3. 🟡 **Lead-magnet: ücretsiz sağlık raporu akışı** — public hızlı tarama →
   onboarding'siz paylaşılabilir #13 link. *One-pager CTA'sı; ajansın eline anında
   satış aracı.* (Mevcut public `/api/audit` free-scan'i #13 raporuna bağla.)
4. 🟡 **Otomatik kanıt kartı (case-study)** — boost VERIFIED olunca rapora/panele
   otomatik "%X→%Y · 7 günde · [motor]" kanıt bloğu. *Kanıtı tekrar-üretilebilir
   satış varlığına çevirir; #13 + outreach ile birleşir.*

## Tier 2 — AKTİVASYON (ilk müşteriyi "aha"ya taşı; proof loop'un GİRİŞİ)
5. 🔴 **Deploy-takip & nudge** — onboarding sonrası injektör kurulmazsa panel + e-posta
   hatırlatması. *Bu oturumda görüldü: çoğu tenant deploy etmemiş, AI-crawl 0 →
   proof loop daha girişte tıkalı.*
6. 🔴 **Duplicate onboarding guard** — aynı workspace'te aynı URL tekrarını engelle/
   uyar + cross-workspace duplicate tespiti (admin uyarısı). *lagantyapi 6 kez
   onboard olmuş → metrikler/proof parçalandı.*

## Tier 3 — ÖLÇÜM GÜVENİ (kamanın özü: DÜRÜST kanıt)
7. 🔴 **Karşılaştırılabilir skor / motor-normalize trend** — etkin-motor seti büyüyünce
   (2→3→4) genel skor düşüyormuş gibi görünüyor (artefakt; bu oturumda 56→47→40
   yanılttı). Sabit motor-seti trendi ya da "motor kırılımı" varsayılan görünüm.
   *Yanlış yoruma + yanlış "kötüleşti" verdict'ine karşı.*
8. 🟡 **Baseline/sorgu-seti kilidi** — boost baseline'ı net "önce" işaretle; tracked
   sorgu seti değişince uyar (önce/sonra hizası bozulmasın).

## Tier 4 — PRODUCTION-READINESS (claude_task §10'dan kalan, düşük öncelik)
9.  🟡 GSC OAuth app publish (testing-mode 7g refresh-token sorunu).
10. 🟡 Observability prod: `SENTRY_DSN` + `ALERT_WEBHOOK_URL` bağla.
11. 🟡 Iyzico production kimlikleri + ödeme frontend tamamla.
12. 🟡 KVKK sayfası finalize + hukuk incelemesi (adres/VKN placeholder kaldı).

## Tier 5 — SONRA (kanıt + ilk müşteriler gelince)
13. 🟡 TR NER güçlendirme (`xx_ent_wiki_sm` varlıkları yanlış etiketliyor).
14. 🟡 Daha fazla motor / SoV genişletme (şimdilik 6 motor yeterli).

---

## ❌ ŞİMDİ YAPMA (bilinçli ertele)
- Kanıt (~21 Haz) gelmeden **daha fazla ham backend derinliği / yeni motor** —
  riski azaltmıyor; kanıt + ilk müşteri azaltıyor.
- Çöp dublike tenant temizliği: **destructive**, yalnız kullanıcı onayıyla.

> **Önerilen başlangıç:** Tier 1 #1 (white-label rapor) — one-pager vaadini kapatır,
> reversible, push-akışına uygun. Self-pilot pozitif çıkarsa #4 (kanıt kartı) onun
> üstüne oturur.
