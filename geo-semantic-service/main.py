"""GEO Semantic Service — FastAPI mikroservisi (ağır semantik hesaplar).

Node.js/Prisma backend'i ile JSON köprüsü üzerinden konuşur. İskelet aşamasında
compare-gap dummy skorlar döndürür; gerçek cosine/sentiment/NER buraya eklenir.

Çalıştırma:
    cd geo-semantic-service
    python -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    uvicorn main:app --host 0.0.0.0 --port 8000
"""

from fastapi import FastAPI

from routes.semantic import router as semantic_router

app = FastAPI(title="GEO Semantic Service", version="0.1.0")
app.include_router(semantic_router, prefix="/api/v1/semantic", tags=["semantic"])


@app.get("/health")
def health():
    return {"status": "ok", "service": "geo-semantic-service"}


@app.post("/warm-up")
def warm_up():
    """Modelleri önceden yükler; her birinin yüklenebilirliğini döndürür."""
    import nlp

    return {"status": "ok", "models": nlp.warm_up()}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
