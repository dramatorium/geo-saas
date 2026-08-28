#!/bin/sh
# Sahte site graph motoru (yalnız test).
#
# ⚠️ NEDEN VAR: C++ motoru CI'da DERLENMİYOR (.github/workflows/ci.yml içinde
#    cmake adımı yok). Gerçek motora bağlı testler CI'da sessizce atlanıyor,
#    yani orada hiçbir şeyi korumuyorlar. Bu betik motorun DIŞ SÖZLEŞMESİNİ
#    taklit ediyor (stdin'den JSON yut, stdout'a tek satır JSON bas, stderr'e
#    log yaz, 0 ile çık) ve böylece Node tarafındaki karar mantığı her yerde
#    sınanabiliyor.
# ⚠️ HESAP YAPMAZ: sabit bir çıktı basar. Amaç motoru doğrulamak değil,
#    motorun çıktısıyla Node'un NE YAPTIĞINI doğrulamak.
# ⚠️ `#!/bin/sh` bilerek: `engineClient` çocuk sürece yalnız
#    `PATH=/usr/bin:/bin` veriyor, yani `env node` şebangı bu makinede
#    (nvm) çalışmaz.

cat > /dev/null

printf '%s' '{"schemaVersion":1,"engineVersion":"sahte-1","graphVersion":1,"tenantId":"t","documentFingerprints":{},"pageRanks":{},"clickDepths":{"a":0,"b":null},"orphanDocumentIds":["b"],"deadEndDocumentIds":["a","b"],"similarityClusters":[],"cannibalizationCandidates":[],"internalLinkOpportunities":[],"snapshotDiff":{"comparable":false,"reason":"no_previous_snapshot"},"metrics":{"pageCount":2,"edgeCount":0,"orphanCount":1,"deadEndCount":2,"duplicateClusterCount":0,"cannibalizationCount":0,"linkOpportunityCount":0,"cannibalizationTruncated":false,"linkOpportunityTruncated":false,"pageRankIterations":1,"pageRankConverged":true},"timings":{"totalMicroseconds":0},"degraded":false}'

echo "ok sahte motor" 1>&2
exit 0
