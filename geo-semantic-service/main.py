"""GEO Semantic Service — FastAPI mikroservisi (ağır semantik hesaplar).

Node.js/Prisma backend'i ile JSON köprüsü üzerinden konuşur. İskelet aşamasında
compare-gap dummy skorlar döndürür; gerçek cosine/sentiment/NER buraya eklenir.

Çalıştırma:
    cd geo-semantic-service
    python -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    uvicorn main:app --host 0.0.0.0 --port 8000
"""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response

from routes.semantic import router as semantic_router

_hazir = False


def _isit() -> None:
    """Modelleri belleğe alır (bloklayan iş; ayrı iş parçacığında çağrılır)."""
    global _hazir
    try:
        import nlp

        nlp.warm_up()
        _hazir = True
        logging.info("[semantic] modeller yuklendi, servis hazir")
    except Exception:  # noqa: BLE001 — ısınma başarısızsa servis yine ayakta kalsın
        logging.exception("[semantic] isinma basarisiz; ilk istekte tekrar denenecek")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """⚠️⚠️ AÇILIŞTA ISINMA (08-16).

    Modeller `nlp.py` içinde LAZY yükleniyordu ve `/warm-up` ucunu HİÇBİR YER
    çağırmıyordu. Sonuç: her yeniden başlatmadan sonraki İLK gerçek istek,
    torch + iki BERT'i diskten yüklemeyi bekliyordu (tipik 5-20 sn). Çağıran
    tarafın zaman aşımı ise 5 sn'ydi (`config/env.js` SEMANTIC_TIMEOUT_MS) →
    ilk istek sessizce boş skora düşebilirdi.

    ⚠️ Isınma ARKA PLANDA ve hatası yutuluyor: servis hemen ayağa kalkıyor,
       ısınma patlasa bile `/health` 200 dönmeye devam ediyor ve model ilk
       istekte eskisi gibi lazy yükleniyor. Yani bu değişiklik yalnız kazandırır,
       yeni bir düşme yolu açmaz.
    """
    asyncio.create_task(asyncio.to_thread(_isit))
    yield


app = FastAPI(title="GEO Semantic Service", version="0.1.0", lifespan=lifespan)
app.include_router(semantic_router, prefix="/api/v1/semantic", tags=["semantic"])


@app.get("/health")
def health():
    """Servis ayakta mı. ⚠️ Modellerin yüklü olduğunu KANITLAMAZ — onun için
    `/ready`. Bu uç `scripts/ops/healthcheck.sh` tarafından kullanılıyor ve
    davranışı bilerek değiştirilmedi (hep 200)."""
    return {"status": "ok", "service": "geo-semantic-service", "models_ready": _hazir}


@app.get("/ready")
def ready(response: Response):
    """Modeller BELLEKTE mi. Konteyner sağlık kontrolü bunu yokluyor; soğuk
    servis 'yeşil' görünmesin diye."""
    if not _hazir:
        response.status_code = 503
        return {"status": "warming", "models_ready": False}
    return {"status": "ok", "models_ready": True}


@app.post("/warm-up")
def warm_up():
    """Modelleri önceden yükler; her birinin yüklenebilirliğini döndürür."""
    import nlp

    return {"status": "ok", "models": nlp.warm_up()}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
