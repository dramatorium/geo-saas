"""Gerçek NLP motoru — model yükleme + skor hesaplama.

Tasarım ilkeleri:
- LAZY: modeller ilk istekte yüklenir; servis anında başlar (Node tarafı zaten
  Python kapalıysa null fallback yapıyor, biz de aynı sözleşmeyi koruyoruz).
- GRACEFUL DEGRADE: bir model yüklenemezse ilgili alt-skor None döner; servis
  ÇÖKMEZ. Başarısız yükleme bir kez denenir, sentinel ile cache'lenir (sürekli
  yeniden deneme yok).
- THREAD-SAFE: tek seferlik yükleme bir kilit altında.

Modeller (seçim: çok dilli cosine + Türkçe BERT sentiment + hafif NER):
- Embedding (cosine): paraphrase-multilingual-MiniLM-L12-v2
- Sentiment (TR):     savasy/bert-base-turkish-sentiment-cased
- NER (çok dilli):    xx_ent_wiki_sm (spaCy)
"""

from __future__ import annotations

import logging
import os
import threading
from typing import Any, Dict, List, Optional

# HF telemetri/uyarılarını kıs
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

logger = logging.getLogger("geo-nlp")

EMBED_MODEL = "paraphrase-multilingual-MiniLM-L12-v2"
SENTIMENT_MODEL = "savasy/bert-base-turkish-sentiment-cased"
NER_MODEL = "xx_ent_wiki_sm"

# Modeller için 512 token sınırı (BERT ailesi). Uzun sayfa metni kırpılır.
_MAX_TOKENS = 512

# Lazy cache: None = denenmedi, False = yükleme başarısız (degrade), obj = hazır.
_embedder = None
_sentiment = None
_ner = None
_lock = threading.Lock()


def _load_embedder():
    global _embedder
    if _embedder is not None:
        return _embedder if _embedder is not False else None
    with _lock:
        if _embedder is not None:
            return _embedder if _embedder is not False else None
        try:
            from sentence_transformers import SentenceTransformer

            logger.info("[nlp] embedding modeli yükleniyor: %s", EMBED_MODEL)
            _embedder = SentenceTransformer(EMBED_MODEL)
            logger.info("[nlp] embedding modeli hazır")
        except Exception as exc:  # degrade
            logger.error("[nlp] embedding modeli yüklenemedi -> degrade: %s", exc)
            _embedder = False
    return _embedder if _embedder is not False else None


def _load_sentiment():
    global _sentiment
    if _sentiment is not None:
        return _sentiment if _sentiment is not False else None
    with _lock:
        if _sentiment is not None:
            return _sentiment if _sentiment is not False else None
        try:
            from transformers import pipeline

            logger.info("[nlp] sentiment modeli yükleniyor: %s", SENTIMENT_MODEL)
            _sentiment = pipeline(
                "sentiment-analysis",
                model=SENTIMENT_MODEL,
                tokenizer=SENTIMENT_MODEL,
                top_k=None,  # tüm etiketlerin skorlarını döndür
                truncation=True,
                max_length=_MAX_TOKENS,
            )
            logger.info("[nlp] sentiment modeli hazır")
        except Exception as exc:  # degrade
            logger.error("[nlp] sentiment modeli yüklenemedi -> degrade: %s", exc)
            _sentiment = False
    return _sentiment if _sentiment is not False else None


def _load_ner():
    global _ner
    if _ner is not None:
        return _ner if _ner is not False else None
    with _lock:
        if _ner is not None:
            return _ner if _ner is not False else None
        try:
            import spacy

            logger.info("[nlp] NER modeli yükleniyor: %s", NER_MODEL)
            _ner = spacy.load(NER_MODEL)
            logger.info("[nlp] NER modeli hazır")
        except Exception as exc:  # degrade
            logger.error("[nlp] NER modeli yüklenemedi -> degrade: %s", exc)
            _ner = False
    return _ner if _ner is not False else None


def _label_sign(label: str) -> float:
    """Etiket metnini işarete çevirir (+1 pozitif, -1 negatif, 0 nötr)."""
    l = (label or "").lower()
    if "pos" in l or l in {"1", "label_1"}:
        return 1.0
    if "neg" in l or l in {"0", "label_0"}:
        return -1.0
    return 0.0


def semantic_similarity(client_text: str, competitor_texts: List[str]) -> Optional[float]:
    """Müşteri içeriği ile rakip içerikleri arasındaki ORTALAMA kosinüs benzerliği.

    0..1 arası. Yüksek = müşteri rakiplerle aynı konuları işliyor (düşük boşluk);
    düşük = müşteri farklı konuşuyor (içerik boşluğu / fırsat). Rakip metni yoksa
    veya model degrade ise None döner.
    """
    comps = [c for c in (competitor_texts or []) if c and c.strip()]
    if not (client_text and client_text.strip()) or not comps:
        return None
    model = _load_embedder()
    if model is None:
        return None
    try:
        from sentence_transformers import util

        emb = model.encode([client_text] + comps, convert_to_tensor=True, normalize_embeddings=True)
        client_emb, comp_embs = emb[0:1], emb[1:]
        sims = util.cos_sim(client_emb, comp_embs)[0]  # her rakiple benzerlik
        mean_sim = float(sims.mean().item())
        # kosinüs [-1,1] -> [0,1] kırp (negatif benzerlik pratikte ~0)
        return round(max(0.0, min(1.0, mean_sim)), 4)
    except Exception as exc:
        logger.error("[nlp] semantic_similarity hesaplanamadı: %s", exc)
        return None


# Gömme çıkarımının sınırları. Node tarafı da aynı sayıyı biliyor; ikisi
# ayrışırsa istek reddedilir, sessizce kırpılmaz (bkz. embed()).
MAX_EMBED_BATCH = 64
MAX_EMBED_CHARS = 8000


def embed(texts: List[str]) -> Optional[Dict[str, Any]]:
    """Metinleri vektöre çevirir ve VEKTÖRLERİ DÖNDÜRÜR.

    ⚠️⚠️ `semantic_similarity` ile AYNI MODELİ kullanır (`_load_embedder`).
        İkinci bir gömme kaynağı açmak, aynı metnin iki farklı uzayda iki
        farklı vektörü demek olurdu; saklanan vektörle sorgu vektörü aynı
        uzayda olmazsa benzerlik sayısı ANLAMSIZ çıkar ve bu sessiz bir hata.

    ⚠️ `normalize_embeddings=True`: vektörler birim uzunlukta dönüyor, yani
        tüketici tarafta kosinüs benzerliği düz nokta çarpımına iniyor.
        Normalleştirmeyi burada yapmak, saklanan her vektörün aynı sözleşmeyi
        taşımasını garanti ediyor.

    Model degrade ise None döner; çağıran bunu "sonuç yok" ile karıştırmamalı.
    """
    items = [t for t in (texts or []) if isinstance(t, str) and t.strip()]
    if not items:
        return None
    if len(items) > MAX_EMBED_BATCH:
        raise ValueError(f"en fazla {MAX_EMBED_BATCH} metin gömülebilir, {len(items)} geldi")
    items = [t[:MAX_EMBED_CHARS] for t in items]

    model = _load_embedder()
    if model is None:
        return None
    try:
        emb = model.encode(items, normalize_embeddings=True)
        vectors = [[round(float(x), 6) for x in row] for row in emb]
        return {"model": EMBED_MODEL, "dim": len(vectors[0]) if vectors else 0, "vectors": vectors}
    except Exception as exc:
        logger.error("[nlp] embed hesaplanamadı: %s", exc)
        return None


def sentiment(text: str) -> Optional[float]:
    """Türkçe metin duygu skoru, -1 (negatif) .. +1 (pozitif). Degrade -> None."""
    if not (text and text.strip()):
        return None
    pipe = _load_sentiment()
    if pipe is None:
        return None
    try:
        out = pipe(text[:5000])  # pipeline ayrıca token bazında truncate eder
        # top_k=None -> [[{label, score}, ...]] (batch=1)
        scores = out[0] if out and isinstance(out[0], list) else out
        signed = 0.0
        for item in scores:
            signed += _label_sign(item["label"]) * float(item["score"])
        return round(max(-1.0, min(1.0, signed)), 4)
    except Exception as exc:
        logger.error("[nlp] sentiment hesaplanamadı: %s", exc)
        return None


def named_entities(text: str, limit: int = 25) -> Optional[List[Dict[str, str]]]:
    """Metinden adlandırılmış varlıklar (ORG/PER/LOC/MISC). Degrade -> None."""
    if not (text and text.strip()):
        return []
    model = _load_ner()
    if model is None:
        return None
    try:
        doc = model(text[:100000])  # aşırı uzun metinde spaCy'yi sınırla
        seen = set()
        out: List[Dict[str, str]] = []
        for ent in doc.ents:
            key = (ent.text.strip().lower(), ent.label_)
            if not ent.text.strip() or key in seen:
                continue
            seen.add(key)
            out.append({"text": ent.text.strip(), "label": ent.label_})
            if len(out) >= limit:
                break
        return out
    except Exception as exc:
        logger.error("[nlp] NER hesaplanamadı: %s", exc)
        return None


def warm_up() -> Dict[str, bool]:
    """İsteğe bağlı ön-ısıtma; her modelin yüklenebilirliğini döndürür."""
    return {
        "embedder": _load_embedder() is not None,
        "sentiment": _load_sentiment() is not None,
        "ner": _load_ner() is not None,
    }
