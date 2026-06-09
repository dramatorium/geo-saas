# GEO Semantic Service — Python NLP (modeller build sırasında image'a gömülü)
FROM python:3.12-slim

WORKDIR /app

# CPU-only torch (varsayılan CUDA wheel'i ~2GB; VPS'te gereksiz) + diğer bağımlılıklar.
# torch'u CPU index'ten, geri kalanı PyPI'dan çek.
COPY requirements.txt .
RUN pip install --no-cache-dir \
      --index-url https://download.pytorch.org/whl/cpu \
      --extra-index-url https://pypi.org/simple \
      -r requirements.txt \
    && pip install --no-cache-dir \
      https://github.com/explosion/spacy-models/releases/download/xx_ent_wiki_sm-3.8.0/xx_ent_wiki_sm-3.8.0-py3-none-any.whl

COPY . .

# Non-root çalıştırma: appuser (uid 1000). HOME=/app → HF/torch/sentence-
# transformers model cache'i /app/.cache altına yazılır (root'un ev dizinine
# değil), böylece build'de inen modeller runtime'da non-root kullanıcıyla
# OKUNABİLİR. pip kurulumu yukarıda root olarak yapıldı (site-packages).
ENV HOME=/app \
    HF_HOME=/app/.cache/huggingface \
    SENTENCE_TRANSFORMERS_HOME=/app/.cache/sentence-transformers \
    XDG_CACHE_HOME=/app/.cache \
    TOKENIZERS_PARALLELISM=false \
    HF_HUB_DISABLE_TELEMETRY=1
RUN useradd -u 1000 -M -s /usr/sbin/nologin appuser \
    && mkdir -p /app/.cache \
    && chown -R 1000:1000 /app
USER 1000

# Modelleri build sırasında (appuser olarak) indir → /app/.cache'e yazılır,
# runtime'da aynı kullanıcı/HOME ile cache HIT (ilk istekte ~900MB indirme yok).
# Build host'unda ~2GB RAM gerekir.
RUN python -c "import nlp; print('models:', nlp.warm_up())"

EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
