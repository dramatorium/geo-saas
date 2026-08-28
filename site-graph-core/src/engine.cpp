#include "okami/engine.hpp"

#include <algorithm>
#include <chrono>
#include <map>
#include <set>
#include <string>
#include <unordered_map>
#include <vector>

#include "okami/fingerprint.hpp"
#include "okami/graph.hpp"
#include "okami/json.hpp"
#include "okami/similarity.hpp"

namespace okami {

namespace {

using json::Value;
using json::ValuePtr;

struct InputPage {
  std::string documentId;
  std::string canonicalUrl;
  std::string normalizedText;
  std::vector<std::string> outgoingInternalLinks;
  std::vector<std::string> topicIds;
  std::vector<std::string> queryIds;
};

struct Snapshot {
  int schemaVersion = 0;
  std::string tenantId;
  std::string siteOrigin;
  std::string previousSnapshotId;
  std::vector<std::string> rootDocumentIds;
  std::vector<InputPage> pages;
  // Önceki koşunun parmak izleri (snapshot diff için): documentId -> simhash hex
  std::map<std::string, std::string> previousFingerprints;
};

std::string requireString(const Value* value) {
  return (value && value->isString()) ? value->string : std::string{};
}

std::vector<std::string> readStringArray(const Value* value, std::size_t maxItems) {
  std::vector<std::string> out;
  if (!value || !value->isArray()) return out;
  for (const auto& item : value->array) {
    if (out.size() >= maxItems) break;
    if (item && item->isString() && !item->string.empty()) out.push_back(item->string);
  }
  return out;
}

/// Snapshot'ı okur. Hata mesajı MAKİNE-OKUR ve içerik SIZDIRMAZ.
bool parseSnapshot(const Value& root, Snapshot& out, std::string& error) {
  if (!root.isObject()) { error = "root_not_object"; return false; }

  const Value* schemaVersion = root.find("schemaVersion");
  if (!schemaVersion || !schemaVersion->isNumber()) { error = "schema_version_missing"; return false; }
  out.schemaVersion = static_cast<int>(schemaVersion->number);
  if (out.schemaVersion != kSchemaVersion) { error = "schema_version_unsupported"; return false; }

  out.tenantId = requireString(root.find("tenantId"));
  if (out.tenantId.empty()) { error = "tenant_id_missing"; return false; }

  out.siteOrigin = requireString(root.find("siteOrigin"));
  out.previousSnapshotId = requireString(root.find("previousSnapshotId"));
  out.rootDocumentIds = readStringArray(root.find("rootDocumentIds"), 1000);

  const Value* pages = root.find("pages");
  if (!pages || !pages->isArray()) { error = "pages_missing"; return false; }
  if (pages->array.size() > kMaxPages) { error = "too_many_pages"; return false; }

  std::set<std::string> seenIds;
  out.pages.reserve(pages->array.size());
  for (const auto& item : pages->array) {
    if (!item || !item->isObject()) { error = "page_not_object"; return false; }

    InputPage page;
    page.documentId = requireString(item->find("documentId"));
    if (page.documentId.empty()) { error = "document_id_missing"; return false; }
    // ⚠️ YİNELENEN KİMLİK REDDEDİLİYOR. Sessizce kabul edilseydi grafik
    //    indeksleri çakışır ve PageRank kütlesi yanlış dağılırdı.
    if (!seenIds.insert(page.documentId).second) { error = "duplicate_document_id"; return false; }

    page.canonicalUrl = requireString(item->find("canonicalUrl"));
    page.normalizedText = requireString(item->find("normalizedText"));
    page.outgoingInternalLinks = readStringArray(item->find("outgoingInternalLinks"), kMaxLinksPerPage);
    page.topicIds = readStringArray(item->find("topicIds"), 200);
    page.queryIds = readStringArray(item->find("queryIds"), 200);
    out.pages.push_back(std::move(page));
  }

  // Önceki parmak izleri (opsiyonel).
  const Value* previous = root.find("previousFingerprints");
  if (previous && previous->isObject()) {
    for (const auto& entry : previous->object) {
      if (entry.second && entry.second->isString()) {
        out.previousFingerprints.emplace(entry.first, entry.second->string);
      }
    }
  }

  return true;
}

ValuePtr stringArray(const std::vector<std::string>& items) {
  auto arr = Value::makeArray();
  for (const std::string& item : items) arr->push(Value::makeString(item));
  return arr;
}

}  // namespace

RunResult run(const std::string& inputJson) {
  RunResult result;
  const auto started = std::chrono::steady_clock::now();

  if (inputJson.size() > kMaxInputBytes) {
    result.exitCode = kInputTooLarge;
    result.logLine = "input_too_large";
    return result;
  }

  json::ParseError parseError;
  const ValuePtr root = json::parse(inputJson, parseError);
  if (!root) {
    result.exitCode = kMalformedInput;
    // ⚠️ Girdinin KENDİSİ loga yazılmıyor, yalnız hata sınıfı ve konumu.
    //    Snapshot müşteri sayfa metni taşıyor; loga dökmek veri sızıntısı olurdu.
    result.logLine = "malformed_json offset=" + std::to_string(parseError.offset);
    return result;
  }

  Snapshot snapshot;
  std::string schemaError;
  if (!parseSnapshot(*root, snapshot, schemaError)) {
    result.exitCode = kMalformedInput;
    result.logLine = "schema_error=" + schemaError;
    return result;
  }

  // ── Kanonik sıra: documentId'ye göre. Girdi sırası sonucu ETKİLEMEZ. ──
  std::vector<std::size_t> order(snapshot.pages.size());
  for (std::size_t i = 0; i < order.size(); ++i) order[i] = i;
  std::sort(order.begin(), order.end(), [&](std::size_t a, std::size_t b) {
    return snapshot.pages[a].documentId < snapshot.pages[b].documentId;
  });

  std::vector<std::string> documentIds;
  std::vector<std::vector<std::string>> links;
  std::vector<DocumentFingerprint> fingerprints;
  documentIds.reserve(order.size());
  links.reserve(order.size());
  fingerprints.reserve(order.size());

  for (const std::size_t idx : order) {
    const InputPage& page = snapshot.pages[idx];
    documentIds.push_back(page.documentId);
    links.push_back(page.outgoingInternalLinks);

    DocumentFingerprint fp;
    fp.documentId = page.documentId;
    fp.simhash = simhash(page.normalizedText);
    fp.minhash = minhash(page.normalizedText);
    fp.topicIds = page.topicIds;
    fp.queryIds = page.queryIds;
    fp.textLength = page.normalizedText.size();
    fingerprints.push_back(std::move(fp));
  }

  const SiteGraph graph(documentIds, links);
  const GraphResult graphResult = graph.analyze(snapshot.rootDocumentIds);

  std::vector<std::vector<std::size_t>> adjacency;
  adjacency.reserve(graph.size());
  for (const GraphNode& node : graph.nodes()) adjacency.push_back(node.outgoing);

  /* ⚠️⚠️ İKİ ARAMA DA TAVANLI VE TAVAN GÖRÜNÜR (08-28). Fırsat listesi eskiden
     de kırpılıyordu ama kırpıldığı HİÇBİR YERE yazılmıyordu; cannibalization
     ise tavansızdı. İkisi de çift bazlı, yani n^2 büyüyor. Aşağıdaki iki sayaç
     "kaç aday vardı" bilgisini taşıyor ve metrikte `*Truncated` olarak
     raporlanıyor. */
  std::size_t cannibalizationTotal = 0;
  std::size_t opportunityTotal = 0;
  const auto clusters = findDuplicateClusters(fingerprints);
  const auto cannibalization = findCannibalization(
      fingerprints, graphResult.pageRank, kMaxCannibalizationCandidates, &cannibalizationTotal);
  const auto opportunities = findLinkOpportunities(
      fingerprints, adjacency, graphResult.pageRank, kMaxLinkOpportunities, &opportunityTotal);

  // ── Çıktı ────────────────────────────────────────────────────────────
  auto out = Value::makeObject();
  out->set("schemaVersion", Value::makeNumber(kSchemaVersion));
  out->set("engineVersion", Value::makeString(kEngineVersion));
  out->set("graphVersion", Value::makeNumber(kSchemaVersion));
  out->set("tenantId", Value::makeString(snapshot.tenantId));

  auto fingerprintsOut = Value::makeObject();
  for (const DocumentFingerprint& fp : fingerprints) {
    fingerprintsOut->set(fp.documentId, Value::makeString(toHex64(fp.simhash)));
  }
  out->set("documentFingerprints", std::move(fingerprintsOut));

  auto ranks = Value::makeObject();
  for (std::size_t i = 0; i < documentIds.size(); ++i) {
    ranks->set(documentIds[i], Value::makeNumber(i < graphResult.pageRank.size() ? graphResult.pageRank[i] : 0.0));
  }
  out->set("pageRanks", std::move(ranks));

  auto depths = Value::makeObject();
  for (std::size_t i = 0; i < documentIds.size(); ++i) {
    const int depth = i < graphResult.clickDepth.size() ? graphResult.clickDepth[i] : kUnreachableDepth;
    // ⚠️ Erişilemez sayfa `null` olarak yazılıyor, -1 olarak DEĞİL: tüketici
    //    -1'i "derinlik eksi bir" diye okuyup sayısal işleme sokabilirdi.
    depths->set(documentIds[i], depth == kUnreachableDepth ? Value::makeNull() : Value::makeNumber(depth));
  }
  out->set("clickDepths", std::move(depths));

  out->set("orphanDocumentIds", stringArray(graphResult.orphanIds));
  out->set("deadEndDocumentIds", stringArray(graphResult.deadEndIds));

  auto clustersOut = Value::makeArray();
  for (const SimilarityCluster& cluster : clusters) {
    auto node = Value::makeObject();
    node->set("documentIds", stringArray(cluster.documentIds));
    node->set("minSimilarity", Value::makeNumber(cluster.minSimilarity));
    node->set("maxHamming", Value::makeNumber(cluster.maxHamming));
    clustersOut->push(std::move(node));
  }
  out->set("similarityClusters", std::move(clustersOut));

  auto cannibalOut = Value::makeArray();
  for (const CannibalizationCandidate& candidate : cannibalization) {
    auto node = Value::makeObject();
    node->set("documentIdA", Value::makeString(candidate.documentIdA));
    node->set("documentIdB", Value::makeString(candidate.documentIdB));
    node->set("sharedQueryIds", stringArray(candidate.sharedQueryIds));
    node->set("contentSimilarity", Value::makeNumber(candidate.contentSimilarity));
    node->set("strongerDocumentId", Value::makeString(candidate.strongerDocumentId));
    cannibalOut->push(std::move(node));
  }
  out->set("cannibalizationCandidates", std::move(cannibalOut));

  auto opportunitiesOut = Value::makeArray();
  for (const InternalLinkOpportunity& opportunity : opportunities) {
    auto node = Value::makeObject();
    node->set("fromDocumentId", Value::makeString(opportunity.fromDocumentId));
    node->set("toDocumentId", Value::makeString(opportunity.toDocumentId));
    node->set("topicSimilarity", Value::makeNumber(opportunity.topicSimilarity));
    node->set("targetPageRank", Value::makeNumber(opportunity.targetPageRank));
    node->set("priority", Value::makeNumber(opportunity.priority));
    node->set("sharedTopicIds", stringArray(opportunity.sharedTopicIds));
    opportunitiesOut->push(std::move(node));
  }
  out->set("internalLinkOpportunities", std::move(opportunitiesOut));

  // ── Snapshot farkı ───────────────────────────────────────────────────
  auto diff = Value::makeObject();
  if (snapshot.previousFingerprints.empty()) {
    // ⚠️ Önceki snapshot YOKSA fark HESAPLANMAZ ve bu AÇIKÇA söylenir. Boş bir
    //    fark nesnesi döndürmek "hiçbir şey değişmedi" diye okunurdu; oysa
    //    doğru cevap "karşılaştıracak bir şey yok".
    diff->set("comparable", Value::makeBool(false));
    diff->set("reason", Value::makeString("no_previous_snapshot"));
  } else {
    diff->set("comparable", Value::makeBool(true));
    diff->set("previousSnapshotId", Value::makeString(snapshot.previousSnapshotId));

    std::vector<std::string> added;
    std::vector<std::string> removed;
    std::vector<std::string> changed;
    std::set<std::string> currentIds(documentIds.begin(), documentIds.end());

    for (const DocumentFingerprint& fp : fingerprints) {
      const auto it = snapshot.previousFingerprints.find(fp.documentId);
      if (it == snapshot.previousFingerprints.end()) { added.push_back(fp.documentId); continue; }
      if (it->second != toHex64(fp.simhash)) changed.push_back(fp.documentId);
    }
    for (const auto& entry : snapshot.previousFingerprints) {
      if (!currentIds.count(entry.first)) removed.push_back(entry.first);
    }

    diff->set("addedDocumentIds", stringArray(added));
    diff->set("removedDocumentIds", stringArray(removed));
    diff->set("changedDocumentIds", stringArray(changed));
  }
  out->set("snapshotDiff", std::move(diff));

  auto metrics = Value::makeObject();
  metrics->set("pageCount", Value::makeNumber(static_cast<double>(documentIds.size())));
  metrics->set("edgeCount", Value::makeNumber(static_cast<double>(graphResult.edgeCount)));
  metrics->set("orphanCount", Value::makeNumber(static_cast<double>(graphResult.orphanIds.size())));
  metrics->set("deadEndCount", Value::makeNumber(static_cast<double>(graphResult.deadEndIds.size())));
  metrics->set("duplicateClusterCount", Value::makeNumber(static_cast<double>(clusters.size())));
  metrics->set("cannibalizationCount", Value::makeNumber(static_cast<double>(cannibalization.size())));
  metrics->set("linkOpportunityCount", Value::makeNumber(static_cast<double>(opportunities.size())));
  // ⚠️ Kesme SESSİZ KALMIYOR: liste tavana takıldıysa tüketici bunu bilmeli,
  //    yoksa "6 fırsat var" cümlesi gerçekte 60.000 iken de yazılırdı.
  metrics->set("cannibalizationTruncated",
               Value::makeBool(cannibalizationTotal > cannibalization.size()));
  metrics->set("linkOpportunityTruncated",
               Value::makeBool(opportunityTotal > opportunities.size()));
  metrics->set("pageRankIterations", Value::makeNumber(graphResult.iterations));
  metrics->set("pageRankConverged", Value::makeBool(graphResult.converged));
  out->set("metrics", std::move(metrics));

  const auto finished = std::chrono::steady_clock::now();
  const auto elapsedUs = std::chrono::duration_cast<std::chrono::microseconds>(finished - started).count();
  auto timings = Value::makeObject();
  // ⚠️ SÜRE ÇIKTIDA AMA HASH'E GİRMEZ: golden vektör karşılaştırması bu alanı
  //    dışlıyor (tests/run_golden.cmake), yoksa her koşu farklı görünürdü.
  timings->set("totalMicroseconds", Value::makeNumber(static_cast<double>(elapsedUs)));
  out->set("timings", std::move(timings));

  // ⚠️ `degraded` HER ZAMAN VAR. Bu motor kısmi sonuç üretmiyor; alan yine de
  //    sözleşmede çünkü tüketici (Node) motorun çalışmadığı hâllerde de aynı
  //    şekli okuyor ve iki farklı şekil ayrıştırmak zorunda kalmamalı.
  out->set("degraded", Value::makeBool(false));

  result.output = json::serialize(*out);
  if (result.output.size() > kMaxOutputBytes) {
    result.exitCode = kOutputTooLarge;
    result.output.clear();
    result.logLine = "output_too_large";
    return result;
  }

  result.exitCode = kOk;
  result.logLine = "ok pages=" + std::to_string(documentIds.size())
                 + " edges=" + std::to_string(graphResult.edgeCount)
                 + " us=" + std::to_string(elapsedUs);
  return result;
}

}  // namespace okami
