# Okami öneri ajanı (LangGraph)

Bir müşteri sitesinin AI motorlarında **neden alıntılanmadığını** teşhis eder ve
somut öneriler üretir. Öneriyi **uygulamaz**: yayın kapısı bilerek yok.

## Neden ürünün içinde değil

`geo-saas` üretimde para tahsil eden bir uygulama; 16 bağımlılıkla yalın ve
`npm audit` temiz. LangGraph + LangChain yüzlerce transitive paket getiriyor,
Docker imajına giriyor, CI süresini uzatıyor. Deneysel bir çerçeveyi oraya
sokmak için elde yeterli sebep yok.

Bu klasörün **kendi `package.json`'ı** var, ana uygulama onu import etmiyor ve
`.dockerignore`'da `agent` yazıyor, yani üretim imajına hiç girmiyor. Ajan
`geo-saas`'ın yayınlanmış HTTP API'siyle konuşuyor; Prisma'ya, Redis'e ya da
herhangi bir sunucu modülüne dokunmuyor.

İşe yaradığını görürsen ürüne taşımak küçük bir iş: taşınacak tek şey
`src/graf.ts` ve `src/dugumler.ts`, worker sürecine bağlanır. Tersi zor.

## Graf

```
veriTopla → teshis ──(dallanma)──> kolAnalizi → oneriYaz → elestir ─┬─ temiz ─> raporla → END
                                                          ▲          │
                                                          └ duzelt ◄─┘  (en çok 2 düzeltme)
```

**Teşhis dört koldan birini seçiyor** ve her kol farklı uçlardan besleniyor:

| Kol | Soru | Veri kaynağı |
|---|---|---|
| `tarayici` | AI botları siteye girebiliyor mu | `/robots-audit`, `/ai-crawlers` |
| `yapisal` | Motor varlığı (entity) çözebiliyor mu | `/entity-audit`, tenant detayı |
| `icerik` | Cevabı taşıyan sayfa var mı | `/insights/:id`, `/queries`, `/competitor-seo` |
| `otorite` | Motor başka kaynaklara mı güveniyor | `/directory-presence`, `/competitor-seo` |

**Üret, incele, düzelt** döngüsü Claude Code takımındaki desenin aynısı
(`.claude/agents/okami-denetci.md`): öneriyi yazan çağrı ile onu çürütmeye
çalışan çağrı ayrı. Aynı bağlamda "kendini kontrol et" demek zayıf bir denetim.

## Kurulum

```bash
cd agent
npm install
cp .env.example .env      # doldur
npm run ajan -- --liste   # sitelerini gör
npm run ajan              # ilk siteyi analiz et
npm run ajan -- <tenantId> > rapor.md
```

Rapor `stdout`'a, ilerleme `stderr`'e gidiyor, yani `> rapor.md` çalışır.

## Bilmen gerekenler

**Model `claude-opus-5`.** Bu modelde düşünme varsayılan olarak AÇIK ve
`maxTokens` düşünmeyle yanıt metnini birlikte sınırlıyor. Değer bilerek geniş
(16000); düşürmeden önce çıktının kesilmediğini ölç.

**Salt okunur.** Giriş dışında tek bir yazma çağrısı yok. Yine de üretim admin
hesabı yerine kendi test hesabını kullan.

**Eksik uç çökme sebebi değil.** Bir uç 403 dönerse (plan yetmiyorsa olur) o
kol çalıştırılamaz ve rapor bunu açıkça yazar. Teşhis eksik veriyle yapıldıysa
raporun başında uyarı çıkar.

**Düğüm adı durum alanı adıyla aynı olamaz.** LangGraph bunu çalışma zamanında
reddediyor ve `tsc` görmüyor; düğüm önce `rapor` idi, `raporla` oldu.

**Zod 4 gerekiyor.** LangGraph 1.x `StateSchema` Zod 3 ile tip hatası veriyor.
