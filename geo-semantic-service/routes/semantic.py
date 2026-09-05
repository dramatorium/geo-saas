"""Semantik analiz endpoint'leri.

compare-gap artık GERÇEK skorlar döndürür:
- semantic_similarity_score: müşteri vs rakip içeriği kosinüs benzerliği (0..1)
- sentiment_score: Türkçe duygu skoru (-1..+1)
- extracted_entities: adlandırılmış varlıklar ([{text, label}])

Modeller lazy yüklenir ve tek tek degrade olabilir (bkz. nlp.py). Bir alt-skor
hesaplanamazsa null döner; servis çökmez ve Node tarafı null'ı zaten karşılıyor.
"""

import re
from typing import List, Optional

from bs4 import BeautifulSoup
from fastapi import APIRouter
from pydantic import BaseModel

import nlp

router = APIRouter()


class AnalyzeTextRequest(BaseModel):
    content: str
    url: Optional[str] = None


class CompareGapRequest(BaseModel):
    client_text: str
    competitor_texts: List[str] = []


def clean_html(raw: str) -> str:
    """HTML'i temizler ve görünür metni döndürür (BeautifulSoup)."""
    soup = BeautifulSoup(raw or "", "html.parser")
    for tag in soup(["script", "style", "noscript", "svg", "iframe", "template"]):
        tag.decompose()
    text = soup.get_text(separator=" ")
    return re.sub(r"\s+", " ", text).strip()


def _maybe_clean(text: str) -> str:
    """İçerikte HTML varsa temizler, yoksa olduğu gibi döndürür."""
    raw = text or ""
    return clean_html(raw) if "<" in raw else raw.strip()


@router.post("/analyze-text")
def analyze_text(req: AnalyzeTextRequest):
    """Ham HTML/metni temizler; token sayısı + yapısal metrikleri döndürür."""
    cleaned = clean_html(req.content)
    tokens = [t for t in re.split(r"\s+", cleaned) if t]
    sentences = [s for s in re.split(r"[.!?]+", cleaned) if s.strip()]
    return {
        "url": req.url,
        "cleaned_text_length": len(cleaned),
        "token_count": len(tokens),
        "unique_token_count": len({t.lower() for t in tokens}),
        "sentence_count": len(sentences),
        "avg_sentence_length": round(len(tokens) / max(1, len(sentences)), 2),
        "preview": cleaned[:200],
    }


@router.post("/compare-gap")
def compare_gap(req: CompareGapRequest):
    """GERÇEK skorlar: cosine similarity + Türkçe sentiment + NER.

    Girdi HTML içeriyorsa otomatik temizlenir. Her alt-skor bağımsız degrade olur.
    """
    client_clean = _maybe_clean(req.client_text)
    comps_clean = [c for c in (_maybe_clean(c) for c in (req.competitor_texts or [])) if c]

    similarity = nlp.semantic_similarity(client_clean, comps_clean)
    senti = nlp.sentiment(client_clean)
    entities = nlp.named_entities(client_clean)

    degraded = [
        name
        for name, val, applicable in (
            ("similarity", similarity, bool(comps_clean and client_clean)),
            ("sentiment", senti, bool(client_clean)),
            ("ner", entities, bool(client_clean)),
        )
        if applicable and val is None
    ]

    return {
        "semantic_similarity_score": similarity,
        "sentiment_score": senti,
        "extracted_entities": entities if entities is not None else [],
        "competitor_count": len(comps_clean),
        "degraded": degraded,  # boş = tüm modeller çalıştı
    }


class EmbedRequest(BaseModel):
    texts: List[str]
    clean_html: bool = True


@router.post("/embed")
def embed(req: EmbedRequest):
    """Metinleri vektöre çevirir ve VEKTÖRLERİ DÖNDÜRÜR.

    ⚠️⚠️ NEDEN AYRI BİR UÇ: `compare-gap` gömmeyi HESAPLAYIP ATIYOR, yalnız
        skaler benzerliği döndürüyor. Kalıcı bir bilgi katmanı için vektörün
        kendisi gerekiyor. Model, yükleyici ve normalleştirme AYNI
        (`nlp._load_embedder`); ikinci bir gömme kaynağı açılmıyor, çünkü iki
        farklı uzayda saklanan vektörlerin benzerliği sessizce anlamsız olur.

    ⚠️ DEGRADE, BOŞ SONUÇ DEĞİL: model yüklenemezse `vectors: null` +
        `degraded: true` dönüyor. Boş liste dönmek, "hiç sonuç yok" ile
        "ölçemedik"i karıştırırdı ve tüketici indeksi eksik sanmaz, BOŞ sanırdı.
    """
    texts = [_maybe_clean(t) if req.clean_html else (t or "") for t in (req.texts or [])]
    try:
        sonuc = nlp.embed(texts)
    except ValueError as exc:
        # Sınır aşımı: sessizce kırpmak yerine açık hata. Kırpılmış bir toplu
        # istek, indekste sebebi görünmeyen eksik satır bırakırdı.
        return {"vectors": None, "degraded": True, "error": str(exc)}

    if sonuc is None:
        return {"vectors": None, "degraded": True, "error": "gömme modeli hazır değil"}

    return {
        "model": sonuc["model"],
        "dim": sonuc["dim"],
        "vectors": sonuc["vectors"],
        "degraded": False,
    }
